import { jest } from '@jest/globals';
import { convexTest } from 'convex-test';
import schema from './schema';
import { api, internal } from './_generated/api';
import type { Id } from './_generated/dataModel';

const modules = {
  './_generated/server.js': () => import('./_generated/server.js'),
  './campusAccountDeletion.ts': () => import('./campusAccountDeletion'),
  './gameFeedback.ts': () => import('./gameFeedback'),
  './registrationEmailIssues.ts': () => import('./registrationEmailIssues'),
  './schoolRegistry.ts': () => import('./schoolRegistry'),
};
const makeTest = () => convexTest(schema, modules);
type Test = ReturnType<typeof makeTest>;
const token = 'https://clerk.test|user_admin';
const neighborToken = token + '2';
const email = 'release-qa@mails.tsinghua.edu.cn';
const previousEnv = { ...process.env };
beforeEach(() => {
  jest.useFakeTimers().setSystemTime(new Date('2026-10-11T12:00:00Z'));
  process.env.TTOWN_ENV = 'development';
  process.env.CLERK_JWT_ISSUER_DOMAIN = 'https://clerk.test';
  process.env.TTOWN_ADMIN_EMAILS = email + ',neighbor@mails.tsinghua.edu.cn';
});
afterEach(() => jest.useRealTimers());
afterAll(() => { process.env = previousEnv; });
function admin(t: Test, neighbor = false) {
  return t.withIdentity({ subject: neighbor ? 'user_admin2' : 'user_admin',
    tokenIdentifier: neighbor ? neighborToken : token,
    email: neighbor ? 'neighbor@mails.tsinghua.edu.cn' : email, emailVerified: true });
}
async function deletionJob(t: Test, phase: 'coreIdentity' | 'invite' = 'coreIdentity') {
  return t.run(ctx => ctx.db.insert('campusAccountDeletionJobs', {
    clerkUserId: 'user_admin', tokenIdentifier: token, email, universityId: 'thu_town',
    nicknameSnapshot: 'Administrator', status: 'processing', phase, playerIds: [], retryCount: 0,
    requestedAt: Date.now(), clerkDeletedAt: Date.now(), updatedAt: Date.now(),
    ...(phase === 'invite' ? { betaAccessAuditCursor: 'complete' } : {}),
  }));
}
async function records(t: Test) {
  return t.run(async ctx => ({
    feedback: await ctx.db.query('gameFeedback').collect(),
    issues: await ctx.db.query('registrationEmailIssues').collect(),
    audit: await ctx.db.query('schoolRegistryAudit').collect(),
    schools: await ctx.db.query('schools').collect(),
  }));
}

test('completed administrator deletion drains multiple real review records without changing other content or administrators', async () => {
  const t = makeTest();
  await t.run(ctx => ctx.db.insert('schools', {
    schoolId: 'thu_town', nameZh: '清华大学', nameEn: 'Tsinghua University', aliases: [],
    registrationEnabled: true, revision: 1, updatedAt: Date.now(),
  }));
  for (let i = 0; i < 3; i++) {
    const reviewer = admin(t, i === 2);
    const feedbackId = await t.run(ctx => ctx.db.insert('gameFeedback', {
      owner: `https://clerk.test|other_reporter_${i}`, universityId: 'thu_town', requestId: `report-${i}`,
      kind: 'bug', description: `Other student's report ${i}`,
      diagnostics: { release: 'test', screen: 'map', locale: 'en', device: 'desktop' },
      status: 'pending', revision: 1, createdAt: Date.now() - 100, updatedAt: Date.now() - 100,
    }));
    await reviewer.mutation(api.gameFeedback.review, {
      reportId: feedbackId, status: 'resolved', note: `Review decision ${i}`, expectedRevision: 1,
    });
    const issue = await t.mutation(internal.registrationEmailIssues.submitInternal, {
      input: { universityId: 'buaa', domain: 'missing.buaa.edu.cn', note: `Other student's mailbox ${i}`,
        locale: 'zh', requestId: `b1bb14a1-9abc-4123-9abc-01234567890${i}` }, sourceHash: 'a'.repeat(64),
    });
    await reviewer.mutation(api.registrationEmailIssues.review, {
      reportId: issue.receiptId as Id<'registrationEmailIssues'>, status: 'confirmed',
    });
    await reviewer.mutation(api.schoolRegistry.editSchool, {
      schoolId: 'thu_town', expectedRevision: i + 1, registrationEnabled: i % 2 === 1,
      reason: `Synthetic review decision ${i}`,
    });
  }
  const before = await records(t);
  expect(before.feedback.filter(row => row.reviewedBy === token)).toHaveLength(2);
  expect(before.issues.filter(row => row.reviewedBy === token)).toHaveLength(2);
  expect(before.audit.filter(row => row.administrator === token)).toHaveLength(2);
  const jobId = await deletionJob(t);
  let adminPhaseBatches = 0, sawAdminCompletion = false, completed = false;
  for (let batch = 0; batch < 100; batch++) {
    const job = await t.run(ctx => ctx.db.get(jobId));
    if (!job) { completed = true; break; }
    expect(job.status).toBe('processing');
    if (job.phase === 'adminRecords') adminPhaseBatches++;
    await t.mutation(internal.campusAccountDeletion.runAccountDeletionBatch, { jobId });
    const next = await t.run(ctx => ctx.db.get(jobId));
    if (job.phase === 'adminRecords' && next?.phase === 'profiles') {
      const cleaned = await records(t);
      expect(cleaned.feedback.some(row => row.reviewedBy === token)).toBe(false);
      expect(cleaned.issues.some(row => row.reviewedBy === token)).toBe(false);
      expect(cleaned.audit.some(row => row.administrator === token)).toBe(false);
      sawAdminCompletion = true;
    }
  }
  expect(completed).toBe(true);
  expect(sawAdminCompletion).toBe(true);
  expect(adminPhaseBatches).toBeGreaterThan(6);
  const after = await records(t);
  expect(after.feedback).toEqual(before.feedback.map(row => row.reviewedBy === token
    ? { ...row, reviewedBy: 'deleted-account' } : row));
  expect(after.issues).toEqual(before.issues.map(row => row.reviewedBy === token
    ? { ...row, reviewedBy: 'deleted-account' } : row));
  expect(after.audit).toEqual(before.audit.map(row => row.administrator === token
    ? { ...row, administrator: 'deleted-account' } : row));
  expect(after.schools).toEqual(before.schools);
});

test('jobs already past adminRecords do not reconcile old attribution records', async () => {
  const t = makeTest();
  const recordId = await t.run(ctx => ctx.db.insert('registrationEmailIssues', {
    universityId: 'buaa', domain: 'missing.buaa.edu.cn', note: 'Existing report', locale: 'zh',
    status: 'confirmed', createdAt: Date.now(), updatedAt: Date.now(), reviewedBy: token,
  }));
  const before = await t.run(ctx => ctx.db.get(recordId));
  const jobId = await deletionJob(t, 'invite');
  await t.mutation(internal.campusAccountDeletion.runAccountDeletionBatch, { jobId });
  expect(await t.run(ctx => ctx.db.get(jobId))).toBeNull();
  expect(await t.run(ctx => ctx.db.get(recordId))).toEqual(before);
});
