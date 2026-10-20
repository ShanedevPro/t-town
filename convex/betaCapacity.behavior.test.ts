import { convexTest } from 'convex-test';
import schema from './schema';
import { api, internal } from './_generated/api';

const modules = {
  './_generated/server.js': () => import('./_generated/server.js'),
  './schoolRegistry.ts': () => import('./schoolRegistry'),
  './betaAccess.ts': () => import('./betaAccess'),
  './campusEntry.ts': () => import('./campusEntry'),
};
const savedEnv = { ...process.env };
beforeEach(() =>
  Object.assign(process.env, {
    TTOWN_ENV: 'development',
    TTOWN_ADMIN_EMAILS: 'admin@operator.test',
    TTOWN_INITIAL_BETA_CODE: 'capacity-test-code',
    TTOWN_BETA_CODE_PEPPER: 'capacity-test-pepper',
  }),
);
afterAll(() => {
  process.env = savedEnv;
});
const identity = (email: string) => ({
  subject: email,
  tokenIdentifier: email,
  email,
  emailVerified: true,
});
async function setup(legacyGrants = 0) {
  const t = convexTest(schema, modules);
  await t.mutation(internal.schoolRegistry.importReviewedRegistry, {});
  await t.mutation(internal.betaAccess.initializeSharedCode, {});
  // These regressions exercise the optional code-required policy.
  await t.run(ctx => ctx.db.insert('townEntryPolicies', { key: 'ttown', requireInvitationCode: true,
    revision: 1, updatedAt: 1, updatedBy: 'test-admin' }));
  await t.run(async (ctx) => {
    for (let i = 0; i < legacyGrants; i++)
      await ctx.db.insert('townRegistrations', {
        tokenIdentifier: `legacy-${i}`,
        townId: 'ttown',
        verifiedEmail: `legacy-${i}@stu.pku.edu.cn`,
        verifiedEmailDomain: 'stu.pku.edu.cn',
        homeUniversityId: 'pku_town',
        codeGrant: { source: 'code', at: 1 },
        accessStatus: i % 2 ? 'revoked' : 'unlocked',
        createdAt: 1,
        updatedAt: 1,
      });
  });
  const admin = t.withIdentity(identity('admin@operator.test'));
  async function register(name: string) {
    const user = t.withIdentity(identity(`${name}@stu.pku.edu.cn`));
    await user.mutation(api.betaAccess.registerVerifiedAccount, {});
    return user;
  }
  return { t, admin, register };
}
const redeem = { code: 'capacity-test-code' };
const reason = 'Reviewed private-test activation capacity';

test('an empty private database initializes zero once; reinitialization cannot reset usage', async () => {
  const { t, admin, register } = await setup();
  await admin.mutation(api.betaAccess.manageActivationLimit, {
    limit: 300,
    expectedRevision: 0,
    expectedObservedUsed: 0,
    reason,
  });
  expect((await admin.query(api.betaAccess.adminSnapshot, {})).capacity).toMatchObject({
    initialized: true,
    used: 0,
    limit: 300,
    revision: 1,
  });
  const user = await register('fresh');
  await user.mutation(api.betaAccess.redeemBetaCode, redeem);
  await expect(
    admin.mutation(api.betaAccess.manageActivationLimit, {
      limit: 300,
      expectedRevision: 0,
      expectedObservedUsed: 0,
      historicalUsed: 0,
      reason,
    }),
  ).rejects.toThrow('Reload');
  expect(await t.run((ctx) => ctx.db.query('townActivationCapacity').collect())).toHaveLength(1);
  expect((await admin.query(api.betaAccess.adminSnapshot, {})).capacity.used).toBe(1);
});

test('backfills 299 distinct preserved grants; 300th activates and 301st remains waiting', async () => {
  const { t, admin, register } = await setup(299);
  const last = await register('last');
  const extra = await register('extra');
  expect((await admin.query(api.betaAccess.adminSnapshot, {})).capacity).toMatchObject({
    used: 299,
    limit: 300,
    initialized: false,
  });
  await expect(last.mutation(api.betaAccess.redeemBetaCode, redeem)).resolves.toEqual({
    accepted: true,
  });
  await expect(extra.mutation(api.betaAccess.redeemBetaCode, redeem)).rejects.toThrow(
    'BETA_CAPACITY_FULL',
  );
  expect((await admin.query(api.betaAccess.adminSnapshot, {})).capacity).toMatchObject({
    used: 300,
    limit: 300,
    initialized: true,
  });
  expect(await extra.query(api.betaAccess.getMyBetaAccess, {})).toMatchObject({ state: 'waiting' });
  expect(await t.run((ctx) => ctx.db.query('accountAdmissions').collect())).toHaveLength(0);
});

