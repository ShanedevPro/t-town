import { defineTable } from 'convex/server';
import { v } from 'convex/values';

export const emailIssueStatus = v.union(
  v.literal('pending'),
  v.literal('confirmed'),
  v.literal('dismissed'),
);
export const emailIssueTables = {
  registrationEmailIssues: defineTable({
    universityId: v.string(),
    domain: v.string(),
    note: v.string(),
    locale: v.union(v.literal('zh'), v.literal('en')),
    status: emailIssueStatus,
    createdAt: v.number(),
    updatedAt: v.number(),
    reviewedBy: v.optional(v.string()),
  })
    .index('byReviewedBy', ['reviewedBy'])
    .index('byStatus', ['status', 'createdAt'])
    .index('bySchoolDomain', ['universityId', 'domain', 'createdAt'])
    .index('byCreatedAt', ['createdAt']),
  registrationEmailIssueReceipts: defineTable({
    key: v.string(),
    reportId: v.id('registrationEmailIssues'),
    expiresAt: v.number(),
  })
    .index('byKey', ['key'])
    .index('byExpiry', ['expiresAt']),
  registrationEmailIssueLimits: defineTable({
    key: v.string(),
    count: v.number(),
    expiresAt: v.number(),
  })
    .index('byKey', ['key'])
    .index('byExpiry', ['expiresAt']),
};
