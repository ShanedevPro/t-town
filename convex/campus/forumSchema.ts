import { defineTable } from 'convex/server';
import { v } from 'convex/values';
const author = {
  homeUniversityId: v.optional(v.string()),
  universityId: v.string(),
  authorToken: v.optional(v.string()),
  nickname: v.string(),
  avatar: v.string(),
  portraitPresetId: v.optional(v.string()),
  portraitUrl: v.optional(v.string()),
  requestId: v.string(),
  createdAt: v.number(),
  updatedAt: v.number(),
  edited: v.boolean(),
  visibility: v.union(v.literal('visible'), v.literal('deleted'), v.literal('hidden')),
};
export const forumTables = {
  forumPosts: defineTable({
    townId: v.optional(v.literal('ttown')),
    ...author,
    title: v.string(),
    text: v.string(),
    replyCount: v.number(),
  })
    .index('byTownVisibility', ['townId', 'visibility', 'createdAt'])
    .index('byCampusVisibility', ['universityId', 'visibility', 'createdAt'])
    .index('byAuthor', ['authorToken', 'createdAt'])
    .index('byAuthorVisibility', ['authorToken', 'visibility', 'createdAt'])
    .index('byRequest', ['authorToken', 'requestId']),
  forumReplies: defineTable({
    townId: v.optional(v.literal('ttown')),
    ...author,
    postId: v.id('forumPosts'),
    text: v.string(),
    replyToId: v.optional(v.id('forumReplies')),
  })
    .index('byPost', ['postId', 'createdAt'])
    .index('byAuthor', ['authorToken', 'createdAt'])
    .index('byRequest', ['authorToken', 'requestId']),
  forumNotices: defineTable({
    townId: v.optional(v.literal('ttown')),
    universityId: v.string(),
    recipientToken: v.string(),
    postId: v.id('forumPosts'),
    replyId: v.id('forumReplies'),
    read: v.boolean(),
    createdAt: v.number(),
  })
    .index('byRecipient', ['recipientToken', 'createdAt'])
    .index('byUnread', ['recipientToken', 'read', 'createdAt'])
    .index('byReply', ['replyId']),
  forumReports: defineTable({
    townId: v.optional(v.literal('ttown')),
    universityId: v.string(),
    reporterToken: v.optional(v.string()),
    postId: v.id('forumPosts'),
    replyId: v.optional(v.id('forumReplies')),
    reason: v.union(
      v.literal('harassment'),
      v.literal('spam'),
      v.literal('privacy'),
      v.literal('other'),
    ),
    status: v.union(v.literal('pending'), v.literal('resolved')),
    createdAt: v.number(),
  })
    .index('byTownStatus', ['townId', 'status', 'createdAt'])
    .index('byCampusStatus', ['universityId', 'status', 'createdAt'])
    .index('byReporter', ['reporterToken', 'createdAt'])
    .index('byReporterTarget', ['reporterToken', 'postId', 'replyId']),
};
