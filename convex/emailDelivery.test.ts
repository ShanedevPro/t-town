import { jest } from '@jest/globals';
import { makeFunctionReference } from 'convex/server';
import { convexTest } from 'convex-test';
import schema from './schema';
import type { ReservationResult } from './clerkEmail';
import {
  addRejectedEvent,
  addRejectedEventSlot,
  hasRejectedEvent,
  hasRejectedEventSlot,
} from './emailDelivery';

const modules = {
  './_generated/server.js': () => import('./_generated/server.js'),
  './emailDelivery.ts': () => import('./emailDelivery'),
};

const reserveRef = makeFunctionReference<
  'mutation',
  {
    eventId: string;
    messageId: string;
    templateId: string;
    recipientHash: string;
    sourceHash: string;
    dateKey: string;
    mode: 'shadow' | 'aliyun';
    dailyLimit: number;
    recipientDailyLimit: number;
    sourceTemplateDailyLimit?: number;
    now: number;
  },
  ReservationResult
>('emailDelivery:reserve');
const markIndeterminateRef = makeFunctionReference<
  'mutation',
  { eventId: string; errorCode: string; now: number },
  { updated: boolean }
>('emailDelivery:markIndeterminate');
const acceptClerkUserDeletedRef = makeFunctionReference<
  'mutation',
  { eventId: string; clerkUserId: string; clerkUserHash: string; now: number },
  { kind: 'accepted' | 'duplicate' | 'pending_reconciliation' | 'conflict' }
>('emailDelivery:acceptClerkUserDeleted');
const cleanupExpiredEmailRecordsRef = makeFunctionReference<
  'mutation',
  Record<string, never>,
  null
>('emailDelivery:cleanupExpiredEmailRecords');

function reservation(index: number, overrides: Record<string, unknown> = {}) {
  return {
    eventId: `msg_event_${index}`,
    messageId: `ema_message_${index}`,
    templateId: 'verification_code',
    recipientHash: index.toString(16).padStart(64, '0'),
    sourceHash: 'f'.repeat(64),
    dateKey: '2026-08-27',
    mode: 'aliyun' as const,
    dailyLimit: 200,
    recipientDailyLimit: 5,
    now: 1_777_000_000_000 + index,
    ...overrides,
  };
}

