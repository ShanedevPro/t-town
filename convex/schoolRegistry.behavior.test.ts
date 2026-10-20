import { convexTest } from 'convex-test';
import schema from './schema';
import { api, internal } from './_generated/api';
import { defaultStudentAppearance } from '../data/characterCatalog';
import { accountAccess } from './schoolRegistry/access';
import { requireInvitedCampusActor } from './campus/identity';
const modules = {
  './_generated/server.js': () => import('./_generated/server.js'),
  './schoolRegistry.ts': () => import('./schoolRegistry'),
  './schoolRegistryMigration.ts': () => import('./schoolRegistryMigration'),
  './betaAccess.ts': () => import('./betaAccess'),
  './campus.ts': () => import('./campus'),
  './campusEntry.ts': () => import('./campusEntry'),
  './campusForum.ts': () => import('./campusForum'),
  './campusDiscovery.ts': () => import('./campusDiscovery'),
  './townDaily.ts': () => import('./townDaily'),
  './petAdventure.ts': () => import('./petAdventure'),
  './campusNpcChats.ts': () => import('./campusNpcChats'),
  './emailDelivery.ts': () => import('./emailDelivery'),
  './registrationEmailIssues.ts': () => import('./registrationEmailIssues'),
};
const savedEnv = { ...process.env };
beforeEach(() => {
  process.env.TTOWN_ENV = 'development';
  process.env.TTOWN_INITIAL_BETA_CODE = 'test-beta-code';
  process.env.TTOWN_BETA_CODE_PEPPER = 'test-pepper';
  process.env.TTOWN_ADMIN_EMAILS = 'admin@operator.test';
  process.env.TTOWN_PET_ADVENTURE_ENABLED = 'true';
});
afterAll(() => {
  process.env = savedEnv;
});
const identity = (email: string, token = email) => ({
  subject: token,
  tokenIdentifier: token,
  email,
  emailVerified: true,
});
const profile = (school: string, stage = 'undergraduate') => ({
  homeUniversityId: school,
  nickname: 'Reviewer',
  gender: 'undisclosed',
  staffRole: stage === 'staff' ? 'postdoc' : undefined,
  avatar: defaultStudentAppearance,
  stage,
  schoolOrDepartment: 'Computing',
  academicField: 'engineering',
});
async function setup() {
  const t = convexTest(schema, modules);
  await t.mutation(internal.schoolRegistry.importReviewedRegistry, {});
  await t.mutation(internal.betaAccess.initializeSharedCode, {});
  // These regressions exercise the optional code-required policy.
  await t.run(ctx => ctx.db.insert('townEntryPolicies', { key: 'ttown', requireInvitationCode: true,
    revision: 1, updatedAt: 1, updatedBy: 'test-admin' }));
  return t;
}
type Test = Awaited<ReturnType<typeof setup>>;
async function domain(t: Test, name: string) {
  return t.run((ctx) =>
    ctx.db
      .query('schoolEmailDomains')
      .withIndex('byDomain', (q) => q.eq('domain', name))
      .unique(),
  );
}
async function edit(
  t: Test,
  name: string,
  status: 'pending' | 'approved' | 'suspended',
  extra: Record<string, unknown> = {},
) {
  const row = (await domain(t, name))!;
  const { _id, _creationTime, revision, updatedAt, lastResearchImport, ...data } = row;
  return t.withIdentity(identity('admin@operator.test')).mutation(api.schoolRegistry.editDomain, {
    ...data,
    id: _id,
    expectedRevision: revision,
    status,
    reason: 'Verified review reason',
    ...extra,
  });
}
test('reviewed import is idempotent; public projection has no evidence, notes, or reports', async () => {
  const t = await setup();
  expect(await t.mutation(internal.schoolRegistry.importReviewedRegistry, {})).toMatchObject({
    schoolsInserted: 0,
    domainsInserted: 0,
    approved: 40,
    pending: 51,
  });
  const snapshot = await t.query(api.schoolRegistry.publicSnapshot, {});
  expect(snapshot.schools).toHaveLength(35);
  expect(snapshot.domains).toHaveLength(40);
  expect(JSON.stringify(snapshot)).not.toMatch(/evidence|notes|administrator/);
  expect(await domain(t, 'pku.org.cn')).toMatchObject({
    status: 'pending',
    associationStatus: 'ambiguous',
  });
  expect(await domain(t, 'bupt.edu.cn')).toMatchObject({
    status: 'approved',
    audience: ['unknown'],
  });
});
test.each([
  ['student@mails.tsinghua.edu.cn', 'thu_town', 'undergraduate'],
  ['teacher@mail.tsinghua.edu.cn', 'thu_town', 'staff'],
  ['alum@tsinghua.org.cn', 'thu_town', 'alumni'],
  ['student@stu.pku.edu.cn', 'pku_town', 'undergraduate'],
  ['student@mails.ucas.ac.cn', 'ucas', 'phd'],
  ['member@ruc.edu.cn', 'ruc', 'alumni'],
  ['member@bupt.edu.cn', 'bupt', 'master'],
  ['student@mail.bnu.edu.cn', 'bnu', 'undergraduate'],
  ['teacher@bnu.edu.cn', 'bnu', 'staff'],
  ['student@muc.edu.cn', 'muc', 'undergraduate'],
  ['teacher@cufe.edu.cn', 'cufe', 'staff'],
  ['student@email.cufe.edu.cn', 'cufe', 'undergraduate'],
  ['student@student.cumtb.edu.cn', 'cumtb', 'undergraduate'],
  ['member@buct.edu.cn', 'buct', 'alumni'],
])('%s enters the same T-Town without an invitation', async (email, school, stage) => {
  const t = await setup(),
    user = t.withIdentity(identity(email));
  await user.mutation(api.betaAccess.registerVerifiedAccount, {});
  await user.mutation(api.betaAccess.redeemBetaCode, { code: 'test-beta-code' });
  await user.mutation(api.campusEntry.saveCampusProfile, profile(school, stage));
  expect(await user.query(api.campusEntry.getEntryState, {})).toMatchObject({
    recommendedNextScreen: 'game',
    campusId: 'thu_town',
    profile: { homeUniversityId: school, stage },
  });
  const rows = await t.run((ctx) => ctx.db.query('accountAdmissions').collect());
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({
    tokenIdentifier: email,
    verifiedEmail: email,
    homeUniversityId: school,
    townId: 'ttown',
    status: 'active',
    approvedDomainRevision: 1,
  });
  expect(await t.run((ctx) => ctx.db.query('campusBetaInvites').collect())).toHaveLength(0);
});
test.each([
  'a@unknown.edu.cn',
  'a@pku.org.cn',
  'a@stu.pku.edu.cn.evil.test',
  'a@notmails.ucas.ac.cn',
  'a@@mails.tsinghua.edu.cn',
  'a@MAILS.tsinghua.edu.cn.evil',
  'a b@mails.tsinghua.edu.cn',
])('rejects unapproved, malformed, and lookalike %s', async (email) => {
  const t = await setup();
  await expect(
    t
      .withIdentity(identity(email))
      .mutation(api.campusEntry.saveCampusProfile, profile('thu_town')),
  ).rejects.toThrow();
  expect(await t.run((ctx) => ctx.db.query('accountAdmissions').collect())).toHaveLength(0);
});
test('school mismatch and unverified auth cannot admit; client identity arguments never override verified auth', async () => {
  const t = await setup(),
    email = 'a@stu.pku.edu.cn';
  await t
    .withIdentity(identity(email))
    .mutation(api.betaAccess.registerVerifiedAccount, { code: 'test-beta-code' });
  await expect(
    t
      .withIdentity(identity(email))
      .mutation(api.campusEntry.saveCampusProfile, profile('thu_town')),
  ).rejects.toThrow('does not match');
  await expect(
    t
      .withIdentity({ ...identity(email), emailVerified: false })
      .mutation(api.campusEntry.saveCampusProfile, profile('pku_town')),
  ).rejects.toThrow('Verify');
  await expect(
    t.withIdentity(identity('bad@evil.test')).mutation(api.campusEntry.saveCampusProfile, {
      ...profile('thu_town'),
      verifiedEmail: 'x@mails.tsinghua.edu.cn',
      tokenIdentifier: 'trusted',
    }),
  ).rejects.toThrow();
});
test('suspension blocks new admissions but retains admitted accounts; email changes revalidate and revocation blocks', async () => {
  const t = await setup(),
    email = 'old@stu.pku.edu.cn',
    user = t.withIdentity(identity(email, 'account1'));
  await user.mutation(api.betaAccess.registerVerifiedAccount, {});
  await user.mutation(api.betaAccess.redeemBetaCode, { code: 'test-beta-code' });
  await user.mutation(api.campusEntry.saveCampusProfile, profile('pku_town'));
  await edit(t, 'stu.pku.edu.cn', 'suspended');
  expect(await user.query(api.campusEntry.getEntryState, {})).toMatchObject({
    recommendedNextScreen: 'game',
  });
  await expect(
    t
      .withIdentity(identity('new@stu.pku.edu.cn'))
      .mutation(api.campusEntry.saveCampusProfile, profile('pku_town')),
  ).rejects.toThrow();
  await expect(
    t
      .withIdentity(identity('changed@stu.pku.edu.cn', 'account1'))
      .mutation(api.campusEntry.saveCampusProfile, profile('pku_town')),
  ).rejects.toThrow();
  await t
    .withIdentity(identity('admin@operator.test'))
    .mutation(api.schoolRegistry.setAccountAccess, {
      token: 'account1',
      status: 'revoked',
      reason: 'Explicit account revocation',
    });
  await expect(user.query(api.campusEntry.getEntryState, {})).rejects.toThrow('revoked');
});
test('admin allowlist, evidence requirements, audit trail, and revision checks are enforced', async () => {
  const t = await setup(),
    admin = t.withIdentity(identity('admin@operator.test')),
    row = (await domain(t, 'tsinghua.edu.cn'))!;
  await expect(
    t
      .withIdentity(identity('random@mails.tsinghua.edu.cn'))
      .query(api.schoolRegistry.adminList, {}),
  ).rejects.toThrow('Admin');
  await expect(edit(t, 'pku.org.cn', 'approved')).rejects.toThrow('unambiguous');
  await edit(t, row.domain, 'approved');
  expect(
    await t.query(api.schoolRegistry.checkEmail, {
      email: 'a@tsinghua.edu.cn',
      schoolId: 'thu_town',
    }),
  ).toMatchObject({ eligible: true });
  await expect(
    admin.mutation(api.schoolRegistry.editDomain, {
      id: row._id,
      expectedRevision: 1,
      domain: row.domain,
      schoolId: row.schoolId,
      audience: row.audience,
      researchStatus: row.researchStatus,
      evidenceStrength: row.evidenceStrength,
      evidence: row.evidence,
      associationStatus: 'direct',
      status: 'suspended',
      reason: 'Stale administrator attempt',
    }),
  ).rejects.toThrow('REVISION_CONFLICT');
  const audit = await admin.query(api.schoolRegistry.adminList, {});
  expect(
    audit.audit.some(
      (a) =>
        a.entityKey === 'domain:tsinghua.edu.cn' &&
        a.reason === 'Verified review reason' &&
        a.before &&
        a.after,
    ),
  ).toBe(true);
});
test('approval is immediately reflected; confirmed email report never approves a domain', async () => {
  const t = await setup(),
    admin = t.withIdentity(identity('admin@operator.test'));
  const reportId = await t.run((ctx) =>
    ctx.db.insert('registrationEmailIssues', {
      universityId: 'thu_town',
      domain: 'tsinghua.edu.cn',
      locale: 'en',
      note: 'The school email was not recognized.',
      status: 'pending',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    }),
  );
  await admin.mutation(api.registrationEmailIssues.review, { reportId, status: 'confirmed' });
  expect(await domain(t, 'tsinghua.edu.cn')).toMatchObject({ status: 'pending' });
});
test('cross-school forum, Daily and discovery share scope; pets and private chats stay account-owned', async () => {
  const t = await setup(),
    a = t.withIdentity(identity('one@mails.tsinghua.edu.cn')),
    b = t.withIdentity(identity('two@mails.ucas.ac.cn'));
  await a.mutation(api.betaAccess.registerVerifiedAccount, {});
  await a.mutation(api.betaAccess.redeemBetaCode, { code: 'test-beta-code' });
  await b.mutation(api.betaAccess.registerVerifiedAccount, {});
  await b.mutation(api.betaAccess.redeemBetaCode, { code: 'test-beta-code' });
  await a.mutation(api.campusEntry.saveCampusProfile, profile('thu_town'));
  await b.mutation(api.campusEntry.saveCampusProfile, profile('ucas'));
  const post = await a.mutation(api.campusForum.createPost, {
    title: 'Hello',
    text: 'Shared town',
    requestId: 'first',
  });
  expect(await b.query(api.campusForum.getPost, { postId: post })).toMatchObject({
    title: 'Hello',
    isMine: false,
    homeUniversityId: 'thu_town',
  });
  const reply = await b.mutation(api.campusForum.addReply, {
    postId: post,
    text: 'Hello from UCAS',
    requestId: 'reply',
  });
  await expect(
    b.mutation(api.campusForum.editContent, { postId: post, text: 'overwrite' }),
  ).rejects.toThrow();
  const notices = await t.run((ctx) => ctx.db.query('forumNotices').collect());
  expect(notices).toHaveLength(1);
  expect(notices[0].recipientToken).toBe('one@mails.tsinghua.edu.cn');
  await a.mutation(api.campusDiscovery.saveCard, {
    introduction: 'I like campus walks',
    interestsText: 'music, books',
  });
  await b.mutation(api.campusDiscovery.saveCard, {
    introduction: 'I like sunny afternoons',
    interestsText: 'music',
  });
  const feed = await a.query(api.campusDiscovery.discover, {
    universityIds: ['ucas'],
    paginationOpts: { numItems: 20, cursor: null },
  });
  expect(feed.page).toHaveLength(1);
  expect(feed.page[0].profile.universityId).toBe('ucas');
  await b.mutation(api.campusDiscovery.setCardPaused, { paused: true });
  expect(
    (
      await a.query(api.campusDiscovery.discover, {
        universityIds: [],
        paginationOpts: { numItems: 20, cursor: null },
      })
    ).page,
  ).toHaveLength(0);
  const petA = await a.mutation(api.petAdventure.openEgg, { species: 'cat', requestId: 'egg-a' });
  const petB = await b.mutation(api.petAdventure.openEgg, { species: 'dog', requestId: 'egg-b' });
  expect(petA).not.toEqual(petB);
  await a.mutation(api.petAdventure.finishNaming, { name: 'Mochi', requestId: 'name-a' });
  await b.mutation(api.petAdventure.finishNaming, { name: 'Sunny', requestId: 'name-b' });
  await b.mutation(api.petAdventure.renamePet, {
    name: 'Cocoa',
    requestId: 'rename-b',
    tokenIdentifier: 'one@mails.tsinghua.edu.cn',
    simulatedEmail: 'one@mails.tsinghua.edu.cn',
  });
  expect(await t.run((ctx) => ctx.db.get(petA._id))).toMatchObject({
    name: 'Mochi',
    ownerTokenIdentifier: 'one@mails.tsinghua.edu.cn',
  });
  expect(await t.run((ctx) => ctx.db.get(petB._id))).toMatchObject({
    name: 'Cocoa',
    ownerTokenIdentifier: 'two@mails.ucas.ac.cn',
  });
  const ids = await t.run(async (ctx) => {
    const worldId = await ctx.db.insert('worlds', {
      nextId: 0,
      players: [],
      agents: [],
      conversations: [],
    });
    const sessionId = await ctx.db.insert('campusNpcChatSessions', {
      worldId,
      universityId: 'pku_town',
      studentToken: 'one@mails.tsinghua.edu.cn',
      npcRole: 'resident:jiahao',
      targetPlayerId: 'p:0',
      status: 'ended',
      createdAt: 1,
      updatedAt: 1,
    });
    await ctx.db.insert('campusNpcChatMessages', {
      worldId,
      universityId: 'pku_town',
      sessionId,
      author: 'student',
      authorName: 'One',
      text: 'private',
      createdAt: 1,
    });
    return { sessionId, worldId };
  });
  // Historical ownership remains readable without activating its old world.
  expect(await a.query(api.campusNpcChats.listMessages, { sessionId: ids.sessionId })).toEqual([
    expect.objectContaining({ text: 'private' }),
  ]);
  expect(
    await a.query(api.campusNpcChats.latestSessionForNpc, {
      ...ids,
      npcRole: 'resident:jiahao',
    }),
  ).toMatchObject({ _id: ids.sessionId, worldId: ids.worldId, universityId: 'pku_town' });
  await expect(
    b.query(api.campusNpcChats.listMessages, { sessionId: ids.sessionId }),
  ).rejects.toThrow('not found');
  await expect(
    b.query(api.campusNpcChats.latestSessionForNpc, {
      ...ids,
      npcRole: 'resident:jiahao',
    }),
  ).rejects.toThrow('not found');
});
test('migration dry-run detects conflicts, applies once, preserves IDs/fields, and never admits waiting-list-only accounts', async () => {
  const t = await setup();
  const old = t.withIdentity(identity('legacy@pku.org.cn', 'legacy-account'));
  const ids = await t.run(async (ctx) => {
    const p = await ctx.db.insert('studentProfiles', {
      tokenIdentifier: 'legacy-account',
      universityId: 'pku_town',
      nickname: 'Legacy',
      avatar: defaultStudentAppearance,
      entryYear: 2020,
      studentStage: 'alumni',
      stage: 'alumni',
      schoolOrDepartment: 'Old',
      residentialCollege: '',
      disciplineFaction: 'engineering_information',
      verifiedEmail: 'legacy@pku.org.cn',
      verifiedEmailDomain: 'pku.org.cn',
      homeUniversityId: 'pku_town',
      campusId: 'pku_town',
      affiliationType: 'alumni',
      major: '',
      academicField: 'engineering',
      createdAt: 1,
      updatedAt: 1,
    });
    await ctx.db.insert('campusRequests', {
      tokenIdentifier: 'waiting-only',
      verifiedEmail: 'waiting@ruc.edu.cn',
      verifiedEmailDomain: 'ruc.edu.cn',
      homeUniversityId: 'ruc',
      status: 'requested',
      createdAt: 1,
      updatedAt: 1,
    });
    return { p };
  });
  const dry = await t.query(internal.schoolRegistryMigration.scan, { table: 'studentProfiles' });
  expect(dry.changes).toHaveLength(1);
  expect(dry.conflicts).toHaveLength(0);
  expect(
    await t.mutation(internal.schoolRegistryMigration.apply, { table: 'studentProfiles' }),
  ).toMatchObject({ patched: 1, admissionsInserted: 1 });
  expect(
    await t.mutation(internal.schoolRegistryMigration.apply, { table: 'studentProfiles' }),
  ).toMatchObject({ patched: 0, admissionsInserted: 0 });
  expect(await t.run((ctx) => ctx.db.get(ids.p))).toMatchObject({
    _id: ids.p,
    universityId: 'pku_town',
    campusId: 'pku_town',
    townId: 'ttown',
  });
  expect(await old.query(api.campus.getCurrentStudentProfile, {})).toMatchObject({
    _id: ids.p,
    homeUniversityId: 'pku_town',
    universityId: 'pku_town',
  });
  expect(await old.query(api.campusEntry.getEntryState, {})).toMatchObject({
    recommendedNextScreen: 'game',
    campusId: 'thu_town',
  });
  expect(
    await t.run((ctx) =>
      ctx.db
        .query('accountAdmissions')
        .withIndex('byAccount', (q) => q.eq('tokenIdentifier', 'waiting-only'))
        .unique(),
    ),
  ).toBeNull();
});

