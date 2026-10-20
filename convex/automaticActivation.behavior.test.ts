import { convexTest } from 'convex-test';
import schema from './schema';
import { api, internal } from './_generated/api';
import { defaultStudentAppearance } from '../data/characterCatalog';
import { requireInvitedCampusActor } from './campus/identity';
import { tokenIdentifierForClerkUserId } from './campus/accountDeletion';
import {
  resolveAccountEntry,
  type VerifiedRegistrationInput,
} from '../src/components/entry/accountEntryFlow';

const modules = {
  './_generated/server.js': () => import('./_generated/server.js'),
  './schoolRegistry.ts': () => import('./schoolRegistry'),
  './betaAccess.ts': () => import('./betaAccess'),
  './campusEntry.ts': () => import('./campusEntry'),
  './campusAdminUserData.ts': () => import('./campusAdminUserData'),
};
const env = { ...process.env };
beforeEach(() => {
  Object.assign(process.env, {
    TTOWN_ENV: 'development',
    TTOWN_ALLOW_SIMULATED_IDENTITY: 'false',
    TTOWN_ADMIN_EMAILS: 'admin@operator.test',
    CLERK_JWT_ISSUER_DOMAIN: 'https://clerk.test',
  });
  delete process.env.TTOWN_BETA_CODE_PEPPER;
  delete process.env.TTOWN_INITIAL_BETA_CODE;
});
afterAll(() => {
  process.env = env;
});
const identity = (email: string, token = email) => ({
  subject: token,
  tokenIdentifier: token,
  email,
  emailVerified: true,
});
const reason = 'Reviewed automatic activation policy';
const profile = {
  nickname: 'Eligible player',
  avatar: defaultStudentAppearance,
  profileRole: 'student',
  stage: 'undergraduate',
  gender: 'undisclosed',
  schoolOrDepartment: '',
  major: '',
  academicField: 'unspecified',
};
async function setup() {
  const t = convexTest(schema, modules);
  await t.mutation(internal.schoolRegistry.importReviewedRegistry, {});
  return { t, admin: t.withIdentity(identity('admin@operator.test')) };
}
type Test = Awaited<ReturnType<typeof setup>>['t'];
const counter = (t: Test) => t.run((ctx) => ctx.db.query('townActivationCapacity').unique());
async function capacity(t: Test, used: number, limit = 300) {
  await t.run((ctx) =>
    ctx.db.insert('townActivationCapacity', {
      key: 'ttown',
      used,
      limit,
      revision: 1,
      initializedAt: 1,
      updatedAt: 1,
      updatedBy: 'test-admin',
    }),
  );
}

test.each([
  'mails.tsinghua.edu.cn',
  'mail.tsinghua.edu.cn',
  'tsinghua.org.cn',
  'stu.pku.edu.cn',
  'mails.ucas.ac.cn',
])(
  '%s verified registration activates without a configured code; profile admission remains required',
  async (domain) => {
    const { t } = await setup();
    const user = t.withIdentity(identity(`fresh@${domain}`));
    await expect(user.run((ctx) => requireInvitedCampusActor(ctx))).rejects.toThrow();
    expect(await user.mutation(api.betaAccess.registerVerifiedAccount, {})).toMatchObject({
      accepted: true,
      state: 'profile',
    });
    expect((await counter(t))?.used).toBe(1);
    await expect(user.run((ctx) => requireInvitedCampusActor(ctx))).rejects.toThrow();
    await user.mutation(api.campusEntry.saveCampusProfile, profile);
    expect(await user.query(api.campusEntry.getEntryState, {})).toMatchObject({
      recommendedNextScreen: 'game',
    });
    expect(await user.run((ctx) => requireInvitedCampusActor(ctx))).toMatchObject({
      admitted: true,
    });
  },
);

