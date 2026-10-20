import { jest } from '@jest/globals';
import { convexTest } from 'convex-test';
import schema from './schema';
import { api, internal } from './_generated/api';
import { defaultStudentAppearance } from '../data/characterCatalog';
import { INVITED_GUEST_AFFILIATION_ID } from '../shared/schoolRegistry';
import { requireInvitedCampusActor } from './campus/identity';
import { assertTownWorldAccess } from './schoolRegistry/town';
import { universityName } from './campusDiscovery';

const modules = {
  './_generated/server.js': () => import('./_generated/server.js'),
  './schoolRegistry.ts': () => import('./schoolRegistry'),
  './betaAccess.ts': () => import('./betaAccess'),
  './campusEntry.ts': () => import('./campusEntry'),
  './emailDelivery.ts': () => import('./emailDelivery'),
  './campusAccountDeletion.ts': () => import('./campusAccountDeletion'),
  './campusDiscovery.ts': () => import('./campusDiscovery'),
};
const previousEnv = { ...process.env };
const email = 'invited@example.test';
const code = 'invitation-test-code';
const reason = 'Reviewed exact email invitation';
const identity = (address: string, token = address) => ({
  subject: token, tokenIdentifier: token, email: address, emailVerified: true,
});
beforeEach(() => {
  jest.useFakeTimers();
  Object.assign(process.env, {
    TTOWN_ENV: 'development', TTOWN_ALLOW_SIMULATED_IDENTITY: 'false',
    TTOWN_ADMIN_EMAILS: 'admin@operator.test', TTOWN_INITIAL_BETA_CODE: code,
    TTOWN_BETA_CODE_PEPPER: 'invitation-test-pepper',
  });
  delete process.env.TTOWN_WAITLIST_CANARY_EMAIL;
});
afterEach(() => { jest.clearAllTimers(); jest.useRealTimers(); process.env = { ...previousEnv }; });
async function setup() {
  const t = convexTest(schema, modules);
  await t.mutation(internal.schoolRegistry.importReviewedRegistry, {});
  await t.mutation(internal.betaAccess.initializeSharedCode, {});
  // These regressions exercise the optional code-required policy.
  await t.run(ctx => ctx.db.insert('townEntryPolicies', { key: 'ttown', requireInvitationCode: true,
    revision: 1, updatedAt: 1, updatedBy: 'test-admin' }));
  const admin = t.withIdentity(identity('admin@operator.test'));
  const user = t.withIdentity(identity(email));
  const invite = (status: 'allowed' | 'revoked', revision: number, address = email) =>
    admin.mutation(api.betaAccess.manageEmailInvitation, {
      email: address, status, expectedRevision: revision, reason,
    });
  return { t, admin, user, invite };
}
const profile = {
  nickname: 'Invited player', avatar: defaultStudentAppearance,
  portraitPresetId: 'portrait-v1-01', profileRole: 'alumni', stage: 'alumni',
  gender: 'undisclosed', schoolOrDepartment: '', major: '', academicField: 'unspecified',
  homeUniversityId: INVITED_GUEST_AFFILIATION_ID,
};

test('an exact invitation is normalized, audited and private; it never opens the domain', async () => {
  const { t, admin, user, invite } = await setup();
  const registry = await t.query(api.schoolRegistry.publicSnapshot, {});
  await invite('allowed', 0, ' INVITED@EXAMPLE.TEST ');
  expect(await t.query(api.schoolRegistry.checkEmail, { email })).toMatchObject({
    eligible: true, classification: { homeUniversityId: INVITED_GUEST_AFFILIATION_ID, affiliationType: 'unknown' },
  });
  for (const other of ['other@example.test', 'invited+tag@example.test', 'invited@example.test.evil.test', 'invited@sub.example.test', 'invalid']) {
    expect((await t.query(api.schoolRegistry.checkEmail, { email: other })).eligible).toBe(false);
    expect(await t.query(internal.emailDelivery.isAuthEmailRecipientAllowed, { email: other })).toBe(false);
  }
  expect(await t.query(internal.emailDelivery.isAuthEmailRecipientAllowed, { email })).toBe(true);
  expect(await t.query(api.schoolRegistry.publicSnapshot, {})).toEqual(registry);
  const snapshot = await admin.query(api.betaAccess.adminSnapshot, {});
  expect(snapshot.emailInvitations).toHaveLength(1);
  expect(snapshot.audit).toEqual(expect.arrayContaining([expect.objectContaining({
    action: 'email_invitation_allowed', target: `email:${email}`, reason,
  })]));
  await expect(user.query(api.betaAccess.adminSnapshot, {})).rejects.toThrow(/Admin access/);
  await expect(t.query(api.betaAccess.adminSnapshot, {})).rejects.toThrow();
  await expect(invite('revoked', 0)).rejects.toThrow(/REVISION_CONFLICT/);
  await expect(invite('allowed', 0, '*.example.test')).rejects.toThrow(/exact email/);
  await expect(invite('allowed', 0, '*@example.test')).rejects.toThrow(/exact email/);
  await expect(invite('allowed', 0, 'a@stu.pku.edu.cn')).rejects.toThrow(/normal registration/);
});

