import { convexTest } from 'convex-test';
import schema from './schema';
import { api, internal } from './_generated/api';
import { WAITLIST_PRIVACY_VERSION } from './campus/waitlist';
import { defaultBetaSettings } from './campus/betaApplications';
const modules = {
  './_generated/server.js': () => import('./_generated/server.js'),
  './schoolRegistry.ts': () => import('./schoolRegistry'),
  './campusWaitlist.ts': () => import('./campusWaitlist'),
  './campusBetaApplications.ts': () => import('./campusBetaApplications'),
  './campusEntry.ts': () => import('./campusEntry'),
  './campusForum.ts': () => import('./campusForum'),
};
const saved = { ...process.env };
beforeEach(() => Object.assign(process.env, { TTOWN_ENV: 'development',
  TTOWN_ADMIN_EMAILS: 'admin@operator.test', TTOWN_WAITLIST_CANARY_EMAIL: '' }));
afterAll(() => { process.env = saved; });
const identity = (email: string, token = email) => ({subject: token, tokenIdentifier: token, email, emailVerified: true});
const form = {schoolName: 'Unverified institute', featureInterests: ['npc_chat'],
  wechatId: 'private-contact', privacyConsentVersion: WAITLIST_PRIVACY_VERSION};
async function setup(waitlistOpen = false) {
  const t = convexTest(schema, modules);
  await t.mutation(internal.schoolRegistry.importReviewedRegistry, {});
  const admin = t.withIdentity(identity('admin@operator.test'));
  await admin.mutation(api.campusBetaApplications.updateSettings, {...defaultBetaSettings, waitlistOpen});
  return {t, admin, user: t.withIdentity(identity('member@unknown.example.edu'))};
}
test.each(['member@mails.tsinghua.edu.cn', 'member@stu.pku.edu.cn', 'member@mails.ucas.ac.cn'])(
  'approved school %s uses current beta registration rather than the old school waitlist', async email => {
    const {t} = await setup(true); const user = t.withIdentity(identity(email));
    expect(await user.query(api.campusWaitlist.getMy, {})).toMatchObject({canApply: false, record: null});
    await expect(user.mutation(api.campusWaitlist.submit, form)).rejects.toThrow('Approved school accounts');
    expect(await user.query(api.campusEntry.getEntryState, {})).toMatchObject({recommendedNextScreen: 'waitlist', betaStatus: 'registration_required'});
    expect(await t.run(ctx => ctx.db.query('campusRequests').collect())).toEqual([]);
  },
);
test('compatibility intake stays closed by default; an exact canary cannot widen game rights', async () => {
  const {t, user} = await setup();
  await expect(user.mutation(api.campusWaitlist.submit, form)).rejects.toThrow('not open');
  process.env.TTOWN_WAITLIST_CANARY_EMAIL = 'member@unknown.example.edu';
  expect(await user.mutation(api.campusWaitlist.submit, form)).toMatchObject({status: 'waitlisted'});
  const other = t.withIdentity(identity('member+other@unknown.example.edu'));
  await expect(other.mutation(api.campusWaitlist.submit, form)).rejects.toThrow('not open');
  await expect(user.query(api.campusForum.listPosts, {paginationOpts: {cursor: null, numItems: 10}})).rejects.toThrow();
  expect(await t.run(ctx => ctx.db.query('accountAdmissions').collect())).toEqual([]);
});
test('unknown-school records are owner bound, preserve edit identity, and do not trust claimed schools', async () => {
  const {t, user} = await setup(true);
  const first = await user.mutation(api.campusWaitlist.submit, {...form, schoolName: '清华大学'});
  expect(first).toMatchObject({homeUniversityId: 'unknown', schoolVerification: 'pending'});
  await user.mutation(api.campusWaitlist.submit, {...form, motivation: 'Updated'});
  expect(await t.run(ctx => ctx.db.query('campusRequests').collect())).toHaveLength(1);
  const other = t.withIdentity(identity('other@unknown.example.edu'));
  expect((await other.query(api.campusWaitlist.getMy, {})).record).toBeNull();
  await expect(other.mutation(api.campusWaitlist.withdraw, {})).rejects.toThrow('not found');
  const collision = t.withIdentity(identity('member@unknown.example.edu', 'another-account'));
  await expect(collision.mutation(api.campusWaitlist.submit, form)).rejects.toThrow('Unable to process');
  expect(await t.run(ctx => ctx.db.query('accountAdmissions').collect())).toEqual([]);
});
test('submission rate limit never prevents withdrawal, including when intake closes', async () => {
  const {t, admin, user} = await setup(true);
  for (let i=0; i<5; i++) await user.mutation(api.campusWaitlist.submit, form);
  await expect(user.mutation(api.campusWaitlist.submit, form)).rejects.toThrow();
  await admin.mutation(api.campusBetaApplications.updateSettings, {...defaultBetaSettings, waitlistOpen: false});
  expect(await user.mutation(api.campusWaitlist.withdraw, {})).toMatchObject({status: 'withdrawn'});
  expect(await user.mutation(api.campusWaitlist.withdraw, {})).toMatchObject({status: 'withdrawn'});
  expect(await t.run(ctx => ctx.db.query('campusRequests').collect())).toHaveLength(1);
});
test('review is administrator-only, audited, private, and cannot grant admission', async () => {
  const {t, admin, user} = await setup(true);
  await user.mutation(api.campusWaitlist.submit, form);
  const row = (await t.run(ctx => ctx.db.query('campusRequests').collect()))[0];
  const review = {requestId: row._id, schoolVerification: 'verified' as const, schoolName: '北京大学', internalNote: 'private-review'};
  await expect(user.mutation(api.campusWaitlist.reviewSchool, review)).rejects.toThrow('Admin access');
  await admin.mutation(api.campusWaitlist.reviewSchool, review);
  const own = await user.query(api.campusWaitlist.getMy, {});
  expect(own.record).toMatchObject({schoolVerification: 'verified', homeUniversityId: 'pku_town'});
  expect(JSON.stringify(own)).not.toMatch(/private-review|reviewedBy|admin@operator/);
  expect(await t.run(ctx => ctx.db.query('campusAdminAuditLogs').collect())).toHaveLength(2);
  expect(await t.run(ctx => ctx.db.query('accountAdmissions').collect())).toEqual([]);
  await user.mutation(api.campusWaitlist.withdraw, {});
  await expect(admin.mutation(api.campusWaitlist.reviewSchool, review)).rejects.toThrow('withdrawn');
});
test.each([
  {privacyConsentVersion: 'old-notice'}, {featureInterests: []}, {schoolName: ''},
  {featureInterests: ['made-up-feature']},
])('invalid compatibility form fails without writing: %j', async patch => {
  const {t,user} = await setup(true);
  await expect(user.mutation(api.campusWaitlist.submit, {...form,...patch})).rejects.toThrow();
  expect(await t.run(ctx => ctx.db.query('campusRequests').collect())).toEqual([]);
});
test('unverified, signed-out, and retired no-form requests cannot create waitlist records', async () => {
  const {t,user} = await setup(true);
  await expect(t.mutation(api.campusWaitlist.submit, form)).rejects.toThrow('Sign in');
  await expect(t.withIdentity({...identity('member@unknown.example.edu'), emailVerified: false})
    .mutation(api.campusWaitlist.submit, form)).rejects.toThrow('verified email');
  await expect(user.mutation(api.campusEntry.requestCampus, {})).rejects.toThrow();
  expect(await t.run(ctx => ctx.db.query('campusRequests').collect())).toEqual([]);
});
