import { makeFunctionReference } from 'convex/server';
import { convexTest } from 'convex-test';
import schema from './schema';
import {
  emailFingerprintGeneration,
  readPreviousInternalSecret,
  recipientFingerprint,
} from './emailFingerprint';
import { reserveInviteEmailQuota } from './campus/inviteEmail';

const current = 'current-internal-secret-test-fixture-0001';
const previous = 'previous-internal-secret-test-fixture-002';
const newRecipient = 'a'.repeat(64),
  oldRecipient = 'b'.repeat(64);
const newSource = 'c'.repeat(64),
  oldSource = 'd'.repeat(64);
const vars = [
  'TTOWN_EMAIL_FINGERPRINT_SECRET',
  'TTOWN_EMAIL_FINGERPRINT_SECRET_PREVIOUS',
  'TTOWN_EMAIL_MODE',
  'TTOWN_EMAIL_DAILY_LIMIT',
  'TTOWN_EMAIL_RECIPIENT_DAILY_LIMIT',
  'ALIYUN_DM_ACCESS_KEY_ID',
  'ALIYUN_DM_ACCESS_KEY_SECRET',
  'ALIYUN_DM_ACCOUNT_NAME',
  'ALIYUN_DM_ENDPOINT',
  'CLERK_JWT_ISSUER_DOMAIN',
];
let saved: (string | undefined)[];
beforeEach(() => {
  saved = vars.map((name) => process.env[name]);
  Object.assign(process.env, {
    TTOWN_EMAIL_FINGERPRINT_SECRET: current,
    TTOWN_EMAIL_FINGERPRINT_SECRET_PREVIOUS: previous,
    TTOWN_EMAIL_MODE: 'aliyun',
    TTOWN_EMAIL_DAILY_LIMIT: '200',
    TTOWN_EMAIL_RECIPIENT_DAILY_LIMIT: '5',
    ALIYUN_DM_ACCESS_KEY_ID: 'fixture',
    ALIYUN_DM_ACCESS_KEY_SECRET: 'fixture',
    ALIYUN_DM_ACCOUNT_NAME: 'fixture@example.invalid',
    ALIYUN_DM_ENDPOINT: 'dm.aliyuncs.com',
  });
});
afterEach(() =>
  vars.forEach((name, i) => {
    if (saved[i] === undefined) delete process.env[name];
    else process.env[name] = saved[i];
  }),
);
const modules = {
  './_generated/server.js': () => import('./_generated/server.js'),
  './emailDelivery.ts': () => import('./emailDelivery'),
};
const reserve = makeFunctionReference<'mutation'>('emailDelivery:reserve');
const deleted = makeFunctionReference<'mutation'>('emailDelivery:acceptClerkUserDeleted');
const now = Date.parse('2026-10-11T12:00:00Z'),
  dateKey = new Date(now).toISOString().slice(0, 10);
async function args(n = 1) {
  return {
    eventId: `msg_rotation_${n}`,
    messageId: `ema_rotation_${n}`,
    templateId: 'verification_code',
    recipientHash: newRecipient,
    sourceHash: newSource,
    previousRecipientHash: oldRecipient,
    previousSourceHash: oldSource,
    fingerprintGeneration: await emailFingerprintGeneration(),
    dateKey,
    mode: 'aliyun',
    dailyLimit: 200,
    recipientDailyLimit: 5,
    now,
  };
}

test('old and current recipient counts share the five-email cap across templates', async () => {
  const t = convexTest(schema, modules);
  const oldId = await t.run((ctx) =>
    ctx.db.insert('emailRecipientDailyQuotas', {
      recipientHash: oldRecipient,
      dateKey,
      count: 4,
      verificationCount: 3,
      resetCount: 1,
      createdAt: now,
      updatedAt: now,
    }),
  );
  const oldHistory = await t.run((ctx) => ctx.db.get(oldId));
  expect(await t.mutation(reserve, await args())).toMatchObject({ kind: 'ready' });
  expect(
    await t.mutation(reserve, {
      ...(await args(2)),
      templateId: 'reset_password_code',
      sourceHash: 'e'.repeat(64),
      previousSourceHash: 'f'.repeat(64),
    }),
  ).toMatchObject({ kind: 'rate_limited', scope: 'recipient_daily_limit' });
  const rows = await t.run((ctx) => ctx.db.query('emailRecipientDailyQuotas').collect());
  expect(rows).toHaveLength(2);
  expect(rows.find((r) => r.recipientHash === oldRecipient)).toEqual(oldHistory);
  expect(rows.find((r) => r.recipientHash === newRecipient)).toMatchObject({
    count: 1,
    verificationCount: 1,
    resetCount: 0,
    lastVerificationAt: now,
  });
  const deliveries = await t.run((ctx) => ctx.db.query('clerkEmailDeliveries').collect());
  expect(deliveries).toHaveLength(1);
  expect(deliveries[0]).toMatchObject({ recipientHash: newRecipient });
});

