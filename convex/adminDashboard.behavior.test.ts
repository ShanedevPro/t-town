import { reviewedRegistryFixture as registry } from '../shared/schoolRegistry.fixture';
import { jest } from '@jest/globals';
import { convexTest } from 'convex-test';
import schema from './schema';
import { api, internal } from './_generated/api';
import { projectCampusUser, readDirectoryPage, type ClerkDirectoryUser } from './campus/adminUsers';
import type { Id } from './_generated/dataModel';
import { recipientFingerprint } from './emailFingerprint';
import { defaultBetaSettings } from './campus/betaApplications';
import { readCampusInviteAccess } from './campus/invites';

const sendMail = jest.fn<(...args: unknown[]) => Promise<string>>();
const listClerk =
  jest.fn<
    (args: {
      offset: number;
      limit: number;
      query?: string;
    }) => Promise<{ data: ClerkDirectoryUser[]; totalCount: number }>
  >();
const getClerk = jest.fn<(id: string) => Promise<ClerkDirectoryUser>>();
jest.unstable_mockModule('./aliyunDirectMail', () => ({ sendAliyunDirectMail: sendMail }));
jest.unstable_mockModule('@clerk/backend', () => ({
  createClerkClient: () => ({ users: { getUserList: listClerk, getUser: getClerk } }),
}));

const modules = {
  './schoolRegistry.ts': () => import('./schoolRegistry'),
  './_generated/server.js': () => import('./_generated/server.js'),
  './campusBetaApplications.ts': () => import('./campusBetaApplications'),
  './campusInvites.ts': () => import('./campusInvites'),
  './campusAdmin.ts': () => import('./campusAdmin'),
  './campusAdminUsers.ts': () => import('./campusAdminUsers'),
  './campusAdminUserData.ts': () => import('./campusAdminUserData'),
  './campusInviteEmails.ts': () => import('./campusInviteEmails'),
  './campusInviteEmailAction.ts': () => import('./campusInviteEmailAction'),
  './campusAccountDeletion.ts': () => import('./campusAccountDeletion'),
};
const makeTest = async () => {
  const t = convexTest(schema, modules);
  await t.mutation(internal.schoolRegistry.importReviewedRegistry, {});
  return t;
};
type Test = Awaited<ReturnType<typeof makeTest>>;
const adminEmail = 'qa.admin@mails.tsinghua.edu.cn';
const issuer = 'https://clerk.admin-preview.invalid';
const identity = (email = adminEmail, id = 'userAdmin') => ({
  subject: id,
  tokenIdentifier: `${issuer}|${id}`,
  email,
  emailVerified: true,
});
const asAdmin = (t: Test) => t.withIdentity(identity());
const env = {
  TTOWN_ENV: 'development',
  TTOWN_ADMIN_EMAILS: adminEmail,
  TTOWN_INVITE_EMAIL_ENABLED: 'true',
  TTOWN_INVITE_ENTRY_URL: 'https://town.example.invalid/ai-town/',
  TTOWN_EMAIL_MODE: 'aliyun',
  TTOWN_EMAIL_DAILY_LIMIT: '200',
  TTOWN_EMAIL_RECIPIENT_DAILY_LIMIT: '5',
  ALIYUN_DM_ACCESS_KEY_ID: 'test-only-key',
  ALIYUN_DM_ACCESS_KEY_SECRET: 'test-only-secret',
  ALIYUN_DM_ACCOUNT_NAME: 'test@example.invalid',
  ALIYUN_DM_ENDPOINT: 'dm.aliyuncs.com',
  CLERK_SECRET_KEY: 'test-only-clerk',
  CLERK_JWT_ISSUER_DOMAIN: issuer,
  CLERK_WEBHOOK_SIGNING_SECRET: 'test-only-signing-secret',
};
const previous = Object.fromEntries(Object.keys(env).map((key) => [key, process.env[key]]));
beforeEach(() => {
  Object.assign(process.env, env);
  jest.useFakeTimers().setSystemTime(new Date('2026-09-07T08:00:00Z'));
  sendMail.mockReset().mockResolvedValue('receipt_test_1');
  listClerk.mockReset();
  getClerk.mockReset();
});
afterEach(() => {
  jest.clearAllTimers();
  jest.useRealTimers();
});
afterAll(() => {
  for (const [key, value] of Object.entries(previous))
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
});

