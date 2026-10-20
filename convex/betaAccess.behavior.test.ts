import { jest } from '@jest/globals';
import { convexTest } from 'convex-test';
import schema from './schema';
import { api, internal } from './_generated/api';
import { defaultStudentAppearance } from '../data/characterCatalog';
import { requireInvitedCampusActor } from './campus/identity';
import { resolveAccountEntry, type VerifiedRegistrationInput } from '../src/components/entry/accountEntryFlow';
const modules = {
  './_generated/server.js': () => import('./_generated/server.js'),
  './schoolRegistry.ts': () => import('./schoolRegistry'),
  './betaAccess.ts': () => import('./betaAccess'),
  './campusAccountDeletion.ts': () => import('./campusAccountDeletion'),
  './campusEntry.ts': () => import('./campusEntry'),
  './profilePortraitRecords.ts': () => import('./profilePortraitRecords'),
  './campusForum.ts': () => import('./campusForum'),
  './townDaily.ts': () => import('./townDaily'),
  './petAdventure.ts': () => import('./petAdventure'),
  './campusDiscovery.ts': () => import('./campusDiscovery'),
};
const savedEnv = { ...process.env };
beforeEach(() => {
  jest.useFakeTimers();
  Object.assign(process.env, {
    TTOWN_ENV: 'development',
    TTOWN_ADMIN_EMAILS: 'admin@operator.test',
    TTOWN_INITIAL_BETA_CODE: 'test-beta-code',
    TTOWN_BETA_CODE_PEPPER: 'test-pepper',
    TTOWN_PET_ADVENTURE_ENABLED: 'true',
  });
});
afterEach(() => {
  jest.clearAllTimers();
  jest.useRealTimers();
});
afterAll(() => {
  process.env = savedEnv;
});
const identity = (email: string) => ({
  subject: email,
  tokenIdentifier: email,
  email,
  emailVerified: true,
});
async function setup(email = 'new@stu.pku.edu.cn') {
  const t = convexTest(schema, modules);
  await t.mutation(internal.schoolRegistry.importReviewedRegistry, {});
  await t.mutation(internal.betaAccess.initializeSharedCode, {});
  // These regressions exercise the optional code-required policy.
  await t.run(ctx => ctx.db.insert('townEntryPolicies', { key: 'ttown', requireInvitationCode: true,
    revision: 1, updatedAt: 1, updatedBy: 'test-admin' }));
  return {
    t,
    user: t.withIdentity(identity(email)),
    email,
    admin: t.withIdentity(identity('admin@operator.test')),
  };
}
const fields = (homeUniversityId = 'pku_town', profileRole = 'student') => ({
  nickname: 'New player',
  avatar: defaultStudentAppearance,
  portraitPresetId: 'portrait-v1-06',
  profileRole,
  staffRole: profileRole === 'faculty_staff' ? 'postdoc' : undefined,
  stage:
    profileRole === 'faculty_staff'
      ? 'staff'
      : profileRole === 'alumni'
        ? 'alumni'
        : 'undergraduate',
  schoolOrDepartment: '',
  major: '',
  academicField: 'unspecified',
  homeUniversityId,
  gender: 'undisclosed',
});

test.each(['waiting', 'profile', 'game'] as const)(
  'duplicate registration of a %s account is rejected without changing grants or progress',
  async (state) => {
    const { t, user } = await setup();
    await user.mutation(api.betaAccess.registerVerifiedAccount, {
      homeUniversityId: 'pku_town', code: state === 'waiting' ? undefined : 'test-beta-code',
    });
    if (state !== 'waiting') await user.mutation(api.betaAccess.redeemBetaCode, { code: 'test-beta-code' });
    if (state === 'game') await user.mutation(api.campusEntry.saveCampusProfile, fields());
    const snapshot = () => t.run(async (ctx) => ({
      registrations: await ctx.db.query('townRegistrations').collect(),
      admissions: await ctx.db.query('accountAdmissions').collect(),
      profiles: await ctx.db.query('studentProfiles').collect(),
      attempts: await ctx.db.query('betaCodeAttempts').collect(),
    }));
    const before = await snapshot();
    await expect(user.mutation(api.betaAccess.registerVerifiedAccount, {
      homeUniversityId: 'pku_town', code: 'test-beta-code', intent: 'create',
    })).rejects.toThrow(/ACCOUNT_ALREADY_REGISTERED/);
    expect(await snapshot()).toEqual(before);
    expect(await user.query(api.betaAccess.getMyBetaAccess, {})).toMatchObject({ state });
  },
);

