/** Local preview fixtures. No content/provenance is shipped to the client. */
import { ConvexError, v } from 'convex/values';
import { internalMutation, internalQuery, query } from './_generated/server';
import { isProtectedDeploymentEnv } from './campus/env';
import { registrationUniversities } from '../shared/registrationUniversities';

export const DATASET = 'signal-starter-v1';
export const schools = ['thu_town', 'pku_town', 'ruc', 'bnu', 'buaa', 'bupt'];
export function starterPrefix(generation: string) {
  return `demo:${generation}:${DATASET}:`;
}
export function assertLocalStarterEnvironment(env = process.env) {
  const generation = env.TTOWN_LOCAL_PREVIEW_GENERATION || env.TTOWN_STARTER_PREVIEW_GENERATION;
  if (
    env.TTOWN_ENV !== 'development' || isProtectedDeploymentEnv(env) ||
    env.TTOWN_ALLOW_SIMULATED_IDENTITY !== 'true' ||
    env.TTOWN_STARTER_RESIDENTS_ENABLED !== 'true' || !generation
  ) throw new ConvexError('Starter residents are available only in an explicitly enabled local preview.');
  return generation;
}
function enabled() {
  try { return assertLocalStarterEnvironment(); } catch { return null; }
}
export const runtime = internalQuery({
  args: {},
  handler: () => ({
    generation: assertLocalStarterEnvironment(),
    adminEmail: process.env.TTOWN_ADMIN_EMAILS?.split(/[\s,]+/).filter(Boolean)[0],
  }),
});

// Reserved .test domains give fictional accounts real registration/admission
// behavior without approving or altering any university's actual email domain.
export const prepareDomains = internalMutation({
  args: { generation: v.string() },
  handler: async (ctx, args) => {
    if (assertLocalStarterEnvironment() !== args.generation) throw new ConvexError('Expired preview generation.');
    const ids = [];
    for (const schoolId of schools) {
      const school = await ctx.db.query('schools').withIndex('bySchoolId', q => q.eq('schoolId', schoolId)).unique();
      if (!school?.registrationEnabled) throw new ConvexError('Import and enable the existing school registry first.');
      const domain = `${schoolId.replaceAll('_', '-')}.${DATASET}.test`;
      const previous = await ctx.db.query('schoolEmailDomains').withIndex('byDomain', q => q.eq('domain', domain)).unique();
      if (previous && (previous.schoolId !== schoolId || previous.notes !== DATASET || previous.status !== 'approved'))
        throw new ConvexError('Fixture domain collision; no existing domain was changed.');
      const id = previous?._id ?? await ctx.db.insert('schoolEmailDomains', {
        domain, schoolId, audience: ['student'], evidence: [],
        evidenceStrength: 'local_test_fixture', researchStatus: 'local_test_fixture',
        associationStatus: 'direct', status: 'approved', notes: DATASET, revision: 1, updatedAt: Date.now(),
      });
      ids.push({ id, domain, schoolId });
    }
    return ids;
  },
});

export const actors = query({
  args: {},
  handler: async (ctx) => {
    const generation = enabled();
    if (!generation) return null;
    const prefix = starterPrefix(generation);
    const profiles = await ctx.db.query('studentProfiles').collect();
    const result = [];
    for (const p of profiles.filter(p => p.tokenIdentifier.startsWith(prefix))) {
      const admission = await ctx.db.query('accountAdmissions').withIndex('byAccount', q => q.eq('tokenIdentifier', p.tokenIdentifier)).unique();
      if (admission?.status !== 'active') continue;
      const school = registrationUniversities.find(s => s.id === p.homeUniversityId);
      result.push({ token: p.tokenIdentifier, email: p.verifiedEmail!, nickname: p.nickname,
        schoolId: p.homeUniversityId!, schoolZh: school?.zh ?? '', schoolEn: school?.en ?? '' });
    }
    return { generation, actors: result.sort((a,b) => a.token.localeCompare(b.token)) };
  },
});

