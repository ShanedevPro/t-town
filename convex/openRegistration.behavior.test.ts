import { convexTest } from 'convex-test';
import schema from './schema';
import { api, internal } from './_generated/api';
import { defaultBetaSettings } from './campus/betaApplications';
import { defaultStudentAppearance } from '../data/characterCatalog';
const modules = {
  './_generated/server.js': () => import('./_generated/server.js'),
  './schoolRegistry.ts': () => import('./schoolRegistry'),
  './betaAccess.ts': () => import('./betaAccess'),
  './campusEntry.ts': () => import('./campusEntry'),
  './campusBetaApplications.ts': () => import('./campusBetaApplications'),
};
const saved = { ...process.env };
beforeEach(() => Object.assign(process.env, {
  TTOWN_ENV: 'development', TTOWN_ADMIN_EMAILS: 'admin@operator.test',
  TTOWN_INITIAL_BETA_CODE: 'test-code', TTOWN_BETA_CODE_PEPPER: 'test-pepper',
}));
afterAll(() => { process.env = saved; });
const identity = (email: string) => ({subject: email, tokenIdentifier: email, email, emailVerified: true});
const profile = { nickname: 'Tester', avatar: defaultStudentAppearance, gender: 'undisclosed',
  profileRole: 'student', stage: 'undergraduate', schoolOrDepartment: '', academicField: 'unspecified' };
async function setup(applicationRequired: boolean) {
  const t = convexTest(schema, modules);
  await t.mutation(internal.schoolRegistry.importReviewedRegistry, {});
  await t.mutation(internal.betaAccess.initializeSharedCode, {});
  // These regressions exercise the optional code-required policy.
  await t.run(ctx => ctx.db.insert('townEntryPolicies', { key: 'ttown', requireInvitationCode: true,
    revision: 1, updatedAt: 1, updatedBy: 'test-admin' }));
  await t.withIdentity(identity('admin@operator.test')).mutation(api.campusBetaApplications.updateSettings, {
    ...defaultBetaSettings, applicationRequired, applicationsOpen: true,
  });
  const email = 'test@stu.pku.edu.cn';
  return { t, email, user: t.withIdentity(identity(email)) };
}
test.each([true, false])('legacy applicationRequired=%s cannot bypass separate activation', async flag => {
  const { t, user, email } = await setup(flag);
  await t.run(ctx => ctx.db.insert('campusBetaInvites', {
    email, universityId: 'thu_town', status: 'used', tokenIdentifier: email,
    invitedBy: 'legacy-admin', createdAt: 1, updatedAt: 1,
  }));
  await user.mutation(api.betaAccess.registerVerifiedAccount, {});
  expect(await user.query(api.campusEntry.getEntryState, {})).toMatchObject({ recommendedNextScreen: 'waitlist' });
  await expect(user.mutation(api.campusEntry.saveCampusProfile, profile)).rejects.toThrow('Unlock');
  expect(await t.run(ctx => ctx.db.query('accountAdmissions').collect())).toEqual([]);
  await user.mutation(api.betaAccess.redeemBetaCode, { code: 'test-code' });
  await user.mutation(api.campusEntry.saveCampusProfile, profile);
  expect(await user.query(api.campusEntry.getEntryState, {})).toMatchObject({ recommendedNextScreen: 'game', campusId: 'thu_town' });
});
test('a legacy invitation revocation still blocks an otherwise admitted account', async () => {
  const { t, user, email } = await setup(false);
  await user.mutation(api.betaAccess.registerVerifiedAccount, {});
  await user.mutation(api.betaAccess.redeemBetaCode, { code: 'test-code' });
  await user.mutation(api.campusEntry.saveCampusProfile, profile);
  await t.run(ctx => ctx.db.insert('campusBetaInvites', {
    email, universityId: 'pku_town', status: 'revoked', tokenIdentifier: email,
    invitedBy: 'legacy-admin', createdAt: 1, updatedAt: 1,
  }));
  await expect(user.query(api.campusEntry.getEntryState, {})).rejects.toThrow('revoked');
  await expect(user.mutation(api.campusEntry.saveCampusProfile, profile)).rejects.toThrow('revoked');
});