test('the default registration intent cannot reuse an account; verified resume stays idempotent', async () => {
  const { t, user } = await setup();
  await user.mutation(api.betaAccess.registerVerifiedAccount, {});
  await expect(user.mutation(api.betaAccess.registerVerifiedAccount, {})).rejects.toThrow(/ACCOUNT_ALREADY_REGISTERED/);
  await user.mutation(api.betaAccess.registerVerifiedAccount, { intent: 'resume' });
  await user.mutation(api.betaAccess.registerVerifiedAccount, { intent: 'resume' });
  expect(await t.run((ctx) => ctx.db.query('townRegistrations').collect())).toHaveLength(1);
  expect(await user.query(api.betaAccess.getMyBetaAccess, {})).toMatchObject({ state: 'waiting' });
});

test('an email already associated with another account cannot create or resume a duplicate', async () => {
  const { t, user, email } = await setup();
  await user.mutation(api.betaAccess.registerVerifiedAccount, {});
  const other = t.withIdentity({ ...identity(email), subject: 'different-user', tokenIdentifier: 'different-user' });
  for (const intent of ['create', 'resume'] as const) {
    await expect(other.mutation(api.betaAccess.registerVerifiedAccount, {
      code: 'test-beta-code', intent,
    })).rejects.toThrow(/ACCOUNT_ALREADY_REGISTERED/);
  }
  expect(await t.run((ctx) => ctx.db.query('townRegistrations').collect())).toHaveLength(1);
});

test('a retained legacy admission cannot be used to register again', async () => {
  const { t, user, email } = await setup();
  await user.mutation(api.betaAccess.registerVerifiedAccount, {});
  await user.mutation(api.betaAccess.redeemBetaCode, { code: 'test-beta-code' });
  await user.mutation(api.campusEntry.saveCampusProfile, fields());
  await t.run(async (ctx) => {
    const row = (await ctx.db.query('townRegistrations').collect())[0];
    await ctx.db.delete(row._id);
  });
  await expect(user.mutation(api.betaAccess.registerVerifiedAccount, {})).rejects.toThrow(/ACCOUNT_ALREADY_REGISTERED/);
  const differentAccount = t.withIdentity({ ...identity(email), subject: 'another-user', tokenIdentifier: 'another-user' });
  await expect(differentAccount.mutation(api.betaAccess.registerVerifiedAccount, { intent: 'resume' })).rejects.toThrow(/ACCOUNT_ALREADY_REGISTERED/);
  expect(await user.query(api.betaAccess.getMyBetaAccess, {})).toMatchObject({ state: 'game' });
});