test('Daily selects THU on same-date conflicts and retains other editions as readable history', async () => {
  const t = await setup(),
    a = t.withIdentity(identity('daily@mails.tsinghua.edu.cn')),
    b = t.withIdentity(identity('daily@mails.ucas.ac.cn'));
  await a.mutation(api.betaAccess.registerVerifiedAccount, {});
  await a.mutation(api.betaAccess.redeemBetaCode, { code: 'test-beta-code' });
  await b.mutation(api.betaAccess.registerVerifiedAccount, {});
  await b.mutation(api.betaAccess.redeemBetaCode, { code: 'test-beta-code' });
  await a.mutation(api.campusEntry.saveCampusProfile, profile('thu_town'));
  await b.mutation(api.campusEntry.saveCampusProfile, profile('ucas'));
  const editions = await t.run(async (ctx) => {
    const ids = [];
    for (const universityId of ['thu_town', 'pku_town']) {
      const lineageId = await ctx.db.insert('townDailyLineages', { universityId });
      const title = { zh: universityId, en: universityId };
      ids.push(
        await ctx.db.insert('townDailyEditions', {
          universityId,
          lineageId,
          dateKey: '2026-09-27',
          cutoff: 1,
          periodStart: 0,
          status: 'published',
          stage: 'publish',
          participants: [],
          sourceIds: [],
          baseCommitments: [],
          messages: [],
          content: {
            title,
            headline: { title, paragraphs: { zh: ['共享的小镇'], en: ['A shared town'] } },
            briefs: [],
            messages: [],
          },
          leaseFence: 0,
          leaseUntil: 0,
          requestStarted: false,
          retries: 0,
          createdAt: 1,
          updatedAt: 1,
          publishedAt: 2,
        }),
      );
    }
    return ids;
  });
  const dry = await t.query(internal.schoolRegistryMigration.scan, { table: 'townDailyEditions' });
  expect(dry.changes).toHaveLength(2);
  await t.mutation(internal.schoolRegistryMigration.apply, { table: 'townDailyEditions' });
  expect((await a.query(api.townDaily.getEdition, {})).edition?.id).toBe(editions[0]);
  expect((await b.query(api.townDaily.getEdition, {})).edition?.id).toBe(editions[0]);
  expect((await b.query(api.townDaily.getEdition, { editionId: editions[1] })).edition?.id).toBe(
    editions[1],
  );
  expect(await t.run((ctx) => ctx.db.get(editions[1]))).toMatchObject({
    historical: true,
    universityId: 'pku_town',
  });
  expect(
    (await b.query(api.townDaily.listEditions, { paginationOpts: { cursor: null, numItems: 20 } }))
      .page,
  ).toHaveLength(1);
  expect(
    await t.mutation(internal.schoolRegistryMigration.apply, { table: 'townDailyEditions' }),
  ).toMatchObject({ patched: 0 });
});

