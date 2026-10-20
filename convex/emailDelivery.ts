import { assertEmailFingerprintGeneration } from './emailFingerprint';
import { v } from 'convex/values';
import { makeFunctionReference } from 'convex/server';
import type { Id } from './_generated/dataModel';
import { internalMutation, internalQuery, type MutationCtx } from './_generated/server';
import {
  ACCOUNT_DELETION_MAX_AUTO_RETRIES,
  normalizeClerkUserId,
  tokenIdentifierForClerkUserId,
} from './campus/accountDeletion';
import { classifyRegistrationEmail, classifyRegistryEmail } from './schoolRegistry/access';
import {
  CLERK_EMAIL_TEMPLATE_IDS,
  EMAIL_GLOBAL_DAILY_HARD_LIMIT,
  EMAIL_NON_THU_DAILY_HARD_LIMIT,
  EMAIL_RECIPIENT_DAILY_HARD_LIMIT,
  EMAIL_RECIPIENT_TEMPLATE_COOLDOWN_MS,
  EMAIL_SOURCE_TEMPLATE_DAILY_HARD_LIMIT,
  EMAIL_SOURCE_TEMPLATE_DAILY_DEFAULT_LIMIT,
  isSingleEmailAddress,
} from './clerkEmail';

const modeValidator = v.union(v.literal('shadow'), v.literal('aliyun'));
const EMAIL_RECORD_RETENTION_DAYS = 30;
const EMAIL_RECORD_RETENTION_MS = EMAIL_RECORD_RETENTION_DAYS * 24 * 60 * 60 * 1000;
const EMAIL_CLEANUP_BATCH_SIZE = 100;
const REJECTED_EVENT_FILTER_WORDS = 64;
const REJECTED_EVENT_FILTER_BITS = REJECTED_EVENT_FILTER_WORDS * 32;
const REJECTED_EVENT_SLOT_COUNT = 256;

const runAccountDeletionBatchRef = makeFunctionReference<
  'mutation',
  { jobId: Id<'campusAccountDeletionJobs'> },
  null
>('campusAccountDeletion:runAccountDeletionBatch');

const cleanupExpiredEmailRecordsRef = makeFunctionReference<
  'mutation',
  Record<string, never>,
  null
>('emailDelivery:cleanupExpiredEmailRecords');

// Decides whether an auth email (verification_code/reset_password_code) may be
// delivered to a recipient. Internal-only: callers must never pass a
// client-trusted classification. Approved school recipients are allowed. Any
// other valid single address is allowed only while the waitlist is open, for
// the exact canary address, or for an address with an existing campusRequests
// row. Exact administrator invitations are also eligible. Existing registrations
// retain auth-email delivery after revocation so they can log in and delete;
// this never grants game access. Absent flags default to false (fail closed).
export const isAuthEmailRecipientAllowed = internalQuery({
  args: { email: v.string() },
  handler: async (ctx, args) => {
    const email = args.email.trim().toLowerCase();
    if (!isSingleEmailAddress(email)) return false;
    if ((await classifyRegistrationEmail(ctx.db, email)).status === 'supported') return true;
    // Suspension or revocation must not prevent login or account deletion.
    // Delivery alone never grants game access; admission is checked separately.
    const admitted = await ctx.db
      .query('accountAdmissions')
      .withIndex('byEmail', (q) => q.eq('verifiedEmail', email))
      .first();
    if (admitted) return true;
    const registered = await ctx.db.query('townRegistrations')
      .withIndex('byEmail', q => q.eq('verifiedEmail', email)).first();
    if (registered) return true;

    const settings = await ctx.db
      .query('campusBetaSettings')
      .withIndex('byKey', (q) => q.eq('key', 'global'))
      .unique();
    if (settings?.waitlistOpen === true) {
      return true;
    }

    const canary = process.env.TTOWN_WAITLIST_CANARY_EMAIL;
    if (canary !== undefined && canary.trim().toLowerCase() === email) return true;

    const request = await ctx.db
      .query('campusRequests')
      .withIndex('byVerifiedEmail', (q) => q.eq('verifiedEmail', email))
      .first();
    return request !== null;
  },
});