test('an exact invited personal email activates; neighboring and lookalike emails cannot register', async () => {
  const { t, admin } = await setup();
  await admin.mutation(api.betaAccess.manageEmailInvitation, {
    email: 'guest@external.test',
    status: 'allowed',
    expectedRevision: 0,
    reason,
  });
  const user = t.withIdentity(identity('guest@external.test'));
  expect(await user.mutation(api.betaAccess.registerVerifiedAccount, {})).toMatchObject({
    state: 'profile',
  });
  await user.mutation(api.campusEntry.saveCampusProfile, {
    ...profile,
    homeUniversityId: 'invited_guest',
  });
  for (const email of [
    'other@external.test',
    'guest@external.test.evil',
    'a@stu.pku.edu.cn.evil',
    'a@pku.org.cn',
    'a@tsinghua.edu.cn',
    'a@ucas.ac.cn',
  ]) {
    await expect(
      t.withIdentity(identity(email)).mutation(api.betaAccess.registerVerifiedAccount, {}),
    ).rejects.toThrow(/REGISTRATION_EMAIL_UNAPPROVED/);
  }
  await admin.mutation(api.betaAccess.manageEmailInvitation, {
    email: 'guest@external.test',
    status: 'revoked',
    expectedRevision: 1,
    reason,
  });
  await expect(
    user.mutation(api.betaAccess.registerVerifiedAccount, { intent: 'resume' }),
  ).rejects.toThrow(/ACCOUNT_REVOKED/);
  expect((await counter(t))?.used).toBe(1);
});

test.each(['login', 'resume'] as const)(
  'existing waiting %s activates once through the maintained entry resolver',
  async (intent) => {
    const { t, admin } = await setup();
    await admin.mutation(api.betaAccess.manageEntryPolicy, {
      requireInvitationCode: true,
      expectedRevision: 0,
      reason,
    });
    const email = 'waiting@stu.pku.edu.cn',
      user = t.withIdentity(identity(email));
    await user.mutation(api.betaAccess.registerVerifiedAccount, {});
    await admin.mutation(api.betaAccess.manageEntryPolicy, {
      requireInvitationCode: false,
      expectedRevision: 1,
      reason,
    });
    let attempts = 0;
    const state = await resolveAccountEntry({
      identity: { tokenIdentifier: email, verifiedEmail: email },
      intent,
      clerkConfigured: true,
      register: (args: VerifiedRegistrationInput) => {
        attempts++;
        return user.mutation(api.betaAccess.registerVerifiedAccount, args);
      },
      resolve: (args) => user.query(api.campusEntry.getEntryState, args),
    });
    expect(state).toMatchObject({ recommendedNextScreen: 'campus_profile' });
    expect(attempts).toBe(1);
    await Promise.all(
      Array.from({ length: 4 }, () =>
        user.mutation(api.betaAccess.registerVerifiedAccount, { intent: 'resume' }),
      ),
    );
    expect((await counter(t))?.used).toBe(1);
    expect(
      await t.run((ctx) =>
        ctx.db
          .query('betaAccessAudit')
          .filter((q) => q.eq(q.field('action'), 'grant'))
          .collect(),
      ),
    ).toHaveLength(1);
  },
);

test('legacy verified-session resume recovers a missing registration without trusting client email', async () => {
  const { t } = await setup();
  const email = 'resume@stu.pku.edu.cn',
    user = t.withIdentity(identity(email, 'https://clerk.test|user_resume'));
  expect(
    await resolveAccountEntry({
      identity: { tokenIdentifier: 'user_resume', verifiedEmail: email },
      intent: 'resume',
      clerkConfigured: true,
      register: (args) => user.mutation(api.betaAccess.registerVerifiedAccount, args),
      resolve: (args) => user.query(api.campusEntry.getEntryState, args),
    }),
  ).toMatchObject({ recommendedNextScreen: 'campus_profile' });
  await expect(
    t.mutation(api.betaAccess.registerVerifiedAccount, {
      verifiedEmail: email,
      tokenIdentifier: email,
    }),
  ).rejects.toThrow();
  const unverified = t.withIdentity({ ...identity(email), emailVerified: false });
  await expect(
    unverified.mutation(api.betaAccess.registerVerifiedAccount, { verifiedEmail: email }),
  ).rejects.toThrow();
  await expect(
    t
      .withIdentity(identity('unapproved@external.test'))
      .mutation(api.betaAccess.registerVerifiedAccount, {
        verifiedEmail: email,
        tokenIdentifier: email,
      }),
  ).rejects.toThrow(/REGISTRATION_EMAIL_UNAPPROVED/);
});