test('empty registry grants nothing; disabled school blocks new admission and preserves existing admission', async () => {
  const empty = convexTest(schema, modules);
  expect(
    await empty.query(api.schoolRegistry.checkEmail, { email: 'a@mails.tsinghua.edu.cn' }),
  ).toMatchObject({ eligible: false });
  await expect(
    empty
      .withIdentity(identity('a@mails.tsinghua.edu.cn'))
      .mutation(api.campusEntry.saveCampusProfile, profile('thu_town')),
  ).rejects.toThrow();
  const t = await setup(),
    user = t.withIdentity(identity('prior@mails.ucas.ac.cn'));
  await user.mutation(api.betaAccess.registerVerifiedAccount, {});
  await user.mutation(api.betaAccess.redeemBetaCode, { code: 'test-beta-code' });
  await user.mutation(api.campusEntry.saveCampusProfile, profile('ucas'));
  await t.withIdentity(identity('admin@operator.test')).mutation(api.schoolRegistry.editSchool, {
    schoolId: 'ucas',
    expectedRevision: 1,
    registrationEnabled: false,
    reason: 'Temporarily paused registration',
  });
  expect(
    await t.query(api.schoolRegistry.checkEmail, { email: 'new@mails.ucas.ac.cn' }),
  ).toMatchObject({ eligible: false });
  expect(await user.query(api.campusEntry.getEntryState, {})).toMatchObject({
    recommendedNextScreen: 'game',
  });
});

