import { v } from 'convex/values';
import { internalMutation, internalQuery, type DatabaseReader } from './_generated/server';
import type { Id } from './_generated/dataModel';
import { exactEmailDomain } from '../shared/schoolRegistry';
import { belongsToTtown } from './schoolRegistry/town';
import { petAdventureTables } from './petAdventure/schema';
import { townDailyTables } from './campus/townDailySchema';

const townTables = [
  'studentProfiles',
  'forumPosts',
  'forumReplies',
  'forumNotices',
  'forumReports',
  ...Object.keys(townDailyTables),
  'campusSocialProfiles',
  'campusSocialSignals',
  'campusSocialResponses',
  'campusSocialTasks',
  'campusSocialContacts',
  'campusSocialContactGreetings',
  'campusSocialReports',
  'campusSocialBlocks',
  'campusSocialThreads',
  'campusSocialMessages',
  'campusSocialSkips',
  'campusSocialAuditLogs',
  'campusSocialDailyLimits',
  'campusOnboarding',
  'campusNpcChatSessions',
  'campusNpcChatMessages',
  'campusNpcChatTurns',
  ...Object.keys(petAdventureTables),
  'worldStatus',
];

// Dynamic table iteration is confined to this migration. No identifiers or content
// references are rewritten. Both scan and apply consume this same row plan.
async function rowPlan(db: DatabaseReader, table: string, row: any) {
  const patch: Record<string, unknown> = {};
  const conflicts: string[] = [];
  let admission: any = null;
  if (table === 'worldStatus' && row.universityId !== 'thu_town')
    return { patch, conflicts, admission };
  let eligible =
    belongsToTtown(row) ||
    ['thu_pku_alliance', 'ttown'].includes(row.allianceId) ||
    ['thu_town', 'pku_town'].includes(row.requesterUniversityId) ||
    ['thu_town', 'pku_town'].includes(row.ownerUniversityId);
  if (!eligible && table.startsWith('pet') && row.ownerTokenIdentifier) {
    const profiles = await db
      .query('studentProfiles')
      .withIndex('byTokenIdentifier', (q) => q.eq('tokenIdentifier', row.ownerTokenIdentifier))
      .collect();
    eligible = profiles.some(belongsToTtown);
  }
  if (!eligible && table === 'townDailySourceUses') {
    const edition = await db.get(row.editionId as Id<'townDailyEditions'>);
    eligible = !!edition && belongsToTtown(edition);
  }
  if (!eligible) return { patch, conflicts, admission };
  if (!row.townId) patch.townId = 'ttown';
  if (row.allianceId === 'thu_pku_alliance') patch.allianceId = 'ttown';
  if (table === 'townDailyEditions') {
    const thu = await db
      .query('townDailyEditions')
      .withIndex('byCampusDate', (q) => q.eq('universityId', 'thu_town').eq('dateKey', row.dateKey))
      .collect();
    const historical = row.universityId !== 'thu_town' && thu.length > 0;
    if (row.historical !== historical) patch.historical = historical;
  }
  if (table !== 'studentProfiles') return { patch, conflicts, admission };
  const existing = await db
    .query('accountAdmissions')
    .withIndex('byAccount', (q) => q.eq('tokenIdentifier', row.tokenIdentifier))
    .unique();
  if (existing) return { patch, conflicts, admission };
  const domain = exactEmailDomain(row.verifiedEmail ?? '');
  if (!domain || row.stage === 'visitor' || !row.campusId || !row.nickname) {
    conflicts.push('No completed verified profile; no admission');
    return { patch, conflicts, admission };
  }
  const mapping = await db
    .query('schoolEmailDomains')
    .withIndex('byDomain', (q) => q.eq('domain', domain))
    .unique();
  const schoolId = row.homeUniversityId ?? mapping?.schoolId ?? row.universityId;
  const school = await db
    .query('schools')
    .withIndex('bySchoolId', (q) => q.eq('schoolId', schoolId))
    .unique();
  const profiles = await db
    .query('studentProfiles')
    .withIndex('byTokenIdentifier', (q) => q.eq('tokenIdentifier', row.tokenIdentifier))
    .collect();
  const legacyPku = domain === 'pku.org.cn' && schoolId === 'pku_town';
  if (
    !school ||
    (mapping?.schoolId && mapping.schoolId !== schoolId) ||
    (!legacyPku && (!mapping?.schoolId || mapping.associationStatus !== 'direct')) ||
    profiles.some((p) => p.homeUniversityId && p.homeUniversityId !== schoolId)
  ) {
    conflicts.push('Missing, ambiguous, or conflicting school association; no admission');
    return { patch, conflicts, admission };
  }
  const email = row.verifiedEmail.trim().toLowerCase();
  const [emailInvites, accountInvites] = await Promise.all([
    db
      .query('campusBetaInvites')
      .withIndex('byEmail', (q) => q.eq('email', email))
      .collect(),
    db
      .query('campusBetaInvites')
      .withIndex('byTokenIdentifier', (q) => q.eq('tokenIdentifier', row.tokenIdentifier))
      .collect(),
  ]);
  // Existing completed profiles evidence prior admission. Waiting-list records
  // are intentionally absent from townTables and can never create admissions.
  admission = {
    tokenIdentifier: row.tokenIdentifier,
    townId: 'ttown',
    verifiedEmail: email,
    verifiedEmailDomain: domain,
    homeUniversityId: schoolId,
    approvedDomainRevision: mapping?.status === 'approved' ? mapping.revision : 0,
    admittedAt: row.createdAt,
    status: [...emailInvites, ...accountInvites].some((i) => i.status === 'revoked')
      ? 'revoked'
      : 'active',
    source: 'legacy_migration',
    updatedAt: Date.now(),
  };
  return { patch, conflicts, admission };
}
async function pageFor(db: DatabaseReader, args: { table: string; cursor?: string }) {
  if (!townTables.includes(args.table)) throw new Error('Unsupported migration table.');
  return (db as any).query(args.table).paginate({ cursor: args.cursor ?? null, numItems: 100 });
}
const args = { table: v.string(), cursor: v.optional(v.string()) };
export const scan = internalQuery({
  args,
  handler: async (ctx, args) => {
    const page = await pageFor(ctx.db, args),
      changes = [],
      conflicts = [];
    for (const row of page.page) {
      const plan = await rowPlan(ctx.db, args.table, row);
      if (Object.keys(plan.patch).length || plan.admission)
        changes.push({
          id: row._id,
          legacyUniversityId: row.universityId,
          patch: plan.patch,
          admission: plan.admission
            ? { schoolId: plan.admission.homeUniversityId, status: plan.admission.status }
            : null,
        });
      for (const reason of plan.conflicts) conflicts.push({ id: row._id, reason });
    }
    return {
      table: args.table,
      scanned: page.page.length,
      changes,
      conflicts,
      isDone: page.isDone,
      cursor: page.continueCursor,
    };
  },
});
export const apply = internalMutation({
  args,
  handler: async (ctx, args) => {
    const page = await pageFor(ctx.db, args);
    let patched = 0,
      admissionsInserted = 0;
    const conflicts = [];
    const plans = await Promise.all(page.page.map((row: any) => rowPlan(ctx.db, args.table, row)));
    if (plans.some((plan) => plan.conflicts.length)) {
      throw new Error('Migration conflicts remain. Review the dry-run before applying this page.');
    }
    for (let i = 0; i < page.page.length; i++) {
      const row = page.page[i],
        plan = plans[i];
      if (Object.keys(plan.patch).length) {
        await ctx.db.patch(row._id, plan.patch);
        patched++;
      }
      if (plan.admission) {
        await ctx.db.insert('accountAdmissions', plan.admission);
        admissionsInserted++;
      }
      for (const reason of plan.conflicts) conflicts.push({ id: row._id, reason });
    }
    return {
      table: args.table,
      scanned: page.page.length,
      patched,
      admissionsInserted,
      conflicts,
      isDone: page.isDone,
      cursor: page.continueCursor,
    };
  },
});
export const tables = internalQuery({ args: {}, handler: () => townTables });