test('concurrent requests from one source cannot reset its cap by crossing generations', async () => {
  const t = convexTest(schema, modules);
  const oldId = await t.run((ctx) =>
    ctx.db.insert('emailSourceDailyQuotas', {
      sourceHash: oldSource,
      templateId: 'verification_code',
      dateKey,
      count: 99,
      createdAt: now,
      updatedAt: now,
    }),
  );
  const oldHistory = await t.run((ctx) => ctx.db.get(oldId));
  const base = await args();
  const results = await Promise.all(
    Array.from({ length: 5 }, (_, i) =>
      t.mutation(reserve, {
        ...base,
        eventId: `msg_source_${i}`,
        messageId: `ema_source_${i}`,
        recipientHash: (i + 1).toString().repeat(64),
        previousRecipientHash: (i + 6).toString(16).repeat(64),
      }),
    ),
  );
  expect(results.filter((r) => r.kind === 'ready')).toHaveLength(1);
  expect(results.filter((r) => r.scope === 'source_template_daily_limit')).toHaveLength(4);
  const history = await t.run(async (ctx) => ({
    sources: await ctx.db.query('emailSourceDailyQuotas').collect(),
    global: await ctx.db.query('emailGlobalDailyQuotas').unique(),
    recipients: await ctx.db.query('emailRecipientDailyQuotas').collect(),
    deliveries: await ctx.db.query('clerkEmailDeliveries').collect(),
  }));
  expect(history.sources).toHaveLength(2);
  expect(history.sources.find((r) => r.sourceHash === oldSource)).toEqual(oldHistory);
  expect(history.sources.find((r) => r.sourceHash === newSource)).toMatchObject({ count: 1 });
  expect(history.global).toMatchObject({ count: 1, verificationCount: 1, resetCount: 0 });
  const admittedRecipient = (results.findIndex((r) => r.kind === 'ready') + 1)
    .toString()
    .repeat(64);
  expect(history.recipients).toHaveLength(1);
  expect(history.recipients[0]).toMatchObject({ recipientHash: admittedRecipient, count: 1 });
  expect(history.deliveries).toHaveLength(1);
  expect(history.deliveries[0]).toMatchObject({ recipientHash: admittedRecipient });
});

test('retired paired history stays intact without blocking admission; global cap still applies', async () => {
  const t = convexTest(schema, modules);
  await t.run((ctx) =>
    ctx.db.insert('emailGlobalDailyQuotas', {
      dateKey,
      count: 199,
      verificationCount: 99,
      resetCount: 100,
      createdAt: now,
      updatedAt: now,
    }),
  );
  const oldId = await t.run((ctx) =>
    ctx.db.insert('emailRecipientSourceDailyQuotas', {
      recipientHash: oldRecipient,
      sourceHash: oldSource,
      templateId: 'verification_code',
      dateKey,
      count: 1,
      createdAt: now,
      updatedAt: now,
    }),
  );
  const oldHistory = await t.run((ctx) => ctx.db.get(oldId));
  expect(await t.mutation(reserve, await args())).toMatchObject({ kind: 'ready' });
  expect(
    await t.mutation(reserve, {
      ...(await args(2)),
      recipientHash: 'e'.repeat(64),
      previousRecipientHash: 'f'.repeat(64),
    }),
  ).toMatchObject({ kind: 'rate_limited', scope: 'global_daily_limit' });
  const history = await t.run(async (ctx) => ({
    pairs: await ctx.db.query('emailRecipientSourceDailyQuotas').collect(),
    recipients: await ctx.db.query('emailRecipientDailyQuotas').collect(),
    sources: await ctx.db.query('emailSourceDailyQuotas').collect(),
    global: await ctx.db.query('emailGlobalDailyQuotas').unique(),
    deliveries: await ctx.db.query('clerkEmailDeliveries').collect(),
  }));
  expect(history.pairs).toHaveLength(2);
  expect(history.pairs.find((r) => r.recipientHash === oldRecipient)).toEqual(oldHistory);
  expect(history.pairs.find((r) => r.recipientHash === newRecipient)).toMatchObject({
    sourceHash: newSource,
    templateId: 'verification_code',
    count: 1,
  });
  expect(history.recipients).toHaveLength(1);
  expect(history.recipients[0]).toMatchObject({ recipientHash: newRecipient, count: 1 });
  expect(history.sources).toHaveLength(1);
  expect(history.sources[0]).toMatchObject({ sourceHash: newSource, count: 1 });
  expect(history.global).toMatchObject({ count: 200, verificationCount: 100, resetCount: 100 });
  expect(history.deliveries).toHaveLength(1);
  expect(history.deliveries[0]).toMatchObject({ recipientHash: newRecipient });
});

