import { jest } from '@jest/globals';
import { convexTest } from 'convex-test';
import schema from './schema';
import { api, internal } from './_generated/api';
import { initializeActivationCapacity, inspectActivationHistory } from './betaAccess/capacity';
import type { Id } from './_generated/dataModel';
const token = 'https://clerk.test|user_guest', email = 'guest+tag@external.test';
const modules = {
  './_generated/server.js': () => import('./_generated/server.js'),
  './campusAccountDeletion.ts': () => import('./campusAccountDeletion'),
  './betaAccess.ts': () => import('./betaAccess'),
};
const makeTest = () => convexTest(schema, modules);
type Test = ReturnType<typeof makeTest>;
const env = { ...process.env };
beforeEach(() => {
  jest.useFakeTimers().setSystemTime(new Date('2026-10-11T12:00:00Z'));
  process.env.TTOWN_ENV = 'development'; process.env.CLERK_JWT_ISSUER_DOMAIN = 'https://clerk.test';
  process.env.TTOWN_ADMIN_EMAILS = 'release-qa@mails.tsinghua.edu.cn';
});
afterEach(() => jest.useRealTimers());
afterAll(() => { process.env = env; });
const admin = (t: Test) => t.withIdentity({ subject: 'user_admin', tokenIdentifier: 'https://clerk.test|user_admin', email: 'release-qa@mails.tsinghua.edu.cn', emailVerified: true });
async function job(t: Test, snapshot = email, retryCount = 0) {
  return t.run((ctx) => ctx.db.insert('campusAccountDeletionJobs', { clerkUserId: 'user_guest', tokenIdentifier: token, email: snapshot, universityId: 'thu_town', nicknameSnapshot: 'Guest', status: 'processing', phase: 'coreIdentity', playerIds: [], retryCount, requestedAt: Date.now(), clerkDeletedAt: Date.now(), updatedAt: Date.now() }));
}
async function drain(t: Test, id: Id<'campusAccountDeletionJobs'>) {
  for (let i = 0; i < 100; i++) {
    const row = await t.run((ctx) => ctx.db.get(id));
    if (!row || row.status === 'failed') return row;
    await t.mutation(internal.campusAccountDeletion.runAccountDeletionBatch, { jobId: id });
  }
  throw new Error('Deletion batch bound exceeded');
}
async function invitation(t: Test, address = email) {
  return t.run((ctx) => ctx.db.insert('townEmailInvitations', { email: address, status: 'allowed', revision: 1, createdAt: Date.now(), updatedAt: Date.now(), updatedBy: 'other-admin' }));
}

test('an irrecoverable legacy email snapshot fails closed for operator reconciliation', async () => {
  const t = makeTest(), id = await job(t, '', 5), inviteId = await invitation(t);
  const result = await drain(t, id);
  expect(result).toMatchObject({ status: 'failed', failureCode: 'AccountDeletionPrivacyReconciliationRequired' });
  expect(await t.run((ctx) => ctx.db.get(inviteId))).not.toBeNull();
});

test('admin revocation cannot recreate an account audit after its privacy pass', async () => {
  const t = makeTest(), id = await job(t);
  const registrationId = await t.run(async (ctx) => {
    for (let i = 0; i < 25; i++) await ctx.db.insert('gameFeedbackUploads', { owner: token, universityId: 'thu_town', requestId: String(i), expiresAt: Date.now() + 10000 });
    return ctx.db.insert('townRegistrations', { tokenIdentifier: token, townId: 'ttown', verifiedEmail: email, verifiedEmailDomain: 'external.test', homeUniversityId: 'invited_guest', accessStatus: 'waiting', createdAt: Date.now(), updatedAt: Date.now() });
  });
  for (let i = 0; i < 20; i++) {
    await t.mutation(internal.campusAccountDeletion.runAccountDeletionBatch, { jobId: id });
    if ((await t.run((ctx) => ctx.db.get(id)))?.betaAccessAuditCursor === 'complete') break;
  }
  expect(await t.run((ctx) => ctx.db.get(registrationId))).not.toBeNull();
  await expect(admin(t).mutation(api.betaAccess.manageAccount, { registrationId, operation: 'revoke', reason: 'Late revocation review' })).rejects.toThrow(/deletion/);
  expect(await drain(t, id)).toBeNull();
  expect(JSON.stringify(await t.run((ctx) => ctx.db.query('betaAccessAudit').collect()))).not.toContain(token);
});

