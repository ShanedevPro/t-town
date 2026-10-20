import { jest } from '@jest/globals';
import { convexTest } from 'convex-test';
import actualSchema from './schema';
import { api } from './_generated/api';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('./campusAccountDeletion.ts', import.meta.url), 'utf8');
const schema = readFileSync(new URL('./campus/schema.ts', import.meta.url), 'utf8');
const rootSchema = readFileSync(new URL('./schema.ts', import.meta.url), 'utf8');

describe('account deletion', () => {
  test('waits for the verified Clerk deletion webhook before bounded cleanup', () => {
    expect(source).toContain('prepareAccountDeletion');
    expect(source).toContain('confirmClerkUserDeleted');
    expect(source).toContain('runAccountDeletionBatch');
    expect(source).toContain('ACCOUNT_DELETION_BATCH_SIZE');
    expect(source).toContain('ACCOUNT_DELETION_MAX_AUTO_RETRIES');
    expect(source).toContain('accountDeletionRetryDelayMs(retryCount)');
    expect(source).toContain("console.error('account_deletion_retry_exhausted')");
    expect(source).toContain("email: ''");
    expect(source).toContain("nicknameSnapshot: 'Former student'");
    expect(source).toContain("phase: 'coreIdentity'");
    expect(source).toContain("status: 'prepared'");
    expect(source).toContain("status: 'processing'");
  });

  test('bounds world discovery and indexes retained administrator attribution', () => {
    expect(source).toContain("query('worlds').paginate({");
    expect(source).toContain('numItems: ACCOUNT_DELETION_BATCH_SIZE');
    expect(source).not.toContain("query('worlds').collect()");
    expect(rootSchema).toContain(".index('byUpdatedBy', ['updatedBy'])");
    expect(schema).toContain(".index('byAdminTokenIdentifier', ['adminTokenIdentifier'])");
    expect(source).toContain("withIndex('byCreatedBy'");
    expect(source).toContain("withIndex('byUpdatedBy'");
    expect(source).toContain("withIndex('byAdminTokenIdentifier'");
    expect(source).not.toContain("query('sponsorCampaigns').collect()");
    expect(source).not.toContain("query('campusAdminAuditLogs').collect()");
  });

  test('deletes core private identity records before scanning active worlds', () => {
    const switchSource = source.slice(
      source.indexOf('async function runDeletionPhase'),
      source.indexOf('async function deleteCoreIdentityBatch'),
    );
    expect(switchSource.indexOf("case 'coreIdentity'")).toBeGreaterThan(-1);
    expect(switchSource.indexOf("case 'coreIdentity'")).toBeLessThan(
      switchSource.indexOf("case 'worlds'"),
    );
    expect(source).toContain("query('campusBetaApplications')");
    expect(source).toContain("query('campusRequests')");
    expect(source).toContain("query('studentProfiles')");
    expect(source).toContain("'campusWorldPresence'");
    expect(source).toContain("'byTokenIdentifier'");
  });

  test('removes private identity data and anonymizes public governance snapshots', () => {
    expect(source).toContain("query('campusNpcChatSessions')");
    expect(source).toContain("query('campusSocialThreads')");
    expect(source).toContain("query('campusSocialMessages')");
    expect(schema).toContain(".index('byTarget', ['targetTable', 'targetId'])");
    expect(schema).toContain(".index('byThreadSenderCreatedAt'");
    expect(schema).toContain('targetSnapshot: v.optional(v.string())');
    expect(source).toContain("moderationReason: message.moderationReason ?? 'account_deleted'");
    expect(source).toContain("query('campusSocialSignals')");
    expect(source).toContain("query('campusSocialProfiles')");
    expect(source).toContain("actorTokenIdentifier: 'deleted-account'");
    expect(source).toContain("query('studentProfiles')");
    expect(source).toContain("query('campusBetaInvites')");
    expect(source).toContain("query('campusBetaApplications')");
    expect(source).toContain("withIndex('byApplicantTokenIdentifier'");
    expect(source).toContain("q.eq('applicantTokenIdentifier', job.tokenIdentifier)");
    expect(source).toContain("query('inputs')");
    expect(source).toContain("query('archivedPlayers')");
    expect(source).toContain("query('playerDescriptions')");
    expect(source).toContain('authorTokenIdentifier: undefined');
    expect(source).toContain('tokenIdentifier: undefined');
    expect(source).toContain('voterNicknameSnapshot: undefined');
    expect(source).toContain("authorNickname: 'Former student'");
    expect(source).toContain("authorSchoolOrDepartment: ''");
    expect(source).toContain("authorResidentialCollege: ''");
    expect(source).toContain("authorDisciplineFaction: ''");
    expect(source).toContain('export const backfillDeletedGovernanceSnapshots = internalMutation');
    expect(source).toContain("q.eq('authorTokenIdentifier', undefined)");
    expect(source).toContain("q.eq('tokenIdentifier', undefined)");
    expect(schema).toContain('authorTokenIdentifier: v.optional(v.string())');
    expect(schema).toContain('voterNicknameSnapshot: v.optional(v.string())');
  });

  test('deletes legacy messages only through a world-scoped player reference', () => {
    expect(schema).toContain('playerRefs: v.optional(');
    expect(rootSchema).toContain(".index('byWorldAuthor', ['worldId', 'author'])");
    expect(source).toContain("withIndex('byWorldAuthor'");
    expect(source).toContain("q.eq('worldId', worldId).eq('author', playerId as never)");
    expect(source).not.toContain("withIndex('byAuthor', (q) => q.eq('author'");
  });

  test('removes only identity-bound applications and their exact linked invitations', () => {
    const cleanupSource = source.slice(
      source.indexOf('async function deleteInviteAndApplications'),
      source.indexOf('async function deleteIdentityBoundApplication'),
    );
    expect(cleanupSource.indexOf("withIndex('byApplicantTokenIdentifier'")).toBeGreaterThan(-1);
    expect(cleanupSource).not.toContain("withIndex('byEmail'");
    expect(source).toContain('linkedInvite?.applicationId === application._id');
    expect(source).toContain(
      'linkedInvite.tokenIdentifier === application.applicantTokenIdentifier',
    );
    expect(source).not.toContain("q.eq('email', classification.email)");
  });

  test('anonymizes deleted administrators across invites and issue moderation records', () => {
    expect(schema).toContain(".index('byInvitedBy', ['invitedBy'])");
    expect(schema).toContain(".index('byRevokedBy', ['revokedBy'])");
    expect(schema).toContain(".index('byHiddenBy', ['hiddenBy'])");
    expect(schema).toContain(".index('byRestoredBy', ['restoredBy'])");
    for (const index of ['byInvitedBy', 'byRevokedBy', 'byHiddenBy', 'byRestoredBy']) {
      expect(source).toContain(`withIndex('${index}'`);
    }
    expect(source).toContain("invitedBy: 'deleted-account'");
    expect(source).toContain("revokedBy: 'deleted-account'");
    expect(source).toContain("hiddenBy: 'deleted-account'");
    expect(source).toContain("restoredBy: 'deleted-account'");
  });

  test('anonymizes beta review and settings attribution retained after administrator deletion', () => {
    const applicationSchema = schema.slice(
      schema.indexOf('campusBetaApplications: defineTable'),
      schema.indexOf('campusBetaSettings: defineTable'),
    );
    const settingsSchema = schema.slice(
      schema.indexOf('campusBetaSettings: defineTable'),
      schema.indexOf('campusBetaApplicationRateLimits: defineTable'),
    );
    expect(applicationSchema).toContain(".index('byReviewedBy', ['reviewedBy'])");
    expect(settingsSchema).toContain(".index('byUpdatedBy', ['updatedBy'])");
    expect(source).toContain("query('campusBetaApplications')");
    expect(source).toContain("withIndex('byReviewedBy'");
    expect(source).toContain("query('campusBetaSettings')");
    expect(source).toContain("withIndex('byUpdatedBy'");
    expect(source).toContain("reviewedBy: 'deleted-account'");
    expect(source).toContain("updatedBy: 'deleted-account'");
  });


  test('anonymizes retained Social moderation attribution', () => {
    expect(schema).toContain(".index('bySocialBannedBy', ['socialBannedBy'])");
    expect(schema).toContain(".index('byReviewedBy', ['reviewedBy'])");
    expect(source).toContain("withIndex('bySocialBannedBy'");
    expect(source).toContain("withIndex('byReviewedBy'");
    expect(source).toContain("socialBannedBy: 'deleted-account'");
    expect(source).toContain("reviewedBy: 'deleted-account'");
  });
});