async function application(
  t: Test,
  index = 1,
  options: { campus?: string; verified?: boolean } = {},
) {
  return t.run((ctx) =>
    ctx.db.insert('campusBetaApplications', {
      email: `student${index}@mails.tsinghua.edu.cn`,
      universityId: options.campus ?? 'thu_town',
      ...(options.verified === false
        ? {}
        : { applicantTokenIdentifier: `${issuer}|user_${index}` }),
      affiliationType: 'student',
      departmentStage: 'Computer Science',
      motivation: 'I want to explore campus discussion.',
      featureInterests: ['discussion'],
      availability: 'weekly',
      feedbackCommitment: true,
      privacyConsentVersion: 'beta-test',
      status: 'submitted',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    }),
  );
}
async function issue(t: Test, index = 1) {
  const applicationId = await application(t, index);
  const result = await asAdmin(t).mutation(api.campusBetaApplications.issueInvite, {
    applicationId,
  });
  const delivery = await t.run((ctx) =>
    ctx.db
      .query('campusInviteEmailDeliveries')
      .withIndex('byInviteGeneration', (q) => q.eq('inviteId', result.inviteId))
      .unique(),
  );
  return { ...result, applicationId, delivery: delivery! };
}
const deliveryRow = (t: Test, deliveryId: Id<'campusInviteEmailDeliveries'>) =>
  t.run((ctx) => ctx.db.get(deliveryId));