test('client registration/login uses the actual backend waiting → profile → admitted sequence', async () => {
  const { user, email } = await setup();
  const input = { tokenIdentifier: email, verifiedEmail: email };
  const callbacks = {
    identity: input, clerkConfigured: false,
    register: (args: VerifiedRegistrationInput) => user.mutation(api.betaAccess.registerVerifiedAccount, args),
    resolve: (args: typeof input) => user.query(api.campusEntry.getEntryState, args),
  };
  expect(await resolveAccountEntry({ ...callbacks, intent: 'register', homeUniversityId: 'pku_town' })).toMatchObject({ recommendedNextScreen: 'waitlist' });
  expect(await resolveAccountEntry({ ...callbacks, intent: 'login' })).toMatchObject({ recommendedNextScreen: 'waitlist' });
  await user.mutation(api.betaAccess.redeemBetaCode, { code: 'test-beta-code' });
  expect(await resolveAccountEntry({ ...callbacks, intent: 'login' })).toMatchObject({ recommendedNextScreen: 'campus_profile', profile: null });
  await user.mutation(api.campusEntry.saveCampusProfile, fields());
  expect(await resolveAccountEntry({ ...callbacks, intent: 'login' })).toMatchObject({ recommendedNextScreen: 'game', accessMode: 'full', profile: { homeUniversityId: 'pku_town' } });
  await expect(resolveAccountEntry({ ...callbacks, intent: 'register' })).rejects.toThrow(/ACCOUNT_ALREADY_REGISTERED/);
});
test.each([undefined, 'wrong', 'test-beta-code'])(
  'registration never redeems a supplied %s code and blocks profile and game APIs',
  async (code) => {
    const { t, user } = await setup();
    expect(await user.mutation(api.betaAccess.registerVerifiedAccount, { code })).toMatchObject({
      state: 'waiting',
      accepted: false,
    });
    expect((await user.query(api.campusEntry.getEntryState, {})).recommendedNextScreen).toBe(
      'waitlist',
    );
    await expect(user.mutation(api.campusEntry.saveCampusProfile, fields())).rejects.toThrow(
      /Unlock/,
    );
    await expect(user.query(api.petAdventure.getHome, {})).rejects.toThrow();
    await expect(
      user.query(api.campusForum.listPosts, { paginationOpts: { cursor: null, numItems: 10 } }),
    ).rejects.toThrow();
    await expect(user.run((ctx) => requireInvitedCampusActor(ctx))).rejects.toThrow();
    expect(await t.run((ctx) => ctx.db.query('accountAdmissions').collect())).toHaveLength(0);
  },
);
test('correct code is account bound and idempotent; admission occurs only after profile save', async () => {
  const { t, user } = await setup();
  await user.mutation(api.betaAccess.registerVerifiedAccount, {});
  expect(await user.mutation(api.betaAccess.redeemBetaCode, { code: 'test-beta-code' })).toMatchObject({ accepted: true });
  expect(await user.query(api.betaAccess.getMyBetaAccess, {})).toMatchObject({ state: 'profile' });
  expect(await t.run((ctx) => ctx.db.query('accountAdmissions').collect())).toHaveLength(0);
  await expect(user.run((ctx) => requireInvitedCampusActor(ctx))).rejects.toThrow();
  expect(await user.mutation(api.betaAccess.redeemBetaCode, { code: 'anything' })).toEqual({
    accepted: true,
  });
  await user.mutation(api.campusEntry.saveCampusProfile, fields());
  expect(await user.query(api.betaAccess.getMyBetaAccess, {})).toMatchObject({ state: 'game' });
  const profile = (await user.query(api.campusEntry.getEntryState, {})).profile!;
  expect(profile).toMatchObject({
    portraitPresetId: 'portrait-v1-06',
    avatar: defaultStudentAppearance,
    schoolOrDepartment: '',
    major: '',
    academicField: 'unspecified',
    profileRole: 'student',
  });
  expect(await t.run((ctx) => ctx.db.query('townRegistrations').collect())).toHaveLength(1);
  expect(await t.run((ctx) => ctx.db.query('accountAdmissions').collect())).toHaveLength(1);
});
test.each([undefined, 'pku_town'] as const)(
  'profile recovery repairs missing routing and preserves recorded campus %s',
  async (legacyCampus) => {
    const { t, user } = await setup();
    await user.mutation(api.betaAccess.registerVerifiedAccount, {});
    await user.mutation(api.betaAccess.redeemBetaCode, { code: 'test-beta-code' });
    const saved = await user.mutation(api.campusEntry.saveCampusProfile, fields());
    await t.run(ctx => ctx.db.patch(saved!._id, {
      campusId: legacyCampus, universityId: 'pku_town', createdAt: 123,
    }));
    if (legacyCampus === undefined) {
      expect(await user.query(api.campusEntry.getEntryState, {})).toMatchObject({
        recommendedNextScreen: 'campus_profile', profile: null,
      });
    }
    await user.mutation(api.campusEntry.saveCampusProfile, fields());
    expect(await user.query(api.campusEntry.getEntryState, {})).toMatchObject({
      recommendedNextScreen: 'game', campusId: 'thu_town',
      profile: { homeUniversityId: 'pku_town', campusId: legacyCampus ?? 'thu_town', createdAt: 123 },
    });
    expect(await t.run(ctx => ctx.db.query('studentProfiles').collect())).toHaveLength(1);
    expect(await t.run(ctx => ctx.db.get(saved!._id))).toMatchObject({ universityId: 'pku_town' });
  },
);