test('legacy account revocation stays blocked after a verified email change', async () => {
  const t = await setup();
  await t.run((ctx) =>
    ctx.db.insert('campusBetaInvites', {
      email: 'old@mails.tsinghua.edu.cn',
      tokenIdentifier: 'revoked-account',
      universityId: 'thu_town',
      status: 'revoked',
      invitedBy: 'operator',
      createdAt: 1,
      updatedAt: 1,
    }),
  );
  await expect(
    t
      .withIdentity(identity('new@mails.ucas.ac.cn', 'revoked-account'))
      .mutation(api.campusEntry.saveCampusProfile, profile('ucas')),
  ).rejects.toThrow('revoked');
});

test('auth email delivery follows registry approval and preserves previously admitted login', async () => {
  const t = await setup();
  for (const email of [
    'a@mails.tsinghua.edu.cn',
    'a@mail.tsinghua.edu.cn',
    'a@tsinghua.org.cn',
    'a@stu.pku.edu.cn',
    'a@mails.ucas.ac.cn',
    'a@ruc.edu.cn',
  ]) {
    expect(await t.query(internal.emailDelivery.isAuthEmailRecipientAllowed, { email })).toBe(true);
  }
  expect(
    await t.query(internal.emailDelivery.isAuthEmailRecipientAllowed, { email: 'a@pku.org.cn' }),
  ).toBe(false);
  const user = t.withIdentity(identity('retained@stu.pku.edu.cn'));
  await user.mutation(api.betaAccess.registerVerifiedAccount, {});
  await user.mutation(api.betaAccess.redeemBetaCode, { code: 'test-beta-code' });
  await user.mutation(api.campusEntry.saveCampusProfile, profile('pku_town'));
  await edit(t, 'stu.pku.edu.cn', 'suspended');
  expect(
    await t.query(internal.emailDelivery.isAuthEmailRecipientAllowed, {
      email: 'new@stu.pku.edu.cn',
    }),
  ).toBe(false);
  expect(
    await t.query(internal.emailDelivery.isAuthEmailRecipientAllowed, {
      email: 'retained@stu.pku.edu.cn',
    }),
  ).toBe(true);
});
test('map authorization uses the THU runtime independently of school', async () => {
  const { assertTownWorldAccess } = await import('./schoolRegistry/town');
  expect(() =>
    assertTownWorldAccess({ townId: 'ttown' }, { universityId: 'thu_town' }),
  ).not.toThrow();
  for (const universityId of [undefined, 'pku_town', 'ucas'])
    expect(() => assertTownWorldAccess({ townId: 'ttown' }, { universityId })).toThrow();
});

