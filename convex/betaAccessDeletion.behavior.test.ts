import { jest } from '@jest/globals';
import { convexTest } from 'convex-test';
import { api, internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import schema from './schema';
import { inspectActivationHistory } from './betaAccess/capacity';

const modules = {
  './_generated/server.js': () => import('./_generated/server.js'),
  './campusAccountDeletion.ts': () => import('./campusAccountDeletion'),
  './emailDelivery.ts': () => import('./emailDelivery'),
};
const makeTest = () => convexTest(schema, modules);
type Test = ReturnType<typeof makeTest>;
const email = 'guest+tag@external.test';
const token = 'https://clerk.test|user_guest';
const savedEnv = { ...process.env };
beforeEach(() => {
  process.env.TTOWN_ENV = 'development';
  process.env.CLERK_JWT_ISSUER_DOMAIN = 'https://clerk.test';
  process.env.TTOWN_ADMIN_EMAILS = 'release-qa@mails.tsinghua.edu.cn';
  jest.useFakeTimers().setSystemTime(new Date('2026-10-11T12:00:00Z'));
});
afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); });
afterAll(() => { process.env = savedEnv; });

async function fixture(t: Test, count = 55, phase: 'coreIdentity' | 'invite' | 'worlds' = 'invite') {
  return t.run(async (ctx) => {
    const now = Date.now();
    const invite = { status: 'allowed' as const, revision: 1, createdAt: now, updatedAt: now, updatedBy: 'other-admin' };
    await ctx.db.insert('townEmailInvitations', { ...invite, email });
    const otherInviteId = await ctx.db.insert('townEmailInvitations', { ...invite, email: 'guest@external.test' });
    for (let i = 0; i < count; i++) await ctx.db.insert('betaAccessAudit', {
      administrator: 'other-admin', action: 'email_invitation_allowed', target: `email:${email}`,
      reason: `Approved GUEST+TAG@EXTERNAL.TEST; preserve guest@external.test`,
      before: JSON.stringify({ email, updatedBy: 'other-admin' }),
      after: String.raw`{"nested":["GUEST+TAG\u0040EXTERNAL.TEST"],"email":"guest+tag@external.test"}`,
      at: now + i,
    });
    for (const account of [token, token, 'https://clerk.test|user_other']) await ctx.db.insert('betaAccessAudit', {
      administrator: 'other-admin', action: 'grant', target: account,
      reason: 'Manual grant', after: '{"status":"unlocked"}', at: now + count,
    });
    const otherAuditId = await ctx.db.insert('betaAccessAudit', {
      administrator: 'other-admin', action: 'email_invitation_allowed', target: 'email:guest@external.test',
      reason: 'Unrelated invitation', after: '{"email":"guest@external.test"}', at: now + count + 1,
    });
    const capacityId = await ctx.db.insert('townActivationCapacity', {
      key: 'ttown', limit: 300, used: 2, revision: 1, initializedAt: now, updatedAt: now, updatedBy: 'other-admin',
    });
    const jobId = await ctx.db.insert('campusAccountDeletionJobs', {
      clerkUserId: 'user_guest', tokenIdentifier: token, email: ' GUEST+TAG@EXTERNAL.TEST ',
      universityId: 'thu_town', nicknameSnapshot: 'Guest', status: 'processing', phase,
      playerIds: [], playerRefs: [], retryCount: phase === 'worlds' ? 5 : 0,
      requestedAt: now, clerkDeletedAt: now, updatedAt: now,
    });
    return { jobId, capacityId, otherInvite: await ctx.db.get(otherInviteId), otherAudit: await ctx.db.get(otherAuditId) };
  });
}
async function drain(t: Test, jobId: Id<'campusAccountDeletionJobs'>) {
  for (let i = 0; i < 100; i++) {
    const job = await t.run((ctx) => ctx.db.get(jobId));
    if (!job || job.status === 'failed') return job;
    await t.mutation(internal.campusAccountDeletion.runAccountDeletionBatch, { jobId });
  }
  throw new Error('Deletion did not finish within its bounded batches');
}

test('future deletion scrubs the policy actor even from a legacy finished cursor without changing policy or lifetime usage', async () => {
  const t = makeTest(), f = await fixture(t, 0);
  const policyId = await t.run(async ctx => {
    await ctx.db.patch(f.jobId, { betaAccessAuditCursor: 'complete' });
    return ctx.db.insert('townEntryPolicies', {
      key: 'ttown', requireInvitationCode: false, revision: 7, updatedAt: 1, updatedBy: token,
    });
  });
  expect(await drain(t, f.jobId)).toBeNull();
  const row = await t.run(ctx => ctx.db.get(policyId));
  expect(row).toMatchObject({ requireInvitationCode: false, revision: 7, updatedAt: 1 });
  expect(row?.updatedBy).toMatch(/^deleted-account:/);
  expect((await t.run(ctx => ctx.db.get(f.capacityId)))?.used).toBe(2);
});