export const reserve = internalMutation({
  args: {
    eventId: v.string(),
    messageId: v.string(),
    templateId: v.string(),
    recipientHash: v.string(),
    sourceHash: v.string(),
    previousRecipientHash: v.optional(v.string()),
    previousSourceHash: v.optional(v.string()),
    fingerprintGeneration: v.optional(v.string()),
    dateKey: v.string(),
    mode: modeValidator,
    dailyLimit: v.number(),
    recipientDailyLimit: v.number(),
    sourceTemplateDailyLimit: v.optional(v.number()),
    // Derived from the parsed recipient inside the signed webhook, never from
    // a public client. Optional so pre-existing internal callers keep working.
    nonThuRecipient: v.optional(v.boolean()),
    now: v.number(),
  },
  handler: async (ctx, args) => {
    await assertEmailFingerprintGeneration(args.fingerprintGeneration);
    assertSafeReservationArgs(args);
    const existing = await ctx.db
      .query('clerkEmailDeliveries')
      .withIndex('byEventId', (q) => q.eq('eventId', args.eventId))
      .unique();

    if (existing) {
      if (!sameDelivery(existing, args)) return { kind: 'conflict' as const };
      if (
        existing.status === 'sent' ||
        existing.status === 'shadowed' ||
        existing.status === 'failed' ||
        existing.status === 'indeterminate' ||
        existing.status === 'rate_limited'
      ) {
        return { kind: 'duplicate' as const, status: existing.status };
      }
      if (existing.status === 'sending') return { kind: 'in_progress' as const };
      return { kind: 'conflict' as const };
    }

    const quotaForDate = await ctx.db
      .query('emailGlobalDailyQuotas')
      .withIndex('byDate', (q) => q.eq('dateKey', args.dateKey))
      .unique();
    if (
      hasRejectedEvent(quotaForDate?.rejectedEventFilter, args.eventId) ||
      hasRejectedEventSlot(quotaForDate?.rejectedEventSlots, args.eventId)
    ) {
      return { kind: 'duplicate' as const, status: 'rate_limited' as const };
    }

    const quota = await reserveDailyQuota(ctx.db, args);
    if (quota !== 'ready') {
      await recordRejectedEvent(ctx.db, args);
      return { kind: 'rate_limited' as const, scope: quota };
    }

    const status = args.mode === 'shadow' ? 'shadowed' : 'sending';
    await ctx.db.insert('clerkEmailDeliveries', {
      eventId: args.eventId,
      messageId: args.messageId,
      templateId: args.templateId,
      recipientHash: args.recipientHash,
      dateKey: args.dateKey,
      status,
      createdAt: args.now,
      updatedAt: args.now,
      lastAttemptAt: args.now,
    });
    return status === 'shadowed'
      ? { kind: 'shadowed' as const, retry: false }
      : { kind: 'ready' as const, retry: false };
  },
});

export const markSent = internalMutation({
  args: {
    eventId: v.string(),
    providerEnvId: v.string(),
    now: v.number(),
  },
  handler: async (ctx, args) => {
    assertSafeId('eventId', args.eventId, 256);
    assertSafeId('providerEnvId', args.providerEnvId, 256);
    const delivery = await ctx.db
      .query('clerkEmailDeliveries')
      .withIndex('byEventId', (q) => q.eq('eventId', args.eventId))
      .unique();
    if (!delivery || delivery.status !== 'sending') return { updated: false };
    await ctx.db.patch(delivery._id, {
      status: 'sent',
      providerEnvId: args.providerEnvId,
      errorCode: undefined,
      updatedAt: args.now,
    });
    return { updated: true };
  },
});

export const markIndeterminate = internalMutation({
  args: {
    eventId: v.string(),
    errorCode: v.string(),
    now: v.number(),
  },
  handler: async (ctx, args) => {
    assertSafeId('eventId', args.eventId, 256);
    assertSafeCode(args.errorCode);
    const delivery = await ctx.db
      .query('clerkEmailDeliveries')
      .withIndex('byEventId', (q) => q.eq('eventId', args.eventId))
      .unique();
    if (!delivery || delivery.status !== 'sending') return { updated: false };
    await ctx.db.patch(delivery._id, {
      status: 'indeterminate',
      providerEnvId: undefined,
      errorCode: args.errorCode,
      updatedAt: args.now,
    });
    return { updated: true };
  },
});