describe('invitation approval and durable delivery', () => {
  test('does not send an invitation when its entry URL is missing', async () => {
    delete process.env.TTOWN_INVITE_ENTRY_URL;
    const t = await makeTest();
    const item = await issue(t);
    await t.finishAllScheduledFunctions(() => jest.runAllTimers());
    expect(sendMail).not.toHaveBeenCalled();
    expect(await deliveryRow(t, item.delivery._id)).toMatchObject({
      status: 'failed',
      errorCode: 'email_configuration_missing',
    });
  });
  test('rejects signed-out and ordinary accounts before an approval or directory read', async () => {
    const t = await makeTest();
    const id = await application(t);
    await expect(
      t.mutation(api.campusBetaApplications.issueInvite, { applicationId: id }),
    ).rejects.toThrow('Sign in');
    const user = t.withIdentity(identity('student@mails.tsinghua.edu.cn', 'userStudent'));
    await expect(
      user.mutation(api.campusBetaApplications.issueInvite, { applicationId: id }),
    ).rejects.toThrow('Admin access');
    await expect(user.action(api.campusAdminUsers.list, {})).rejects.toThrow('Admin access');
    await expect(t.action(api.campusAdminUsers.list, {})).rejects.toThrow('Sign in');
    expect(listClerk).not.toHaveBeenCalled();
  });
  test('rejects a different campus and an application without a verified identity', async () => {
    const t = await makeTest();
    for (const opts of [{ campus: 'pku_town' }, { verified: false }]) {
      const id = await application(t, 1, opts);
      await expect(
        asAdmin(t).mutation(api.campusBetaApplications.issueInvite, { applicationId: id }),
      ).rejects.toThrow();
    }
    expect(
      await t.run((ctx) => ctx.db.query('campusInviteEmailDeliveries').collect()),
    ).toHaveLength(0);
  });
  test('concurrent approvals create one invitation, queue entry, and email', async () => {
    const t = await makeTest();
    const id = await application(t);
    const results = await Promise.all(
      [1, 2].map(() =>
        asAdmin(t).mutation(api.campusBetaApplications.issueInvite, { applicationId: id }),
      ),
    );
    expect(results[0].inviteId).toBe(results[1].inviteId);
    expect(
      await t.run((ctx) => ctx.db.query('campusInviteEmailDeliveries').collect()),
    ).toHaveLength(1);
    await t.finishAllScheduledFunctions(() => jest.runAllTimers());
    expect(sendMail).toHaveBeenCalledTimes(1);
    const row = await t.run((ctx) => ctx.db.query('campusInviteEmailDeliveries').unique());
    expect(row?.status).toBe('accepted');
    expect(row?.attempts).toBe(1);
    expect(sendMail.mock.calls[0][1]).toMatchObject({
      recipient: 'student1@mails.tsinghua.edu.cn',
    });
    expect(JSON.stringify(sendMail.mock.calls[0][1])).toContain(
      'Sign in with your existing campus account',
    );
    const invite = await t.run((ctx) => ctx.db.get(results[0].inviteId));
    expect(invite?.sentAt).toBe(Date.now());
  });
  test('does not exceed invitation capacity under concurrent approval', async () => {
    const t = await makeTest();
    await asAdmin(t).mutation(api.campusBetaApplications.updateSettings, {
      applicationsOpen: false,
      currentCohort: 'test',
      totalCapacity: 1,
      thuCapacity: 1,
      pkuCapacity: 0,
      inviteTtlDays: 7,
      privacyConsentVersion: 'test',
    });
    const ids = await Promise.all([1, 2].map((index) => application(t, index)));
    const results = await Promise.allSettled(
      ids.map((applicationId) =>
        asAdmin(t).mutation(api.campusBetaApplications.issueInvite, { applicationId }),
      ),
    );
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(
      await t.run((ctx) => ctx.db.query('campusInviteEmailDeliveries').collect()),
    ).toHaveLength(1);
  });

  test('unlimited mode accepts more than ten approvals and survives older admin saves', async () => {
    const t = await makeTest();
    const admin = asAdmin(t);
    const settings = {
      ...defaultBetaSettings,
      applicationsOpen: true,
      invitationLimitEnabled: false,
    };
    await admin.mutation(api.campusBetaApplications.updateSettings, settings);
    const ids = await Promise.all(Array.from({ length: 12 }, (_, i) => application(t, i + 1)));
    await Promise.all(
      ids.map((applicationId) =>
        admin.mutation(api.campusBetaApplications.issueInvite, { applicationId }),
      ),
    );
    expect(await admin.query(api.campusBetaApplications.getSettings, {})).toMatchObject({
      invitationLimitEnabled: false,
      activeCounts: { total: 12, thu: 12, pku: 0 },
    });
    const { invitationLimitEnabled: _flag, ...legacyArgs } = settings;
    await admin.mutation(api.campusBetaApplications.updateSettings, legacyArgs);
    expect(await admin.query(api.campusBetaApplications.getSettings, {})).toMatchObject({
      applicationsOpen: true,
      invitationLimitEnabled: false,
    });
    await expect(
      admin.mutation(api.campusBetaApplications.updateSettings, {
        ...settings,
        invitationLimitEnabled: true,
      }),
    ).rejects.toThrow('Capacity cannot be lower');
  });

  test('legacy application settings never grant admission or permit self-issued invitations', async () => {
    const t = await makeTest();
    const admin = asAdmin(t);
    await admin.mutation(api.campusBetaApplications.updateSettings, {
      ...defaultBetaSettings, applicationRequired: false, applicationsOpen: true,
    });
    const student = t.withIdentity(identity('student@mails.tsinghua.edu.cn', 'userStudent'));
    await expect(student.mutation(api.campusBetaApplications.submitAuthenticatedApplication, {
      motivation: 'Test legacy bypass', featureInterests: ['npc_chat'], participationIntent: 'yes',
      wechatId: 'test_contact', privacyConsentVersion: defaultBetaSettings.privacyConsentVersion,
    })).rejects.toThrow('Complete beta access');
    const id = await application(t);
    await expect(student.mutation(api.campusBetaApplications.issueInvite, { applicationId: id }))
      .rejects.toThrow('Admin access');
    expect(await t.run(ctx => ctx.db.query('accountAdmissions').collect())).toEqual([]);
  });

  test('audits reused manual invitations without changing expiry or queueing mail', async () => {
    const t = await makeTest();
    const applicationId = await application(t);
    const expiresAt = Date.now() + 86_400_000;
    const inviteId = await t.run((ctx) =>
      ctx.db.insert('campusBetaInvites', {
        email: 'student1@mails.tsinghua.edu.cn',
        universityId: 'thu_town',
        status: 'invited',
        invitedBy: 'earlier-operator',
        cohort: 'manual-cohort',
        emailGeneration: 3,
        expiresAt,
        createdAt: Date.now() - 1_000,
        updatedAt: Date.now() - 1_000,
      }),
    );
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const result = await asAdmin(t).mutation(api.campusBetaApplications.issueInvite, {
        applicationId,
      });
      expect(result).toMatchObject({ inviteId, expiresAt });
    }
    const state = await t.run(async (ctx) => ({
      invite: await ctx.db.get(inviteId),
      application: await ctx.db.get(applicationId),
      deliveries: await ctx.db.query('campusInviteEmailDeliveries').collect(),
      audits: await ctx.db.query('campusAdminAuditLogs').collect(),
    }));
    expect(state.invite).toMatchObject({
      expiresAt,
      emailGeneration: 3,
      applicationId,
      tokenIdentifier: `${issuer}|user_1`,
    });
    expect(state.application?.status).toBe('approved');
    expect(state.deliveries).toHaveLength(0);
    expect(sendMail).not.toHaveBeenCalled();
    expect(state.audits).toHaveLength(2);
    for (const audit of state.audits) {
      expect(audit).toMatchObject({
        action: 'issue_beta_invite',
        targetTable: 'campusBetaApplications',
        targetId: applicationId,
        universityId: 'thu_town',
        adminEmail,
        adminTokenIdentifier: identity().tokenIdentifier,
      });
    }
  });
  test('disabled sending preserves manual invitations and never backfills them', async () => {
    process.env.TTOWN_INVITE_EMAIL_ENABLED = 'false';
    const t = await makeTest();
    const id = await application(t);
    await asAdmin(t).mutation(api.campusBetaApplications.issueInvite, { applicationId: id });
    process.env.TTOWN_INVITE_EMAIL_ENABLED = 'true';
    await asAdmin(t).mutation(api.campusBetaApplications.issueInvite, { applicationId: id });
    await asAdmin(t).mutation(api.campusInvites.importInvites, {
      emails: ['imported@mails.tsinghua.edu.cn'],
    });
    expect(
      await t.run((ctx) => ctx.db.query('campusInviteEmailDeliveries').collect()),
    ).toHaveLength(0);
  });
  test('bulk restoring a revoked automatic invitation retains the manual delivery workflow', async () => {
    const t = await makeTest();
    const item = await issue(t);
    await asAdmin(t).mutation(api.campusInvites.revokeInvite, { email: item.email });
    await asAdmin(t).mutation(api.campusInvites.importInvites, { emails: [item.email] });
    await asAdmin(t).mutation(api.campusBetaApplications.markInviteSent, { email: item.email });
    const status = await asAdmin(t).query(api.campusInviteEmails.getForInvite, {
      inviteId: item.inviteId,
    });
    expect(status?.automatic).toBe(false);
    expect(status?.delivery).toBeNull();
    await t.finishAllScheduledFunctions(() => jest.runAllTimers());
    expect(sendMail).not.toHaveBeenCalled();
  });
  test.each(['revoke', 'expire', 'delete_application', 'clock_expiry'] as const)(
    'cancels before dispatch after %s',
    async (kind) => {
      const t = await makeTest();
      const item = await issue(t);
      if (kind === 'revoke')
        await asAdmin(t).mutation(api.campusInvites.revokeInvite, { email: item.email });
      if (kind === 'expire')
        await asAdmin(t).mutation(api.campusBetaApplications.expireInvite, { email: item.email });
      if (kind === 'delete_application')
        await asAdmin(t).mutation(api.campusBetaApplications.deleteApplication, {
          applicationId: item.applicationId,
        });
      if (kind === 'clock_expiry') jest.setSystemTime(Date.now() + 8 * 86400_000);
      await t.action(internal.campusInviteEmailAction.send, { deliveryId: item.delivery._id });
      expect(sendMail).not.toHaveBeenCalled();
      expect((await deliveryRow(t, item.delivery._id))?.status).toBe('canceled');
    },
  );
  test('a reissued invitation has a new generation and old queued work cannot send it', async () => {
    const t = await makeTest();
    const item = await issue(t);
    await asAdmin(t).mutation(api.campusInvites.revokeInvite, { email: item.email });
    await asAdmin(t).mutation(api.campusBetaApplications.issueInvite, {
      applicationId: item.applicationId,
    });
    await t.action(internal.campusInviteEmailAction.send, { deliveryId: item.delivery._id });
    expect(sendMail).not.toHaveBeenCalled();
    const rows = await t.run((ctx) => ctx.db.query('campusInviteEmailDeliveries').collect());
    expect(rows.map((row) => row.generation).sort()).toEqual([1, 2]);
  });
  test('confirmed rejection permits an explicit retry, with audit events', async () => {
    const t = await makeTest();
    const item = await issue(t);
    sendMail.mockRejectedValueOnce({ code: 'InvalidParameter' });
    await t.action(internal.campusInviteEmailAction.send, { deliveryId: item.delivery._id });
    expect((await deliveryRow(t, item.delivery._id))?.status).toBe('failed');
    await asAdmin(t).mutation(api.campusInviteEmails.retry, { deliveryId: item.delivery._id });
    await t.action(internal.campusInviteEmailAction.send, { deliveryId: item.delivery._id });
    expect(sendMail).toHaveBeenCalledTimes(2);
    expect((await deliveryRow(t, item.delivery._id))?.status).toBe('accepted');
    const logs = await asAdmin(t).query(api.campusAdmin.listAuditLogPage, {
      paginationOpts: { numItems: 30, cursor: null },
    });
    expect(logs.page.some((log) => log.action === 'invite_email:retry')).toBe(true);
  });
  test('timeout requires provider evidence before retrying and never auto-resends', async () => {
    const t = await makeTest();
    const item = await issue(t);
    sendMail.mockRejectedValueOnce({ code: 'ETIMEDOUT' });
    await t.action(internal.campusInviteEmailAction.send, { deliveryId: item.delivery._id });
    expect((await deliveryRow(t, item.delivery._id))?.status).toBe('uncertain');
    await expect(
      asAdmin(t).mutation(api.campusInviteEmails.retry, { deliveryId: item.delivery._id }),
    ).rejects.toThrow('confirmed failed');
    await t.mutation(internal.campusInviteEmails.reconcile, {});
    expect(sendMail).toHaveBeenCalledTimes(1);
    await expect(
      asAdmin(t).mutation(api.campusInviteEmails.resolveUncertain, {
        deliveryId: item.delivery._id,
        outcome: 'not_accepted',
        evidence: 'short',
      }),
    ).rejects.toThrow('10–500');
    await asAdmin(t).mutation(api.campusInviteEmails.resolveUncertain, {
      deliveryId: item.delivery._id,
      outcome: 'not_accepted',
      evidence: 'Checked provider records: no acceptance.',
    });
    await asAdmin(t).mutation(api.campusInviteEmails.retry, { deliveryId: item.delivery._id });
    expect((await deliveryRow(t, item.delivery._id))?.status).toBe('queued');
  });
  test('a stopped worker becomes uncertain; pausing leaves queued work unsent', async () => {
    const t = await makeTest();
    const item = await issue(t);
    process.env.TTOWN_INVITE_EMAIL_ENABLED = 'false';
    await t.action(internal.campusInviteEmailAction.send, { deliveryId: item.delivery._id });
    expect((await deliveryRow(t, item.delivery._id))?.status).toBe('queued');
    process.env.TTOWN_INVITE_EMAIL_ENABLED = 'true';
    await t.mutation(internal.campusInviteEmails.claim, { deliveryId: item.delivery._id });
    jest.setSystemTime(Date.now() + 16 * 60_000);
    await t.mutation(internal.campusInviteEmails.reconcile, {});
    expect((await deliveryRow(t, item.delivery._id))?.status).toBe('uncertain');
    expect(sendMail).not.toHaveBeenCalled();
  });
  test('shares authentication email quotas without bypassing their hard cap', async () => {
    const t = await makeTest();
    const item = await issue(t);
    await t.run((ctx) =>
      ctx.db.insert('emailGlobalDailyQuotas', {
        dateKey: '2026-09-07',
        count: 200,
        verificationCount: 100,
        resetCount: 100,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      }),
    );
    await t.action(internal.campusInviteEmailAction.send, { deliveryId: item.delivery._id });
    expect(sendMail).not.toHaveBeenCalled();
    expect((await deliveryRow(t, item.delivery._id))?.errorCode).toBe('daily_limit_reached');
  });
  test('deleting an account removes queued email records and prevents later dispatch', async () => {
    const t = await makeTest();
    const item = await issue(t);
    const jobId = await t.run((ctx) =>
      ctx.db.insert('campusAccountDeletionJobs', {
        clerkUserId: 'user_1',
        tokenIdentifier: `${issuer}|user_1`,
        email: item.email,
        nicknameSnapshot: '',
        status: 'processing',
        phase: 'invite',
        playerIds: [],
        retryCount: 0,
        requestedAt: Date.now(),
        updatedAt: Date.now(),
        clerkDeletedAt: Date.now(),
      }),
    );
    await t.action(internal.campusInviteEmailAction.send, { deliveryId: item.delivery._id });
    expect(sendMail).not.toHaveBeenCalled();
    expect((await deliveryRow(t, item.delivery._id))?.status).toBe('canceled');
    // Privacy scans precede the invite phase and finish across bounded batches.
    for (let batch = 0; batch < 20 && (await t.run((ctx) => ctx.db.get(jobId))); batch++) {
      await t.mutation(internal.campusAccountDeletion.runAccountDeletionBatch, { jobId });
    }
    expect(await t.run((ctx) => ctx.db.get(jobId))).toBeNull();
    expect(await deliveryRow(t, item.delivery._id)).toBeNull();
    expect(sendMail).not.toHaveBeenCalled();
  });
  test('uses the same recipient quota as authentication emails, including plus aliases', async () => {
    const t = await makeTest();
    const item = await issue(t);
    const recipientHash = await recipientFingerprint(
      'student1+auth@mails.tsinghua.edu.cn',
      env.CLERK_WEBHOOK_SIGNING_SECRET,
    );
    await t.run((ctx) =>
      ctx.db.insert('emailRecipientDailyQuotas', {
        recipientHash,
        dateKey: '2026-09-07',
        count: 5,
        verificationCount: 2,
        resetCount: 3,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      }),
    );
    await t.action(internal.campusInviteEmailAction.send, { deliveryId: item.delivery._id });
    expect(sendMail).not.toHaveBeenCalled();
    expect((await deliveryRow(t, item.delivery._id))?.errorCode).toBe('daily_limit_reached');
  });
});

