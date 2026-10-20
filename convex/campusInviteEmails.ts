import { ConvexError, v } from 'convex/values';
import { internalMutation, mutation, query } from './_generated/server';
import {
  campusIdentityArgValidators,
  requireAdminActor,
  requireAdminUniversityScope,
} from './campus/identity';
import {
  currentInviteEmail,
  inviteEmailEnabled,
  reserveInviteEmailQuota,
  sendInviteEmailRef,
  validInviteForDelivery,
  writeInviteEmailAudit,
} from './campus/inviteEmail';

export const getForInvite = query({
  args: { inviteId: v.id('campusBetaInvites'), ...campusIdentityArgValidators },
  handler: async (ctx, args) => {
    const admin = await requireAdminActor(ctx, args);
    const invite = await ctx.db.get(args.inviteId);
    if (!invite) return null;
    requireAdminUniversityScope(admin, invite.universityId);
    const delivery = await currentInviteEmail(ctx.db, invite);
    return {
      enabled: inviteEmailEnabled(),
      automatic:
        invite.emailQueuedGeneration !== undefined &&
        invite.emailQueuedGeneration === invite.emailGeneration,
      delivery: delivery
        ? {
            id: delivery._id,
            status: delivery.status,
            attempts: delivery.attempts,
            updatedAt: delivery.updatedAt,
            lastAttemptAt: delivery.lastAttemptAt ?? null,
            providerEnvId: delivery.providerEnvId ?? null,
            errorCode: delivery.errorCode ?? null,
          }
        : null,
    };
  },
});

export const retry = mutation({
  args: { deliveryId: v.id('campusInviteEmailDeliveries'), ...campusIdentityArgValidators },
  handler: async (ctx, args) => {
    const admin = await requireAdminActor(ctx, args);
    const delivery = await ctx.db.get(args.deliveryId);
    if (!delivery) throw new ConvexError('Invitation email not found.');
    requireAdminUniversityScope(admin, delivery.universityId);
    if (!inviteEmailEnabled()) throw new ConvexError('Invitation email is paused.');
    if (delivery.status !== 'failed')
      throw new ConvexError('Only a confirmed failed attempt can be retried.');
    if (!(await validInviteForDelivery(ctx, delivery)))
      throw new ConvexError('This invitation is no longer active.');
    await ctx.db.patch(delivery._id, {
      status: 'queued',
      errorCode: undefined,
      updatedAt: Date.now(),
    });
    await writeInviteEmailAudit(ctx, delivery, 'invite_email:retry', undefined, admin);
    await ctx.scheduler.runAfter(0, sendInviteEmailRef, { deliveryId: delivery._id });
    return null;
  },
});

export const resolveUncertain = mutation({
  args: {
    deliveryId: v.id('campusInviteEmailDeliveries'),
    outcome: v.union(v.literal('accepted'), v.literal('not_accepted')),
    evidence: v.string(),
    ...campusIdentityArgValidators,
  },
  handler: async (ctx, args) => {
    const admin = await requireAdminActor(ctx, args);
    const delivery = await ctx.db.get(args.deliveryId);
    if (!delivery) throw new ConvexError('Invitation email not found.');
    requireAdminUniversityScope(admin, delivery.universityId);
    if (delivery.status !== 'uncertain')
      throw new ConvexError('This attempt is not awaiting provider review.');
    const evidence = args.evidence.trim();
    if (evidence.length < 10 || evidence.length > 500)
      throw new ConvexError('Record 10–500 characters of provider-check evidence.');
    await ctx.db.patch(delivery._id, {
      status: args.outcome === 'accepted' ? 'accepted' : 'failed',
      errorCode: args.outcome === 'accepted' ? undefined : 'provider_confirmed_not_accepted',
      updatedAt: Date.now(),
    });
    if (args.outcome === 'accepted') {
      const invite = await ctx.db.get(delivery.inviteId);
      if (invite && invite.emailGeneration === delivery.generation)
        await ctx.db.patch(invite._id, { sentAt: Date.now(), updatedAt: Date.now() });
    }
    await writeInviteEmailAudit(
      ctx,
      delivery,
      `invite_email:review_${args.outcome}`,
      evidence,
      admin,
    );
    return null;
  },
});