export const acceptClerkUserDeleted = internalMutation({
  args: {
    eventId: v.string(),
    clerkUserId: v.string(),
    clerkUserHash: v.string(),
    previousClerkUserHash: v.optional(v.string()),
    fingerprintGeneration: v.optional(v.string()),
    now: v.number(),
  },
  handler: async (ctx, args) => {
    assertSafeId('eventId', args.eventId, 256);
    await assertEmailFingerprintGeneration(args.fingerprintGeneration);
    const clerkUserId = normalizeClerkUserId(args.clerkUserId);
    assertSafeHash('clerkUserHash', args.clerkUserHash);
    if (args.previousClerkUserHash !== undefined)
      assertSafeHash('previousClerkUserHash', args.previousClerkUserHash);
    assertSafeTimestamp(args.now);

    const eventWithSameId = await ctx.db
      .query('clerkUserDeletionWebhookEvents')
      .withIndex('byEventId', (q) => q.eq('eventId', args.eventId))
      .unique();
    if (
      eventWithSameId?.clerkUserHash !== undefined &&
      eventWithSameId.clerkUserHash !== args.clerkUserHash &&
      eventWithSameId.clerkUserHash !== args.previousClerkUserHash
    ) {
      return { kind: 'conflict' as const };
    }
    if (eventWithSameId?.disposition === 'accepted') {
      return { kind: 'duplicate' as const };
    }

    const priorEvents = await Promise.all(
      [
        ...new Set(
          [args.clerkUserHash, args.previousClerkUserHash].filter(
            (x): x is string => x !== undefined,
          ),
        ),
      ].map((hash) =>
        ctx.db
          .query('clerkUserDeletionWebhookEvents')
          .withIndex('byClerkUserHash', (q) => q.eq('clerkUserHash', hash))
          .first(),
      ),
    );
    const eventForUser =
      priorEvents.find((event) => event?.disposition === 'accepted') ??
      eventWithSameId ??
      priorEvents.find((event) => event !== null) ??
      null;
    if (eventForUser?.disposition === 'accepted') {
      return { kind: 'duplicate' as const };
    }

    let job = await ctx.db
      .query('campusAccountDeletionJobs')
      .withIndex('byClerkUserId', (q) => q.eq('clerkUserId', clerkUserId))
      .unique();

    if (!job) {
      let tokenIdentifier: string;
      try {
        tokenIdentifier = tokenIdentifierForClerkUserId(clerkUserId);
      } catch {
        await recordDeletionReconciliationState(ctx, eventForUser, args, {
          disposition: 'pending_reconciliation',
          failureCode: 'clerk_issuer_unavailable',
        });
        return { kind: 'pending_reconciliation' as const };
      }

      const [registration, admission, profile, application, request, invite] = await Promise.all([
        ctx.db.query('townRegistrations')
          .withIndex('byAccount', (q) => q.eq('tokenIdentifier', tokenIdentifier)).first(),
        ctx.db.query('accountAdmissions')
          .withIndex('byAccount', (q) => q.eq('tokenIdentifier', tokenIdentifier)).first(),
        ctx.db
          .query('studentProfiles')
          .withIndex('byTokenIdentifier', (q) => q.eq('tokenIdentifier', tokenIdentifier))
          .first(),
        ctx.db
          .query('campusBetaApplications')
          .withIndex('byApplicantTokenIdentifier', (q) =>
            q.eq('applicantTokenIdentifier', tokenIdentifier),
          )
          .order('desc')
          .first(),
        ctx.db
          .query('campusRequests')
          .withIndex('byTokenIdentifier', (q) => q.eq('tokenIdentifier', tokenIdentifier))
          .first(),
        ctx.db
          .query('campusBetaInvites')
          .withIndex('byTokenIdentifier', (q) => q.eq('tokenIdentifier', tokenIdentifier))
          .first(),
      ]);
      const email =
        registration?.verifiedEmail ??
        admission?.verifiedEmail ??
        profile?.verifiedEmail ??
        application?.email ??
        request?.verifiedEmail ??
        invite?.email ??
        '';
      const classification = await classifyRegistryEmail(ctx.db, email);
      const universityId =
        (typeof profile?.campusId === 'string' ? profile.campusId : profile?.universityId) ??
        application?.universityId ??
        invite?.universityId ??
        (classification.status === 'supported' ? classification.campusId : undefined);
      const jobId = await ctx.db.insert('campusAccountDeletionJobs', {
        clerkUserId,
        tokenIdentifier,
        email,
        ...(universityId ? { universityId } : {}),
        nicknameSnapshot: profile?.nickname ?? 'Former student',
        status: 'processing',
        phase: 'coreIdentity',
        playerIds: [],
        playerRefs: [],
        retryCount: 0,
        requestedAt: args.now,
        clerkDeletedAt: args.now,
        updatedAt: args.now,
      });
      job = await ctx.db.get(jobId);
    }

    if (!job) throw new Error('Account deletion reconciliation failed.');
    if (job.status === 'prepared' || job.status === 'canceled') {
      await ctx.db.patch(job._id, {
        status: 'processing',
        phase: 'coreIdentity',
        failureCode: undefined,
        clerkDeletedAt: job.clerkDeletedAt ?? args.now,
        updatedAt: args.now,
      });
      await ctx.scheduler.runAfter(0, runAccountDeletionBatchRef, { jobId: job._id });
    } else if (job.status === 'processing' && job.clerkDeletedAt) {
      await ctx.scheduler.runAfter(0, runAccountDeletionBatchRef, { jobId: job._id });
    } else if (
      job.status === 'failed' &&
      job.clerkDeletedAt &&
      job.retryCount < ACCOUNT_DELETION_MAX_AUTO_RETRIES
    ) {
      await ctx.db.patch(job._id, {
        status: 'processing',
        phase: 'coreIdentity',
        failureCode: undefined,
        retryCount: job.retryCount + 1,
        updatedAt: args.now,
      });
      await ctx.scheduler.runAfter(0, runAccountDeletionBatchRef, { jobId: job._id });
    } else if (
      job.status === 'failed' &&
      job.clerkDeletedAt &&
      job.retryCount >= ACCOUNT_DELETION_MAX_AUTO_RETRIES
    ) {
      await recordDeletionReconciliationState(ctx, eventForUser, args, {
        disposition: 'pending_reconciliation',
        failureCode: 'deletion_retry_exhausted',
      });
      return { kind: 'pending_reconciliation' as const };
    } else if (job.status !== 'failed' || !job.clerkDeletedAt) {
      await recordDeletionReconciliationState(ctx, eventForUser, args, {
        disposition: 'pending_reconciliation',
        failureCode: 'deletion_job_state_invalid',
      });
      return { kind: 'pending_reconciliation' as const };
    }

    await recordDeletionReconciliationState(ctx, eventForUser, args, {
      disposition: 'accepted',
    });
    return { kind: 'accepted' as const };
  },
});