test('five failed attempts persist and limit correct redemption for 15 minutes', async () => {
  const { t, user } = await setup();
  await user.mutation(api.betaAccess.registerVerifiedAccount, {});
  for (let i = 0; i < 5; i++)
    expect(await user.mutation(api.betaAccess.redeemBetaCode, { code: 'bad' })).toMatchObject({
      accepted: false,
    });
  expect(
    await user.mutation(api.betaAccess.redeemBetaCode, { code: 'test-beta-code' }),
  ).toMatchObject({ accepted: false, retryAfterMs: expect.any(Number) });
  await t.run(async (ctx) => {
    const row = (await ctx.db.query('betaCodeAttempts').collect())[0];
    await ctx.db.patch(row._id, { windowStart: Date.now() - 900001 });
  });
  expect(await user.mutation(api.betaAccess.redeemBetaCode, { code: 'test-beta-code' })).toEqual({
    accepted: true,
  });
});
test('disabled/rotated codes block new redemption, preserve existing grants; admin audit excludes secret', async () => {
  const { t, user, admin } = await setup();
  await user.mutation(api.betaAccess.registerVerifiedAccount, {});
  await user.mutation(api.betaAccess.redeemBetaCode, { code: 'test-beta-code' });
  await admin.mutation(api.betaAccess.manageCode, {
    enabled: false,
    expectedRevision: 1,
    reason: 'Pause new beta admissions',
  });
  const next = t.withIdentity(identity('another@stu.pku.edu.cn'));
  await next.mutation(api.betaAccess.registerVerifiedAccount, {});
  expect(
    await next.mutation(api.betaAccess.redeemBetaCode, { code: 'test-beta-code' }),
  ).toMatchObject({ accepted: false });
  expect(await user.query(api.betaAccess.getMyBetaAccess, {})).toMatchObject({ state: 'profile' });
  await admin.mutation(api.betaAccess.manageCode, { enabled: true, code: 'rotated-test-code', expectedRevision: 2, reason: 'Rotate the shared test beta code' });
  expect(await next.mutation(api.betaAccess.redeemBetaCode, { code: 'test-beta-code' })).toMatchObject({ accepted: false });
  expect(await next.mutation(api.betaAccess.redeemBetaCode, { code: 'rotated-test-code' })).toMatchObject({ accepted: true });

  await user.mutation(api.campusEntry.saveCampusProfile, fields());
  const data = await admin.query(api.betaAccess.adminSnapshot, {});
  expect(JSON.stringify(data)).not.toMatch(/test-beta-code|digest|test-pepper/);
  await expect(
    user.mutation(api.betaAccess.manageCode, {
      enabled: true,
      expectedRevision: 2,
      reason: 'Unauthorized admin action',
    }),
  ).rejects.toThrow();
  await expect(
    admin.mutation(api.betaAccess.manageCode, {
      enabled: true,
      expectedRevision: 1,
      reason: 'Stale admin change',
    }),
  ).rejects.toThrow(/another administrator/);
});
test.each([
  ['a@mails.tsinghua.edu.cn', 'thu_town'],
  ['a@mail.tsinghua.edu.cn', 'thu_town'],
  ['a@tsinghua.org.cn', 'thu_town'],
  ['a@stu.pku.edu.cn', 'pku_town'],
  ['a@mails.ucas.ac.cn', 'ucas'],
])('%s supports all self-declared roles and optional fields', async (email, school) => {
  const { user } = await setup(email);
  await user.mutation(api.betaAccess.registerVerifiedAccount, {});
  await user.mutation(api.betaAccess.redeemBetaCode, { code: 'test-beta-code' });
  for (const role of ['student', 'faculty_staff', 'alumni'])
    expect(
      await user.mutation(api.campusEntry.saveCampusProfile, fields(school, role)),
    ).toMatchObject({ profileRole: role });
});
test('unsupported/conflicting school, unverified identity, and revoked accounts cannot unlock', async () => {
  const { t, user, admin } = await setup();
  await expect(
    user.mutation(api.betaAccess.registerVerifiedAccount, {
      homeUniversityId: 'thu_town',
      code: 'test-beta-code',
    }),
  ).rejects.toThrow(/match/);
  await expect(
    t
      .withIdentity(identity('a@stu.pku.edu.cn.evil.test'))
      .mutation(api.betaAccess.registerVerifiedAccount, { code: 'test-beta-code' }),
  ).rejects.toThrow();
  await expect(
    t
      .withIdentity({ ...identity('a@stu.pku.edu.cn'), emailVerified: false })
      .mutation(api.betaAccess.registerVerifiedAccount, { code: 'test-beta-code' }),
  ).rejects.toThrow();
  await user.mutation(api.betaAccess.registerVerifiedAccount, {});
  await user.mutation(api.betaAccess.redeemBetaCode, { code: 'test-beta-code' });
  const row = (await admin.query(api.betaAccess.adminSnapshot, {})).accounts[0];
  await admin.mutation(api.betaAccess.manageAccount, {
    registrationId: row._id,
    operation: 'revoke',
    reason: 'Explicit account revocation',
  });
  await expect(user.mutation(api.campusEntry.saveCampusProfile, fields())).rejects.toThrow();
  await expect(
    user.mutation(api.betaAccess.redeemBetaCode, { code: 'test-beta-code' }),
  ).rejects.toThrow(/revoked/);
  await expect(
    admin.mutation(api.betaAccess.manageAccount, {
      registrationId: row._id,
      operation: 'grant',
      reason: 'Cannot override a revocation',
    }),
  ).rejects.toThrow();
});
test('email mapping suspension blocks profile admission but preserves already admitted accounts', async () => {
  const { t, user } = await setup();
  await user.mutation(api.betaAccess.registerVerifiedAccount, {});
  await user.mutation(api.betaAccess.redeemBetaCode, { code: 'test-beta-code' });
  const domain = await t.run((ctx) =>
    ctx.db
      .query('schoolEmailDomains')
      .withIndex('byDomain', (q) => q.eq('domain', 'stu.pku.edu.cn'))
      .unique(),
  );
  await t.run((ctx) => ctx.db.patch(domain!._id, { status: 'suspended' }));
  await expect(user.mutation(api.campusEntry.saveCampusProfile, fields())).rejects.toThrow(
    /not approved/,
  );
  await t.run((ctx) => ctx.db.patch(domain!._id, { status: 'approved' }));
  await user.mutation(api.campusEntry.saveCampusProfile, fields());
  await t.run((ctx) => ctx.db.patch(domain!._id, { status: 'suspended' }));
  expect(await user.query(api.betaAccess.getMyBetaAccess, {})).toMatchObject({ state: 'game' });
});
test('owned portrait references are enforced, independent of map appearance, and replacement is cleaned', async () => {
  const { t, user, email } = await setup();
  await user.mutation(api.betaAccess.registerVerifiedAccount, {});
  await user.mutation(api.betaAccess.redeemBetaCode, { code: 'test-beta-code' });
  const storage = await t.run((ctx) =>
    ctx.storage.store(new Blob(['test'], { type: 'image/webp' })),
  );
  await t.mutation(internal.profilePortraitRecords.registerUpload, {
    tokenIdentifier: email,
    verifiedEmail: email,
    storageId: storage,
  });
  await user.mutation(api.campusEntry.saveCampusProfile, {
    ...fields(),
    portraitPresetId: undefined,
    portraitStorageId: storage,
  });
  expect((await user.query(api.campusEntry.getEntryState, {})).profile).toMatchObject({
    portraitStorageId: storage,
  });
  const other = t.withIdentity(identity('other@stu.pku.edu.cn'));
  await other.mutation(api.betaAccess.registerVerifiedAccount, {});
  await other.mutation(api.betaAccess.redeemBetaCode, { code: 'test-beta-code' });
  await expect(
    other.mutation(api.campusEntry.saveCampusProfile, {
      ...fields(),
      portraitPresetId: undefined,
      portraitStorageId: storage,
    }),
  ).rejects.toThrow(/another account/);
  await user.mutation(api.campusEntry.saveCampusProfile, {
    ...fields(),
    avatar: 'student-mint-sweatshirt',
    portraitPresetId: undefined,
    portraitStorageId: storage,
  });
  expect((await user.query(api.campusEntry.getEntryState, {})).profile?.portraitStorageId).toBe(
    storage,
  );
  await user.mutation(api.campusEntry.saveCampusProfile, fields());
  expect(await t.run((ctx) => ctx.storage.getUrl(storage))).toBeNull();
});

