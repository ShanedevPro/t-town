import { defineTable } from 'convex/server';
import { v } from 'convex/values';
export const betaGrant = v.object({
  source: v.union(v.literal('code'), v.literal('manual'), v.literal('automatic')),
  codeId: v.optional(v.id('townBetaCodes')),
  revision: v.optional(v.number()),
  at: v.number(),
  by: v.optional(v.string()),
});
export const betaTables = {
  // Independent of whether a stored code is enabled. Missing policy means open activation.
  townEntryPolicies: defineTable({
    key: v.literal('ttown'),
    requireInvitationCode: v.boolean(),
    revision: v.number(),
    updatedAt: v.number(),
    updatedBy: v.string(),
  }).index('byKey', ['key']),
  // Private administrator-managed exceptions for one exact email, not a domain.
  townEmailInvitations: defineTable({
    email: v.string(),
    status: v.union(v.literal('allowed'), v.literal('revoked')),
    revision: v.number(),
    createdAt: v.number(),
    updatedAt: v.number(),
    updatedBy: v.string(),
  }).index('byEmail', ['email']),
  // Lifetime usage is independent of registrations, code rotation and deletion.
  townActivationCapacity: defineTable({
    key: v.literal('ttown'),
    limit: v.number(),
    used: v.number(),
    revision: v.number(),
    initializedAt: v.number(),
    updatedAt: v.number(),
    updatedBy: v.string(),
  }).index('byKey', ['key']),
  townRegistrations: defineTable({
    tokenIdentifier: v.string(),
    townId: v.literal('ttown'),
    verifiedEmail: v.string(),
    verifiedEmailDomain: v.string(),
    homeUniversityId: v.string(),
    codeGrant: v.optional(betaGrant),
    accessStatus: v.union(v.literal('waiting'), v.literal('unlocked'), v.literal('revoked')),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('byAccount', ['tokenIdentifier'])
    .index('byEmail', ['verifiedEmail'])
    .index('byStatus', ['accessStatus']),
  townBetaCodes: defineTable({
    key: v.string(),
    digest: v.string(),
    enabled: v.boolean(),
    revision: v.number(),
    createdAt: v.number(),
    updatedAt: v.number(),
    updatedBy: v.string(),
  }).index('byKey', ['key']),
  betaCodeAttempts: defineTable({
    tokenIdentifier: v.string(),
    windowStart: v.number(),
    failures: v.number(),
    updatedAt: v.number(),
  }).index('byAccount', ['tokenIdentifier']),
  betaAccessAudit: defineTable({
    administrator: v.string(),
    action: v.string(),
    target: v.string(),
    reason: v.string(),
    before: v.optional(v.string()),
    after: v.string(),
    at: v.number(),
  })
    .index('byAt', ['at'])
    .index('byTarget', ['target', 'at']),
  profilePortraitUploads: defineTable({
    tokenIdentifier: v.string(),
    storageId: v.id('_storage'),
    status: v.union(v.literal('pending'), v.literal('active')),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('byStorage', ['storageId'])
    .index('byOwner', ['tokenIdentifier']),
};