async function recordDeletionReconciliationState(
  ctx: MutationCtx,
  existing: { _id: Id<'clerkUserDeletionWebhookEvents'>; attemptCount?: number } | null,
  args: { eventId: string; clerkUserHash: string; now: number },
  state: {
    disposition: 'accepted' | 'pending_reconciliation';
    failureCode?: string;
  },
) {
  if (existing) {
    await ctx.db.patch(existing._id, {
      clerkUserHash: args.clerkUserHash,
      disposition: state.disposition,
      attemptCount: (existing.attemptCount ?? 1) + 1,
      failureCode: state.failureCode,
      updatedAt: args.now,
    });
    return;
  }
  await ctx.db.insert('clerkUserDeletionWebhookEvents', {
    eventId: args.eventId,
    clerkUserHash: args.clerkUserHash,
    disposition: state.disposition,
    attemptCount: 1,
    failureCode: state.failureCode,
    createdAt: args.now,
    updatedAt: args.now,
  });
}

export const cleanupExpiredEmailRecords = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const cutoffTimestamp = now - EMAIL_RECORD_RETENTION_MS;
    const cutoffDateKey = new Date(cutoffTimestamp).toISOString().slice(0, 10);

    const [
      deliveries,
      globalQuotas,
      recipientQuotas,
      sourceQuotas,
      recipientSourceQuotas,
      acceptedDeletionEvents,
      ignoredDeletionEvents,
      canceledDeletionJobs,
    ] = await Promise.all([
      ctx.db
        .query('clerkEmailDeliveries')
        .withIndex('byDateStatus', (q) => q.lt('dateKey', cutoffDateKey))
        .take(EMAIL_CLEANUP_BATCH_SIZE),
      ctx.db
        .query('emailGlobalDailyQuotas')
        .withIndex('byDate', (q) => q.lt('dateKey', cutoffDateKey))
        .take(EMAIL_CLEANUP_BATCH_SIZE),
      ctx.db
        .query('emailRecipientDailyQuotas')
        .withIndex('byDate', (q) => q.lt('dateKey', cutoffDateKey))
        .take(EMAIL_CLEANUP_BATCH_SIZE),
      ctx.db
        .query('emailSourceDailyQuotas')
        .withIndex('byDate', (q) => q.lt('dateKey', cutoffDateKey))
        .take(EMAIL_CLEANUP_BATCH_SIZE),
      ctx.db
        .query('emailRecipientSourceDailyQuotas')
        .withIndex('byDate', (q) => q.lt('dateKey', cutoffDateKey))
        .take(EMAIL_CLEANUP_BATCH_SIZE),
      ctx.db
        .query('clerkUserDeletionWebhookEvents')
        .withIndex('byDispositionCreatedAt', (q) =>
          q.eq('disposition', 'accepted').lt('createdAt', cutoffTimestamp),
        )
        .take(EMAIL_CLEANUP_BATCH_SIZE),
      ctx.db
        .query('clerkUserDeletionWebhookEvents')
        .withIndex('byDispositionCreatedAt', (q) =>
          q.eq('disposition', 'ignored').lt('createdAt', cutoffTimestamp),
        )
        .take(EMAIL_CLEANUP_BATCH_SIZE),
      ctx.db
        .query('campusAccountDeletionJobs')
        .withIndex('byStatusUpdatedAt', (q) =>
          q.eq('status', 'canceled').lt('updatedAt', cutoffTimestamp),
        )
        .take(EMAIL_CLEANUP_BATCH_SIZE),
    ]);

    for (const row of deliveries) await ctx.db.delete(row._id);
    for (const row of globalQuotas) await ctx.db.delete(row._id);
    for (const row of recipientQuotas) await ctx.db.delete(row._id);
    for (const row of sourceQuotas) await ctx.db.delete(row._id);
    for (const row of recipientSourceQuotas) await ctx.db.delete(row._id);
    for (const row of acceptedDeletionEvents) await ctx.db.delete(row._id);
    for (const row of ignoredDeletionEvents) await ctx.db.delete(row._id);
    for (const row of canceledDeletionJobs) await ctx.db.delete(row._id);
    if (
      deliveries.length === EMAIL_CLEANUP_BATCH_SIZE ||
      globalQuotas.length === EMAIL_CLEANUP_BATCH_SIZE ||
      recipientQuotas.length === EMAIL_CLEANUP_BATCH_SIZE ||
      sourceQuotas.length === EMAIL_CLEANUP_BATCH_SIZE ||
      recipientSourceQuotas.length === EMAIL_CLEANUP_BATCH_SIZE ||
      acceptedDeletionEvents.length === EMAIL_CLEANUP_BATCH_SIZE ||
      ignoredDeletionEvents.length === EMAIL_CLEANUP_BATCH_SIZE ||
      canceledDeletionJobs.length === EMAIL_CLEANUP_BATCH_SIZE
    ) {
      await ctx.scheduler.runAfter(0, cleanupExpiredEmailRecordsRef, {});
    }
    return null;
  },
});

