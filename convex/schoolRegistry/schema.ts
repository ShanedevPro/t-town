import { defineTable } from 'convex/server';
import { v } from 'convex/values';
export const domainEvidence = v.object({
  url: v.string(),
  title: v.string(),
  checkedDate: v.optional(v.string()),
  excerpt: v.string(),
  sourceId: v.optional(v.string()),
  publishedDate: v.optional(v.string()),
  updatedDate: v.optional(v.string()),
  researchPass: v.optional(v.number()),
  inspectionStatus: v.optional(v.string()),
  inspectionMethod: v.optional(v.string()),
  sourceOrigin: v.optional(v.string()),
  limitations: v.optional(v.string()),
  supports: v.optional(v.string()),
});
export const domainStatus = v.union(
  v.literal('pending'),
  v.literal('approved'),
  v.literal('suspended'),
);
export const associationStatus = v.union(v.literal('direct'), v.literal('ambiguous'));
export const registryTables = {
  schools: defineTable({
    schoolId: v.string(),
    nameZh: v.string(),
    nameEn: v.string(),
    aliases: v.array(v.string()),
    registrationEnabled: v.boolean(),
    revision: v.number(),
    updatedAt: v.number(),
  }).index('bySchoolId', ['schoolId']),
  schoolEmailDomains: defineTable({
    domain: v.string(),
    schoolId: v.optional(v.string()),
    audience: v.array(v.string()),
    evidence: v.array(domainEvidence),
    evidenceStrength: v.string(),
    researchStatus: v.string(),
    associationStatus,
    status: domainStatus,
    revision: v.number(),
    notes: v.optional(v.string()),
    lastResearchImport: v.optional(v.string()),
    updatedAt: v.number(),
  })
    .index('byDomain', ['domain'])
    .index('bySchool', ['schoolId'])
    .index('byStatus', ['status']),
  schoolRegistryAudit: defineTable({
    entityKey: v.string(),
    administrator: v.string(),
    at: v.number(),
    reason: v.string(),
    before: v.optional(v.string()),
    after: v.string(),
  })
    .index('byAdministrator', ['administrator'])
    .index('byEntityAt', ['entityKey', 'at'])
    .index('byAt', ['at']),
  accountAdmissions: defineTable({
    tokenIdentifier: v.string(),
    townId: v.literal('ttown'),
    verifiedEmail: v.string(),
    verifiedEmailDomain: v.string(),
    homeUniversityId: v.string(),
    approvedDomainRevision: v.number(),
    admittedAt: v.number(),
    status: v.union(v.literal('active'), v.literal('revoked')),
    source: v.union(v.literal('registration'), v.literal('legacy_migration'), v.literal('email_invitation')),
    invitationRevision: v.optional(v.number()),
    updatedAt: v.number(),
  })
    .index('byAccount', ['tokenIdentifier'])
    .index('byEmail', ['verifiedEmail']),
};