const ownedTables = [
  'studentProfiles', 'accountAdmissions', 'townRegistrations', 'betaCodeAttempts',
  'campusSocialProfiles', 'campusSocialSignals', 'campusSocialThreads', 'campusSocialMessages',
  'campusSocialSkips', 'campusSocialDailyLimits', 'campusSocialAuditLogs', 'campusSocialBlocks',
  'campusSocialReports', 'forumPosts', 'forumReplies', 'forumNotices', 'forumReports',
  'betaAccessAudit', 'campusOnboarding',
];
const tokenFields = ['tokenIdentifier', 'ownerTokenIdentifier', 'authorToken', 'recipientToken',
  'reporterToken', 'actorTokenIdentifier', 'fromTokenIdentifier', 'toTokenIdentifier',
  'requesterTokenIdentifier', 'targetTokenIdentifier', 'senderTokenIdentifier',
  'blockerTokenIdentifier', 'blockedTokenIdentifier', 'reporterTokenIdentifier',
  'targetOwnerTokenIdentifier', 'administrator', 'target'];
export const inventory = internalQuery({
  args: {},
  handler: async (ctx) => {
    assertLocalStarterEnvironment();
    const result: Record<string, any[]> = {};
    for (const table of ownedTables) result[table] = await (ctx.db as any).query(table).collect();
    result.schoolEmailDomains = await ctx.db.query('schoolEmailDomains').collect();
    return result;
  },
});
export const registration = internalQuery({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const generation = assertLocalStarterEnvironment();
    if (!args.token.startsWith(starterPrefix(generation))) throw new ConvexError('Not a starter account.');
    return ctx.db.query('townRegistrations').withIndex('byAccount', q => q.eq('tokenIdentifier', args.token)).unique();
  },
});

// An explicitly requested fictional timeline for local starter content only.
// Database _creationTime remains the actual import time. Normal Forum writes
// continue to use the clock; this internal helper never changes their behavior.
const timelineFields = {
  requestId: v.string(), authorToken: v.string(), createdAt: v.number(),
  expectedCreatedAt: v.number(), expectedUpdatedAt: v.number(),
};
export const staggerForum = internalMutation({
  args: {
    generation: v.string(), dryRun: v.boolean(),
    posts: v.array(v.object({ id: v.id('forumPosts'), ...timelineFields })),
    replies: v.array(v.object({ id: v.id('forumReplies'), ...timelineFields })),
  },
  handler: async (ctx, args) => {
    if (assertLocalStarterEnvironment() !== args.generation) throw new ConvexError('Expired preview generation.');
    const prefix = starterPrefix(args.generation);
    const patches: { id: any; createdAt: number; updatedAt?: number }[] = [];
    const postTimes = new Map(args.posts.map(p => [p.id, p.createdAt]));
    const replyTimes = new Map(args.replies.map(r => [r.id, r.createdAt]));
    const ids = new Set<string>();
    const now = Date.now();
    for (const entry of [...args.posts, ...args.replies]) {
      const row = await ctx.db.get(entry.id);
      if (ids.has(entry.id) || !row || row.authorToken !== entry.authorToken ||
        !entry.authorToken.startsWith(prefix) || !/^resident-(0[1-9]|1[0-2])$/.test(entry.authorToken.slice(prefix.length)) ||
        row.requestId !== entry.requestId || !entry.requestId.startsWith(`${DATASET}:`) ||
        row.edited || row.visibility !== 'visible') throw new ConvexError('Not an unchanged imported starter record.');
      ids.add(entry.id);
      if (row.createdAt !== entry.expectedCreatedAt || row.updatedAt !== entry.expectedUpdatedAt)
        throw new ConvexError('Starter content changed since the timeline was prepared.');
      if (!Number.isSafeInteger(entry.createdAt) || entry.createdAt <= 0 || entry.createdAt > now ||
        entry.createdAt > row._creationTime || row._creationTime - entry.createdAt > 24 * 60 * 60 * 1000)
        throw new ConvexError('Starter timeline must be within the day before its actual import.');
      // Retain the real last-write timestamp, including reply-count updates.
      if (row.createdAt !== entry.createdAt) patches.push({ id: entry.id, createdAt: entry.createdAt });
    }
    for (const entry of args.replies) {
      const reply = await ctx.db.get(entry.id);
      const post = reply && await ctx.db.get(reply.postId);
      if (!reply || !post || !post.authorToken?.startsWith(prefix) || !postTimes.has(post._id) ||
        entry.createdAt <= postTimes.get(post._id)!) throw new ConvexError('Starter replies must follow their imported post.');
      if (reply.replyToId) {
        const target = await ctx.db.get(reply.replyToId);
        if (!target || target.postId !== reply.postId || entry.createdAt <= (replyTimes.get(target._id) ?? target.createdAt))
          throw new ConvexError('Starter replies must follow their reply target.');
      }
      const notices = await ctx.db.query('forumNotices').withIndex('byReply', q => q.eq('replyId', entry.id)).collect();
      for (const notice of notices) {
        if (!notice.recipientToken.startsWith(prefix) || notice.postId !== reply.postId)
          throw new ConvexError('Preserve notices belonging to other accounts.');
        if (notice.createdAt !== entry.createdAt) patches.push({ id: notice._id, createdAt: entry.createdAt });
      }
    }
    // Validate the whole batch before applying any changes.
    if (!args.dryRun) for (const { id, ...patch } of patches) await ctx.db.patch(id, patch);
    return { dryRun: args.dryRun, changed: patches.length, posts: args.posts.length, replies: args.replies.length };
  },
});