test('concurrent first redemptions and manual grant share the final atomic slot', async () => {
  const { t, admin, register } = await setup(299);
  const users = await Promise.all(['one', 'two', 'manual'].map(register));
  const row = await t.run((ctx) =>
    ctx.db
      .query('townRegistrations')
      .withIndex('byAccount', (q) => q.eq('tokenIdentifier', 'manual@stu.pku.edu.cn'))
      .unique(),
  );
  const results = await Promise.allSettled([
    users[0].mutation(api.betaAccess.redeemBetaCode, redeem),
    users[1].mutation(api.betaAccess.redeemBetaCode, redeem),
    admin.mutation(api.betaAccess.manageAccount, {
      registrationId: row!._id,
      operation: 'grant',
      reason,
    }),
  ]);
  expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  for (const result of results)
    if (result.status === 'rejected') expect(String(result.reason)).toContain('BETA_CAPACITY_FULL');
  expect((await admin.query(api.betaAccess.adminSnapshot, {})).capacity.used).toBe(300);
  const rows = await t.run((ctx) => ctx.db.query('townRegistrations').collect());
  expect(rows.filter((r) => r.codeGrant)).toHaveLength(300);
});

test('concurrent duplicate redemption and repeat manual grants consume exactly one each', async () => {
  const { admin, register } = await setup();
  const user = await register('repeat');
  const results = await Promise.all(
    Array.from({ length: 4 }, () => user.mutation(api.betaAccess.redeemBetaCode, redeem)),
  );
  expect(results.every((r) => r.accepted)).toBe(true);
  const manual = await register('manual');
  const row = (await admin.query(api.betaAccess.adminSnapshot, {})).accounts.find(
    (r) => r.verifiedEmail === 'manual@stu.pku.edu.cn',
  )!;
  for (let i = 0; i < 2; i++)
    await admin.mutation(api.betaAccess.manageAccount, {
      registrationId: row._id,
      operation: 'grant',
      reason,
    });
  expect(await manual.query(api.betaAccess.getMyBetaAccess, {})).toMatchObject({
    state: 'profile',
  });
  expect((await admin.query(api.betaAccess.adminSnapshot, {})).capacity.used).toBe(2);
});

test('manual grant uses the 300th slot; a subsequent manual grant is rejected atomically', async () => {
  const { admin, register } = await setup(299);
  await register('manual-last');
  await register('manual-extra');
  let snapshot = await admin.query(api.betaAccess.adminSnapshot, {});
  const last = snapshot.accounts.find((r) => r.verifiedEmail === 'manual-last@stu.pku.edu.cn')!;
  const extra = snapshot.accounts.find((r) => r.verifiedEmail === 'manual-extra@stu.pku.edu.cn')!;
  await admin.mutation(api.betaAccess.manageAccount, {
    registrationId: last._id,
    operation: 'grant',
    reason,
  });
  snapshot = await admin.query(api.betaAccess.adminSnapshot, {});
  await expect(
    admin.mutation(api.betaAccess.manageAccount, {
      registrationId: extra._id,
      operation: 'grant',
      reason,
    }),
  ).rejects.toThrow('BETA_CAPACITY_FULL');
  expect(await admin.query(api.betaAccess.adminSnapshot, {})).toEqual(snapshot);
  expect(snapshot.capacity.used).toBe(300);
});

test('limit changes, code rotation/disable and revocation preserve cumulative usage and existing grants', async () => {
  const { admin, register } = await setup();
  const first = await register('first');
  await first.mutation(api.betaAccess.redeemBetaCode, redeem);
  let snapshot = await admin.query(api.betaAccess.adminSnapshot, {});
  await admin.mutation(api.betaAccess.manageActivationLimit, {
    limit: 0,
    expectedRevision: snapshot.capacity.revision,
    reason,
  });
  const second = await register('second');
  await expect(second.mutation(api.betaAccess.redeemBetaCode, redeem)).rejects.toThrow(
    'BETA_CAPACITY_FULL',
  );
  await expect(first.mutation(api.betaAccess.redeemBetaCode, redeem)).resolves.toEqual({
    accepted: true,
  });
  await admin.mutation(api.betaAccess.manageCode, {
    enabled: false,
    code: 'rotated-code',
    expectedRevision: snapshot.codes[0].revision,
    reason,
  });
  await expect(
    first.mutation(api.betaAccess.redeemBetaCode, { code: 'rotated-code' }),
  ).resolves.toEqual({ accepted: true });
  snapshot = await admin.query(api.betaAccess.adminSnapshot, {});
  await admin.mutation(api.betaAccess.manageAccount, {
    registrationId: snapshot.accounts.find((r) => r.verifiedEmail === 'first@stu.pku.edu.cn')!._id,
    operation: 'revoke',
    reason,
  });
  await expect(first.mutation(api.betaAccess.redeemBetaCode, redeem)).rejects.toThrow('revoked');
  await admin.mutation(api.betaAccess.manageActivationLimit, {
    limit: 2,
    expectedRevision: snapshot.capacity.revision,
    reason,
  });
  await expect(
    second.mutation(api.betaAccess.redeemBetaCode, { code: 'rotated-code' }),
  ).resolves.toEqual({ accepted: false, retryAfterMs: undefined });
  snapshot = await admin.query(api.betaAccess.adminSnapshot, {});
  await admin.mutation(api.betaAccess.manageCode, {
    enabled: true,
    expectedRevision: snapshot.codes[0].revision,
    reason,
  });
  await second.mutation(api.betaAccess.redeemBetaCode, { code: 'rotated-code' });
  expect((await admin.query(api.betaAccess.adminSnapshot, {})).capacity).toMatchObject({
    used: 2,
    limit: 2,
  });
  await expect(
    admin.mutation(api.betaAccess.manageActivationLimit, {
      limit: 50,
      expectedRevision: snapshot.capacity.revision,
      reason,
    }),
  ).rejects.toThrow('Reload');
});