test('concurrent 300th and 301st activation preserves both registrations and never exceeds the cap', async () => {
  const { t, admin } = await setup();
  await capacity(t, 299);
  const users = ['one', 'two'].map((name) => t.withIdentity(identity(`${name}@stu.pku.edu.cn`)));
  const results = await Promise.all(
    users.map((user) => user.mutation(api.betaAccess.registerVerifiedAccount, {})),
  );
  expect(results.filter((r) => r.accepted)).toHaveLength(1);
  expect(results.find((r) => !r.accepted)).toMatchObject({
    state: 'waiting',
    activationWaitingReason: 'capacity_full',
  });
  expect((await counter(t))?.used).toBe(300);
  expect(await t.run((ctx) => ctx.db.query('townRegistrations').collect())).toHaveLength(2);
  const waiting = users[results.findIndex((r) => !r.accepted)];
  await waiting.mutation(api.betaAccess.registerVerifiedAccount, { intent: 'resume' });
  const before = (await counter(t))!;
  await admin.mutation(api.betaAccess.manageActivationLimit, {
    limit: 301,
    expectedRevision: before.revision,
    reason,
  });
  expect((await counter(t))?.used).toBe(300);
  expect(
    await waiting.mutation(api.betaAccess.registerVerifiedAccount, { intent: 'resume' }),
  ).toMatchObject({ state: 'profile' });
  expect((await counter(t))?.used).toBe(301);
});

test('a full waiting login attempts activation once and returns an honest, stable waiting state', async () => {
  const { t } = await setup();
  await capacity(t, 300);
  const email = 'full@stu.pku.edu.cn',
    user = t.withIdentity(identity(email));
  await user.mutation(api.betaAccess.registerVerifiedAccount, {});
  let attempts = 0;
  expect(
    await resolveAccountEntry({
      identity: { tokenIdentifier: email, verifiedEmail: email },
      intent: 'login',
      clerkConfigured: true,
      register: (args) => {
        attempts++;
        return user.mutation(api.betaAccess.registerVerifiedAccount, args);
      },
      resolve: (args) => user.query(api.campusEntry.getEntryState, args),
    }),
  ).toMatchObject({
    recommendedNextScreen: 'waitlist',
    invitationCodeRequired: false,
    activationWaitingReason: 'capacity_full',
  });
  expect(attempts).toBe(1);
  expect((await counter(t))?.used).toBe(300);
  expect(await t.run((ctx) => ctx.db.query('betaCodeAttempts').collect())).toHaveLength(0);
  await expect(user.mutation(api.campusEntry.saveCampusProfile, profile)).rejects.toThrow();
});

test('explicit revocation and deletion processing block automatic activation without refunding usage', async () => {
  const { t, admin } = await setup();
  const user = t.withIdentity(identity('revoked@stu.pku.edu.cn'));
  await user.mutation(api.betaAccess.registerVerifiedAccount, {});
  const row = (await t.run((ctx) => ctx.db.query('townRegistrations').unique()))!;
  await admin.mutation(api.betaAccess.manageAccount, {
    registrationId: row._id,
    operation: 'revoke',
    reason,
  });
  await expect(
    user.mutation(api.betaAccess.registerVerifiedAccount, { intent: 'resume' }),
  ).rejects.toThrow(/ACCOUNT_REVOKED/);
  const deleting = t.withIdentity(identity('deleting@stu.pku.edu.cn'));
  await t.run((ctx) =>
    ctx.db.insert('campusAccountDeletionJobs', {
      clerkUserId: 'user_deleting',
      tokenIdentifier: 'deleting@stu.pku.edu.cn',
      universityId: 'thu_town',
      email: 'deleting@stu.pku.edu.cn',
      nicknameSnapshot: 'Deleting account',
      status: 'processing',
      phase: 'coreIdentity',
      playerIds: [],
      retryCount: 0,
      requestedAt: 1,
      updatedAt: 1,
    }),
  );
  await expect(
    deleting.mutation(api.betaAccess.registerVerifiedAccount, { intent: 'resume' }),
  ).rejects.toThrow(/ACCOUNT_REVOKED/);
  expect((await counter(t))?.used).toBe(1);
});

test('preserved admission and progress survive resume at a full cap without counting again', async () => {
  const { t } = await setup();
  const email = 'legacy@stu.pku.edu.cn',
    user = t.withIdentity(identity(email));
  await user.mutation(api.betaAccess.registerVerifiedAccount, {});
  await user.mutation(api.campusEntry.saveCampusProfile, profile);
  const saved = await t.run(async (ctx) => {
    const row = (await ctx.db.query('townRegistrations').unique())!;
    await ctx.db.delete(row._id);
    const cap = (await ctx.db.query('townActivationCapacity').unique())!;
    await ctx.db.patch(cap._id, { limit: cap.used });
    return ctx.db.query('studentProfiles').collect();
  });
  expect(
    await user.mutation(api.betaAccess.registerVerifiedAccount, { intent: 'resume' }),
  ).toMatchObject({ state: 'game' });
  expect((await counter(t))?.used).toBe(1);
  expect(await t.run((ctx) => ctx.db.query('studentProfiles').collect())).toEqual(saved);
});