test('abandoned uploads expire and account deletion removes active uploads, grants and admissions', async () => {
  const { t, user, email } = await setup();
  await user.mutation(api.betaAccess.registerVerifiedAccount, {});
  await user.mutation(api.betaAccess.redeemBetaCode, { code: 'test-beta-code' });
  const pending = await t.run((ctx) =>
    ctx.storage.store(new Blob(['pending'], { type: 'image/webp' })),
  );
  await t.mutation(internal.profilePortraitRecords.registerUpload, {
    tokenIdentifier: email,
    verifiedEmail: email,
    storageId: pending,
  });
  const row = (await t.run((ctx) => ctx.db.query('profilePortraitUploads').collect()))[0];
  await t.mutation(internal.profilePortraitRecords.expireUpload, { id: row._id });
  expect(await t.run((ctx) => ctx.storage.getUrl(pending))).toBeNull();
  const active = await t.run((ctx) =>
    ctx.storage.store(new Blob(['active'], { type: 'image/webp' })),
  );
  await t.mutation(internal.profilePortraitRecords.registerUpload, {
    tokenIdentifier: email,
    verifiedEmail: email,
    storageId: active,
  });
  await user.mutation(api.campusEntry.saveCampusProfile, {
    ...fields(),
    portraitPresetId: undefined,
    portraitStorageId: active,
  });
  const jobId = await t.run((ctx) =>
    ctx.db.insert('campusAccountDeletionJobs', {
      clerkUserId: 'user_cleanup',
      tokenIdentifier: email,
      email,
      universityId: 'thu_town',
      nicknameSnapshot: 'New player',
      status: 'processing',
      phase: 'coreIdentity',
      playerIds: [],
      playerRefs: [],
      retryCount: 0,
      requestedAt: Date.now(),
      updatedAt: Date.now(),
      clerkDeletedAt: Date.now(),
    }),
  );
  for (let i = 0; i < 8; i++)
    await t.mutation(internal.campusAccountDeletion.runAccountDeletionBatch, { jobId });
  expect(await t.run((ctx) => ctx.storage.getUrl(active))).toBeNull();
  for (const table of [
    'studentProfiles',
    'townRegistrations',
    'profilePortraitUploads',
    'accountAdmissions',
  ] as const)
    expect(await t.run((ctx) => ctx.db.query(table).collect())).toHaveLength(0);
  // A completed deletion removes private records without refunding lifetime usage.
  expect((await t.run(ctx => ctx.db.query('townActivationCapacity').unique()))?.used).toBe(1);
  const next = t.withIdentity(identity('after-deletion@stu.pku.edu.cn'));
  await next.mutation(api.betaAccess.registerVerifiedAccount, {});
  await next.mutation(api.betaAccess.redeemBetaCode, { code: 'test-beta-code' });
  expect((await t.run(ctx => ctx.db.query('townActivationCapacity').unique()))?.used).toBe(2);
});