test('fully completed deletion scrubs every audit copy and exact invitation without refunding lifetime usage', async () => {
  const t = makeTest(), f = await fixture(t);
  expect((await t.run((ctx) => inspectActivationHistory(ctx.db))).observedUsed).toBe(2);
  expect(await drain(t, f.jobId)).toBeNull();
  const state = await t.run(async (ctx) => ({
    invitations: await ctx.db.query('townEmailInvitations').collect(),
    audit: await ctx.db.query('betaAccessAudit').collect(),
    capacity: await ctx.db.get(f.capacityId),
    history: await inspectActivationHistory(ctx.db),
  }));
  expect(state.invitations).toEqual([f.otherInvite]);
  expect(state.audit.find((a) => a._id === f.otherAudit!._id)).toEqual(f.otherAudit);
  expect(JSON.stringify(state.audit).toLowerCase()).not.toContain(email);
  expect(JSON.stringify(state.audit)).not.toContain(token);
  expect(state.audit).toHaveLength(59);
  expect(state.capacity?.used).toBe(2);
  expect(state.history.observedUsed).toBe(2);
  expect(new Set(state.audit.filter((a) => a.action === 'grant').map((a) => a.target)).size).toBe(2);
});

test('audit cleanup is paginated before a legacy late-phase job is removed', async () => {
  const t = makeTest(), { jobId, otherAudit } = await fixture(t);
  await t.mutation(internal.campusAccountDeletion.runAccountDeletionBatch, { jobId });
  const job = await t.run((ctx) => ctx.db.get(jobId));
  expect(job).toMatchObject({ phase: 'invite', status: 'processing' });
  expect(job).toHaveProperty('betaAccessAuditCursor');
  const redacted = await t.run(async (ctx) => (await ctx.db.query('betaAccessAudit').collect())
    .filter((a) => a.action === 'email_invitation_allowed' && a.target !== `email:${email}` && a._id !== otherAudit!._id));
  expect(redacted.length).toBeLessThanOrEqual(24);
  expect(await drain(t, jobId)).toBeNull();
});

test.each(['townRegistrations', 'accountAdmissions'] as const)('unprepared guest webhook captures its token-bound email from %s', async (table) => {
  const t = makeTest();
  await t.run(async (ctx) => {
    const now = Date.now();
    if (table === 'townRegistrations') await ctx.db.insert(table, {
      tokenIdentifier: token, townId: 'ttown', verifiedEmail: email, verifiedEmailDomain: 'external.test',
      homeUniversityId: 'invited_guest', accessStatus: 'waiting', createdAt: now, updatedAt: now,
    });
    else await ctx.db.insert(table, {
      tokenIdentifier: token, townId: 'ttown', verifiedEmail: email, verifiedEmailDomain: 'external.test',
      homeUniversityId: 'invited_guest', approvedDomainRevision: 0, admittedAt: now, status: 'active', source: 'email_invitation', updatedAt: now,
    });
    await ctx.db.insert('townEmailInvitations', { email, status: 'allowed', revision: 1, createdAt: now, updatedAt: now, updatedBy: 'admin' });
  });
  const event = { eventId: `deletion-${table}`, clerkUserId: 'user_guest', clerkUserHash: 'a'.repeat(64), now: Date.now() };
  await t.mutation(internal.emailDelivery.acceptClerkUserDeleted, event);
  const job = (await t.run((ctx) => ctx.db.query('campusAccountDeletionJobs').unique()))!;
  expect(job.email).toBe(email);
  expect(await drain(t, job._id)).toBeNull();
  expect(await t.run((ctx) => ctx.db.query('townEmailInvitations').collect())).toEqual([]);
  expect(await t.mutation(internal.emailDelivery.acceptClerkUserDeleted, event)).toMatchObject({ kind: 'duplicate' });
});