test('legacy history counts distinct accounts across grants, admissions and manual audits, including deleted manual grants', async () => {
  const { t, admin, register } = await setup(1);
  await t.run(async (ctx) => {
    for (const token of ['legacy-0', 'deleted-manual'])
      await ctx.db.insert('betaAccessAudit', {
        administrator: 'admin',
        action: 'grant',
        target: token,
        reason,
        after: '{}',
        at: 1,
      });
    await ctx.db.insert('accountAdmissions', {
      tokenIdentifier: 'old-admitted',
      townId: 'ttown',
      verifiedEmail: 'old@stu.pku.edu.cn',
      verifiedEmailDomain: 'stu.pku.edu.cn',
      homeUniversityId: 'pku_town',
      approvedDomainRevision: 1,
      admittedAt: 1,
      status: 'revoked',
      source: 'legacy_migration',
      updatedAt: 1,
    });
  });
  expect((await admin.query(api.betaAccess.adminSnapshot, {})).capacity.used).toBe(3);
  const user = await register('next');
  await user.mutation(api.betaAccess.redeemBetaCode, redeem);
  expect((await admin.query(api.betaAccess.adminSnapshot, {})).capacity.used).toBe(4);
  await expect(
    admin.mutation(api.betaAccess.manageActivationLimit, {
      limit: 300,
      expectedRevision: 2,
      historicalUsed: 0,
      reason,
    }),
  ).rejects.toThrow('cannot be rewritten');
});

test('ambiguous deleted history blocks initialization until an authorized explicit reconciliation', async () => {
  const { t, admin, register } = await setup(1);
  await t.run((ctx) =>
    ctx.db.insert('campusAccountDeletionJobs', {
      clerkUserId: 'user_olddeleted',
      tokenIdentifier: 'old-deleted',
      email: 'old-deleted@stu.pku.edu.cn',
      nicknameSnapshot: 'Former student',
      status: 'failed',
      phase: 'coreIdentity',
      playerIds: [],
      playerRefs: [],
      retryCount: 0,
      requestedAt: 1,
      updatedAt: 1,
    }),
  );
  const user = await register('new');
  await expect(user.mutation(api.betaAccess.redeemBetaCode, redeem)).rejects.toThrow(
    'BETA_CAPACITY_REVIEW_REQUIRED',
  );
  expect(await t.run((ctx) => ctx.db.query('townActivationCapacity').collect())).toHaveLength(0);
  await expect(
    admin.mutation(api.betaAccess.manageActivationLimit, {
      limit: 300,
      expectedRevision: 0,
      expectedObservedUsed: 1,
      reason,
    }),
  ).rejects.toThrow('reconciliation');
  await expect(
    admin.mutation(api.betaAccess.manageActivationLimit, {
      limit: 300,
      expectedRevision: 0,
      expectedObservedUsed: 1,
      historicalUsed: 0,
      reason,
    }),
  ).rejects.toThrow('below');
  await expect(
    user.mutation(api.betaAccess.manageActivationLimit, {
      limit: 300,
      expectedRevision: 0,
      expectedObservedUsed: 1,
      historicalUsed: 2,
      reason,
    }),
  ).rejects.toThrow('Admin access');
  await admin.mutation(api.betaAccess.manageActivationLimit, {
    limit: 300,
    expectedRevision: 0,
    expectedObservedUsed: 1,
    historicalUsed: 2,
    reason,
  });
  await user.mutation(api.betaAccess.redeemBetaCode, redeem);
  expect((await admin.query(api.betaAccess.adminSnapshot, {})).capacity.used).toBe(3);
});

test('a slot conflict rolls back the grant, counter and audit together', async () => {
  const { t, admin, register } = await setup();
  const user = await register('blocked');
  await admin.mutation(api.betaAccess.manageActivationLimit, {
    limit: 0,
    expectedRevision: 0,
    expectedObservedUsed: 0,
    reason,
  });
  const before = await admin.query(api.betaAccess.adminSnapshot, {});
  await expect(user.mutation(api.betaAccess.redeemBetaCode, redeem)).rejects.toThrow(
    'BETA_CAPACITY_FULL',
  );
  expect(await admin.query(api.betaAccess.adminSnapshot, {})).toEqual(before);
  expect(await t.run((ctx) => ctx.db.query('betaCodeAttempts').collect())).toHaveLength(0);
});