test('historical emails do not delete a successor account invitation', async () => {
  const t = makeTest(), id = await job(t), address = 'reused@external.test', inviteId = await invitation(t, address);
  await t.run(async (ctx) => {
    await ctx.db.insert('campusRequests', { tokenIdentifier: token, verifiedEmail: address, verifiedEmailDomain: 'external.test', homeUniversityId: 'invited_guest', schoolName: 'Historical campus', status: 'completed', createdAt: Date.now(), updatedAt: Date.now() });
    await ctx.db.insert('accountAdmissions', { tokenIdentifier: 'successor', townId: 'ttown', verifiedEmail: address, verifiedEmailDomain: 'external.test', homeUniversityId: 'invited_guest', approvedDomainRevision: 0, admittedAt: Date.now(), status: 'active', source: 'email_invitation', updatedAt: Date.now() });
  });
  expect(await drain(t, id)).toBeNull();
  expect(await t.run((ctx) => ctx.db.get(inviteId))).toMatchObject({ email: address, status: 'allowed' });
});

test('nested JSON reasons and literal email URL paths are scrubbed through the public invitation boundary', async () => {
  const t = makeTest();
  const nested = JSON.stringify({ payload: String.raw`{"email":"guest+tag\u0040external.test"}`, url: 'https://example.test/profile/guest+tag@external.test', query: 'https://example.test/?email=guest+tag@external.test' });
  await admin(t).mutation(api.betaAccess.manageEmailInvitation, { email, status: 'allowed', expectedRevision: 0, reason: nested });
  expect(await drain(t, await job(t))).toBeNull();
  const rows = await t.run((ctx) => ctx.db.query('betaAccessAudit').collect());
  const row = rows.find((row) => row.action === 'email_invitation_allowed')!;
  const reason = JSON.parse(row.reason);
  expect(JSON.parse(reason.payload).email).toBe('[deleted email]');
  expect(reason.url).toBe('https://example.test/profile/[deleted email]');
  expect(reason.query).toBe('https://example.test/?email=[deleted email]');
});

test.each([
  ['Approved https://example.test/?email=guest+tag@external.test', 'Approved https://example.test/?email=[deleted email]'],
  ['Approved https://example.test/?ref=campus&email=GUEST+TAG@EXTERNAL.TEST&view=compact', 'Approved https://example.test/?ref=campus&email=[deleted email]&view=compact'],
  ['Approved https://example.test/?email=guest+tag@external.test&other=guest+tag@external.test', 'Approved https://example.test/?email=[deleted email]&other=[deleted email]'],
  ['Approved email=guest+tag@external.test', 'Approved email=[deleted email]'],
])('completed deletion redacts explicit email contexts in %s and preserves neighboring addresses', async (reason, expected) => {
  const t = makeTest();
  const neighbors = ' Preserve other=guest+tag@external.test, guest+tag@external.test.evil, guest+tag2@external.test and guest@external.test.';
  await admin(t).mutation(api.betaAccess.manageEmailInvitation, {
    email, status: 'allowed', expectedRevision: 0, reason: reason + neighbors,
  });
  expect(await drain(t, await job(t))).toBeNull();
  const rows = await t.run(ctx => ctx.db.query('betaAccessAudit').collect());
  const row = rows.find(row => row.action === 'email_invitation_allowed')!;
  expect(row.reason).toBe(expected + neighbors);
  expect(row.target).toBe('email:[deleted email]');
  expect(row.after).not.toContain(email);
});