describe('atomic email quota and idempotency mutations', () => {
  test('deduplicates concurrent Clerk event IDs', async () => {
    const t = convexTest(schema, modules);
    const results = await Promise.all([
      t.mutation(reserveRef, reservation(1)),
      t.mutation(reserveRef, reservation(1)),
    ]);
    expect(results.filter((result) => result.kind === 'ready')).toHaveLength(1);
    expect(results.filter((result) => result.kind === 'in_progress')).toHaveLength(1);
    const rows = await t.run((ctx) => ctx.db.query('clerkEmailDeliveries').collect());
    expect(rows).toHaveLength(1);
  });

  test('never exceeds the concurrent global daily quota', async () => {
    const t = convexTest(schema, modules);
    const results = await Promise.all(
      Array.from({ length: 12 }, (_, index) =>
        t.mutation(
          reserveRef,
          reservation(index + 10, {
            templateId: index % 2 === 0 ? 'verification_code' : 'reset_password_code',
            sourceHash: (index + 1).toString(16).padStart(64, '0'),
            dailyLimit: 4,
            recipientDailyLimit: 4,
          }),
        ),
      ),
    );
    expect(results.filter((result) => result.kind === 'ready')).toHaveLength(4);
    expect(results.filter((result) => result.kind === 'rate_limited')).toHaveLength(8);
    const quota = await t.run((ctx) => ctx.db.query('emailGlobalDailyQuotas').unique());
    const deliveries = await t.run((ctx) => ctx.db.query('clerkEmailDeliveries').collect());
    expect(quota?.count).toBe(4);
    expect(deliveries).toHaveLength(4);
    expect(deliveries.every((row) => row.status !== 'rate_limited')).toBe(true);
  });

  test('never exceeds the concurrent per-recipient daily quota', async () => {
    const t = convexTest(schema, modules);
    const recipientHash = 'a'.repeat(64);
    const results = await Promise.all(
      Array.from({ length: 9 }, (_, index) =>
        t.mutation(
          reserveRef,
          reservation(index + 30, {
            recipientHash,
            sourceHash: (index + 30).toString(16).padStart(64, '0'),
            templateId: index % 2 === 0 ? 'verification_code' : 'reset_password_code',
            dailyLimit: 20,
            recipientDailyLimit: 2,
          }),
        ),
      ),
    );
    expect(results.filter((result) => result.kind === 'ready')).toHaveLength(2);
    expect(results.filter((result) => result.kind === 'rate_limited')).toHaveLength(7);
    const quota = await t.run((ctx) => ctx.db.query('emailRecipientDailyQuotas').unique());
    const deliveries = await t.run((ctx) => ctx.db.query('clerkEmailDeliveries').collect());
    expect(quota?.count).toBe(2);
    expect(deliveries).toHaveLength(2);
    expect(deliveries.every((row) => row.status !== 'rate_limited')).toBe(true);
  });

  test('reserves independent global capacity for verification and password reset', async () => {
    const t = convexTest(schema, modules);
    for (let index = 0; index < 3; index += 1) {
      await expect(
        t.mutation(
          reserveRef,
          reservation(index + 70, {
            templateId: 'reset_password_code',
            sourceHash: (index + 1).toString(16).padStart(64, '0'),
            dailyLimit: 6,
          }),
        ),
      ).resolves.toEqual({ kind: 'ready', retry: false });
    }
    await expect(
      t.mutation(
        reserveRef,
        reservation(73, {
          templateId: 'reset_password_code',
          sourceHash: '4'.padStart(64, '0'),
          dailyLimit: 6,
        }),
      ),
    ).resolves.toEqual({ kind: 'rate_limited', scope: 'global_template_daily_limit' });
    for (let index = 0; index < 3; index += 1) {
      await expect(
        t.mutation(
          reserveRef,
          reservation(index + 74, {
            templateId: 'verification_code',
            sourceHash: (index + 10).toString(16).padStart(64, '0'),
            dailyLimit: 6,
          }),
        ),
      ).resolves.toEqual({ kind: 'ready', retry: false });
    }
    const quota = await t.run((ctx) => ctx.db.query('emailGlobalDailyQuotas').unique());
    expect(quota).toMatchObject({ count: 6, verificationCount: 3, resetCount: 3 });
  });

  test.each(['verification_code', 'reset_password_code'])(
    'allows five spaced %s messages from one source; the sixth hits recipient total',
    async (templateId) => {
      const t = convexTest(schema, modules);
      const recipientHash = 'b'.repeat(64);
      const sourceHash = 'c'.repeat(64);
      const base = 1_777_000_000_000;
      for (let i = 0; i < 5; i++) {
        await expect(t.mutation(reserveRef, reservation(80 + i, {
          templateId, recipientHash, sourceHash, now: base + i * 60_000,
        }))).resolves.toEqual({ kind: 'ready', retry: false });
      }
      await expect(t.mutation(reserveRef, reservation(85, {
        templateId: templateId === 'verification_code' ? 'reset_password_code' : 'verification_code',
        recipientHash, sourceHash, now: base + 300_000,
      }))).resolves.toEqual({ kind: 'rate_limited', scope: 'recipient_daily_limit' });
      const history = await t.run(async ctx => ({
        recipient: await ctx.db.query('emailRecipientDailyQuotas').unique(),
        source: await ctx.db.query('emailRecipientSourceDailyQuotas').unique(),
      }));
      expect(history.recipient?.count).toBe(5);
      expect(history.source?.count).toBe(5);
    },
  );

  test('one shared source supports 100 users per template within the 200 total budget', async () => {
    const t = convexTest(schema, modules);
    const sourceHash = 'a'.repeat(64);
    for (const templateId of ['verification_code', 'reset_password_code']) {
      const offset = templateId === 'verification_code' ? 100 : 300;
      const results = await Promise.all(Array.from({ length: 100 }, (_, i) =>
        t.mutation(reserveRef, reservation(offset + i, { sourceHash, templateId })),
      ));
      expect(results.every(r => r.kind === 'ready')).toBe(true);
      if (templateId === 'verification_code') {
        await expect(t.mutation(reserveRef, reservation(250, { sourceHash, templateId })))
          .resolves.toEqual({ kind: 'rate_limited', scope: 'global_template_daily_limit' });
      }
    }
    await expect(t.mutation(reserveRef, reservation(450, { sourceHash })))
      .resolves.toEqual({ kind: 'rate_limited', scope: 'global_daily_limit' });
    const state = await t.run(async ctx => ({
      source: await ctx.db.query('emailSourceDailyQuotas').collect(),
      global: await ctx.db.query('emailGlobalDailyQuotas').unique(),
    }));
    expect(state.source.map(r => r.count)).toEqual([100, 100]);
    expect(state.global).toMatchObject({ count: 200, verificationCount: 100, resetCount: 100 });
  });

  test('distinct signed sources receive independent quota buckets', async () => {
    const t = convexTest(schema, modules);
    const results = await Promise.all(
      Array.from({ length: 8 }, (_, index) =>
        t.mutation(
          reserveRef,
          reservation(index + 200, {
            sourceHash: (index + 1).toString(16).padStart(64, '0'),
            recipientHash: (index + 101).toString(16).padStart(64, '0'),
          }),
        ),
      ),
    );
    expect(results.every((result) => result.kind === 'ready')).toBe(true);
    const sourceQuotas = await t.run((ctx) => ctx.db.query('emailSourceDailyQuotas').collect());
    expect(sourceQuotas).toHaveLength(8);
    expect(sourceQuotas.every((row) => row.count === 1)).toBe(true);
  });

  test('beta shares one IP across 600 verification and 600 reset reservations atomically', async () => {
    const t = convexTest(schema, modules);
    const sourceHash = 'a'.repeat(64);
    const now = 1_777_000_000_000;
    await t.run(async ctx => {
      await ctx.db.insert('emailGlobalDailyQuotas', {
        dateKey: '2026-08-27', count: 1198, verificationCount: 599, resetCount: 599,
        createdAt: now, updatedAt: now,
      });
      for (const templateId of ['verification_code', 'reset_password_code']) {
        await ctx.db.insert('emailSourceDailyQuotas', {
          dateKey: '2026-08-27', sourceHash, templateId, count: 599,
          createdAt: now, updatedAt: now,
        });
      }
    });
    const results = await Promise.all([
      'verification_code', 'reset_password_code', 'verification_code', 'reset_password_code',
    ].map((templateId, i) => t.mutation(reserveRef, reservation(2000 + i, {
      templateId, sourceHash, dailyLimit: 1200, sourceTemplateDailyLimit: 600,
    }))));
    expect(results.filter(r => r.kind === 'ready')).toHaveLength(2);
    expect(results.filter(r => r.kind === 'rate_limited')).toHaveLength(2);
    const state = await t.run(async ctx => ({
      global: await ctx.db.query('emailGlobalDailyQuotas').unique(),
      sources: await ctx.db.query('emailSourceDailyQuotas').collect(),
    }));
    expect(state.global).toMatchObject({ count: 1200, verificationCount: 600, resetCount: 600 });
    expect(state.sources.map(r => r.count)).toEqual([600, 600]);
    await expect(t.mutation(reserveRef, reservation(2004, {
      sourceHash: 'b'.repeat(64), dailyLimit: 1200, sourceTemplateDailyLimit: 600,
    }))).resolves.toEqual({ kind: 'rate_limited', scope: 'global_daily_limit' });
  });

  test('raising beta mail limits preserves same-day source history and terminal event deduplication', async () => {
    const t = convexTest(schema, modules);
    const sourceHash = 'a'.repeat(64);
    const original = reservation(2100, { sourceHash });
    await expect(t.mutation(reserveRef, original)).resolves.toEqual({ kind: 'ready', retry: false });
    await t.mutation(markIndeterminateRef, {
      eventId: original.eventId, errorCode: 'provider_timeout', now: original.now + 1,
    });
    const beta = { dailyLimit: 1200, sourceTemplateDailyLimit: 600 };
    await expect(t.mutation(reserveRef, { ...original, ...beta }))
      .resolves.toEqual({ kind: 'duplicate', status: 'indeterminate' });
    await expect(t.mutation(reserveRef, reservation(2101, { sourceHash, ...beta })))
      .resolves.toEqual({ kind: 'ready', retry: false });
    const history = await t.run(async ctx => ({
      global: await ctx.db.query('emailGlobalDailyQuotas').unique(),
      source: await ctx.db.query('emailSourceDailyQuotas').unique(),
    }));
    expect(history.global?.count).toBe(2);
    expect(history.source?.count).toBe(2);
  });

  test('shared-IP allowance is independent of the global budget and combines rotated fingerprints', async () => {
    const t = convexTest(schema, modules);
    const now = 1_777_000_000_000;
    const sourceHash = 'a'.repeat(64);
    const previousSourceHash = 'b'.repeat(64);
    await t.run(async ctx => {
      await ctx.db.insert('emailGlobalDailyQuotas', {
        dateKey: '2026-08-27', count: 100, verificationCount: 100, resetCount: 0,
        createdAt: now, updatedAt: now,
      });
      for (const [hash, count] of [[sourceHash, 60], [previousSourceHash, 40]] as const) {
        await ctx.db.insert('emailSourceDailyQuotas', {
          dateKey: '2026-08-27', sourceHash: hash, templateId: 'verification_code', count,
          createdAt: now, updatedAt: now,
        });
      }
    });
    const args = {
      sourceHash, previousSourceHash, previousRecipientHash: 'c'.repeat(64), dailyLimit: 1200,
    };
    await expect(t.mutation(reserveRef, reservation(2200, args)))
      .resolves.toEqual({ kind: 'rate_limited', scope: 'source_template_daily_limit' });
    await expect(t.mutation(reserveRef, reservation(2201, { ...args, sourceTemplateDailyLimit: 600 })))
      .resolves.toEqual({ kind: 'ready', retry: false });
    // Raising settings cannot revive a previously rejected event.
    await expect(t.mutation(reserveRef, reservation(2200, { ...args, sourceTemplateDailyLimit: 600 })))
      .resolves.toEqual({ kind: 'duplicate', status: 'rate_limited' });
    const sourceRows = await t.run(ctx => ctx.db.query('emailSourceDailyQuotas').collect());
    expect(sourceRows.map(r => r.count)).toEqual([61, 40]);
  });

  test('keeps rejected events terminal in a bounded daily filter even if limits increase', async () => {
    const t = convexTest(schema, modules);
    await expect(
      t.mutation(reserveRef, reservation(40, { dailyLimit: 1, recipientDailyLimit: 1 })),
    ).resolves.toEqual({ kind: 'ready', retry: false });
    const rejected = reservation(41, { dailyLimit: 1, recipientDailyLimit: 1 });
    await expect(t.mutation(reserveRef, rejected)).resolves.toEqual({
      kind: 'rate_limited',
      scope: 'global_daily_limit',
    });
    await expect(
      t.mutation(reserveRef, {
        ...rejected,
        dailyLimit: 2,
        recipientDailyLimit: 2,
        now: rejected.now + 1,
      }),
    ).resolves.toEqual({ kind: 'duplicate', status: 'rate_limited' });

    const quotas = await t.run((ctx) => ctx.db.query('emailGlobalDailyQuotas').collect());
    expect(quotas).toEqual([expect.objectContaining({ dateKey: '2026-08-27', count: 1 })]);
    const deliveries = await t.run((ctx) => ctx.db.query('clerkEmailDeliveries').collect());
    expect(deliveries).toHaveLength(1);
  });

  test('uses a fixed-size rejection filter with no raw event IDs', () => {
    const eventId = 'msg_sensitive_event_identifier';
    const filter = addRejectedEvent(undefined, eventId);

    expect(filter).toHaveLength(64);
    expect(hasRejectedEvent(filter, eventId)).toBe(true);
    expect(hasRejectedEvent(filter, 'msg_unrelated')).toBe(false);
    expect(JSON.stringify(filter)).not.toContain(eventId);
  });

  test('rejection tracking stays bounded without saturating into global false positives', () => {
    let slots: number[] | undefined;
    for (let index = 0; index < 5_000; index += 1) {
      slots = addRejectedEventSlot(slots, `msg_rejected_${index}`);
    }
    expect(slots).toHaveLength(256);
    expect(hasRejectedEventSlot(slots, 'msg_rejected_4999')).toBe(true);
    expect(
      Array.from({ length: 100 }, (_, index) =>
        hasRejectedEventSlot(slots, `msg_unrelated_${index}`),
      ).some(Boolean),
    ).toBe(false);
    expect(JSON.stringify(slots)).not.toContain('msg_rejected_');
  });

  test.each([
    { dailyLimit: 1201, recipientDailyLimit: 5, message: 'Invalid email daily limit.' },
    { dailyLimit: 200, recipientDailyLimit: 6, message: 'Invalid recipient email daily limit.' },
    { sourceTemplateDailyLimit: 601, message: 'Invalid source template email daily limit.' },
    { sourceTemplateDailyLimit: 0, message: 'Invalid source template email daily limit.' },
    { sourceTemplateDailyLimit: 1.5, message: 'Invalid source template email daily limit.' },
    { sourceHash: '203.0.113.10', message: 'Invalid sourceHash.' },
    { templateId: 'magic_link', message: 'Invalid templateId.' },
  ])('rejects unsafe internal reservation arguments', async (limits) => {
    const t = convexTest(schema, modules);
    const { message, ...overrides } = limits;
    await expect(t.mutation(reserveRef, reservation(45, overrides))).rejects.toThrow(message);
  });

  test('never retries an indeterminate provider outcome or consumes quota twice', async () => {
    const t = convexTest(schema, modules);
    const args = reservation(50);
    await expect(t.mutation(reserveRef, args)).resolves.toEqual({ kind: 'ready', retry: false });
    await expect(
      t.mutation(markIndeterminateRef, {
        eventId: args.eventId,
        errorCode: 'provider_timeout',
        now: args.now + 1,
      }),
    ).resolves.toEqual({ updated: true });
    await expect(t.mutation(reserveRef, { ...args, now: args.now + 2 })).resolves.toEqual({
      kind: 'duplicate',
      status: 'indeterminate',
    });
    const globalQuota = await t.run((ctx) => ctx.db.query('emailGlobalDailyQuotas').unique());
    const recipientQuota = await t.run((ctx) => ctx.db.query('emailRecipientDailyQuotas').unique());
    const sourceQuota = await t.run((ctx) => ctx.db.query('emailSourceDailyQuotas').unique());
    const recipientSourceQuota = await t.run((ctx) =>
      ctx.db.query('emailRecipientSourceDailyQuotas').unique(),
    );
    expect(globalQuota?.count).toBe(1);
    expect(recipientQuota?.count).toBe(1);
    expect(sourceQuota?.count).toBe(1);
    expect(recipientSourceQuota?.count).toBe(1);
  });

  test('treats legacy failed delivery rows as terminal instead of retryable', async () => {
    const t = convexTest(schema, modules);
    const args = reservation(55);
    await t.run(async (ctx) => {
      await ctx.db.insert('clerkEmailDeliveries', {
        eventId: args.eventId,
        messageId: args.messageId,
        templateId: args.templateId,
        recipientHash: args.recipientHash,
        dateKey: args.dateKey,
        status: 'failed',
        errorCode: 'provider_timeout',
        createdAt: args.now,
        updatedAt: args.now,
        lastAttemptAt: args.now,
      });
    });
    await expect(t.mutation(reserveRef, args)).resolves.toEqual({
      kind: 'duplicate',
      status: 'failed',
    });
  });

  test('shadow mode keeps audit/idempotency and stores no recipient, OTP, body, or secret', async () => {
    const t = convexTest(schema, modules);
    await expect(t.mutation(reserveRef, reservation(60, { mode: 'shadow' }))).resolves.toEqual({
      kind: 'shadowed',
      retry: false,
    });
    await expect(t.mutation(reserveRef, reservation(60, { mode: 'shadow' }))).resolves.toEqual({
      kind: 'duplicate',
      status: 'shadowed',
    });

    const database = await t.run(async (ctx) => ({
      deliveries: await ctx.db.query('clerkEmailDeliveries').collect(),
      global: await ctx.db.query('emailGlobalDailyQuotas').collect(),
      recipients: await ctx.db.query('emailRecipientDailyQuotas').collect(),
      sources: await ctx.db.query('emailSourceDailyQuotas').collect(),
      recipientSources: await ctx.db.query('emailRecipientSourceDailyQuotas').collect(),
    }));
    const serialized = JSON.stringify(database);
    expect(serialized).not.toContain('student@mails.tsinghua.edu.cn');
    expect(serialized).not.toContain('424242');
    expect(serialized).not.toContain('<p>');
    expect(serialized).not.toContain('secret-value');
    expect(serialized).not.toContain('203.0.113.10');
    expect(database.deliveries[0]).toMatchObject({
      eventId: 'msg_event_60',
      messageId: 'ema_message_60',
      templateId: 'verification_code',
      recipientHash: '3c'.padStart(64, '0'),
      status: 'shadowed',
    });
  });

  test('uses the signed event ID and Clerk user hash to accept deletion only once', async () => {
    jest.useFakeTimers();
    try {
      const t = convexTest(schema, modules);
      const now = 1_777_000_100_000;
      await t.run(async (ctx) => {
        await ctx.db.insert('campusAccountDeletionJobs', {
          clerkUserId: 'user_deleteonce',
          tokenIdentifier: 'https://clerk.test|user_deleteonce',
          email: 'student@mails.tsinghua.edu.cn',
          nicknameSnapshot: 'Student',
          status: 'prepared',
          phase: 'worlds',
          playerIds: [],
          playerRefs: [],
          retryCount: 0,
          requestedAt: now - 1,
          updatedAt: now - 1,
        });
      });
      const first = {
        eventId: 'msg_delete_once',
        clerkUserId: 'user_deleteonce',
        clerkUserHash: 'd'.repeat(64),
        now,
      };
      await expect(t.mutation(acceptClerkUserDeletedRef, first)).resolves.toEqual({
        kind: 'accepted',
      });
      await expect(
        t.mutation(acceptClerkUserDeletedRef, { ...first, now: now + 1 }),
      ).resolves.toEqual({ kind: 'duplicate' });
      await expect(
        t.mutation(acceptClerkUserDeletedRef, {
          ...first,
          clerkUserHash: 'c'.repeat(64),
          now: now + 1,
        }),
      ).resolves.toEqual({ kind: 'conflict' });
      await expect(
        t.mutation(acceptClerkUserDeletedRef, {
          ...first,
          eventId: 'msg_delete_duplicate_user',
          now: now + 2,
        }),
      ).resolves.toEqual({ kind: 'duplicate' });

      const state = await t.run(async (ctx) => ({
        events: await ctx.db.query('clerkUserDeletionWebhookEvents').collect(),
        job: await ctx.db
          .query('campusAccountDeletionJobs')
          .withIndex('byClerkUserId', (q) => q.eq('clerkUserId', 'user_deleteonce'))
          .unique(),
      }));
      expect(state.events).toHaveLength(1);
      expect(state.job).toMatchObject({
        status: 'processing',
        retryCount: 0,
        clerkDeletedAt: now,
      });
    } finally {
      jest.clearAllTimers();
      jest.useRealTimers();
    }
  });

  test('restarts a retryable failed confirmed deletion before accepting the webhook', async () => {
    jest.useFakeTimers();
    const t = convexTest(schema, modules);
    const now = 1_777_000_200_000;
    try {
      await t.run(async (ctx) => {
        await ctx.db.insert('campusAccountDeletionJobs', {
          clerkUserId: 'user_retryabledelete',
          tokenIdentifier: 'https://clerk.test|user_retryabledelete',
          email: 'student@stu.pku.edu.cn',
          nicknameSnapshot: 'Student',
          status: 'failed',
          phase: 'privateChats',
          playerIds: [],
          playerRefs: [],
          retryCount: 4,
          failureCode: 'cleanup_failed',
          requestedAt: now - 100,
          clerkDeletedAt: now - 50,
          updatedAt: now - 10,
        });
      });
      await expect(
        t.mutation(acceptClerkUserDeletedRef, {
          eventId: 'msg_retryable_delete',
          clerkUserId: 'user_retryabledelete',
          clerkUserHash: 'e'.repeat(64),
          now,
        }),
      ).resolves.toEqual({ kind: 'accepted' });
      const state = await t.run(async (ctx) => ({
        job: await ctx.db
          .query('campusAccountDeletionJobs')
          .withIndex('byClerkUserId', (q) => q.eq('clerkUserId', 'user_retryabledelete'))
          .unique(),
        event: await ctx.db
          .query('clerkUserDeletionWebhookEvents')
          .withIndex('byEventId', (q) => q.eq('eventId', 'msg_retryable_delete'))
          .unique(),
      }));
      expect(state.job).toMatchObject({
        status: 'processing',
        phase: 'coreIdentity',
        retryCount: 5,
      });
      expect(state.job).not.toHaveProperty('failureCode');
      expect(state.event).toMatchObject({ disposition: 'accepted' });
    } finally {
      jest.clearAllTimers();
      jest.useRealTimers();
    }
  });

  test('keeps an exhausted failed confirmed deletion pending instead of accepted', async () => {
    const t = convexTest(schema, modules);
    const now = 1_777_000_210_000;
    await t.run(async (ctx) => {
      await ctx.db.insert('campusAccountDeletionJobs', {
        clerkUserId: 'user_exhausteddelete',
        tokenIdentifier: 'https://clerk.test|user_exhausteddelete',
        email: 'student@stu.pku.edu.cn',
        nicknameSnapshot: 'Student',
        status: 'failed',
        phase: 'privateChats',
        playerIds: [],
        playerRefs: [],
        retryCount: 5,
        failureCode: 'cleanup_failed',
        requestedAt: now - 100,
        clerkDeletedAt: now - 50,
        updatedAt: now - 10,
      });
    });
    await expect(
      t.mutation(acceptClerkUserDeletedRef, {
        eventId: 'msg_exhausted_delete',
        clerkUserId: 'user_exhausteddelete',
        clerkUserHash: 'f'.repeat(64),
        now,
      }),
    ).resolves.toEqual({ kind: 'pending_reconciliation' });
    const state = await t.run(async (ctx) => ({
      job: await ctx.db
        .query('campusAccountDeletionJobs')
        .withIndex('byClerkUserId', (q) => q.eq('clerkUserId', 'user_exhausteddelete'))
        .unique(),
      event: await ctx.db
        .query('clerkUserDeletionWebhookEvents')
        .withIndex('byEventId', (q) => q.eq('eventId', 'msg_exhausted_delete'))
        .unique(),
    }));
    expect(state.job).toMatchObject({
      status: 'failed',
      retryCount: 5,
      failureCode: 'cleanup_failed',
    });
    expect(state.event).toMatchObject({
      disposition: 'pending_reconciliation',
      failureCode: 'deletion_retry_exhausted',
    });
  });

  test('creates a recoverable cleanup job when user.deleted arrives without a prepared job', async () => {
    jest.useFakeTimers();
    const previousIssuer = process.env.CLERK_JWT_ISSUER_DOMAIN;
    process.env.CLERK_JWT_ISSUER_DOMAIN = 'https://clerk.test';
    try {
      const t = convexTest(schema, modules);
      const now = 1_777_000_275_000;
      await t.run(async (ctx) => {
        await ctx.db.insert('campusBetaInvites', {
          email: 'student@mails.tsinghua.edu.cn',
          universityId: 'thu_town',
          status: 'used',
          tokenIdentifier: 'https://clerk.test|user_unprepared',
          invitedBy: 'admin:test',
          usedAt: now - 10,
          createdAt: now - 10,
          updatedAt: now - 10,
        });
      });

      await expect(
        t.mutation(acceptClerkUserDeletedRef, {
          eventId: 'msg_unprepared_delete',
          clerkUserId: 'user_unprepared',
          clerkUserHash: 'b'.repeat(64),
          now,
        }),
      ).resolves.toEqual({ kind: 'accepted' });

      const state = await t.run(async (ctx) => ({
        job: await ctx.db
          .query('campusAccountDeletionJobs')
          .withIndex('byClerkUserId', (q) => q.eq('clerkUserId', 'user_unprepared'))
          .unique(),
        event: await ctx.db
          .query('clerkUserDeletionWebhookEvents')
          .withIndex('byEventId', (q) => q.eq('eventId', 'msg_unprepared_delete'))
          .unique(),
      }));
      expect(state.job).toMatchObject({
        tokenIdentifier: 'https://clerk.test|user_unprepared',
        email: 'student@mails.tsinghua.edu.cn',
        universityId: 'thu_town',
        status: 'processing',
        phase: 'coreIdentity',
        clerkDeletedAt: now,
      });
      expect(state.event).toMatchObject({ disposition: 'accepted', attemptCount: 1 });
    } finally {
      restoreEnv('CLERK_JWT_ISSUER_DOMAIN', previousIssuer);
      jest.useRealTimers();
    }
  });

  test('keeps issuer failures pending and reconciles the same signed event on retry', async () => {
    jest.useFakeTimers();
    const previousIssuer = process.env.CLERK_JWT_ISSUER_DOMAIN;
    delete process.env.CLERK_JWT_ISSUER_DOMAIN;
    try {
      const t = convexTest(schema, modules);
      const request = {
        eventId: 'msg_pending_delete',
        clerkUserId: 'user_pending',
        clerkUserHash: '9'.repeat(64),
        now: 1_777_000_280_000,
      };
      await expect(t.mutation(acceptClerkUserDeletedRef, request)).resolves.toEqual({
        kind: 'pending_reconciliation',
      });
      process.env.CLERK_JWT_ISSUER_DOMAIN = 'https://clerk.test';
      await expect(
        t.mutation(acceptClerkUserDeletedRef, { ...request, now: request.now + 1 }),
      ).resolves.toEqual({ kind: 'accepted' });

      const event = await t.run((ctx) =>
        ctx.db
          .query('clerkUserDeletionWebhookEvents')
          .withIndex('byEventId', (q) => q.eq('eventId', request.eventId))
          .unique(),
      );
      expect(event).toMatchObject({
        disposition: 'accepted',
        attemptCount: 2,
        updatedAt: request.now + 1,
      });
      expect(event).not.toHaveProperty('failureCode');
    } finally {
      restoreEnv('CLERK_JWT_ISSUER_DOMAIN', previousIssuer);
      jest.useRealTimers();
    }
  });

  test('accepts a signed deletion event after the user canceled the prepared job', async () => {
    jest.useFakeTimers();
    try {
      const t = convexTest(schema, modules);
      const now = 1_777_000_250_000;
      await t.run(async (ctx) => {
        await ctx.db.insert('campusAccountDeletionJobs', {
          clerkUserId: 'user_canceledthendeleted',
          tokenIdentifier: 'https://clerk.test|user_canceledthendeleted',
          email: 'student@mails.tsinghua.edu.cn',
          nicknameSnapshot: 'Student',
          status: 'canceled',
          phase: 'worlds',
          playerIds: [],
          playerRefs: [],
          retryCount: 0,
          requestedAt: now - 2,
          canceledAt: now - 1,
          updatedAt: now - 1,
        });
      });

      await expect(
        t.mutation(acceptClerkUserDeletedRef, {
          eventId: 'msg_canceled_then_deleted',
          clerkUserId: 'user_canceledthendeleted',
          clerkUserHash: 'a'.repeat(64),
          now,
        }),
      ).resolves.toEqual({ kind: 'accepted' });
      const job = await t.run((ctx) =>
        ctx.db
          .query('campusAccountDeletionJobs')
          .withIndex('byClerkUserId', (q) => q.eq('clerkUserId', 'user_canceledthendeleted'))
          .unique(),
      );
      expect(job).toMatchObject({ status: 'processing', clerkDeletedAt: now });
    } finally {
      jest.useRealTimers();
    }
  });

  test('cooldown blocks a NEW same-recipient template event at 59s and allows it at 60s', async () => {
    const t = convexTest(schema, modules);
    const base = 1_777_000_000_000;
    const recipientHash = 'a1'.padStart(64, '0');
    await expect(
      t.mutation(
        reserveRef,
        reservation(300, { recipientHash, sourceHash: 'b1'.padStart(64, '0'), now: base }),
      ),
    ).resolves.toEqual({ kind: 'ready', retry: false });
    await expect(
      t.mutation(
        reserveRef,
        reservation(301, {
          recipientHash,
          sourceHash: 'b2'.padStart(64, '0'),
          now: base + 59_000,
        }),
      ),
    ).resolves.toEqual({ kind: 'rate_limited', scope: 'recipient_template_cooldown' });
    await expect(
      t.mutation(
        reserveRef,
        reservation(302, {
          recipientHash,
          sourceHash: 'b3'.padStart(64, '0'),
          now: base + 60_000,
        }),
      ),
    ).resolves.toEqual({ kind: 'ready', retry: false });

    const state = await t.run(async (ctx) => ({
      quota: await ctx.db.query('emailGlobalDailyQuotas').unique(),
      recipient: await ctx.db.query('emailRecipientDailyQuotas').unique(),
      deliveries: await ctx.db.query('clerkEmailDeliveries').collect(),
    }));
    // The blocked event consumed no budget and created no delivery row.
    expect(state.quota).toMatchObject({ count: 2 });
    expect(state.quota?.nonThuCount).toBeUndefined();
    expect(state.recipient).toMatchObject({ count: 2, lastVerificationAt: base + 60_000 });
    expect(state.deliveries.map((row) => row.eventId).sort()).toEqual([
      'msg_event_300',
      'msg_event_302',
    ]);
  });

  test('a same-event retry keeps retry semantics and is neither blocked nor double counted', async () => {
    const t = convexTest(schema, modules);
    const base = 1_777_000_000_000;
    const args = reservation(310, { now: base });
    await expect(t.mutation(reserveRef, args)).resolves.toEqual({ kind: 'ready', retry: false });
    // aliyun mode leaves the delivery 'sending'; a legitimate retry of the same
    // signed event stays in_progress instead of hitting the cooldown.
    await expect(t.mutation(reserveRef, { ...args, now: base + 1_000 })).resolves.toEqual({
      kind: 'in_progress',
    });
    const state = await t.run(async (ctx) => ({
      quota: await ctx.db.query('emailGlobalDailyQuotas').unique(),
      recipient: await ctx.db.query('emailRecipientDailyQuotas').unique(),
      deliveries: await ctx.db.query('clerkEmailDeliveries').collect(),
    }));
    expect(state.quota).toMatchObject({ count: 1 });
    expect(state.recipient).toMatchObject({ count: 1, lastVerificationAt: base });
    expect(state.deliveries).toHaveLength(1);
  });

  test('the cooldown is tracked per template so the other template stays available', async () => {
    const t = convexTest(schema, modules);
    const base = 1_777_000_000_000;
    const recipientHash = 'a2'.padStart(64, '0');
    await expect(
      t.mutation(
        reserveRef,
        reservation(320, { recipientHash, sourceHash: 'b4'.padStart(64, '0'), now: base }),
      ),
    ).resolves.toEqual({ kind: 'ready', retry: false });
    await expect(
      t.mutation(
        reserveRef,
        reservation(321, {
          recipientHash,
          sourceHash: 'b5'.padStart(64, '0'),
          templateId: 'reset_password_code',
          now: base + 1_000,
        }),
      ),
    ).resolves.toEqual({ kind: 'ready', retry: false });
    await expect(
      t.mutation(
        reserveRef,
        reservation(322, {
          recipientHash,
          sourceHash: 'b6'.padStart(64, '0'),
          templateId: 'reset_password_code',
          now: base + 2_000,
        }),
      ),
    ).resolves.toEqual({ kind: 'rate_limited', scope: 'recipient_template_cooldown' });
  });

  test('UTC midnight does not bypass the cooldown and reuses the prior-day record', async () => {
    const t = convexTest(schema, modules);
    const recipientHash = 'a3'.padStart(64, '0');
    const beforeMidnight = Date.parse('2026-08-27T23:59:30.000Z');
    await expect(
      t.mutation(
        reserveRef,
        reservation(330, {
          recipientHash,
          sourceHash: 'b7'.padStart(64, '0'),
          dateKey: '2026-08-27',
          now: beforeMidnight,
        }),
      ),
    ).resolves.toEqual({ kind: 'ready', retry: false });

    // 40s later, already on the next UTC date.
    await expect(
      t.mutation(
        reserveRef,
        reservation(331, {
          recipientHash,
          sourceHash: 'b8'.padStart(64, '0'),
          dateKey: '2026-08-28',
          now: Date.parse('2026-08-28T00:00:10.000Z'),
        }),
      ),
    ).resolves.toEqual({ kind: 'rate_limited', scope: 'recipient_template_cooldown' });
    const rejected = await t.run((ctx) => ctx.db.query('emailGlobalDailyQuotas').collect());
    expect(rejected).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ dateKey: '2026-08-27', count: 1 }),
        expect.objectContaining({ dateKey: '2026-08-28', count: 0 }),
      ]),
    );

    // 61s after the first event the new date can reserve normally.
    await expect(
      t.mutation(
        reserveRef,
        reservation(332, {
          recipientHash,
          sourceHash: 'b9'.padStart(64, '0'),
          dateKey: '2026-08-28',
          now: Date.parse('2026-08-28T00:00:31.000Z'),
        }),
      ),
    ).resolves.toEqual({ kind: 'ready', retry: false });
    const quotas = await t.run((ctx) => ctx.db.query('emailGlobalDailyQuotas').collect());
    expect(quotas).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ dateKey: '2026-08-27', count: 1 }),
        expect.objectContaining({ dateKey: '2026-08-28', count: 1 }),
      ]),
    );
  });

  test('the non-THU auth budget caps at 50/day across templates without touching THU budget', async () => {
    const t = convexTest(schema, modules);
    const results = await Promise.all(
      Array.from({ length: 60 }, (_, index) =>
        t.mutation(
          reserveRef,
          reservation(index + 400, {
            recipientHash: (index + 400).toString(16).padStart(64, '0'),
            sourceHash: (index + 500).toString(16).padStart(64, '0'),
            templateId: index % 2 === 0 ? 'verification_code' : 'reset_password_code',
            nonThuRecipient: true,
          }),
        ),
      ),
    );
    expect(results.filter((result) => result.kind === 'ready')).toHaveLength(50);
    expect(
      results.filter(
        (result) => result.kind === 'rate_limited' && result.scope === 'waitlist_cap',
      ),
    ).toHaveLength(10);
    const quota = await t.run((ctx) => ctx.db.query('emailGlobalDailyQuotas').unique());
    expect(quota).toMatchObject({ count: 50, nonThuCount: 50 });

    // A THU recipient stays unaffected by the candidate cap and adds no nonThuCount.
    await expect(
      t.mutation(
        reserveRef,
        reservation(470, {
          recipientHash: 'e1'.padStart(64, '0'),
          sourceHash: 'f1'.padStart(64, '0'),
          nonThuRecipient: false,
        }),
      ),
    ).resolves.toEqual({ kind: 'ready', retry: false });
    const after = await t.run((ctx) => ctx.db.query('emailGlobalDailyQuotas').unique());
    expect(after).toMatchObject({ count: 51, nonThuCount: 50 });
  });

  test('the waitlist budget never exceeds the configured global daily limit', async () => {
    const t = convexTest(schema, modules);
    for (let index = 0; index < 4; index += 1) {
      await expect(
        t.mutation(
          reserveRef,
          reservation(index + 480, {
            recipientHash: (index + 480).toString(16).padStart(64, '0'),
            sourceHash: (index + 490).toString(16).padStart(64, '0'),
            templateId: index % 2 === 0 ? 'verification_code' : 'reset_password_code',
            dailyLimit: 4,
            recipientDailyLimit: 4,
            nonThuRecipient: true,
          }),
        ),
      ).resolves.toEqual({ kind: 'ready', retry: false });
    }
    await expect(
      t.mutation(
        reserveRef,
        reservation(484, {
          recipientHash: (484).toString(16).padStart(64, '0'),
          sourceHash: (494).toString(16).padStart(64, '0'),
          dailyLimit: 4,
          recipientDailyLimit: 4,
          nonThuRecipient: true,
        }),
      ),
    ).resolves.toEqual({ kind: 'rate_limited', scope: 'global_daily_limit' });
    const quota = await t.run((ctx) => ctx.db.query('emailGlobalDailyQuotas').unique());
    expect(quota).toMatchObject({ count: 4, nonThuCount: 4 });
  });

  test('cleans expired email records in batches while preserving current-day quotas', async () => {
    const now = Date.parse('2026-08-27T12:00:00.000Z');
    jest.useFakeTimers().setSystemTime(now);
    try {
      const t = convexTest(schema, modules);
      await t.run(async (ctx) => {
        for (let index = 0; index < 101; index += 1) {
          await ctx.db.insert('clerkEmailDeliveries', {
            eventId: `msg_expired_${index}`,
            messageId: `ema_expired_${index}`,
            templateId: 'verification_code',
            recipientHash: index.toString(16).padStart(64, '0'),
            dateKey: '2026-07-27',
            status: 'shadowed',
            createdAt: now - 31 * 24 * 60 * 60 * 1000,
            updatedAt: now - 31 * 24 * 60 * 60 * 1000,
            lastAttemptAt: now - 31 * 24 * 60 * 60 * 1000,
          });
        }
        await ctx.db.insert('clerkEmailDeliveries', {
          eventId: 'msg_current',
          messageId: 'ema_current',
          templateId: 'verification_code',
          recipientHash: 'f'.repeat(64),
          dateKey: '2026-08-27',
          status: 'sent',
          providerEnvId: 'env_current',
          createdAt: now,
          updatedAt: now,
          lastAttemptAt: now,
        });
        await ctx.db.insert('emailGlobalDailyQuotas', {
          dateKey: '2026-07-27',
          count: 10,
          createdAt: now - 31 * 24 * 60 * 60 * 1000,
          updatedAt: now - 31 * 24 * 60 * 60 * 1000,
        });
        await ctx.db.insert('emailGlobalDailyQuotas', {
          dateKey: '2026-08-27',
          count: 1,
          createdAt: now,
          updatedAt: now,
        });
        await ctx.db.insert('emailRecipientDailyQuotas', {
          recipientHash: 'a'.repeat(64),
          dateKey: '2026-07-27',
          count: 5,
          createdAt: now - 31 * 24 * 60 * 60 * 1000,
          updatedAt: now - 31 * 24 * 60 * 60 * 1000,
        });
        await ctx.db.insert('emailRecipientDailyQuotas', {
          recipientHash: 'b'.repeat(64),
          dateKey: '2026-08-27',
          count: 1,
          createdAt: now,
          updatedAt: now,
        });
        await ctx.db.insert('emailSourceDailyQuotas', {
          sourceHash: '1'.repeat(64),
          templateId: 'verification_code',
          dateKey: '2026-07-27',
          count: 5,
          createdAt: now - 31 * 24 * 60 * 60 * 1000,
          updatedAt: now - 31 * 24 * 60 * 60 * 1000,
        });
        await ctx.db.insert('emailSourceDailyQuotas', {
          sourceHash: '2'.repeat(64),
          templateId: 'reset_password_code',
          dateKey: '2026-08-27',
          count: 1,
          createdAt: now,
          updatedAt: now,
        });
        await ctx.db.insert('emailRecipientSourceDailyQuotas', {
          recipientHash: '3'.repeat(64),
          sourceHash: '4'.repeat(64),
          templateId: 'verification_code',
          dateKey: '2026-07-27',
          count: 1,
          createdAt: now - 31 * 24 * 60 * 60 * 1000,
          updatedAt: now - 31 * 24 * 60 * 60 * 1000,
        });
        await ctx.db.insert('emailRecipientSourceDailyQuotas', {
          recipientHash: '5'.repeat(64),
          sourceHash: '6'.repeat(64),
          templateId: 'reset_password_code',
          dateKey: '2026-08-27',
          count: 1,
          createdAt: now,
          updatedAt: now,
        });
        await ctx.db.insert('clerkUserDeletionWebhookEvents', {
          eventId: 'msg_expired_deletion',
          clerkUserHash: 'c'.repeat(64),
          disposition: 'ignored',
          createdAt: now - 31 * 24 * 60 * 60 * 1000,
        });
        await ctx.db.insert('clerkUserDeletionWebhookEvents', {
          eventId: 'msg_current_deletion',
          clerkUserHash: 'd'.repeat(64),
          disposition: 'accepted',
          createdAt: now,
        });
        await ctx.db.insert('clerkUserDeletionWebhookEvents', {
          eventId: 'msg_pending_deletion',
          clerkUserHash: 'e'.repeat(64),
          disposition: 'pending_reconciliation',
          attemptCount: 1,
          failureCode: 'clerk_issuer_unavailable',
          createdAt: now - 31 * 24 * 60 * 60 * 1000,
          updatedAt: now - 31 * 24 * 60 * 60 * 1000,
        });
      });

      await t.mutation(cleanupExpiredEmailRecordsRef, {});
      await t.mutation(cleanupExpiredEmailRecordsRef, {});

      const records = await t.run(async (ctx) => ({
        deliveries: await ctx.db.query('clerkEmailDeliveries').collect(),
        globalQuotas: await ctx.db.query('emailGlobalDailyQuotas').collect(),
        recipientQuotas: await ctx.db.query('emailRecipientDailyQuotas').collect(),
        sourceQuotas: await ctx.db.query('emailSourceDailyQuotas').collect(),
        recipientSourceQuotas: await ctx.db.query('emailRecipientSourceDailyQuotas').collect(),
        deletionEvents: await ctx.db.query('clerkUserDeletionWebhookEvents').collect(),
      }));
      expect(records.deliveries).toHaveLength(1);
      expect(records.deliveries[0].eventId).toBe('msg_current');
      expect(records.globalQuotas).toEqual([
        expect.objectContaining({ dateKey: '2026-08-27', count: 1 }),
      ]);
      expect(records.recipientQuotas).toEqual([
        expect.objectContaining({ dateKey: '2026-08-27', count: 1 }),
      ]);
      expect(records.sourceQuotas).toEqual([
        expect.objectContaining({ dateKey: '2026-08-27', count: 1 }),
      ]);
      expect(records.recipientSourceQuotas).toEqual([
        expect.objectContaining({ dateKey: '2026-08-27', count: 1 }),
      ]);
      expect(records.deletionEvents).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ eventId: 'msg_current_deletion', disposition: 'accepted' }),
          expect.objectContaining({
            eventId: 'msg_pending_deletion',
            disposition: 'pending_reconciliation',
          }),
        ]),
      );
      expect(records.deletionEvents).toHaveLength(2);
    } finally {
      jest.useRealTimers();
    }
  });
});

function restoreEnv(name: string, value: string | undefined) {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}