type ReservationArgs = {
  eventId: string;
  messageId: string;
  templateId: string;
  recipientHash: string;
  sourceHash: string;
  previousRecipientHash?: string;
  previousSourceHash?: string;
  dateKey: string;
  dailyLimit: number;
  recipientDailyLimit: number;
  sourceTemplateDailyLimit?: number;
  nonThuRecipient?: boolean;
  now: number;
};

async function reserveDailyQuota(db: MutationCtx['db'], args: ReservationArgs) {
  const global = await db
    .query('emailGlobalDailyQuotas')
    .withIndex('byDate', (q) => q.eq('dateKey', args.dateKey))
    .unique();
  if (global && global.count >= args.dailyLimit) return 'global_daily_limit' as const;
  const globalTemplateCounts = quotaTemplateCounts(global);
  if (
    global &&
    templateCount(globalTemplateCounts, args.templateId) >=
      templateLimit(args.dailyLimit, args.templateId)
  ) {
    return 'global_template_daily_limit' as const;
  }
  // The waitlist budget is an additional cap inside the existing global limit.
  if (
    args.nonThuRecipient &&
    (global?.nonThuCount ?? 0) >= Math.min(EMAIL_NON_THU_DAILY_HARD_LIMIT, args.dailyLimit)
  ) {
    return 'waitlist_cap' as const;
  }

  const recipient = await db
    .query('emailRecipientDailyQuotas')
    .withIndex('byRecipientDate', (q) =>
      q.eq('recipientHash', args.recipientHash).eq('dateKey', args.dateKey),
    )
    .unique();
  const previousRecipient = args.previousRecipientHash
    ? await db
        .query('emailRecipientDailyQuotas')
        .withIndex('byRecipientDate', (q) =>
          q.eq('recipientHash', args.previousRecipientHash!).eq('dateKey', args.dateKey),
        )
        .unique()
    : null;
  const recipientTotal = (recipient?.count ?? 0) + (previousRecipient?.count ?? 0);
  if (recipientTotal >= args.recipientDailyLimit) {
    return 'recipient_daily_limit' as const;
  }
  const recipientTemplateCounts = quotaTemplateCounts(recipient);

  // Keep per-template/source history for compatibility and rotation accounting.
  // Only the recipient TOTAL is a daily admission gate; resends use the cooldown.

  const recipientSource = await db
    .query('emailRecipientSourceDailyQuotas')
    .withIndex('byRecipientSourceTemplateDate', (q) =>
      q
        .eq('recipientHash', args.recipientHash)
        .eq('sourceHash', args.sourceHash)
        .eq('templateId', args.templateId)
        .eq('dateKey', args.dateKey),
    )
    .unique();

  const source = await db
    .query('emailSourceDailyQuotas')
    .withIndex('bySourceTemplateDate', (q) =>
      q
        .eq('sourceHash', args.sourceHash)
        .eq('templateId', args.templateId)
        .eq('dateKey', args.dateKey),
    )
    .unique();
  const previousSource = args.previousSourceHash
    ? await db
        .query('emailSourceDailyQuotas')
        .withIndex('bySourceTemplateDate', (q) =>
          q
            .eq('sourceHash', args.previousSourceHash!)
            .eq('templateId', args.templateId)
            .eq('dateKey', args.dateKey),
        )
        .unique()
    : null;
  const sourceTemplateDailyLimit = Math.min(
    args.sourceTemplateDailyLimit ?? EMAIL_SOURCE_TEMPLATE_DAILY_DEFAULT_LIMIT,
    templateLimit(args.dailyLimit, args.templateId),
  );
  if ((source?.count ?? 0) + (previousSource?.count ?? 0) >= sourceTemplateDailyLimit) {
    return 'source_template_daily_limit' as const;
  }

  // NEW events for one recipient + template must wait out the cooldown.
  // Same-event retries never reach here; they dedup on eventId beforehand and
  // keep their retry behavior without counting twice. The prior-day quota row
  // is reused for the check so UTC midnight cannot bypass the interval.
  if (await isWithinRecipientTemplateCooldown(db, args, recipient, previousRecipient)) {
    return 'recipient_template_cooldown' as const;
  }

  if (global) {
    await db.patch(global._id, {
      count: global.count + 1,
      ...incrementTemplateCount(globalTemplateCounts, args.templateId),
      ...(args.nonThuRecipient ? { nonThuCount: (global.nonThuCount ?? 0) + 1 } : {}),
      updatedAt: args.now,
    });
  } else {
    await db.insert('emailGlobalDailyQuotas', {
      dateKey: args.dateKey,
      count: 1,
      ...incrementTemplateCount({ verification: 0, reset: 0 }, args.templateId),
      ...(args.nonThuRecipient ? { nonThuCount: 1 } : {}),
      createdAt: args.now,
      updatedAt: args.now,
    });
  }
  const lastTemplateAt =
    args.templateId === 'reset_password_code'
      ? { lastResetAt: args.now }
      : { lastVerificationAt: args.now };
  if (recipient) {
    await db.patch(recipient._id, {
      count: recipient.count + 1,
      ...incrementTemplateCount(recipientTemplateCounts, args.templateId),
      ...lastTemplateAt,
      updatedAt: args.now,
    });
  } else {
    await db.insert('emailRecipientDailyQuotas', {
      recipientHash: args.recipientHash,
      dateKey: args.dateKey,
      count: 1,
      ...incrementTemplateCount({ verification: 0, reset: 0 }, args.templateId),
      ...lastTemplateAt,
      createdAt: args.now,
      updatedAt: args.now,
    });
  }
  if (source) {
    await db.patch(source._id, { count: source.count + 1, updatedAt: args.now });
  } else {
    await db.insert('emailSourceDailyQuotas', {
      sourceHash: args.sourceHash,
      templateId: args.templateId,
      dateKey: args.dateKey,
      count: 1,
      createdAt: args.now,
      updatedAt: args.now,
    });
  }
  if (recipientSource) {
    await db.patch(recipientSource._id, {
      count: recipientSource.count + 1,
      updatedAt: args.now,
    });
  } else {
    await db.insert('emailRecipientSourceDailyQuotas', {
      recipientHash: args.recipientHash,
      sourceHash: args.sourceHash,
      templateId: args.templateId,
      dateKey: args.dateKey,
      count: 1,
      createdAt: args.now,
      updatedAt: args.now,
    });
  }
  return 'ready' as const;
}