test.each(['thu_town', 'pku_town', undefined])('shared-town admins can retry confirmed historical deletion jobs (%s), ordinary users cannot', async (universityId) => {
  jest.useFakeTimers();
  const originalEnv = process.env.TTOWN_ENV;
  const originalAdmins = process.env.TTOWN_ADMIN_EMAILS;
  process.env.TTOWN_ENV = 'development';
  process.env.TTOWN_ADMIN_EMAILS = 'admin@mails.tsinghua.edu.cn';
  try {
    const t = convexTest(actualSchema, {
      './_generated/server.js': () => import('./_generated/server.js'),
      './campusAccountDeletion.ts': () => import('./campusAccountDeletion'),
    });
    const identity = (name: string) => ({tokenIdentifier: `deletion|${name}`, subject: name, email: `${name}@mails.tsinghua.edu.cn`, emailVerified: true});
    const jobId = await t.run(ctx => ctx.db.insert('campusAccountDeletionJobs', {
      tokenIdentifier: 'deleted-user', clerkUserId: 'deleted-user', email: 'former@stu.pku.edu.cn',
      universityId, nicknameSnapshot: 'Former student', status: 'failed', phase: 'coreIdentity',
      playerIds: [], retryCount: 3, requestedAt: Date.now(), updatedAt: Date.now(), clerkDeletedAt: 1,
    }));
    await expect(t.withIdentity(identity('student')).mutation(api.campusAccountDeletion.retryFailedAccountDeletion, {jobId})).rejects.toThrow('Admin');
    expect((await t.run(ctx => ctx.db.get(jobId)))?.status).toBe('failed');
    await t.withIdentity(identity('admin')).mutation(api.campusAccountDeletion.retryFailedAccountDeletion, {jobId});
    expect(await t.run(ctx => ctx.db.get(jobId))).toMatchObject({status: 'processing', retryCount: 0});
    expect(await t.run(ctx => ctx.db.query('campusAdminAuditLogs').collect())).toHaveLength(1);
  } finally {
    jest.clearAllTimers();
    jest.useRealTimers();
    if (originalEnv === undefined) delete process.env.TTOWN_ENV; else process.env.TTOWN_ENV = originalEnv;
    if (originalAdmins === undefined) delete process.env.TTOWN_ADMIN_EMAILS; else process.env.TTOWN_ADMIN_EMAILS = originalAdmins;
  }
});