test.each([
  ['https://audit.example/?=student+tag@tsinghua.edu.cn', 'https://audit.example/?=[deleted email]'],
  ['Approved (email=student+tag@tsinghua.edu.cn)', 'Approved (email=[deleted email])'],
])('completed deletion scrubs account review reason %s without changing neighboring addresses', async (reason, expected) => {
  const t = makeTest(), address = 'student+tag@tsinghua.edu.cn';
  const neighbors = ' Preserve (other=student+tag@tsinghua.edu.cn), student+tag@tsinghua.edu.cn.evil, student+tag2@tsinghua.edu.cn and student@tsinghua.edu.cn.';
  const registrationId = await t.run(ctx => ctx.db.insert('townRegistrations', {
    tokenIdentifier: token, townId: 'ttown', verifiedEmail: address, verifiedEmailDomain: 'tsinghua.edu.cn',
    homeUniversityId: 'thu_town', accessStatus: 'waiting', createdAt: Date.now(), updatedAt: Date.now(),
  }));
  await admin(t).mutation(api.betaAccess.manageAccount, {
    registrationId, operation: 'revoke', reason: reason + neighbors,
  });
  const before = (await t.run(ctx => ctx.db.query('betaAccessAudit').collect())).find(row => row.action === 'revoke')!;
  expect(before.reason).toBe(reason + neighbors);
  expect(await drain(t, await job(t, address))).toBeNull();
  expect(await t.run(ctx => ctx.db.get(registrationId))).toBeNull();
  const row = await t.run(ctx => ctx.db.get(before._id));
  expect(row?.target).toMatch(/^deleted-account:/);
  expect(row).toEqual({ ...before, target: row!.target, reason: expected + neighbors });
});

test('initializing capacity during partial anonymization counts duplicate grants once', async () => {
  const t = makeTest(), id = await job(t);
  await t.run(async (ctx) => {
    for (let i = 0; i < 25; i++) await ctx.db.insert('betaAccessAudit', { administrator: 'admin', action: 'grant', target: token, reason: 'Preserved manual grant', after: '{}', at: Date.now() + i });
  });
  for (let i = 0; i < 20; i++) {
    await t.mutation(internal.campusAccountDeletion.runAccountDeletionBatch, { jobId: id });
    const rows = await t.run((ctx) => ctx.db.query('betaAccessAudit').collect());
    const anonymized = rows.filter((row) => row.action === 'grant' && row.target !== token).length;
    if (anonymized > 0 && anonymized < 25) break;
  }
  expect((await t.run((ctx) => initializeActivationCapacity(ctx, 'server-test'))).used).toBe(1);
  expect(await drain(t, id)).toBeNull();
  expect((await t.run((ctx) => inspectActivationHistory(ctx.db))).observedUsed).toBe(1);
});

test('legacy admission evidence survives deletion before the lifetime counter is initialized', async () => {
  const t = makeTest(), id = await job(t);
  await t.run((ctx) => ctx.db.insert('accountAdmissions', { tokenIdentifier: token, townId: 'ttown', verifiedEmail: email, verifiedEmailDomain: 'external.test', homeUniversityId: 'invited_guest', approvedDomainRevision: 0, admittedAt: Date.now(), status: 'active', source: 'legacy_migration', updatedAt: Date.now() }));
  expect((await t.run((ctx) => inspectActivationHistory(ctx.db))).observedUsed).toBe(1);
  expect(await drain(t, id)).toBeNull();
  expect((await t.run((ctx) => initializeActivationCapacity(ctx, 'server-test'))).used).toBe(1);
});

test('attribution tables advance bounded pagination rather than scanning all unrelated registrations', async () => {
  const t = makeTest(), id = await job(t);
  await t.run(async (ctx) => {
    for (let i = 0; i < 60; i++) await ctx.db.insert('townRegistrations', { tokenIdentifier: `other-${i}`, townId: 'ttown', verifiedEmail: `other-${i}@external.test`, verifiedEmailDomain: 'external.test', homeUniversityId: 'invited_guest', accessStatus: 'unlocked', codeGrant: { source: 'manual', by: token, at: Date.now() }, createdAt: Date.now(), updatedAt: Date.now() });
  });
  await t.mutation(internal.campusAccountDeletion.runAccountDeletionBatch, { jobId: id });
  expect(JSON.parse((await t.run((ctx) => ctx.db.get(id)))!.betaAccessAuditCursor!)).toMatchObject({ stage: 'codes', cursor: null });
  expect((await t.run((ctx) => ctx.db.query('townRegistrations').collect())).every((row) => row.codeGrant?.by === token)).toBe(true);
  expect(await drain(t, id)).toBeNull();
  expect((await t.run((ctx) => ctx.db.query('townRegistrations').collect())).every((row) => row.codeGrant?.by?.startsWith('deleted-account:'))).toBe(true);
});