test('policy control is authorized, revision-checked and audited independently of code state', async () => {
  const { t, admin } = await setup();
  const user = t.withIdentity(identity('policy@stu.pku.edu.cn'));
  const args = { requireInvitationCode: true, expectedRevision: 0, reason };
  await expect(user.mutation(api.betaAccess.manageEntryPolicy, args)).rejects.toThrow();
  await expect(t.mutation(api.betaAccess.manageEntryPolicy, args)).rejects.toThrow();
  await admin.mutation(api.betaAccess.manageEntryPolicy, args);
  await expect(admin.mutation(api.betaAccess.manageEntryPolicy, args)).rejects.toThrow(/Reload/);
  expect(await user.mutation(api.betaAccess.registerVerifiedAccount, {})).toMatchObject({
    state: 'waiting',
  });
  const codeId = await t.run((ctx) =>
    ctx.db.insert('townBetaCodes', {
      key: 'shared-v1',
      digest: 'preserved-disabled-digest',
      enabled: false,
      revision: 2,
      createdAt: 1,
      updatedAt: 1,
      updatedBy: 'test-admin',
    }),
  );
  await admin.mutation(api.betaAccess.manageEntryPolicy, {
    ...args,
    requireInvitationCode: false,
    expectedRevision: 1,
  });
  expect(
    await user.mutation(api.betaAccess.registerVerifiedAccount, { intent: 'resume' }),
  ).toMatchObject({ state: 'profile' });
  expect(
    await user.mutation(api.betaAccess.redeemBetaCode, { code: 'old-client-compatibility' }),
  ).toEqual({ accepted: true });
  expect(await t.run((ctx) => ctx.db.get(codeId))).toMatchObject({
    digest: 'preserved-disabled-digest',
    enabled: false,
    revision: 2,
  });
  expect((await admin.query(api.betaAccess.adminSnapshot, {})).entryPolicy).toEqual({
    requireInvitationCode: false,
    revision: 2,
  });
  await admin.mutation(api.betaAccess.manageEntryPolicy, { ...args, expectedRevision: 2 });
  expect(await user.query(api.betaAccess.getMyBetaAccess, {})).toMatchObject({ state: 'profile' });
});

test('Users admin distinguishes unregistered, waiting, activated, admitted and revoked accounts', async () => {
  const { t, admin } = await setup();
  const email = 'directory@stu.pku.edu.cn',
    token = tokenIdentifierForClerkUserId('user_directory');
  const user = t.withIdentity(identity(email, token));
  const directoryUser = {
    id: 'user_directory',
    name: 'Directory player',
    email,
    verified: true,
    createdAt: 1,
    lastSignInAt: null,
  };
  const status = async () =>
    (
      await t.query(internal.campusAdminUserData.enrich, {
        universityId: 'thu_town',
        users: [directoryUser],
      })
    )[0];
  expect(await status()).toMatchObject({ betaAccess: 'unregistered', profileComplete: false });
  await admin.mutation(api.betaAccess.manageEntryPolicy, {
    requireInvitationCode: true,
    expectedRevision: 0,
    reason,
  });
  await user.mutation(api.betaAccess.registerVerifiedAccount, {});
  expect(await status()).toMatchObject({ betaAccess: 'waiting', profileComplete: false });
  await admin.mutation(api.betaAccess.manageEntryPolicy, {
    requireInvitationCode: false,
    expectedRevision: 1,
    reason,
  });
  await user.mutation(api.betaAccess.registerVerifiedAccount, { intent: 'resume' });
  expect(await status()).toMatchObject({ betaAccess: 'activated', profileComplete: false });
  await user.mutation(api.campusEntry.saveCampusProfile, profile);
  expect(await status()).toMatchObject({ betaAccess: 'active', profileComplete: true });
  const row = (await t.run((ctx) => ctx.db.query('townRegistrations').unique()))!;
  await admin.mutation(api.betaAccess.manageAccount, {
    registrationId: row._id,
    operation: 'revoke',
    reason,
  });
  expect(await status()).toMatchObject({ betaAccess: 'revoked', profileComplete: true });
});