type RecipientCooldownRow = { lastVerificationAt?: number; lastResetAt?: number } | null;

async function isWithinRecipientTemplateCooldown(
  db: MutationCtx['db'],
  args: ReservationArgs,
  recipient: RecipientCooldownRow,
  previousRecipient: RecipientCooldownRow,
) {
  const rows: RecipientCooldownRow[] = [recipient, previousRecipient];
  const priorDateKey = previousDateKey(args.dateKey);
  if (priorDateKey !== null) {
    rows.push(
      await db
        .query('emailRecipientDailyQuotas')
        .withIndex('byRecipientDate', (q) =>
          q.eq('recipientHash', args.recipientHash).eq('dateKey', priorDateKey),
        )
        .unique(),
    );
    if (args.previousRecipientHash) {
      rows.push(
        await db
          .query('emailRecipientDailyQuotas')
          .withIndex('byRecipientDate', (q) =>
            q.eq('recipientHash', args.previousRecipientHash!).eq('dateKey', priorDateKey),
          )
          .unique(),
      );
    }
  }
  const cutoff = args.now - EMAIL_RECIPIENT_TEMPLATE_COOLDOWN_MS;
  return rows.some((row) => {
    if (!row) return false;
    const lastAt =
      args.templateId === 'reset_password_code' ? row.lastResetAt : row.lastVerificationAt;
    // Future timestamps (clock skew) fail closed and stay inside the cooldown.
    return lastAt !== undefined && lastAt > cutoff;
  });
}