export const cleanup = internalMutation({
  args: { generation: v.string(), dryRun: v.boolean() },
  handler: async (ctx, args) => {
    if (assertLocalStarterEnvironment() !== args.generation) throw new ConvexError('Expired preview generation.');
    const prefix = starterPrefix(args.generation);
    const rows: Record<string, any[]> = {};
    for (const table of ownedTables) rows[table] = await (ctx.db as any).query(table).collect();
    const owned = (r: any) => tokenFields.some(f => typeof r[f] === 'string' && r[f].startsWith(prefix));
    const posts = new Set(rows.forumPosts.filter(owned).map(r => r._id));
    const threads = new Set(rows.campusSocialThreads.filter(owned).map(r => r._id));
    const foreign = [
      ...rows.forumReplies.filter(r => posts.has(r.postId) && !owned(r)),
      ...rows.forumReplies.filter(r => owned(r) && !posts.has(r.postId)),
      ...rows.forumNotices.filter(r => posts.has(r.postId) && !owned(r)),
      ...rows.forumReports.filter(r => posts.has(r.postId) && !owned(r)),
      ...rows.campusSocialMessages.filter(r => threads.has(r.threadId) && !owned(r)),
      ...Object.entries(rows).filter(([table]) => table.startsWith('campusSocial')).flatMap(([,list]) =>
        list.filter(r => owned(r) && tokenFields.some(f => f.endsWith('TokenIdentifier') && typeof r[f] === 'string' && !r[f].startsWith(prefix)))),
    ];
    if (foreign.length) throw new ConvexError('Other accounts reference this dataset. Preserve them; cleanup was not applied.');
    const selected: Record<string, any[]> = {};
    for (const [table, list] of Object.entries(rows)) selected[table] = list.filter(owned);
    selected.schoolEmailDomains = (await ctx.db.query('schoolEmailDomains').collect())
      .filter(r => r.notes === DATASET && !rows.studentProfiles.some(p =>
        !p.tokenIdentifier.startsWith(prefix) && p.verifiedEmailDomain === r.domain));
    const counts = Object.fromEntries(Object.entries(selected).map(([t,list]) => [t,list.length]));
    if (!args.dryRun) for (const list of Object.values(selected)) for (const row of list) await ctx.db.delete(row._id);
    return { dryRun: args.dryRun, counts };
  },
});

// Remove the explicitly created browser-QA conversation without resetting the
// resident cards, Forum data, or any conversations a person started manually.
export const cleanupQaThread = internalMutation({
  args: { generation: v.string(), threadId: v.id('campusSocialThreads') },
  handler: async (ctx, args) => {
    if (assertLocalStarterEnvironment() !== args.generation) throw new ConvexError('Expired preview generation.');
    const prefix = starterPrefix(args.generation);
    const thread = await ctx.db.get(args.threadId);
    if (!thread) return { removed: 0 };
    if (!thread.requestId?.startsWith('starter-qa:') ||
      !thread.ownerTokenIdentifier.startsWith(prefix) || !thread.requesterTokenIdentifier.startsWith(prefix))
      throw new ConvexError('This conversation is not owned by starter browser QA.');
    const messages = await ctx.db.query('campusSocialMessages')
      .withIndex('byThreadCreatedAt', q => q.eq('threadId', args.threadId)).collect();
    if (messages.some(m => !m.senderTokenIdentifier.startsWith(prefix))) throw new ConvexError('Preserve other accounts.');
    const audits = (await ctx.db.query('campusSocialAuditLogs').collect())
      .filter(r => r.targetId === args.threadId && r.actorTokenIdentifier.startsWith(prefix));
    for (const row of [...messages, ...audits]) await ctx.db.delete(row._id);
    await ctx.db.delete(args.threadId);
    return { removed: messages.length + audits.length + 1 };
  },
});