test('terminal old delivery stays duplicate and a different message remains a conflict', async () => {
  const t = convexTest(schema, modules);
  const input = await args();
  await t.run((ctx) =>
    ctx.db.insert('clerkEmailDeliveries', {
      eventId: input.eventId,
      messageId: input.messageId,
      templateId: input.templateId,
      recipientHash: oldRecipient,
      dateKey,
      status: 'sent',
      createdAt: now,
      updatedAt: now,
      lastAttemptAt: now,
    }),
  );
  expect(await t.mutation(reserve, input)).toEqual({ kind: 'duplicate', status: 'sent' });
  expect(await t.mutation(reserve, { ...input, messageId: 'ema_different' })).toEqual({
    kind: 'conflict',
  });
  expect(await t.mutation(reserve, { ...input, previousRecipientHash: 'f'.repeat(64) })).toEqual({
    kind: 'conflict',
  });
});

test('invitation and authentication mail still share the recipient aggregate cap', async () => {
  const t = convexTest(schema, modules);
  const email = 'rotation@mails.tsinghua.edu.cn';
  const oldHash = await recipientFingerprint(email, previous),
    newHash = await recipientFingerprint(email, current);
  await t.run((ctx) =>
    ctx.db.insert('emailRecipientDailyQuotas', {
      recipientHash: oldHash,
      dateKey,
      count: 4,
      verificationCount: 0,
      resetCount: 0,
      createdAt: now,
      updatedAt: now,
    }),
  );
  expect(await t.run((ctx) => reserveInviteEmailQuota(ctx, email, now))).toBe(true);
  expect(await t.run((ctx) => reserveInviteEmailQuota(ctx, email, now))).toBe(false);
  expect(
    await t.mutation(reserve, {
      ...(await args()),
      recipientHash: newHash,
      previousRecipientHash: oldHash,
    }),
  ).toMatchObject({ kind: 'rate_limited', scope: 'recipient_daily_limit' });
});

test('accepted old deletion deduplicates both same and different event IDs', async () => {
  const t = convexTest(schema, modules);
  await t.run((ctx) =>
    ctx.db.insert('clerkUserDeletionWebhookEvents', {
      eventId: 'msg_deleted',
      clerkUserHash: oldRecipient,
      disposition: 'accepted',
      createdAt: now,
    }),
  );
  const input = {
    clerkUserId: 'user_rotation',
    clerkUserHash: newRecipient,
    previousClerkUserHash: oldRecipient,
    fingerprintGeneration: await emailFingerprintGeneration(),
    now,
  };
  expect(await t.mutation(deleted, { ...input, eventId: 'msg_deleted' })).toEqual({
    kind: 'duplicate',
  });
  expect(await t.mutation(deleted, { ...input, eventId: 'msg_deleted_other' })).toEqual({
    kind: 'duplicate',
  });
  expect(
    await t.mutation(deleted, {
      ...input,
      eventId: 'msg_deleted',
      previousClerkUserHash: newSource,
    }),
  ).toEqual({ kind: 'conflict' });
});

test('pending old deletion remains retryable and does not create another event row', async () => {
  delete process.env.CLERK_JWT_ISSUER_DOMAIN;
  const t = convexTest(schema, modules);
  await t.run((ctx) =>
    ctx.db.insert('clerkUserDeletionWebhookEvents', {
      eventId: 'msg_pending',
      clerkUserHash: oldRecipient,
      disposition: 'pending_reconciliation',
      createdAt: now,
    }),
  );
  expect(
    await t.mutation(deleted, {
      eventId: 'msg_pending_retry',
      clerkUserId: 'user_rotation',
      clerkUserHash: newRecipient,
      previousClerkUserHash: oldRecipient,
      fingerprintGeneration: await emailFingerprintGeneration(),
      now,
    }),
  ).toEqual({ kind: 'pending_reconciliation' });
  expect(
    await t.run((ctx) => ctx.db.query('clerkUserDeletionWebhookEvents').collect()),
  ).toHaveLength(1);
});

test('stale in-flight requests and pre-deploy requests must retry after cutover', async () => {
  const t = convexTest(schema, modules);
  const input = await args();
  await expect(
    t.mutation(reserve, {
      ...input,
      fingerprintGeneration: await emailFingerprintGeneration(previous),
    }),
  ).rejects.toThrow('configuration changed');
  const { fingerprintGeneration: unused, ...legacy } = input;
  await expect(t.mutation(reserve, legacy)).rejects.toThrow('configuration changed');
  expect(await t.run((ctx) => ctx.db.query('clerkEmailDeliveries').collect())).toHaveLength(0);
});

test.each(['', 'short', ` ${previous}`, current])(
  'invalid previous configuration fails closed',
  (value) => {
    expect(() =>
      readPreviousInternalSecret('TTOWN_EMAIL_FINGERPRINT_SECRET', current, {
        TTOWN_EMAIL_FINGERPRINT_SECRET_PREVIOUS: value,
      }),
    ).toThrow('Invalid previous');
  },
);

test('malformed or unpaired previous fingerprints cannot reach quota writes', async () => {
  const t = convexTest(schema, modules);
  await expect(
    t.mutation(reserve, { ...(await args()), previousRecipientHash: 'not-a-hash' }),
  ).rejects.toThrow();
  const { previousSourceHash: unused, ...unpaired } = await args();
  await expect(t.mutation(reserve, unpaired)).rejects.toThrow('Incomplete previous');
});