test('terminal failure cannot discard email before audit cleanup; admin retry retains its finished scrub', async () => {
  const t = makeTest(), { jobId } = await fixture(t, 55, 'worlds');
  const worldId = await t.run((ctx) => ctx.db.insert('worlds', {
    nextId: 1, agents: [], conversations: [], historicalLocations: [], players: [{
      id: 'p:0', human: token, lastInput: Date.now(), position: { x: 1, y: 1 }, facing: { dx: 0, dy: 1 }, speed: 0,
    }],
  }));
  const failed = await drain(t, jobId);
  expect(failed).toMatchObject({ status: 'failed', email: '', betaAccessAuditCursor: 'complete', retryCount: 6 });
  expect(await t.run((ctx) => ctx.db.query('townEmailInvitations').withIndex('byEmail', (q) => q.eq('email', email)).first())).toBeNull();
  expect(JSON.stringify(await t.run((ctx) => ctx.db.query('betaAccessAudit').collect())).toLowerCase()).not.toContain(email);
  await t.run((ctx) => ctx.db.delete(worldId));
  const admin = t.withIdentity({ subject: 'user_admin', tokenIdentifier: 'https://clerk.test|user_admin', email: 'release-qa@mails.tsinghua.edu.cn', emailVerified: true });
  await admin.mutation(api.campusAccountDeletion.retryFailedAccountDeletion, { jobId });
  expect(await drain(t, jobId)).toBeNull();
});

test('deleting administrator attribution preserves another guest and its audit decision', async () => {
  const t = makeTest(), f = await fixture(t, 0);
  await t.run(async (ctx) => {
    await ctx.db.patch(f.otherInvite!._id, { updatedBy: token });
    await ctx.db.patch(f.otherAudit!._id, {
      administrator: token, before: JSON.stringify({ email: 'guest@external.test', updatedBy: token }),
      after: '{"email":"guest@external.test","updatedBy":"another-admin"}',
    });
  });
  expect(await drain(t, f.jobId)).toBeNull();
  const invite = await t.run((ctx) => ctx.db.get(f.otherInvite!._id));
  expect(invite).toMatchObject({ email: 'guest@external.test', status: 'allowed', revision: 1 });
  expect(invite?.updatedBy).not.toBe(token);
  const audit = await t.run((ctx) => ctx.db.get(f.otherAudit!._id));
  expect(audit).toMatchObject({ action: 'email_invitation_allowed', target: 'email:guest@external.test', reason: 'Unrelated invitation' });
  expect(JSON.parse(audit!.after)).toEqual({ email: 'guest@external.test', updatedBy: 'another-admin' });
  expect(JSON.stringify(audit)).not.toContain(token);
});

test('an exhausted cleanup failure retains the email snapshot for a later successful retry', async () => {
  const t = makeTest(), f = await fixture(t, 1);
  await t.run((ctx) => ctx.db.patch(f.jobId, { retryCount: 5 }));
  jest.spyOn(crypto.subtle, 'digest').mockRejectedValueOnce(new Error('Transient cleanup failure'));
  await t.mutation(internal.campusAccountDeletion.runAccountDeletionBatch, { jobId: f.jobId });
  expect(await t.run((ctx) => ctx.db.get(f.jobId))).toMatchObject({ status: 'failed', email: ' GUEST+TAG@EXTERNAL.TEST ', retryCount: 6 });
  const admin = t.withIdentity({ subject: 'user_admin', tokenIdentifier: 'https://clerk.test|user_admin', email: 'release-qa@mails.tsinghua.edu.cn', emailVerified: true });
  await admin.mutation(api.campusAccountDeletion.retryFailedAccountDeletion, { jobId: f.jobId });
  expect(await drain(t, f.jobId)).toBeNull();
  expect(await t.run((ctx) => ctx.db.query('townEmailInvitations').collect())).toEqual([f.otherInvite]);
});

test('JSON escapes and sentence punctuation are scrubbed while neighbouring emails and token prefixes remain exact', async () => {
  const t = makeTest(), f = await fixture(t, 0);
  const id = await t.run((ctx) => ctx.db.insert('betaAccessAudit', {
    administrator: 'other-admin', action: 'test', target: 'other-account',
    reason: 'Contact GUEST+TAG@EXTERNAL.TEST. Preserve guest+tag@external.test.evil and guest+tag2@external.test',
    after: String.raw`{"nested":{"value":"GUEST+TAG\u0040EXTERNAL.TEST","neighbour":"https://clerk.test|user_guest2"}}`,
    at: Date.now(),
  }));
  expect(await drain(t, f.jobId)).toBeNull();
  const row = (await t.run((ctx) => ctx.db.get(id)))!;
  expect(row.reason).toContain('Contact [deleted email].');
  expect(row.reason).toContain('guest+tag@external.test.evil');
  expect(row.reason).toContain('guest+tag2@external.test');
  expect(JSON.parse(row.after)).toEqual({ nested: { value: '[deleted email]', neighbour: 'https://clerk.test|user_guest2' } });
});
