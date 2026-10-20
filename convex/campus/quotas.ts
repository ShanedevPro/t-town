import { ConvexError, v } from 'convex/values';
import { internalMutation, type MutationCtx } from '../_generated/server';

export const ISSUE_DAILY_LIMIT = 1;
export const DRAFT_DAILY_LIMIT = 2;
export const CHAT_DAILY_LIMIT = 30;
export const MAX_CHAT_MESSAGE_LENGTH = 800;

export type QuotaKind = 'issue_publish' | 'issue_draft' | 'chat_message';

export type QuotaState = {
  issuePublishAttempts: number;
  issueDraftAttempts: number;
  chatMessageAttempts: number;
  lastChatMessageAt?: number;
};

export function getCampusDateKey(now = Date.now()) {
  return new Date(now + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

// Kept as a compatibility alias while older admin tooling is migrated.
export const getUtc8DateKey = getCampusDateKey;

/** Operator-configured exemption for one development tester; never active in protected modes. */
export function hasDevelopmentChatExemption(
  tokenIdentifier: string,
  env: Record<string, string | undefined> = process.env,
) {
  return (
    env.TTOWN_ENV === 'development' &&
    Boolean(tokenIdentifier) &&
    tokenIdentifier === env.TTOWN_DEV_UNLIMITED_CHAT_TOKEN
  );
}

export function nextQuotaState({
  quota,
  kind,
  now: _now,
  unlimitedChat = false,
}: {
  quota: QuotaState;
  kind: QuotaKind;
  now: number;
  unlimitedChat?: boolean;
}): QuotaState {
  if (kind === 'issue_publish') {
    if (quota.issuePublishAttempts >= ISSUE_DAILY_LIMIT) {
      throw new ConvexError('Daily issue limit reached.');
    }
    return {
      ...quota,
      issuePublishAttempts: quota.issuePublishAttempts + 1,
    };
  }

  if (kind === 'issue_draft') {
    if (quota.issueDraftAttempts >= DRAFT_DAILY_LIMIT) {
      throw new ConvexError('Daily draft limit reached.');
    }
    return {
      ...quota,
      issueDraftAttempts: quota.issueDraftAttempts + 1,
    };
  }

  if (!unlimitedChat && quota.chatMessageAttempts >= CHAT_DAILY_LIMIT) {
    throw new ConvexError('Daily chat limit reached.');
  }
  return {
    ...quota,
    chatMessageAttempts: quota.chatMessageAttempts + 1,
  };
}

export async function reserveCampusQuota(
  ctx: Pick<MutationCtx, 'db'>,
  actor: { universityId: string; tokenIdentifier: string },
  kind: QuotaKind,
  now = Date.now(),
) {
  const dateKey = getCampusDateKey(now);
  const existing = await ctx.db
    .query('campusUserDailyQuotas')
    .withIndex('byUserDay', (q) =>
      q
        .eq('universityId', actor.universityId)
        .eq('tokenIdentifier', actor.tokenIdentifier)
        .eq('dateKey', dateKey),
    )
    .unique();
  const next = nextQuotaState({
    quota: existing ?? {
      issuePublishAttempts: 0,
      issueDraftAttempts: 0,
      chatMessageAttempts: 0,
    },
    kind,
    now,
    unlimitedChat: hasDevelopmentChatExemption(actor.tokenIdentifier),
  });

  if (existing) {
    await ctx.db.patch(existing._id, {
      ...next,
      updatedAt: now,
    });
    return await ctx.db.get(existing._id);
  }

  const quotaId = await ctx.db.insert('campusUserDailyQuotas', {
    universityId: actor.universityId,
    tokenIdentifier: actor.tokenIdentifier,
    dateKey,
    ...next,
    createdAt: now,
    updatedAt: now,
  });
  return await ctx.db.get(quotaId);
}

export const reserveCampusQuotaMutation = internalMutation({
  args: {
    universityId: v.string(),
    tokenIdentifier: v.string(),
    kind: v.union(v.literal('issue_publish'), v.literal('issue_draft'), v.literal('chat_message')),
  },
  handler: async (ctx, args) => {
    return await reserveCampusQuota(ctx, args, args.kind);
  },
});