export const claim = internalMutation({
  args: { deliveryId: v.id('campusInviteEmailDeliveries') },
  handler: async (ctx, args) => {
    const delivery = await ctx.db.get(args.deliveryId);
    if (!delivery || delivery.status !== 'queued' || !inviteEmailEnabled()) return null;
    const invite = await validInviteForDelivery(ctx, delivery);
    if (!invite) {
      await ctx.db.patch(delivery._id, { status: 'canceled', updatedAt: Date.now() });
      await writeInviteEmailAudit(ctx, delivery, 'invite_email:canceled');
      return null;
    }
    const now = Date.now();
    let errorCode: string | undefined;
    try {
      if (!(await reserveInviteEmailQuota(ctx, invite.email, now)))
        errorCode = 'daily_limit_reached';
    } catch {
      errorCode = 'email_configuration_missing';
    }
    if (errorCode) {
      await ctx.db.patch(delivery._id, { status: 'failed', errorCode, updatedAt: now });
      await writeInviteEmailAudit(ctx, delivery, 'invite_email:failed', errorCode);
      return null;
    }
    const attempt = delivery.attempts + 1;
    await ctx.db.patch(delivery._id, {
      status: 'sending',
      attempts: attempt,
      lastAttemptAt: now,
      errorCode: undefined,
      updatedAt: now,
    });
    await writeInviteEmailAudit(ctx, delivery, 'invite_email:sending', `attempt:${attempt}`);
    return { email: invite.email, expiresAt: invite.expiresAt, attempt };
  },
});

export const finish = internalMutation({
  args: {
    deliveryId: v.id('campusInviteEmailDeliveries'),
    attempt: v.number(),
    status: v.union(v.literal('accepted'), v.literal('failed'), v.literal('uncertain')),
    providerEnvId: v.optional(v.string()),
    errorCode: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    if (args.providerEnvId && !/^[A-Za-z0-9_.:-]{1,256}$/.test(args.providerEnvId))
      throw new Error('Invalid provider receipt.');
    if (args.errorCode && !/^[a-z_]{1,80}$/.test(args.errorCode))
      throw new Error('Invalid delivery error code.');
    const delivery = await ctx.db.get(args.deliveryId);
    if (
      !delivery ||
      delivery.attempts !== args.attempt ||
      !['sending', 'uncertain'].includes(delivery.status)
    )
      return null;
    const now = Date.now();
    await ctx.db.patch(delivery._id, {
      status: args.status,
      providerEnvId: args.providerEnvId,
      errorCode: args.errorCode,
      updatedAt: now,
    });
    if (args.status === 'accepted') {
      const invite = await ctx.db.get(delivery.inviteId);
      if (invite && (invite.emailGeneration ?? 0) === delivery.generation)
        await ctx.db.patch(invite._id, { sentAt: now, updatedAt: now });
    }
    await writeInviteEmailAudit(ctx, delivery, `invite_email:${args.status}`, args.errorCode);
    return null;
  },
});

export const reconcile = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const stale = await ctx.db
      .query('campusInviteEmailDeliveries')
      .withIndex('byStatusUpdatedAt', (q) =>
        q.eq('status', 'sending').lt('updatedAt', now - 15 * 60_000),
      )
      .take(50);
    for (const delivery of stale) {
      await ctx.db.patch(delivery._id, {
        status: 'uncertain',
        errorCode: 'worker_interrupted',
        updatedAt: now,
      });
      await writeInviteEmailAudit(ctx, delivery, 'invite_email:uncertain', 'worker_interrupted');
    }
    const queued = await ctx.db
      .query('campusInviteEmailDeliveries')
      .withIndex('byStatusUpdatedAt', (q) => q.eq('status', 'queued'))
      .take(50);
    for (const delivery of queued) {
      const invite = await validInviteForDelivery(ctx, delivery);
      if (!invite) {
        await ctx.db.patch(delivery._id, { status: 'canceled', updatedAt: now });
        await writeInviteEmailAudit(ctx, delivery, 'invite_email:canceled');
      } else if (inviteEmailEnabled())
        await ctx.scheduler.runAfter(0, sendInviteEmailRef, { deliveryId: delivery._id });
    }
    for (const status of ['accepted', 'failed', 'uncertain', 'canceled'] as const) {
      const old = await ctx.db
        .query('campusInviteEmailDeliveries')
        .withIndex('byStatusUpdatedAt', (q) =>
          q.eq('status', status).lt('updatedAt', now - 30 * 86400_000),
        )
        .take(50);
      for (const delivery of old) await ctx.db.delete(delivery._id);
    }
    return null;
  },
});