test('email reinvitation cannot recreate audit copies after the privacy pass while deletion is pending', async () => {
  const t = makeTest(), id = await job(t);
  await invitation(t);
  for (let batch = 0; batch < 20; batch++) {
    await t.mutation(internal.campusAccountDeletion.runAccountDeletionBatch, { jobId: id });
    if ((await t.run((ctx) => ctx.db.get(id)))?.betaAccessAuditCursor === 'complete') break;
  }
  expect(await t.run((ctx) => ctx.db.get(id))).toMatchObject({ status: 'processing', phase: 'worlds', betaAccessAuditCursor: 'complete' });
  await expect(admin(t).mutation(api.betaAccess.manageEmailInvitation, {
    email, status: 'allowed', expectedRevision: 0, reason: 'Explicit reissue while deletion is still running',
  })).rejects.toThrow('Account deletion is being processed. Retry after completion.');
  expect(await t.run((ctx) => ctx.db.query('townEmailInvitations').collect())).toHaveLength(0);
  expect(await t.run((ctx) => ctx.db.query('betaAccessAudit').collect())).toHaveLength(0);
  expect(await drain(t, id)).toBeNull();
  expect(JSON.stringify(await t.run((ctx) => ctx.db.query('betaAccessAudit').collect()))).not.toContain(email);
});

test('pending deletion does not block an explicit invitation for an established successor owner', async () => {
  const t = makeTest(), id = await job(t);
  await t.run((ctx) => ctx.db.insert('accountAdmissions', {
    tokenIdentifier: 'https://clerk.test|user_successor', townId: 'ttown', verifiedEmail: email,
    verifiedEmailDomain: 'external.test', homeUniversityId: 'invited_guest', approvedDomainRevision: 0,
    admittedAt: Date.now(), status: 'active', source: 'email_invitation', updatedAt: Date.now(),
  }));
  for (let batch = 0; batch < 20; batch++) {
    await t.mutation(internal.campusAccountDeletion.runAccountDeletionBatch, { jobId: id });
    if ((await t.run((ctx) => ctx.db.get(id)))?.betaAccessAuditCursor === 'complete') break;
  }
  expect(await t.run((ctx) => ctx.db.get(id))).toMatchObject({ status: 'processing', betaAccessAuditCursor: 'complete' });
  await admin(t).mutation(api.betaAccess.manageEmailInvitation, {
    email, status: 'allowed', expectedRevision: 0, reason: 'Explicit invitation for the established successor',
  });
  expect(await drain(t, id)).toBeNull();
  expect(await t.run((ctx) => ctx.db.query('townEmailInvitations').collect())).toEqual([
    expect.objectContaining({ email, status: 'allowed' }),
  ]);
  expect(await t.run((ctx) => ctx.db.query('betaAccessAudit').collect())).toEqual([
    expect.objectContaining({ action: 'email_invitation_allowed', target: `email:${email}` }),
  ]);
});

test('an administrator can explicitly reissue the email after deletion for a new account', async () => {
  const t = makeTest();
  await invitation(t);
  expect(await drain(t, await job(t))).toBeNull();
  await admin(t).mutation(api.betaAccess.manageEmailInvitation, { email, status: 'allowed', expectedRevision: 0, reason: 'New explicit invitation after deletion' });
  const successor = t.withIdentity({ subject: 'user_successor', tokenIdentifier: 'https://clerk.test|user_successor', email, emailVerified: true });
  await successor.mutation(api.betaAccess.registerVerifiedAccount, {});
  expect(await successor.query(api.betaAccess.getMyBetaAccess, {})).toMatchObject({ state: 'profile' });
  expect((await successor.query(api.betaAccess.getMyBetaAccess, {})).admitted).toBe(false);
});
