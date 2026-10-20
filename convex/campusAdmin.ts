import { makeFunctionReference, paginationOptsValidator } from 'convex/server';
import { ConvexError, v } from 'convex/values';
import {
  action,
  internalMutation,
  mutation,
  query,
  type ActionCtx,
  type MutationCtx,
} from './_generated/server';
import { Id } from './_generated/dataModel';
import {
  campusIdentityArgValidators,
  requireAdminActor,
  requireInvitedCampusActor,
} from './campus/identity';
import { getUtc8DateKey } from './campus/quotas';

const runDailyCouncilForTownAction = makeFunctionReference<
  'action',
  { universityId?: string; dateKey?: string },
  unknown
>('campusCouncil:runDailyCouncilForTown');

const writeAdminAuditLogMutation = makeFunctionReference<
  'mutation',
  {
    universityId: string;
    adminTokenIdentifier: string;
    adminEmail: string;
    action: string;
    targetTable: string;
    targetId: string;
    reason?: string;
  },
  unknown
>('campusAdmin:writeAdminAuditLog');

export const getAdminStatus = query({
  args: {
    ...campusIdentityArgValidators,
  },
  handler: async (ctx, args) => {
    try {
      const actor = await requireAdminActor(ctx, args);
      return {
        isAdmin: actor.isAdmin,
        universityId: actor.universityId,
      };
    } catch {
      return { isAdmin: false, universityId: null };
    }
  },
});

export const listIssuesForAdmin = query({
  args: {
    ...campusIdentityArgValidators,
  },
  handler: async (ctx, args) => {
    const actor = await requireAdminActor(ctx, args);
    return await ctx.db
      .query('campusIssues')
      .withIndex('byUniversityId', (q) => q.eq('universityId', actor.universityId))
      .order('desc')
      .take(100);
  },
});

export const hideIssue = mutation({
  args: {
    issueId: v.id('campusIssues'),
    reason: v.string(),
    ...campusIdentityArgValidators,
  },
  handler: async (ctx, args) => {
    const actor = await requireAdminActor(ctx, args);
    const issue = await loadAdminIssue(ctx, actor.universityId, args.issueId);
    const reason = args.reason.trim();
    if (!reason) {
      throw new ConvexError('Reason is required.');
    }
    const now = Date.now();
    await ctx.db.patch(issue._id, {
      visibility: 'hidden',
      hiddenAt: now,
      hiddenBy: actor.tokenIdentifier,
      hiddenReason: reason,
      updatedAt: now,
    });
    await writeAuditLog(ctx, {
      universityId: actor.universityId,
      adminTokenIdentifier: actor.tokenIdentifier,
      adminEmail: actor.verifiedEmail,
      action: 'hide_issue',
      targetTable: 'campusIssues',
      targetId: issue._id,
      reason,
    });
    return await ctx.db.get(issue._id);
  },
});

export const restoreIssue = mutation({
  args: {
    issueId: v.id('campusIssues'),
    ...campusIdentityArgValidators,
  },
  handler: async (ctx, args) => {
    const actor = await requireAdminActor(ctx, args);
    const issue = await loadAdminIssue(ctx, actor.universityId, args.issueId);
    const now = Date.now();
    await ctx.db.patch(issue._id, {
      visibility: 'visible',
      restoredAt: now,
      restoredBy: actor.tokenIdentifier,
      updatedAt: now,
    });
    await writeAuditLog(ctx, {
      universityId: actor.universityId,
      adminTokenIdentifier: actor.tokenIdentifier,
      adminEmail: actor.verifiedEmail,
      action: 'restore_issue',
      targetTable: 'campusIssues',
      targetId: issue._id,
    });
    return await ctx.db.get(issue._id);
  },
});

export const listCouncilStatusForAdmin = query({
  args: {
    ...campusIdentityArgValidators,
  },
  handler: async (ctx, args) => {
    const actor = await requireAdminActor(ctx, args);
    const councils = await ctx.db
      .query('dailyCouncils')
      .withIndex('byUniversityIdCreatedAt', (q) => q.eq('universityId', actor.universityId))
      .order('desc')
      .take(10);
    return councils.map((council) => ({
      _id: council._id,
      dateKey: council.dateKey,
      status: council.status,
      hasFailure: Boolean(council.failureMessage),
    }));
  },
});

export const retryFailedCouncil = action({
  args: {
    dateKey: v.optional(v.string()),
    ...campusIdentityArgValidators,
  },
  handler: async (ctx, args) => {
    const actor = await requireAdminActor(ctx, args);
    const dateKey = args.dateKey?.trim() || getUtc8DateKey(Date.now());
    const result = await ctx.runAction(runDailyCouncilForTownAction, {
      universityId: actor.universityId,
      dateKey,
    });
    await writeAuditLogFromAction(ctx, {
      universityId: actor.universityId,
      adminTokenIdentifier: actor.tokenIdentifier,
      adminEmail: actor.verifiedEmail,
      action: 'retry_failed_council',
      targetTable: 'dailyCouncils',
      targetId: dateKey,
    });
    return result;
  },
});