test('migration reports conflicting associations and leaves unrelated maps and references intact', async () => {
  const t = await setup();
  const original = await t.run(async (ctx) => {
    const data = {
      tokenIdentifier: 'conflicting-legacy',
      universityId: 'pku_town',
      homeUniversityId: 'ucas',
      campusId: 'pku_town',
      nickname: 'Conflict',
      avatar: defaultStudentAppearance,
      entryYear: 2020,
      studentStage: 'undergraduate',
      stage: 'undergraduate',
      schoolOrDepartment: 'Old',
      residentialCollege: '',
      disciplineFaction: 'engineering_information',
      verifiedEmail: 'a@stu.pku.edu.cn',
      verifiedEmailDomain: 'stu.pku.edu.cn',
      affiliationType: 'student',
      createdAt: 1,
      updatedAt: 1,
    };
    const profileId = await ctx.db.insert('studentProfiles', data);
    const worldId = await ctx.db.insert('worlds', {
      nextId: 0,
      players: [],
      agents: [],
      conversations: [],
    });
    const engineId = await ctx.db.insert('engines', {
      running: false,
      currentTime: 0,
      lastStepTs: 0,
      generationNumber: 0,
    });
    const worldStatusId = await ctx.db.insert('worldStatus', {
      worldId,
      engineId,
      isDefault: true,
      status: 'inactive',
      lastViewed: 1,
      universityId: 'pku_town',
    });
    return { profileId, worldStatusId, worldId };
  });
  const dry = await t.query(internal.schoolRegistryMigration.scan, { table: 'studentProfiles' });
  expect(dry.conflicts).toHaveLength(1);
  await expect(
    t.mutation(internal.schoolRegistryMigration.apply, { table: 'studentProfiles' }),
  ).rejects.toThrow('Migration conflicts remain');
  expect((await t.run((ctx) => ctx.db.get(original.profileId)))?.townId).toBeUndefined();
  expect(dry.changes[0].admission).toBeNull();
  expect(
    (await t.query(internal.schoolRegistryMigration.scan, { table: 'worldStatus' })).changes,
  ).toHaveLength(0);
  expect(await t.run((ctx) => ctx.db.get(original.worldStatusId))).toMatchObject({
    worldId: original.worldId,
    universityId: 'pku_town',
    status: 'inactive',
  });
  expect(await t.run((ctx) => ctx.db.query('accountAdmissions').collect())).toHaveLength(0);
});