test('verified invited registration still waits for activation and profile admission; actor is a guest in THU', async () => {
  const { t, admin, user, invite } = await setup();
  await invite('allowed', 0);
  await expect(user.mutation(api.betaAccess.registerVerifiedAccount, { homeUniversityId: 'thu_town' }))
    .rejects.toThrow(/REGISTRATION_SCHOOL_MISMATCH/);
  expect(await user.mutation(api.betaAccess.registerVerifiedAccount, { code })).toMatchObject({ state: 'waiting', accepted: false });
  const actor = () => user.run(ctx => requireInvitedCampusActor(ctx));
  await expect(actor()).rejects.toThrow(/Complete beta access/);
  await expect(user.mutation(api.campusEntry.saveCampusProfile, profile)).rejects.toThrow();
  expect(await user.mutation(api.betaAccess.redeemBetaCode, { code: 'wrong' })).toMatchObject({ accepted: false });
  await Promise.all(Array.from({ length: 3 }, () => user.mutation(api.betaAccess.redeemBetaCode, { code })));
  expect((await admin.query(api.betaAccess.adminSnapshot, {})).capacity).toMatchObject({ limit: 300, used: 1 });
  expect(await user.query(api.betaAccess.getMyBetaAccess, {})).toMatchObject({ state: 'profile' });
  await expect(actor()).rejects.toThrow(/Complete beta access/);
  await user.mutation(api.campusEntry.saveCampusProfile, profile);
  expect(await user.query(api.campusEntry.getEntryState, {})).toMatchObject({ recommendedNextScreen: 'game' });
  expect(await actor()).toMatchObject({ admitted: true, universityId: 'thu_town', townId: 'ttown',
    homeUniversityId: INVITED_GUEST_AFFILIATION_ID, affiliationType: 'unknown', isAdmin: false });
  expect(() => assertTownWorldAccess({ townId: 'ttown' }, { universityId: 'pku_town' })).toThrow();
  expect(universityName(INVITED_GUEST_AFFILIATION_ID)).toContain('Invited guest');
  const [admission, saved] = await t.run(async ctx => [
    await ctx.db.query('accountAdmissions').unique(), await ctx.db.query('studentProfiles').unique(),
  ]);
  expect(admission).toMatchObject({ source: 'email_invitation', invitationRevision: 1, approvedDomainRevision: 0 });
  expect(saved).toMatchObject({ schoolVerification: 'not_verified', roleVerification: 'self_declared', affiliationType: 'unknown' });
});

test('invitation cannot forge verified identity, ownership or an administrator', async () => {
  const { t, user, invite } = await setup();
  await invite('allowed', 0);
  await expect(t.mutation(api.betaAccess.registerVerifiedAccount, { verifiedEmail: email, tokenIdentifier: email })).rejects.toThrow();
  const unverified = t.withIdentity({ ...identity(email), emailVerified: false });
  await expect(unverified.mutation(api.betaAccess.registerVerifiedAccount, { verifiedEmail: email })).rejects.toThrow();
  const other = t.withIdentity(identity('other@example.test'));
  await expect(other.mutation(api.betaAccess.registerVerifiedAccount, { verifiedEmail: email, tokenIdentifier: email })).rejects.toThrow(/UNAPPROVED/);
  await expect(user.mutation(api.betaAccess.manageEmailInvitation, {
    email: 'other@example.test', status: 'allowed', expectedRevision: 0, reason,
    simulatedEmail: 'admin@operator.test', tokenIdentifier: 'admin@operator.test',
  })).rejects.toThrow(/Admin access/);
  await user.mutation(api.betaAccess.registerVerifiedAccount, {});
  const second = t.withIdentity(identity(email, 'different-authenticated-account'));
  await expect(second.mutation(api.betaAccess.registerVerifiedAccount, { intent: 'resume' })).rejects.toThrow(/ACCOUNT_ALREADY_REGISTERED/);
});