function previousDateKey(dateKey: string) {
  const startOfDayMs = Date.parse(`${dateKey}T00:00:00.000Z`);
  if (!Number.isSafeInteger(startOfDayMs)) return null;
  return new Date(startOfDayMs - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

type TemplateCounts = { verification: number; reset: number };

function quotaTemplateCounts(
  row: {
    count: number;
    verificationCount?: number;
    resetCount?: number;
  } | null,
): TemplateCounts {
  if (!row) return { verification: 0, reset: 0 };
  if (row.verificationCount !== undefined && row.resetCount !== undefined) {
    return { verification: row.verificationCount, reset: row.resetCount };
  }
  // Conservatively partition legacy aggregate rows on first write after deploy.
  const verification = Math.floor(row.count / 2);
  return { verification, reset: row.count - verification };
}

function templateLimit(limit: number, templateId: string) {
  if (limit === 1) return 1;
  return templateId === 'reset_password_code' ? Math.ceil(limit / 2) : Math.floor(limit / 2);
}

function templateCount(counts: TemplateCounts, templateId: string) {
  return templateId === 'reset_password_code' ? counts.reset : counts.verification;
}

function incrementTemplateCount(counts: TemplateCounts, templateId: string) {
  return {
    verificationCount: counts.verification + (templateId === 'verification_code' ? 1 : 0),
    resetCount: counts.reset + (templateId === 'reset_password_code' ? 1 : 0),
  };
}

async function recordRejectedEvent(db: MutationCtx['db'], args: ReservationArgs) {
  const global = await db
    .query('emailGlobalDailyQuotas')
    .withIndex('byDate', (q) => q.eq('dateKey', args.dateKey))
    .unique();
  if (!global) {
    // A cooldown rejection can be the first state for a fresh UTC date. Record
    // it without consuming any delivery budget.
    await db.insert('emailGlobalDailyQuotas', {
      dateKey: args.dateKey,
      count: 0,
      verificationCount: 0,
      resetCount: 0,
      rejectedEventSlots: addRejectedEventSlot(undefined, args.eventId),
      createdAt: args.now,
      updatedAt: args.now,
    });
    return;
  }
  await db.patch(global._id, {
    rejectedEventSlots: addRejectedEventSlot(global.rejectedEventSlots, args.eventId),
    updatedAt: args.now,
  });
}

export function hasRejectedEventSlot(slots: number[] | undefined, eventId: string) {
  if (!slots) return false;
  const { index, fingerprint } = rejectedEventSlot(eventId);
  return slots[index] === fingerprint;
}

export function addRejectedEventSlot(slots: number[] | undefined, eventId: string) {
  const next = Array.from(
    { length: REJECTED_EVENT_SLOT_COUNT },
    (_, index) => slots?.[index] ?? -1,
  );
  const { index, fingerprint } = rejectedEventSlot(eventId);
  next[index] = fingerprint;
  return next;
}

function rejectedEventSlot(value: string) {
  return {
    index: fnv1a(value, 0x811c9dc5) % REJECTED_EVENT_SLOT_COUNT,
    fingerprint: fnv1a(value, 0x9e3779b9),
  };
}

export function hasRejectedEvent(filter: number[] | undefined, eventId: string) {
  if (!filter) return false;
  return rejectedEventBitIndexes(eventId).every((bit) => {
    const word = filter[Math.floor(bit / 32)] ?? 0;
    return ((word >>> bit % 32) & 1) === 1;
  });
}

export function addRejectedEvent(filter: number[] | undefined, eventId: string) {
  const next = Array.from(
    { length: REJECTED_EVENT_FILTER_WORDS },
    (_, index) => (filter?.[index] ?? 0) >>> 0,
  );
  for (const bit of rejectedEventBitIndexes(eventId)) {
    const wordIndex = Math.floor(bit / 32);
    next[wordIndex] = (next[wordIndex] | (1 << bit % 32)) >>> 0;
  }
  return next;
}

function rejectedEventBitIndexes(value: string) {
  return [fnv1a(value, 0x811c9dc5), fnv1a(value, 0x9e3779b9)].map(
    (hash) => hash % REJECTED_EVENT_FILTER_BITS,
  );
}

function fnv1a(value: string, seed: number) {
  let hash = seed >>> 0;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}

type DeliveryIdentity = Pick<
  ReservationArgs,
  'messageId' | 'templateId' | 'recipientHash' | 'previousRecipientHash'
>;

function sameDelivery(existing: DeliveryIdentity, incoming: DeliveryIdentity) {
  return (
    existing.messageId === incoming.messageId &&
    existing.templateId === incoming.templateId &&
    (existing.recipientHash === incoming.recipientHash ||
      existing.recipientHash === incoming.previousRecipientHash)
  );
}

function assertSafeReservationArgs(args: ReservationArgs) {
  assertSafeId('eventId', args.eventId, 256);
  assertSafeId('messageId', args.messageId, 256);
  if (!(CLERK_EMAIL_TEMPLATE_IDS as readonly string[]).includes(args.templateId)) {
    throw new Error('Invalid templateId.');
  }
  assertSafeHash('recipientHash', args.recipientHash);
  assertSafeHash('sourceHash', args.sourceHash);
  if ((args.previousRecipientHash === undefined) !== (args.previousSourceHash === undefined))
    throw new Error('Incomplete previous fingerprints.');
  if (args.previousRecipientHash !== undefined) {
    assertSafeHash('previousRecipientHash', args.previousRecipientHash);
    assertSafeHash('previousSourceHash', args.previousSourceHash!);
    if (
      args.previousRecipientHash === args.recipientHash ||
      args.previousSourceHash === args.sourceHash
    )
      throw new Error('Duplicate previous fingerprints.');
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(args.dateKey)) throw new Error('Invalid date key.');
  if (
    !Number.isSafeInteger(args.dailyLimit) ||
    args.dailyLimit < 1 ||
    args.dailyLimit > EMAIL_GLOBAL_DAILY_HARD_LIMIT
  ) {
    throw new Error('Invalid email daily limit.');
  }
  if (
    !Number.isSafeInteger(args.recipientDailyLimit) ||
    args.recipientDailyLimit < 1 ||
    args.recipientDailyLimit > EMAIL_RECIPIENT_DAILY_HARD_LIMIT ||
    args.recipientDailyLimit > args.dailyLimit
  ) {
    throw new Error('Invalid recipient email daily limit.');
  }
  if (
    args.sourceTemplateDailyLimit !== undefined &&
    (!Number.isSafeInteger(args.sourceTemplateDailyLimit) ||
      args.sourceTemplateDailyLimit < 1 ||
      args.sourceTemplateDailyLimit > EMAIL_SOURCE_TEMPLATE_DAILY_HARD_LIMIT)
  ) {
    throw new Error('Invalid source template email daily limit.');
  }
  assertSafeTimestamp(args.now);
}

function assertSafeId(name: string, value: string, maxLength: number) {
  if (!value || value.length > maxLength || !/^[A-Za-z0-9_.:-]+$/.test(value)) {
    throw new Error(`Invalid ${name}.`);
  }
}

function assertSafeCode(value: string) {
  if (!value || value.length > 64 || !/^[a-z0-9_]+$/.test(value)) {
    throw new Error('Invalid email error code.');
  }
}

function assertSafeHash(name: string, value: string) {
  if (!/^[a-f0-9]{64}$/.test(value)) throw new Error(`Invalid ${name}.`);
}

function assertSafeTimestamp(value: number) {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error('Invalid timestamp.');
}
