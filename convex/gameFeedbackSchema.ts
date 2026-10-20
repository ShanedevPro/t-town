import { defineTable } from 'convex/server';
import { v } from 'convex/values';
export const feedbackKind = v.union(v.literal('bug'), v.literal('suggestion'));
export const feedbackStatus = v.union(
  v.literal('pending'),
  v.literal('in_progress'),
  v.literal('resolved'),
  v.literal('closed'),
);
export const feedbackDiagnostics = v.object({
  release: v.string(),
  screen: v.string(),
  locale: v.union(v.literal('zh'), v.literal('en')),
  device: v.union(v.literal('mobile'), v.literal('desktop')),
  quest: v.optional(v.string()),
});
export const gameFeedbackTables = {
  gameFeedback: defineTable({
    owner: v.string(),
    universityId: v.string(),
    requestId: v.string(),
    kind: feedbackKind,
    description: v.string(),
    diagnostics: feedbackDiagnostics,
    status: feedbackStatus,
    screenshotId: v.optional(v.id('gameFeedbackUploads')),
    createdAt: v.number(),
    updatedAt: v.number(),
    adminNote: v.optional(v.string()),
    reviewedBy: v.optional(v.string()),
    revision: v.number(),
  })
    .index('byOwnerRequest', ['owner', 'requestId'])
    .index('byOwner', ['owner'])
    .index('byReviewedBy', ['reviewedBy'])
    .index('byCampusCreated', ['universityId', 'createdAt'])
    .index('byCampusStatus', ['universityId', 'status', 'createdAt']),
  gameFeedbackUploads: defineTable({
    owner: v.string(),
    universityId: v.string(),
    requestId: v.string(),
    storageId: v.optional(v.id('_storage')),
    expiresAt: v.number(),
    reportId: v.optional(v.id('gameFeedback')),
  })
    .index('byOwnerRequest', ['owner', 'requestId'])
    .index('byOwner', ['owner'])
    .index('byExpiry', ['expiresAt']),
  gameFeedbackLimits: defineTable({
    owner: v.string(),
    day: v.number(),
    reports: v.number(),
    uploads: v.number(),
    expiresAt: v.number(),
  })
    .index('byOwnerDay', ['owner', 'day'])
    .index('byOwner', ['owner'])
    .index('byExpiry', ['expiresAt']),
};