test.each(['waiting', 'profile', 'game'] as const)('revocation blocks %s guest access; reallow preserves grants, counters and progress', async state => {
  const { t, admin, user, invite } = await setup();
  await invite('allowed', 0);
  await user.mutation(api.betaAccess.registerVerifiedAccount, {});
  if (state !== 'waiting') await user.mutation(api.betaAccess.redeemBetaCode, { code });
  if (state === 'game') await user.mutation(api.campusEntry.saveCampusProfile, profile);
  await invite('revoked', 1);
  expect((await t.query(api.schoolRegistry.checkEmail, { email })).eligible).toBe(false);
  expect(await user.query(api.betaAccess.getMyBetaAccess, {})).toMatchObject({ state: 'revoked', admitted: false, unlocked: false });
  await expect(user.query(api.campusEntry.getEntryState, {})).rejects.toThrow(/revoked/);
  await expect(user.mutation(api.betaAccess.redeemBetaCode, { code })).rejects.toThrow(/revoked/);
  await expect(user.mutation(api.campusEntry.saveCampusProfile, profile)).rejects.toThrow(/revoked/);
  await expect(user.run(ctx => requireInvitedCampusActor(ctx))).rejects.toThrow(/revoked/);
  expect(await t.query(internal.emailDelivery.isAuthEmailRecipientAllowed, { email })).toBe(true);
  const row = (await admin.query(api.betaAccess.adminSnapshot, {})).accounts[0];
  await expect(admin.mutation(api.betaAccess.manageAccount, { registrationId: row._id, operation: 'grant', reason })).rejects.toThrow(/cannot override/);
  await invite('allowed', 2);
  expect(await user.query(api.betaAccess.getMyBetaAccess, {})).toMatchObject({ state });
  if (state !== 'waiting') {
    await user.mutation(api.betaAccess.redeemBetaCode, { code });
    expect((await admin.query(api.betaAccess.adminSnapshot, {})).capacity.used).toBe(1);
  }
  if (state === 'game') expect(await t.run(ctx => ctx.db.query('studentProfiles').unique())).toMatchObject({ nickname: profile.nickname });
});

test('manual grant consumes one slot, obeys capacity, and explicit account revocation survives reinvitation', async () => {
  const { t, admin, user, invite } = await setup();
  await invite('allowed', 0);
  await user.mutation(api.betaAccess.registerVerifiedAccount, {});
  await admin.mutation(api.betaAccess.manageActivationLimit, { limit: 1, expectedRevision: 0, expectedObservedUsed: 0, reason });
  const row = (await admin.query(api.betaAccess.adminSnapshot, {})).accounts[0];
  for (let i = 0; i < 2; i++) await admin.mutation(api.betaAccess.manageAccount, { registrationId: row._id, operation: 'grant', reason });
  await user.mutation(api.betaAccess.redeemBetaCode, { code });
  expect((await admin.query(api.betaAccess.adminSnapshot, {})).capacity.used).toBe(1);
  await invite('allowed', 0, 'second@example.test');
  const extra = t.withIdentity(identity('second@example.test'));
  await extra.mutation(api.betaAccess.registerVerifiedAccount, {});
  await expect(extra.mutation(api.betaAccess.redeemBetaCode, { code })).rejects.toThrow(/BETA_CAPACITY_FULL/);
  await admin.mutation(api.betaAccess.manageAccount, { registrationId: row._id, operation: 'revoke', reason });
  await invite('revoked', 1);
  await invite('allowed', 2);
  expect(await user.query(api.betaAccess.getMyBetaAccess, {})).toMatchObject({ state: 'revoked' });
  await expect(user.mutation(api.betaAccess.redeemBetaCode, { code })).rejects.toThrow(/revoked/);
  expect((await admin.query(api.betaAccess.adminSnapshot, {})).capacity.used).toBe(1);
});

