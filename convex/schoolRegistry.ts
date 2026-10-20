import { ConvexError, v } from 'convex/values';
import { query, mutation, internalQuery, internalMutation } from './_generated/server';
import { campusIdentityArgValidators as identity, requireAdminActor } from './campus/identity';
import { registrationUniversities } from '../shared/registrationUniversities';
import { exactEmailDomain } from '../shared/schoolRegistry';
import { domainEvidence, domainStatus, associationStatus } from './schoolRegistry/schema';
import { publicRegistry, classifyRegistrationEmail, accountAccess } from './schoolRegistry/access';
import { planDomainImport, researchImportVersion } from './schoolRegistry/reviewedImport';
export const publicSnapshot = query({ args: {}, handler: (ctx) => publicRegistry(ctx.db) });
export const checkEmail = query({
  args: { email: v.string(), schoolId: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const classification = await classifyRegistrationEmail(ctx.db, args.email);
    return {
      eligible:
        classification.status === 'supported' &&
        (!args.schoolId || classification.homeUniversityId === args.schoolId),
      classification,
    };
  },
});
export const resolveAccountInternal = internalQuery({
  args: { token: v.string(), email: v.string() },
  handler: (ctx, args) => accountAccess(ctx.db, args.token, args.email),
});
export const adminList = query({
  args: identity,
  handler: async (ctx, args) => {
    await requireAdminActor(ctx, args);
    return {
      schools: await ctx.db.query('schools').collect(),
      domains: await ctx.db.query('schoolEmailDomains').collect(),
      audit: await ctx.db.query('schoolRegistryAudit').withIndex('byAt').order('desc').take(200),
    };
  },
});
function reason(value: string) {
  const s = value.trim();
  if (s.length < 3 || s.length > 1000)
    throw new ConvexError('A review reason (3–1000 characters) is required.');
  return s;
}
const domainArgs = {
  ...identity,
  id: v.optional(v.id('schoolEmailDomains')),
  expectedRevision: v.optional(v.number()),
  domain: v.string(),
  schoolId: v.optional(v.string()),
  audience: v.array(v.string()),
  researchStatus: v.string(),
  evidenceStrength: v.string(),
  evidence: v.array(domainEvidence),
  associationStatus,
  status: domainStatus,
  reason: v.string(),
  notes: v.optional(v.string()),
};
export const editDomain = mutation({
  args: domainArgs,
  handler: async (ctx, args) => {
    const admin = await requireAdminActor(ctx, args),
      why = reason(args.reason),
      domain = args.domain.trim().toLowerCase();
    if (exactEmailDomain(`account@${domain}`) !== domain || domain.length > 253)
      throw new ConvexError('Enter an exact email domain without @ or wildcards.');
    const existing = args.id ? await ctx.db.get(args.id) : null;
    if (args.id && !existing) throw new ConvexError('Domain no longer exists.');
    if (existing && existing.revision !== args.expectedRevision)
      throw new ConvexError(
        'REVISION_CONFLICT: Another administrator changed this record. Reload before saving.',
      );
    const duplicate = await ctx.db
      .query('schoolEmailDomains')
      .withIndex('byDomain', (q) => q.eq('domain', domain))
      .unique();
    if (duplicate && duplicate._id !== args.id)
      throw new ConvexError('This exact domain already has a mapping.');
    const school = args.schoolId
      ? await ctx.db
          .query('schools')
          .withIndex('bySchoolId', (q) => q.eq('schoolId', args.schoolId!))
          .unique()
      : null;
    if (args.schoolId && !school) throw new ConvexError('Unknown school ID.');
    if (
      args.audience.length < 1 ||
      args.audience.some(
        (a) =>
          !['student', 'staff', 'alumni', 'mixed', 'unknown', 'affiliated_institution'].includes(a),
      )
    )
      throw new ConvexError('Choose a valid audience.');
    if (
      args.evidence.length > 20 ||
      args.evidence.some((e) => !/^https?:\/\//.test(e.url) || !e.title.trim() || !e.excerpt.trim())
    )
      throw new ConvexError('Each evidence source needs a URL, title, and excerpt.');
    if (
      args.status === 'approved' &&
      (!school || args.associationStatus !== 'direct' || !args.evidence.length)
    )
      throw new ConvexError(
        'Approval requires an evidenced, unambiguous school association and a source.',
      );
    const value = {
      domain,
      schoolId: args.schoolId,
      audience: args.audience,
      evidence: args.evidence,
      evidenceStrength: args.evidenceStrength,
      researchStatus: args.researchStatus,
      associationStatus: args.associationStatus,
      status: args.status,
      notes: args.notes,
      revision: (existing?.revision ?? 0) + 1,
      updatedAt: Date.now(),
    };
    const id = existing ? existing._id : await ctx.db.insert('schoolEmailDomains', value);
    if (existing) await ctx.db.patch(id, value);
    await ctx.db.insert('schoolRegistryAudit', {
      entityKey: `domain:${domain}`,
      administrator: admin.tokenIdentifier,
      at: Date.now(),
      reason: why,
      before: existing ? JSON.stringify(existing) : undefined,
      after: JSON.stringify(value),
    });
    return { id, revision: value.revision };
  },
});
export const editSchool = mutation({
  args: {
    ...identity,
    schoolId: v.string(),
    expectedRevision: v.number(),
    registrationEnabled: v.boolean(),
    reason: v.string(),
  },
  handler: async (ctx, args) => {
    const admin = await requireAdminActor(ctx, args),
      why = reason(args.reason);
    const school = await ctx.db
      .query('schools')
      .withIndex('bySchoolId', (q) => q.eq('schoolId', args.schoolId))
      .unique();
    if (!school) throw new ConvexError('Unknown school.');
    if (school.revision !== args.expectedRevision)
      throw new ConvexError('REVISION_CONFLICT: Reload the school record.');
    const after = {
      registrationEnabled: args.registrationEnabled,
      revision: school.revision + 1,
      updatedAt: Date.now(),
    };
    await ctx.db.patch(school._id, after);
    await ctx.db.insert('schoolRegistryAudit', {
      entityKey: `school:${args.schoolId}`,
      administrator: admin.tokenIdentifier,
      at: Date.now(),
      reason: why,
      before: JSON.stringify(school),
      after: JSON.stringify({ ...school, ...after }),
    });
  },
});
export const setAccountAccess = mutation({
  args: {
    ...identity,
    token: v.string(),
    status: v.union(v.literal('active'), v.literal('revoked')),
    reason: v.string(),
  },
  handler: async (ctx, args) => {
    const admin = await requireAdminActor(ctx, args),
      why = reason(args.reason);
    const row = await ctx.db
      .query('accountAdmissions')
      .withIndex('byAccount', (q) => q.eq('tokenIdentifier', args.token))
      .unique();
    if (!row) throw new ConvexError('No admission record.');
    await ctx.db.patch(row._id, { status: args.status, updatedAt: Date.now() });
    await ctx.db.insert('schoolRegistryAudit', {
      entityKey: `account:${args.token}`,
      administrator: admin.tokenIdentifier,
      at: Date.now(),
      reason: why,
      before: JSON.stringify(row),
      after: JSON.stringify({ ...row, status: args.status }),
    });
  },
});
/** Existing records only change in an explicit, revision-checked reviewed update.
 * Startup calls with {} remain insert-only, preserving administrator decisions. */
export const importReviewedRegistry = internalMutation({
  args: {
    dryRun: v.optional(v.boolean()),
    applyReviewedUpdates: v.optional(v.boolean()),
    expectedRevisions: v.optional(v.array(v.object({ domain: v.string(), revision: v.number() }))),
  },
  handler: async (ctx, args) => {
    const current = await ctx.db.query('schoolEmailDomains').collect();
    const plan = planDomainImport(current, args.applyReviewedUpdates === true);
    const existingSchools = await ctx.db.query('schools').collect();
    const schoolIds = new Set(existingSchools.map((s) => s.schoolId));
    const missingSchools = registrationUniversities.filter((s) => !schoolIds.has(s.id));
    const revisions = new Map((args.expectedRevisions ?? []).map((r) => [r.domain, r.revision]));
    if (args.applyReviewedUpdates && !args.dryRun) {
      if (plan.conflicts.length)
        throw new ConvexError(
          'REVIEW_CONFLICT: Administrator changes must be reviewed; no records were changed.',
        );
      if (revisions.size !== (args.expectedRevisions ?? []).length)
        throw new ConvexError('Duplicate expected revisions.');
      for (const change of plan.changes)
        if (revisions.get(change.domain) !== change.expectedRevision)
          throw new ConvexError(
            'REVISION_CONFLICT: Run the dry-run again before applying reviewed changes.',
          );
    }
    const summary = {
      version: researchImportVersion,
      dryRun: Boolean(args.dryRun),
      schoolsInserted: missingSchools.length,
      schools: existingSchools.length + missingSchools.length,
      domainsInserted: plan.domainsInserted,
      domainsUpdated: plan.domainsUpdated,
      domains: plan.domains,
      approved: plan.approved,
      pending: plan.pending,
      suspended: plan.suspended,
      conflicts: plan.conflicts,
      preservedDecisions: plan.preservedDecisions,
      changes: plan.changes.map((c) => ({
        domain: c.domain,
        kind: c.kind,
        expectedRevision: c.expectedRevision,
        beforeStatus: c.before?.status ?? null,
        afterStatus: c.after.status,
        reason: c.reason,
      })),
    };
    if (args.dryRun) return summary;
    const now = Date.now();
    for (const school of missingSchools) {
      const value = {
        schoolId: school.id,
        nameZh: school.zh,
        nameEn: school.en,
        aliases: [...school.aliases],
        registrationEnabled: true,
        revision: 1,
        updatedAt: now,
      };
      await ctx.db.insert('schools', value);
      await ctx.db.insert('schoolRegistryAudit', {
        entityKey: `school:${school.id}`,
        administrator: `system:reviewed-import:${researchImportVersion}`,
        at: now,
        reason: 'Import stable school IDs and bilingual labels without changing game-world access.',
        after: JSON.stringify(value),
      });
    }
    for (const change of plan.changes) {
      const value = { ...change.after, revision: change.expectedRevision + 1, updatedAt: now };
      if (change.before) await ctx.db.patch(change.before._id, value);
      else await ctx.db.insert('schoolEmailDomains', value);
      await ctx.db.insert('schoolRegistryAudit', {
        entityKey: `domain:${change.domain}`,
        administrator: `system:reviewed-import:${researchImportVersion}`,
        at: now,
        reason: change.reason,
        ...(change.before ? { before: JSON.stringify(change.before) } : {}),
        after: JSON.stringify(value),
      });
    }
    return summary;
  },
});