export const listQuotaStateForAdmin = query({
  args: {
    dateKey: v.optional(v.string()),
    ...campusIdentityArgValidators,
  },
  handler: async (ctx, args) => {
    const actor = await requireAdminActor(ctx, args);
    const dateKey = args.dateKey?.trim() || getUtc8DateKey(Date.now());
    return await ctx.db
      .query('campusUserDailyQuotas')
      .withIndex('byUniversityDay', (q) =>
        q.eq('universityId', actor.universityId).eq('dateKey', dateKey),
      )
      .take(100);
  },
});

export const listAuditLogPage = query({
  args: { paginationOpts: paginationOptsValidator, ...campusIdentityArgValidators },
  handler: async (ctx, args) => {
    const actor = await requireAdminActor(ctx, args);
    return ctx.db
      .query('campusAdminAuditLogs')
      .withIndex('byUniversityCreatedAt', (q) => q.eq('universityId', actor.universityId))
      .order('desc')
      .paginate(args.paginationOpts);
  },
});

export const listAdminAuditLogs = query({
  args: {
    ...campusIdentityArgValidators,
  },
  handler: async (ctx, args) => {
    const actor = await requireAdminActor(ctx, args);
    return await ctx.db
      .query('campusAdminAuditLogs')
      .withIndex('byUniversityCreatedAt', (q) => q.eq('universityId', actor.universityId))
      .order('desc')
      .take(50);
  },
});

export const getOperationalFailureStats = query({
  args: {
    windowHours: v.optional(v.number()),
    ...campusIdentityArgValidators,
  },
  handler: async (ctx, args) => {
    const actor = await requireAdminActor(ctx, args);
    const windowHours = Math.min(Math.max(Math.floor(args.windowHours ?? 24), 1), 168);
    const since = Date.now() - windowHours * 60 * 60 * 1_000;
    const [turns, councils] = await Promise.all([
      ctx.db
        .query('campusNpcChatTurns')
        .withIndex('universityCreatedAt', (q) =>
          q.eq('universityId', actor.universityId).gte('createdAt', since),
        )
        .collect(),
      ctx.db
        .query('dailyCouncils')
        .withIndex('byUniversityIdCreatedAt', (q) =>
          q.eq('universityId', actor.universityId).gte('createdAt', since),
        )
        .collect(),
    ]);
    const failedTurns = turns.filter((turn) => turn.status === 'failed');
    const aiFailuresByCode = failedTurns.reduce<Record<string, number>>((counts, turn) => {
      const code = turn.errorCode ?? 'unknown';
      counts[code] = (counts[code] ?? 0) + 1;
      return counts;
    }, {});
    return {
      universityId: actor.universityId,
      windowHours,
      chatTurns: turns.length,
      aiFailures: failedTurns.length,
      aiFailureRate: turns.length ? failedTurns.length / turns.length : 0,
      aiFailuresByCode,
      councilRuns: councils.length,
      councilFailures: councils.filter((council) => council.status === 'failed').length,
    };
  },
});

export const writeAdminAuditLog = internalMutation({
  args: {
    universityId: v.string(),
    adminTokenIdentifier: v.string(),
    adminEmail: v.string(),
    action: v.string(),
    targetTable: v.string(),
    targetId: v.string(),
    reason: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await writeAuditLog(ctx, args);
  },
});

async function loadAdminIssue(
  ctx: Pick<MutationCtx, 'db'>,
  universityId: string,
  issueId: Id<'campusIssues'>,
) {
  const issue = await ctx.db.get(issueId);
  if (!issue || issue.universityId !== universityId) {
    throw new ConvexError('Issue not found.');
  }
  return issue;
}

async function writeAuditLog(
  ctx: Pick<MutationCtx, 'db'>,
  args: {
    universityId: string;
    adminTokenIdentifier: string;
    adminEmail: string;
    action: string;
    targetTable: string;
    targetId: string;
    reason?: string;
  },
) {
  await ctx.db.insert('campusAdminAuditLogs', {
    ...args,
    createdAt: Date.now(),
  });
}

async function writeAuditLogFromAction(
  ctx: Pick<ActionCtx, 'runMutation'>,
  args: {
    universityId: string;
    adminTokenIdentifier: string;
    adminEmail: string;
    action: string;
    targetTable: string;
    targetId: string;
    reason?: string;
  },
) {
  await ctx.runMutation(writeAdminAuditLogMutation, args);
}