test('opt-in guest discovery has a guest label and disappears when its invitation is revoked', async () => {
  const { t, user, invite } = await setup();
  await invite('allowed', 0);
  await user.mutation(api.betaAccess.registerVerifiedAccount, {});
  await user.mutation(api.betaAccess.redeemBetaCode, { code });
  await user.mutation(api.campusEntry.saveCampusProfile, profile);
  const school = t.withIdentity(identity('discovery@mails.tsinghua.edu.cn'));
  await school.mutation(api.betaAccess.registerVerifiedAccount, {});
  await school.mutation(api.betaAccess.redeemBetaCode, { code });
  await school.mutation(api.campusEntry.saveCampusProfile, { ...profile, homeUniversityId: 'thu_town' });
  const page = () => school.query(api.campusDiscovery.discover, { universityIds: [], paginationOpts: { cursor: null, numItems: 20 } });
  expect((await page()).page).toHaveLength(0);
  await user.mutation(api.campusDiscovery.saveCard, { introduction: 'Hello from an invited guest.', interestsText: '' });
  expect((await page()).page[0].profile).toMatchObject({ universityId: INVITED_GUEST_AFFILIATION_ID, universityName: '受邀访客 / Invited guest' });
  await invite('revoked', 1);
  expect((await page()).page).toHaveLength(0);
});

test('completed guest deletion anonymizes invitation audit without refunding lifetime usage or retaining exact-email access', async () => {
  const { t, admin, user, invite } = await setup();
  await invite('allowed', 0);
  await user.mutation(api.betaAccess.registerVerifiedAccount, {});
  await user.mutation(api.betaAccess.redeemBetaCode, { code });
  await user.mutation(api.campusEntry.saveCampusProfile, profile);
  const jobId = await t.run(ctx => ctx.db.insert('campusAccountDeletionJobs', {
    clerkUserId: 'user_invitation_cleanup', tokenIdentifier: email, email, universityId: 'thu_town',
    nicknameSnapshot: profile.nickname, status: 'processing', phase: 'coreIdentity',
    playerIds: [], playerRefs: [], retryCount: 0, requestedAt: Date.now(), updatedAt: Date.now(), clerkDeletedAt: Date.now(),
  }));
  for (let i = 0; i < 60 && await t.run(ctx => ctx.db.get(jobId)); i++)
    await t.mutation(internal.campusAccountDeletion.runAccountDeletionBatch, { jobId });
  expect(await t.run(ctx => ctx.db.get(jobId))).toBeNull();
  expect(await t.run(ctx => ctx.db.query('accountAdmissions').collect())).toHaveLength(0);
  const snapshot = await admin.query(api.betaAccess.adminSnapshot, {});
  expect(snapshot.accounts).toHaveLength(0);
  expect(snapshot.emailInvitations).toHaveLength(0);
  const audit = await t.run(ctx => ctx.db.query('betaAccessAudit').collect());
  expect(audit.length).toBeGreaterThan(0);
  expect(JSON.stringify(audit)).not.toContain(email);
  expect(snapshot.capacity.used).toBe(1);
  await expect(user.mutation(api.betaAccess.registerVerifiedAccount, {})).rejects.toThrow(/REGISTRATION_EMAIL_UNAPPROVED/);
});

test.each(['a@mails.tsinghua.edu.cn', 'a@mail.tsinghua.edu.cn', 'a@tsinghua.org.cn', 'a@stu.pku.edu.cn'])(
  'existing school registration remains unchanged for %s', async address => {
    const { t } = await setup();
    const user = t.withIdentity(identity(address));
    await user.mutation(api.betaAccess.registerVerifiedAccount, {});
    await user.mutation(api.betaAccess.redeemBetaCode, { code });
    const eligibility = await t.query(api.schoolRegistry.checkEmail, { email: address });
    await user.mutation(api.campusEntry.saveCampusProfile, { ...profile, homeUniversityId: eligibility.classification.homeUniversityId! });
    expect(await t.run(ctx => ctx.db.query('studentProfiles').unique())).toMatchObject({ schoolVerification: 'email_verified' });
  },
);