test('changing the verified email requires approved mapping and school revalidation', async () => {
  const { t, user, email } = await setup();
  await user.mutation(api.betaAccess.registerVerifiedAccount, {});
  await user.mutation(api.betaAccess.redeemBetaCode, { code: 'test-beta-code' });
  await user.mutation(api.campusEntry.saveCampusProfile, fields());
  const unapproved = t.withIdentity({ ...identity('changed@unapproved.test'), tokenIdentifier: email });
  await expect(unapproved.mutation(api.campusEntry.saveCampusProfile, fields())).rejects.toThrow();
  await expect(unapproved.mutation(api.betaAccess.registerVerifiedAccount, {})).rejects.toThrow(/not been approved/);
  const changed = t.withIdentity({ ...identity('changed@mails.ucas.ac.cn'), tokenIdentifier: email });
  expect(await changed.query(api.betaAccess.getMyBetaAccess, {})).toMatchObject({ admitted: false, state: 'registration_required' });
  await changed.mutation(api.betaAccess.registerVerifiedAccount, { homeUniversityId: 'ucas', intent: 'resume' });
  await expect(changed.mutation(api.campusEntry.saveCampusProfile, fields())).rejects.toThrow(/match/);
  await changed.mutation(api.campusEntry.saveCampusProfile, fields('ucas'));
  expect(await changed.query(api.betaAccess.getMyBetaAccess, {})).toMatchObject({ admitted: true });
});

test('wizard choices are validated server-side before admission and work roles persist', async () => {
  const { t, user } = await setup();
  await user.mutation(api.betaAccess.registerVerifiedAccount, {});
  await user.mutation(api.betaAccess.redeemBetaCode, { code: 'test-beta-code' });
  await expect(user.mutation(api.campusEntry.saveCampusProfile, { ...fields(), gender: undefined })).rejects.toThrow(/gender/);
  await expect(user.mutation(api.campusEntry.saveCampusProfile, { ...fields('pku_town', 'faculty_staff'), staffRole: undefined })).rejects.toThrow(/work role/);
  expect(await t.run(ctx => ctx.db.query('accountAdmissions').collect())).toHaveLength(0);
  await user.mutation(api.campusEntry.saveCampusProfile, fields('pku_town', 'faculty_staff'));
  const read = () => t.run(ctx => ctx.db.query('studentProfiles').first());
  expect(await read()).toMatchObject({ staffRole: 'postdoc', studentStage: 'staff', gender: 'undisclosed' });
  await user.mutation(api.campusEntry.saveCampusProfile, fields('pku_town', 'alumni'));
  expect(await read()).toMatchObject({ profileRole: 'alumni', studentStage: 'alumni' });
  expect((await read())?.staffRole).toBeUndefined();
});