function clerkUser(
  index: number,
  email = `student${index}@mails.tsinghua.edu.cn`,
): ClerkDirectoryUser {
  return {
    id: `user_${index}`,
    firstName: 'Student',
    lastName: String(index),
    username: null,
    primaryEmailAddressId: 'primary',
    emailAddresses: [{ id: 'primary', emailAddress: email, verification: { status: 'verified' } }],
    createdAt: Date.now(),
    lastSignInAt: null,
  };
}

describe('campus-scoped Clerk directory', () => {
  test('reports the verified administrator invitation exemption without granting it to other registrations', async () => {
    const t = await makeTest();
    const admin = clerkUser(1, adminEmail);
    getClerk.mockResolvedValue(admin);
    expect(
      (await asAdmin(t).action(api.campusAdminUsers.get, { userId: admin.id }))?.betaAccess,
    ).toBe('not_required');
    getClerk.mockResolvedValue(clerkUser(1));
    expect(
      (await asAdmin(t).action(api.campusAdminUsers.get, { userId: admin.id }))?.betaAccess,
    ).toBe('unregistered');
    admin.emailAddresses[0].verification = { status: 'unverified' };
    getClerk.mockResolvedValue(admin);
    expect(
      (await asAdmin(t).action(api.campusAdminUsers.get, { userId: admin.id }))?.betaAccess,
    ).toBe('unverified');
  });
  test('includes users without town profiles, joined with current application and invitation state', async () => {
    const t = await makeTest();
    await issue(t);
    listClerk.mockResolvedValue({
      data: [clerkUser(1), clerkUser(2, 'other@stu.pku.edu.cn')],
      totalCount: 2,
    });
    const page = await asAdmin(t).action(api.campusAdminUsers.list, { search: 'Student' });
    expect(page.items).toHaveLength(2);
    expect(page.items[0]).toMatchObject({
      id: 'user_1',
      profileComplete: false,
      applicationStatus: 'approved',
    });
    expect(page).not.toHaveProperty('totalCount');
    expect(listClerk).toHaveBeenCalledWith(expect.objectContaining({ query: 'Student' }));
  });
  test('includes approved other-school primary emails but never substitutes a supported secondary email', async () => {
    const user = clerkUser(1, 'private@example.org');
    user.emailAddresses.push({
      id: 'secondary',
      emailAddress: 'student@mails.tsinghua.edu.cn',
      verification: { status: 'verified' },
    });
    expect(projectCampusUser(user, 'thu_town', registry)).toBeNull();
    const t = await makeTest();
    getClerk.mockResolvedValue(clerkUser(2, 'other@stu.pku.edu.cn'));
    expect(await asAdmin(t).action(api.campusAdminUsers.get, { userId: 'user_2' })).toMatchObject({ email: 'other@stu.pku.edu.cn', betaAccess: 'unregistered' });
  });
  test('shows unverified campus registrations without granting them access', () => {
    const user = clerkUser(1);
    user.emailAddresses[0].verification = { status: 'unverified' };
    expect(projectCampusUser(user, 'thu_town', registry)?.verified).toBe(false);
  });
  test('pagination resumes at the consumed upstream row without skips or duplicates', async () => {
    const users = Array.from({ length: 60 }, (_, index) =>
      clerkUser(
        index,
        index % 2 ? `other${index}@example.org` : `student${index}@mails.tsinghua.edu.cn`,
      ),
    );
    const read = async (offset: number, limit: number) => ({
      data: users.slice(offset, offset + limit),
      totalCount: users.length,
    });
    const first = await readDirectoryPage(read, 'thu_town', undefined, registry);
    const second = await readDirectoryPage(read, 'thu_town', first.nextCursor!, registry);
    expect(first.items).toHaveLength(20);
    expect(second.items).toHaveLength(10);
    expect(second.nextCursor).toBeNull();
    expect(new Set([...first.items, ...second.items].map((user) => user.id)).size).toBe(30);
  });
  test('bounded scans return a continuation even when early pages have no campus matches', async () => {
    const users = Array.from({ length: 501 }, (_, index) =>
      clerkUser(index, index === 500 ? 'last@mails.tsinghua.edu.cn' : `other${index}@example.org`),
    );
    let calls = 0;
    const read = async (offset: number, limit: number) => {
      calls++;
      return { data: users.slice(offset, offset + limit), totalCount: users.length };
    };
    const first = await readDirectoryPage(read, 'thu_town', undefined, registry);
    expect(calls).toBe(5);
    expect(first.items).toHaveLength(0);
    expect(first.nextCursor).not.toBeNull();
    const second = await readDirectoryPage(read, 'thu_town', first.nextCursor!, registry);
    expect(second.items[0].email).toBe('last@mails.tsinghua.edu.cn');
  });
  test('missing credentials and provider failures are sanitized', async () => {
    const t = await makeTest();
    delete process.env.CLERK_SECRET_KEY;
    await expect(asAdmin(t).action(api.campusAdminUsers.list, {})).rejects.toThrow(
      'CLERK_DIRECTORY_NOT_CONFIGURED',
    );
    process.env.CLERK_SECRET_KEY = 'test-only';
    listClerk.mockRejectedValue(new Error('sensitive-provider-payload'));
    await expect(asAdmin(t).action(api.campusAdminUsers.list, {})).rejects.toThrow(
      'CLERK_DIRECTORY_UNAVAILABLE',
    );
  });
});
