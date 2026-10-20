import { convexTest } from 'convex-test';
import schema from './schema';
import { api, internal } from './_generated/api';
import { seedAdmission } from '../tests/helpers/admission';
import { defaultBetaSettings, BETA_PRIVACY_CONSENT_VERSION } from './campus/betaApplications';
const modules = {
  './_generated/server.js': () => import('./_generated/server.js'),
  './schoolRegistry.ts': () => import('./schoolRegistry'),
  './campusBetaApplications.ts': () => import('./campusBetaApplications'),
};
const saved = { ...process.env };
beforeEach(() => Object.assign(process.env, { TTOWN_ENV: 'development', TTOWN_ADMIN_EMAILS: 'admin@operator.test' }));
afterAll(() => { process.env = saved; });
const identity = (email: string) => ({subject: email, tokenIdentifier: email, email, emailVerified: true});
const submission = {motivation: '', featureInterests: ['npc_chat'], participationIntent: 'unsure' as const,
  wechatId: 'private-contact', privacyConsentVersion: BETA_PRIVACY_CONSENT_VERSION};
async function setup() {
  const t = convexTest(schema, modules);
  await t.mutation(internal.schoolRegistry.importReviewedRegistry, {});
  const admin = t.withIdentity(identity('admin@operator.test'));
  await admin.mutation(api.campusBetaApplications.updateSettings, {...defaultBetaSettings, applicationsOpen: true});
  return {t, admin, user: t.withIdentity(identity('member@stu.pku.edu.cn'))};
}
test('compatibility questionnaire cannot substitute for current registration or activation', async () => {
  const {t, user} = await setup();
  await expect(user.mutation(api.campusBetaApplications.submitAuthenticatedApplication, submission))
    .rejects.toThrow('Complete beta access');
  expect(await t.run(ctx => ctx.db.query('campusBetaApplications').collect())).toEqual([]);
  expect(await t.run(ctx => ctx.db.query('accountAdmissions').collect())).toEqual([]);
});
test('legacy questionnaire fails closed even for an admitted account; no contact is collected', async () => {
  const {t, user} = await setup();
  await t.run(ctx => seedAdmission(ctx.db, 'member@stu.pku.edu.cn', 'member@stu.pku.edu.cn', 'pku_town'));
  await expect(user.mutation(api.campusBetaApplications.submitAuthenticatedApplication, submission)).rejects.toThrow();
  expect(await t.run(ctx => ctx.db.query('campusBetaApplications').collect())).toEqual([]);
});
test('retained application receipts remain owner bound and omit private contacts', async () => {
  const {t, user} = await setup();
  await t.run(async ctx => {
    await seedAdmission(ctx.db, 'member@stu.pku.edu.cn', 'member@stu.pku.edu.cn', 'pku_town');
    await seedAdmission(ctx.db, 'other@stu.pku.edu.cn', 'other@stu.pku.edu.cn', 'pku_town');
    await ctx.db.insert('campusBetaApplications', {
      ...submission, email: 'member@stu.pku.edu.cn', applicantTokenIdentifier: 'member@stu.pku.edu.cn',
      universityId: 'thu_town', affiliationType: 'student', departmentStage: '',
      status: 'submitted', cohort: 'legacy', createdAt: 1, updatedAt: 1,
    });
  });
  const receipt = await user.query(api.campusBetaApplications.getMyApplicationStatus, {});
  expect(receipt).toMatchObject({status: 'submitted'});
  expect(JSON.stringify(receipt)).not.toMatch(/private-contact|member@/);
  expect(await t.withIdentity(identity('other@stu.pku.edu.cn')).query(api.campusBetaApplications.getMyApplicationStatus, {})).toBeNull();
});
