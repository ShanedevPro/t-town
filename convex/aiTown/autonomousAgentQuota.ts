import { v } from 'convex/values';
import type { Id } from '../_generated/dataModel';
import { internalMutation, type MutationCtx, type QueryCtx } from '../_generated/server';
import { getCampusDateKey } from '../campus/quotas';

export const AUTONOMOUS_AGENT_QUOTA_TOKEN = '__ttown_system__:autonomous_agent_ai';
export const AUTONOMOUS_AGENT_QUOTA_ROW_KEY = '__autonomous_agent_ai__';
export const AUTONOMOUS_AGENT_DAILY_BUDGET_UNITS = 200;

export const AUTONOMOUS_AGENT_OPERATION_COST = {
  generateMessage: 2,
  rememberConversation: 12,
} as const;

export type AutonomousAgentOperation = keyof typeof AUTONOMOUS_AGENT_OPERATION_COST;

export function autonomousAgentQuotaDateStamp(now = Date.now()) {
  return Number(getCampusDateKey(now).replaceAll('-', ''));
}

async function readAutonomousAgentQuota(
  ctx: Pick<QueryCtx, 'db'>,
  worldId: Id<'worlds'>,
  now: number,
) {
  const worldStatus = await ctx.db
    .query('worldStatus')
    .withIndex('worldId', (q) => q.eq('worldId', worldId))
    .unique();
  const universityId = worldStatus?.universityId;
  if (!universityId) {
    return null;
  }

  const quota = await ctx.db
    .query('campusUserDailyQuotas')
    .withIndex('byUserDay', (q) =>
      q
        .eq('universityId', universityId)
        .eq('tokenIdentifier', AUTONOMOUS_AGENT_QUOTA_TOKEN)
        .eq('dateKey', AUTONOMOUS_AGENT_QUOTA_ROW_KEY),
    )
    .unique();
  const dateStamp = autonomousAgentQuotaDateStamp(now);
  const usedUnits = quota?.lastChatMessageAt === dateStamp ? quota.issuePublishAttempts : 0;
  return { universityId, quota, dateStamp, usedUnits };
}

export async function hasAutonomousAgentBudget(
  ctx: Pick<QueryCtx, 'db'>,
  worldId: Id<'worlds'>,
  now = Date.now(),
): Promise<boolean> {
  const state = await readAutonomousAgentQuota(ctx, worldId, now);
  return Boolean(
    state &&
      state.usedUnits + AUTONOMOUS_AGENT_OPERATION_COST.generateMessage <=
        AUTONOMOUS_AGENT_DAILY_BUDGET_UNITS,
  );
}

export async function consumeAutonomousAgentQuota(
  ctx: Pick<MutationCtx, 'db'>,
  worldId: Id<'worlds'>,
  operation: AutonomousAgentOperation,
  now = Date.now(),
): Promise<boolean> {
  const state = await readAutonomousAgentQuota(ctx, worldId, now);
  if (!state) return false;
  const { universityId, quota, dateStamp, usedUnits } = state;
  const nextUsedUnits = usedUnits + AUTONOMOUS_AGENT_OPERATION_COST[operation];
  if (nextUsedUnits > AUTONOMOUS_AGENT_DAILY_BUDGET_UNITS) {
    return false;
  }

  const quotaFields = {
    issuePublishAttempts: nextUsedUnits,
    issueDraftAttempts: 0,
    chatMessageAttempts: 0,
    lastChatMessageAt: dateStamp,
    updatedAt: now,
  };
  if (quota) {
    await ctx.db.patch(quota._id, quotaFields);
  } else {
    await ctx.db.insert('campusUserDailyQuotas', {
      universityId,
      tokenIdentifier: AUTONOMOUS_AGENT_QUOTA_TOKEN,
      dateKey: AUTONOMOUS_AGENT_QUOTA_ROW_KEY,
      ...quotaFields,
      createdAt: now,
    });
  }
  return true;
}

export const reserveAutonomousAgentOperation = internalMutation({
  args: {
    worldId: v.id('worlds'),
    operation: v.union(v.literal('generateMessage'), v.literal('rememberConversation')),
  },
  handler: async (ctx, args) => {
    return await consumeAutonomousAgentQuota(ctx, args.worldId, args.operation);
  },
});
