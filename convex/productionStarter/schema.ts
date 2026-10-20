import { defineTable } from 'convex/server';
import { v } from 'convex/values';

export const productionStarterTables = {
  // Operator-owned content registry. These identities cannot sign in or consume admission slots.
  productionStarterBatches: defineTable({
    batchId: v.string(),
    payloadSha256: v.string(),
    state: v.union(v.literal('active'), v.literal('recovered')),
    publishedAt: v.number(),
    forumDisplayVersion: v.optional(v.literal('stagger-v1')),
    recoveredAt: v.optional(v.number()),
    authors: v.array(v.object({
      key: v.string(), token: v.string(), schoolId: v.string(),
      profileId: v.id('studentProfiles'), cardId: v.id('campusSocialSignals'),
    })),
    posts: v.array(v.object({ key: v.string(), id: v.id('forumPosts') })),
    replies: v.array(v.object({ key: v.string(), id: v.id('forumReplies') })),
    noticeIds: v.array(v.id('forumNotices')),
  }).index('byBatch', ['batchId']),
};
