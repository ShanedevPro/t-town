import { jest } from '@jest/globals';
import { makeFunctionReference } from 'convex/server';
import { convexTest } from 'convex-test';
import type { Doc, Id } from './_generated/dataModel';
import schema from './schema';
import { newGoldieProgress } from '../shared/goldie';

const modules = {
  './_generated/server.js': () => import('./_generated/server.js'),
  './campusAccountDeletion.ts': () => import('./campusAccountDeletion'),
};

const retryFailedAccountDeletionRef = makeFunctionReference<
  'mutation',
  { jobId: Id<'campusAccountDeletionJobs'> },
  { restarted: true }
>('campusAccountDeletion:retryFailedAccountDeletion');

const runAccountDeletionBatchRef = makeFunctionReference<
  'mutation',
  { jobId: Id<'campusAccountDeletionJobs'> },
  null
>('campusAccountDeletion:runAccountDeletionBatch');

async function runDeletionUntil(
  t: ReturnType<typeof convexTest>,
  jobId: Id<'campusAccountDeletionJobs'>,
  reached: (job: Doc<'campusAccountDeletionJobs'> | null) => boolean,
) {
  for (let batch = 0; batch < 100; batch += 1) {
    const job = await t.run((ctx) => ctx.db.get(jobId));
    if (reached(job)) return job;
    if (!job || job.status !== 'processing')
      throw new Error('Deletion stopped before the expected cleanup state.');
    await expect(t.mutation(runAccountDeletionBatchRef, { jobId })).resolves.toBeNull();
  }
  throw new Error('Deletion did not reach the expected state within bounded batches.');
}

const backfillDeletedGovernanceSnapshotsRef = makeFunctionReference<
  'mutation',
  { phase: 'issues' | 'votes'; cursor: string | null; scheduleNext?: boolean },
  null
>('campusAccountDeletion:backfillDeletedGovernanceSnapshots');

const previousEnv = {
  TTOWN_ENV: process.env.TTOWN_ENV,
  TTOWN_ADMIN_EMAILS: process.env.TTOWN_ADMIN_EMAILS,
};

beforeEach(() => {
  process.env.TTOWN_ENV = 'development';
  process.env.TTOWN_ADMIN_EMAILS = 'release-qa@mails.tsinghua.edu.cn,release-qa@stu.pku.edu.cn';
});

afterEach(() => jest.useRealTimers());

afterAll(() => {
  restoreEnv('TTOWN_ENV', previousEnv.TTOWN_ENV);
  restoreEnv('TTOWN_ADMIN_EMAILS', previousEnv.TTOWN_ADMIN_EMAILS);
});

describe('account deletion authorization and privacy behavior', () => {
  test('redacts copied personal data when automatic cleanup retries are exhausted', async () => {
    jest.useFakeTimers();
    const t = convexTest(schema, modules);
    const now = 1_777_025_000_000;
    const tokenIdentifier = 'https://clerk.test|user_terminal_failure';
    const jobId = await t.run(async (ctx) => {
      await ctx.db.insert('worlds', {
        nextId: 1,
        agents: [],
        players: [
          {
            id: 'p:0',
            human: tokenIdentifier,
            lastInput: now,
            position: { x: 1, y: 1 },
            facing: { dx: 0, dy: 1 },
            speed: 0,
          },
        ],
        conversations: [],
        historicalLocations: [],
      });
      return await ctx.db.insert('campusAccountDeletionJobs', {
        clerkUserId: 'user_terminal_failure',
        tokenIdentifier,
        email: 'private.student@mails.tsinghua.edu.cn',
        nicknameSnapshot: 'Private Student',
        status: 'processing',
        phase: 'worlds',
        playerIds: [],
        playerRefs: [],
        retryCount: 5,
        requestedAt: now - 10,
        clerkDeletedAt: now - 5,
        updatedAt: now - 5,
      });
    });

    const job = await runDeletionUntil(t, jobId, (row) => row?.status === 'failed');
    expect(job).toMatchObject({
      status: 'failed',
      retryCount: 6,
      failureCode: 'Error',
      email: '',
      nicknameSnapshot: 'Former student',
      tokenIdentifier,
      betaAccessAuditCursor: 'complete',
    });
  });

  test('deletes core profile and request data before entering world cleanup', async () => {
    jest.useFakeTimers();
    try {
      const t = convexTest(schema, modules);
      const now = 1_777_050_000_000;
      const tokenIdentifier = 'https://clerk.test|user_core_first';
      const jobId = await t.run(async (ctx) => {
        await ctx.db.insert('campusOnboarding', {
          tokenIdentifier,
          campusId: 'thu_town',
          progress: newGoldieProgress(),
          lastRequestId: 'orientation-start',
          updatedAt: now,
        });
        await ctx.db.insert('studentProfiles', {
          tokenIdentifier,
          universityId: 'thu_town',
          nickname: 'Private Student',
          avatar: 'avatar-1',
          entryYear: 2026,
          studentStage: 'undergraduate',
          schoolOrDepartment: 'Private Department',
          residentialCollege: '',
          disciplineFaction: 'science',
          verifiedEmail: 'private.student@mails.tsinghua.edu.cn',
          verifiedEmailDomain: 'mails.tsinghua.edu.cn',
          homeUniversityId: 'thu_town',
          campusId: 'thu_town',
          affiliationType: 'student',
          stage: 'undergraduate',
          academicField: 'science',
          createdAt: now - 100,
          updatedAt: now - 100,
        });
        await ctx.db.insert('campusRequests', {
          tokenIdentifier,
          verifiedEmail: 'private.student@mails.tsinghua.edu.cn',
          verifiedEmailDomain: 'mails.tsinghua.edu.cn',
          homeUniversityId: 'thu_town',
          status: 'requested',
          createdAt: now - 100,
          updatedAt: now - 100,
        });
        return await ctx.db.insert('campusAccountDeletionJobs', {
          clerkUserId: 'user_core_first',
          tokenIdentifier,
          email: 'private.student@mails.tsinghua.edu.cn',
          universityId: 'thu_town',
          nicknameSnapshot: 'Private Student',
          status: 'processing',
          phase: 'coreIdentity',
          playerIds: [],
          playerRefs: [],
          retryCount: 0,
          requestedAt: now - 10,
          clerkDeletedAt: now - 5,
          updatedAt: now - 5,
        });
      });

      await runDeletionUntil(t, jobId, (row) =>
        row?.phase === 'worlds' && row.betaAccessAuditCursor === 'complete');

      const state = await t.run(async (ctx) => ({
        orientation: await ctx.db.query('campusOnboarding').collect(),
        profiles: await ctx.db
          .query('studentProfiles')
          .withIndex('byTokenIdentifier', (q) => q.eq('tokenIdentifier', tokenIdentifier))
          .collect(),
        requests: await ctx.db
          .query('campusRequests')
          .withIndex('byTokenIdentifier', (q) => q.eq('tokenIdentifier', tokenIdentifier))
          .collect(),
        job: await ctx.db.get(jobId),
      }));
      expect(state.orientation).toHaveLength(0);
      expect(state.profiles).toHaveLength(0);
      expect(state.requests).toHaveLength(0);
      expect(state.job).toMatchObject({ status: 'processing', phase: 'worlds' });
    } finally {
      jest.useRealTimers();
    }
  });

  test('anonymizes retained governance profile snapshots without deleting issue or vote evidence', async () => {
    jest.useFakeTimers();
    try {
      const t = convexTest(schema, modules);
      const now = 1_777_075_000_000;
      const tokenIdentifier = 'https://clerk.test|user_governance_deleted';
      const otherTokenIdentifier = 'https://clerk.test|user_governance_other';
      const seeded = await t.run(async (ctx) => {
        const issueId = await ctx.db.insert('campusIssues', {
          universityId: 'thu_town',
          title: 'Keep this governance issue',
          description: 'The substantive public proposal remains after account deletion.',
          category: 'student_life',
          authorTokenIdentifier: tokenIdentifier,
          authorPlayerId: 'player_deleted',
          authorNickname: 'Private Nickname',
          authorSchoolOrDepartment: 'Private Department',
          authorResidentialCollege: 'Private College',
          authorDisciplineFaction: 'private_faction',
          sourceConversationId: 'conversation_private',
          language: 'en',
          supportCount: 1,
          opposeCount: 1,
          status: 'active',
          createdAt: now - 100,
          updatedAt: now - 100,
        });
        const voteId = await ctx.db.insert('campusIssueVotes', {
          universityId: 'thu_town',
          issueId,
          tokenIdentifier,
          voterNicknameSnapshot: 'Private Nickname',
          voteType: 'support',
          createdAt: now - 90,
        });
        const otherVoteId = await ctx.db.insert('campusIssueVotes', {
          universityId: 'thu_town',
          issueId,
          tokenIdentifier: otherTokenIdentifier,
          voterNicknameSnapshot: 'Other Student',
          voteType: 'oppose',
          createdAt: now - 80,
        });
        const jobId = await ctx.db.insert('campusAccountDeletionJobs', {
          clerkUserId: 'user_governance_deleted',
          tokenIdentifier,
          email: 'deleted@mails.tsinghua.edu.cn',
          universityId: 'thu_town',
          nicknameSnapshot: 'Private Nickname',
          status: 'processing',
          phase: 'votes',
          playerIds: [],
          playerRefs: [],
          retryCount: 0,
          requestedAt: now - 20,
          clerkDeletedAt: now - 10,
          updatedAt: now - 10,
        });
        return { issueId, voteId, otherVoteId, jobId };
      });

      await runDeletionUntil(t, seeded.jobId, (row) =>
        row?.phase === 'adminRecords' && row.betaAccessAuditCursor === 'complete');

      const state = await t.run(async (ctx) => ({
        issue: await ctx.db.get(seeded.issueId),
        vote: await ctx.db.get(seeded.voteId),
        otherVote: await ctx.db.get(seeded.otherVoteId),
      }));
      expect(state.issue).toMatchObject({
        title: 'Keep this governance issue',
        description: 'The substantive public proposal remains after account deletion.',
        authorNickname: 'Former student',
        authorSchoolOrDepartment: '',
        authorResidentialCollege: '',
        authorDisciplineFaction: '',
      });
      expect(state.issue).not.toHaveProperty('authorTokenIdentifier');
      expect(state.issue).not.toHaveProperty('authorPlayerId');
      expect(state.issue).not.toHaveProperty('sourceConversationId');
      expect(state.vote).toMatchObject({ voteType: 'support' });
      expect(state.vote).not.toHaveProperty('tokenIdentifier');
      expect(state.vote).not.toHaveProperty('voterNicknameSnapshot');
      expect(state.otherVote).toMatchObject({
        tokenIdentifier: otherTokenIdentifier,
        voterNicknameSnapshot: 'Other Student',
        voteType: 'oppose',
      });
    } finally {
      jest.useRealTimers();
    }
  });

  test('backfills personal snapshots left by completed historical deletion jobs', async () => {
    const t = convexTest(schema, modules);
    const now = 1_777_080_000_000;
    const seeded = await t.run(async (ctx) => {
      const issueId = await ctx.db.insert('campusIssues', {
        universityId: 'thu_town',
        title: 'Historical retained issue',
        description: 'This issue no longer has an author identifier.',
        category: 'student_life',
        authorNickname: 'Historical Private Nickname',
        authorSchoolOrDepartment: 'Historical Department',
        authorResidentialCollege: 'Historical College',
        authorDisciplineFaction: 'historical_faction',
        supportCount: 1,
        opposeCount: 0,
        status: 'resolved',
        createdAt: now - 100,
        updatedAt: now - 100,
      });
      const voteId = await ctx.db.insert('campusIssueVotes', {
        universityId: 'thu_town',
        issueId,
        voterNicknameSnapshot: 'Historical Private Nickname',
        voteType: 'support',
        createdAt: now - 90,
      });
      return { issueId, voteId };
    });

    await t.mutation(backfillDeletedGovernanceSnapshotsRef, {
      phase: 'issues',
      cursor: null,
      scheduleNext: false,
    });
    await t.mutation(backfillDeletedGovernanceSnapshotsRef, {
      phase: 'votes',
      cursor: null,
      scheduleNext: false,
    });

    const state = await t.run(async (ctx) => ({
      issue: await ctx.db.get(seeded.issueId),
      vote: await ctx.db.get(seeded.voteId),
    }));
    expect(state.issue).toMatchObject({
      title: 'Historical retained issue',
      authorNickname: 'Former student',
      authorSchoolOrDepartment: '',
      authorResidentialCollege: '',
      authorDisciplineFaction: '',
    });
    expect(state.vote).toMatchObject({ voteType: 'support' });
    expect(state.vote).not.toHaveProperty('voterNicknameSnapshot');
  });

  test('allows configured multi-school administrators to retry confirmed legacy deletion jobs', async () => {
    jest.useFakeTimers();
    try {
      const t = convexTest(schema, modules);
      const now = 1_777_100_000_000;
      const { legacyJobId, deletedJobId, unconfirmedJobId } = await t.run(async (ctx) => {
        const baseJob = {
          tokenIdentifier: 'https://clerk.test|user_legacy_thu',
          email: 'student@mails.tsinghua.edu.cn',
          nicknameSnapshot: 'Student',
          status: 'failed' as const,
          phase: 'privateChats' as const,
          playerIds: [],
          playerRefs: [],
          retryCount: 2,
          failureCode: 'cleanup_failed',
          requestedAt: now - 100,
          clerkDeletedAt: now - 50,
          updatedAt: now - 10,
        };
        const legacyJobId = await ctx.db.insert('campusAccountDeletionJobs', {
          ...baseJob,
          clerkUserId: 'user_legacy_thu',
        });
        const deletedJobId = await ctx.db.insert('campusAccountDeletionJobs', {
          ...baseJob,
          clerkUserId: 'user_deleted_job',
          tokenIdentifier: 'https://clerk.test|user_deleted_job',
        });
        await ctx.db.delete(deletedJobId);
        const unconfirmedJobId = await ctx.db.insert('campusAccountDeletionJobs', {
          ...baseJob,
          clerkUserId: 'user_unconfirmed_job',
          clerkDeletedAt: undefined,
        });
        return { legacyJobId, deletedJobId, unconfirmedJobId };
      });

      const pkuAdmin = t.withIdentity({
        subject: 'user_pku_admin',
        tokenIdentifier: 'https://clerk.test|user_pku_admin',
        email: 'release-qa@stu.pku.edu.cn',
        emailVerified: true,
      });
      const thuAdmin = t.withIdentity({
        subject: 'user_thu_admin',
        tokenIdentifier: 'https://clerk.test|user_thu_admin',
        email: 'release-qa@mails.tsinghua.edu.cn',
        emailVerified: true,
      });

      await expect(
        thuAdmin.mutation(retryFailedAccountDeletionRef, { jobId: deletedJobId }),
      ).rejects.toThrow('No failed confirmed account deletion was found.');
      await expect(
        thuAdmin.mutation(retryFailedAccountDeletionRef, { jobId: unconfirmedJobId }),
      ).rejects.toThrow('No failed confirmed account deletion was found.');
      await expect(
        t
          .withIdentity({
            subject: 'user_ordinary',
            tokenIdentifier: 'https://clerk.test|user_ordinary',
            email: 'ordinary@mails.tsinghua.edu.cn',
            emailVerified: true,
          })
          .mutation(retryFailedAccountDeletionRef, { jobId: legacyJobId }),
      ).rejects.toThrow('Admin access');
      expect(await t.run((ctx) => ctx.db.query('campusAdminAuditLogs').collect())).toHaveLength(0);
      await expect(
        pkuAdmin.mutation(retryFailedAccountDeletionRef, { jobId: legacyJobId }),
      ).resolves.toEqual({ restarted: true });

      const job = await t.run((ctx) => ctx.db.get(legacyJobId));
      expect(job).toMatchObject({
        status: 'processing',
        retryCount: 0,
        clerkDeletedAt: now - 50,
      });
      expect(job).not.toHaveProperty('failureCode');
      const audits = await t.run((ctx) => ctx.db.query('campusAdminAuditLogs').collect());
      expect(audits).toHaveLength(1);
      expect(audits[0]).toMatchObject({
        action: 'retry_failed_account_deletion',
        targetTable: 'campusAccountDeletionJobs',
        targetId: legacyJobId,
        universityId: 'thu_town',
        adminEmail: 'release-qa@stu.pku.edu.cn',
        adminTokenIdentifier: 'https://clerk.test|user_pku_admin',
      });
      expect(JSON.stringify(audits)).not.toContain('student@mails.tsinghua.edu.cn');
    } finally {
      jest.useRealTimers();
    }
  });

  test('drains every beta attribution copy before leaving the bounded admin phase', async () => {
    jest.useFakeTimers();
    try {
      const t = convexTest(schema, modules);
      const tokenIdentifier = 'https://clerk.test|deleted_admin';
      const now = 1_777_200_000_000;
      const jobId = await t.run(async (ctx) => {
        for (const index of [1, 2]) {
          await ctx.db.insert('campusBetaApplications', {
            email: `student${index}@mails.tsinghua.edu.cn`,
            universityId: 'thu_town',
            affiliationType: 'student',
            motivation: 'Improve campus governance.',
            featureInterests: ['governance'],
            availability: 'weekly',
            feedbackCommitment: true,
            privacyConsentVersion: '2026-08-27',
            status: 'shortlisted',
            reviewedBy: tokenIdentifier,
            reviewedAt: now - index,
            createdAt: now - 100 - index,
            updatedAt: now - index,
          });
        }
        await ctx.db.insert('campusBetaSettings', {
          key: 'global',
          applicationsOpen: false,
          currentCohort: '2026-08',
          totalCapacity: 20,
          thuCapacity: 10,
          pkuCapacity: 10,
          inviteTtlDays: 14,
          privacyConsentVersion: '2026-08-27',
          updatedBy: tokenIdentifier,
          createdAt: now - 200,
          updatedAt: now - 10,
        });
        return await ctx.db.insert('campusAccountDeletionJobs', {
          clerkUserId: 'user_deleted_admin',
          tokenIdentifier,
          email: 'release-qa@mails.tsinghua.edu.cn',
          universityId: 'thu_town',
          nicknameSnapshot: 'Former administrator',
          status: 'processing',
          phase: 'adminRecords',
          playerIds: [],
          playerRefs: [],
          retryCount: 0,
          requestedAt: now - 300,
          clerkDeletedAt: now - 250,
          updatedAt: now - 20,
        });
      });

      await runDeletionUntil(t, jobId, (row) =>
        row?.phase === 'profiles' && row.betaAccessAuditCursor === 'complete');

      const result = await t.run(async (ctx) => ({
        applications: await ctx.db.query('campusBetaApplications').collect(),
        settings: await ctx.db
          .query('campusBetaSettings')
          .withIndex('byKey', (q) => q.eq('key', 'global'))
          .unique(),
        job: await ctx.db.get(jobId),
      }));
      expect(result.applications.map((application) => application.reviewedBy)).toEqual([
        'deleted-account',
        'deleted-account',
      ]);
      expect(result.settings?.updatedBy).toBe('deleted-account');
      expect(result.job?.phase).toBe('profiles');
      expect(result.job?.status).toBe('processing');
    } finally {
      jest.useRealTimers();
    }
  });

  test('deletes only token-bound beta records and preserves a successor that reuses the email', async () => {
    jest.useFakeTimers();
    try {
      const t = convexTest(schema, modules);
      const now = 1_777_250_000_000;
      const deletedTokenIdentifier = 'https://clerk.test|user_beta_deleted';
      const successorTokenIdentifier = 'https://clerk.test|user_beta_successor';
      const reusedEmail = 'reassigned@mails.tsinghua.edu.cn';
      const seeded = await t.run(async (ctx) => {
        const deletedApplicationId = await ctx.db.insert('campusBetaApplications', {
          email: 'deleted-owner@mails.tsinghua.edu.cn',
          applicantTokenIdentifier: deletedTokenIdentifier,
          universityId: 'thu_town',
          affiliationType: 'student',
          motivation: 'Delete this identity-bound application.',
          featureInterests: ['governance'],
          availability: 'weekly',
          feedbackCommitment: true,
          privacyConsentVersion: '2026-08-27',
          status: 'approved',
          createdAt: now - 100,
          updatedAt: now - 90,
        });
        const deletedInviteId = await ctx.db.insert('campusBetaInvites', {
          email: 'deleted-owner@mails.tsinghua.edu.cn',
          universityId: 'thu_town',
          status: 'invited',
          tokenIdentifier: deletedTokenIdentifier,
          invitedBy: 'https://clerk.test|admin',
          applicationId: deletedApplicationId,
          cohort: '2026-08',
          createdAt: now - 80,
          updatedAt: now - 80,
        });
        const deletedJobId = await ctx.db.insert('campusAccountDeletionJobs', {
          clerkUserId: 'user_beta_deleted',
          tokenIdentifier: deletedTokenIdentifier,
          email: reusedEmail,
          universityId: 'thu_town',
          nicknameSnapshot: 'Deleted beta owner',
          status: 'processing',
          phase: 'invite',
          playerIds: [],
          playerRefs: [],
          retryCount: 0,
          requestedAt: now,
          clerkDeletedAt: now + 1,
          updatedAt: now + 1,
        });

        const successorApplicationId = await ctx.db.insert('campusBetaApplications', {
          email: reusedEmail,
          applicantTokenIdentifier: successorTokenIdentifier,
          universityId: 'thu_town',
          affiliationType: 'student',
          motivation: 'Preserve this successor application.',
          featureInterests: ['governance'],
          availability: 'weekly',
          feedbackCommitment: true,
          privacyConsentVersion: '2026-08-27',
          status: 'approved',
          createdAt: now + 10,
          updatedAt: now + 10,
        });
        const successorInviteId = await ctx.db.insert('campusBetaInvites', {
          email: reusedEmail,
          universityId: 'thu_town',
          status: 'invited',
          tokenIdentifier: successorTokenIdentifier,
          invitedBy: 'https://clerk.test|admin',
          applicationId: successorApplicationId,
          cohort: '2026-08',
          createdAt: now + 10,
          updatedAt: now + 10,
        });
        return {
          deletedApplicationId,
          deletedInviteId,
          deletedJobId,
          successorApplicationId,
          successorInviteId,
        };
      });

      await runDeletionUntil(t, seeded.deletedJobId, (row) => row === null);

      const state = await t.run(async (ctx) => ({
        deletedApplication: await ctx.db.get(seeded.deletedApplicationId),
        deletedInvite: await ctx.db.get(seeded.deletedInviteId),
        deletionJob: await ctx.db.get(seeded.deletedJobId),
        successorApplication: await ctx.db.get(seeded.successorApplicationId),
        successorInvite: await ctx.db.get(seeded.successorInviteId),
      }));
      expect(state.deletedApplication).toBeNull();
      expect(state.deletedInvite).toBeNull();
      expect(state.deletionJob).toBeNull();
      expect(state.successorApplication).toMatchObject({
        email: reusedEmail,
        applicantTokenIdentifier: successorTokenIdentifier,
      });
      expect(state.successorInvite).toMatchObject({
        email: reusedEmail,
        tokenIdentifier: successorTokenIdentifier,
        applicationId: seeded.successorApplicationId,
      });
    } finally {
      jest.useRealTimers();
    }
  });

  test('preserves a successor invite whose row still carries an old application link', async () => {
    jest.useFakeTimers();
    try {
      const t = convexTest(schema, modules);
      const now = 1_777_275_000_000;
      const deletedTokenIdentifier = 'https://clerk.test|user_stale_link_deleted';
      const successorTokenIdentifier = 'https://clerk.test|user_stale_link_successor';
      const reusedEmail = 'stale-link@mails.tsinghua.edu.cn';
      const seeded = await t.run(async (ctx) => {
        const deletedApplicationId = await ctx.db.insert('campusBetaApplications', {
          email: reusedEmail,
          applicantTokenIdentifier: deletedTokenIdentifier,
          universityId: 'thu_town',
          affiliationType: 'student',
          motivation: 'Delete the old application without deleting the successor invite.',
          featureInterests: ['governance'],
          availability: 'weekly',
          feedbackCommitment: true,
          privacyConsentVersion: '2026-08-27',
          status: 'approved',
          createdAt: now - 100,
          updatedAt: now - 90,
        });
        const successorInviteId = await ctx.db.insert('campusBetaInvites', {
          email: reusedEmail,
          universityId: 'thu_town',
          status: 'used',
          tokenIdentifier: successorTokenIdentifier,
          invitedBy: 'https://clerk.test|admin',
          applicationId: deletedApplicationId,
          cohort: '2026-08',
          usedAt: now + 10,
          createdAt: now - 80,
          updatedAt: now + 10,
        });
        const jobId = await ctx.db.insert('campusAccountDeletionJobs', {
          clerkUserId: 'user_stale_link_deleted',
          tokenIdentifier: deletedTokenIdentifier,
          email: reusedEmail,
          universityId: 'thu_town',
          nicknameSnapshot: 'Old account',
          status: 'processing',
          phase: 'invite',
          playerIds: [],
          playerRefs: [],
          retryCount: 0,
          requestedAt: now,
          clerkDeletedAt: now + 1,
          updatedAt: now + 1,
        });
        return { deletedApplicationId, successorInviteId, jobId };
      });

      await runDeletionUntil(t, seeded.jobId, (row) => row === null);

      const state = await t.run(async (ctx) => ({
        deletedApplication: await ctx.db.get(seeded.deletedApplicationId),
        successorInvite: await ctx.db.get(seeded.successorInviteId),
        deletionJob: await ctx.db.get(seeded.jobId),
      }));
      expect(state.deletedApplication).toBeNull();
      expect(state.deletionJob).toBeNull();
      expect(state.successorInvite).toMatchObject({
        status: 'used',
        tokenIdentifier: successorTokenIdentifier,
        applicationId: seeded.deletedApplicationId,
      });
    } finally {
      jest.useRealTimers();
    }
  });

  test('removes only the deleting user social content and anonymizes shared evidence', async () => {
    jest.useFakeTimers();
    try {
      const t = convexTest(schema, modules);
      const now = 1_777_300_000_000;
      const deletedToken = 'https://clerk.test|user_social_deleted';
      const otherToken = 'https://clerk.test|user_social_other';
      const seeded = await t.run(async (ctx) => {
        const signalId = await ctx.db.insert('campusSocialSignals', {
          allianceId: 'thu_pku_alliance',
          universityId: 'thu_town',
          ownerTokenIdentifier: otherToken,
          intent: 'friends',
          promptKey: 'weekend',
          promptAnswer: 'Study together',
          displayGender: false,
          displayHometown: false,
          status: 'active',
          visibility: 'visible',
          expiresAt: now + 86_400_000,
          createdAt: now - 1_000,
          updatedAt: now - 1_000,
        });
        const reportedDeletedSignalId = await ctx.db.insert('campusSocialSignals', {
          allianceId: 'thu_pku_alliance',
          universityId: 'thu_town',
          ownerTokenIdentifier: deletedToken,
          intent: 'friends',
          promptKey: 'reported-card',
          promptAnswer: 'Preserve this only as hidden moderation evidence',
          displayGender: false,
          displayHometown: false,
          status: 'active',
          visibility: 'visible',
          expiresAt: now + 86_400_000,
          createdAt: now - 950,
          updatedAt: now - 950,
        });
        const threadId = await ctx.db.insert('campusSocialThreads', {
          allianceId: 'thu_pku_alliance',
          requesterUniversityId: 'thu_town',
          ownerUniversityId: 'thu_town',
          signalId,
          requesterTokenIdentifier: deletedToken,
          ownerTokenIdentifier: otherToken,
          status: 'active',
          lastMessageAt: now - 100,
          expiresAt: now + 86_400_000,
          createdAt: now - 1_000,
          updatedAt: now - 100,
        });
        await ctx.db.patch(threadId, {
          pairKey: JSON.stringify([deletedToken, otherToken]), requestId: 'private-request-id',
          requesterCard: { signalId: reportedDeletedSignalId, introduction: 'Private introduction', interests: ['Private tag'] },
          ownerCard: { signalId, introduction: 'Counterparty snapshot', interests: [] },
          lastSenderTokenIdentifier: deletedToken,
        });
        await ctx.db.insert('campusSocialSkips', { actorTokenIdentifier: deletedToken, targetTokenIdentifier: otherToken, signalId, createdAt: now, expiresAt: now + 86400000 });
        await ctx.db.insert('campusSocialSkips', { actorTokenIdentifier: otherToken, targetTokenIdentifier: deletedToken, signalId: reportedDeletedSignalId, createdAt: now, expiresAt: now + 86400000 });
        const deletedMessageId = await ctx.db.insert('campusSocialMessages', {
          allianceId: 'thu_pku_alliance',
          threadId,
          senderTokenIdentifier: deletedToken,
          body: 'Remove my private message',
          visibility: 'visible',
          createdAt: now - 90,
        });
        const otherMessageId = await ctx.db.insert('campusSocialMessages', {
          allianceId: 'thu_pku_alliance',
          threadId,
          senderTokenIdentifier: otherToken,
          body: 'Preserve the counterparty message',
          visibility: 'visible',
          createdAt: now - 80,
        });
        const unreportedDeletedMessageId = await ctx.db.insert('campusSocialMessages', {
          allianceId: 'thu_pku_alliance',
          threadId,
          senderTokenIdentifier: deletedToken,
          body: 'Delete unreported private text',
          visibility: 'visible',
          createdAt: now - 75,
        });
        const threadReportedMessageId = await ctx.db.insert('campusSocialMessages', {
          allianceId: 'thu_pku_alliance',
          threadId,
          senderTokenIdentifier: deletedToken,
          body: 'Preserve for the report on this thread',
          visibility: 'visible',
          createdAt: now - 74,
        });
        const sentResponseId = await ctx.db.insert('campusSocialResponses', {
          allianceId: 'thu_pku_alliance',
          universityId: 'thu_town',
          signalId,
          intent: 'friends',
          fromTokenIdentifier: deletedToken,
          toTokenIdentifier: otherToken,
          responseType: 'question',
          greetingKey: 'wave_hello',
          question: 'Delete my unique private question',
          status: 'pending',
          expiresAt: now + 86_400_000,
          createdAt: now - 72,
          updatedAt: now - 72,
        });
        const reportedResponseId = await ctx.db.insert('campusSocialResponses', {
          allianceId: 'thu_pku_alliance',
          universityId: 'thu_town',
          signalId,
          intent: 'friends',
          fromTokenIdentifier: deletedToken,
          toTokenIdentifier: otherToken,
          responseType: 'question',
          greetingKey: 'wave_hello',
          question: 'Retain only for the linked moderation report',
          status: 'pending',
          expiresAt: now + 86_400_000,
          createdAt: now - 71,
          updatedAt: now - 71,
        });
        const submittedReportId = await ctx.db.insert('campusSocialReports', {
          allianceId: 'thu_pku_alliance',
          reporterUniversityId: 'thu_town',
          reporterTokenIdentifier: deletedToken,
          targetUniversityId: 'thu_town',
          targetOwnerTokenIdentifier: otherToken,
          targetTable: 'campusSocialMessages',
          targetId: otherMessageId,
          reason: 'spam',
          status: 'pending',
          createdAt: now - 70,
          updatedAt: now - 70,
        });
        const receivedReportId = await ctx.db.insert('campusSocialReports', {
          allianceId: 'thu_pku_alliance',
          reporterUniversityId: 'thu_town',
          reporterTokenIdentifier: otherToken,
          targetUniversityId: 'thu_town',
          targetOwnerTokenIdentifier: deletedToken,
          targetTable: 'campusSocialMessages',
          targetId: deletedMessageId,
          reason: 'harassment',
          status: 'pending',
          createdAt: now - 60,
          updatedAt: now - 60,
        });
        const responseReportId = await ctx.db.insert('campusSocialReports', {
          allianceId: 'thu_pku_alliance',
          reporterUniversityId: 'thu_town',
          reporterTokenIdentifier: otherToken,
          targetUniversityId: 'thu_town',
          targetOwnerTokenIdentifier: deletedToken,
          targetTable: 'campusSocialResponses',
          targetId: reportedResponseId,
          reason: 'harassment',
          status: 'pending',
          createdAt: now - 59,
          updatedAt: now - 59,
        });
        const signalReportId = await ctx.db.insert('campusSocialReports', {
          allianceId: 'thu_pku_alliance',
          reporterUniversityId: 'thu_town',
          reporterTokenIdentifier: otherToken,
          targetUniversityId: 'thu_town',
          targetOwnerTokenIdentifier: deletedToken,
          targetTable: 'campusSocialSignals',
          targetId: reportedDeletedSignalId,
          reason: 'inappropriate',
          status: 'pending',
          createdAt: now - 58,
          updatedAt: now - 58,
        });
        const threadReportId = await ctx.db.insert('campusSocialReports', {
          allianceId: 'thu_pku_alliance',
          reporterUniversityId: 'thu_town',
          reporterTokenIdentifier: otherToken,
          targetUniversityId: 'thu_town',
          targetOwnerTokenIdentifier: deletedToken,
          targetTable: 'campusSocialThreads',
          targetId: threadId,
          reason: 'harassment',
          status: 'pending',
          createdAt: now - 57,
          updatedAt: now - 57,
        });
        const jobId = await ctx.db.insert('campusAccountDeletionJobs', {
          clerkUserId: 'user_social_deleted',
          tokenIdentifier: deletedToken,
          email: 'deleted@mails.tsinghua.edu.cn',
          universityId: 'thu_town',
          nicknameSnapshot: 'Former student',
          status: 'processing',
          phase: 'social',
          playerIds: [],
          playerRefs: [],
          retryCount: 0,
          requestedAt: now - 30,
          clerkDeletedAt: now - 20,
          updatedAt: now - 20,
        });
        return {
          jobId,
          threadId,
          deletedMessageId,
          otherMessageId,
          unreportedDeletedMessageId,
          threadReportedMessageId,
          sentResponseId,
          reportedResponseId,
          reportedDeletedSignalId,
          submittedReportId,
          receivedReportId,
          responseReportId,
          signalReportId,
          threadReportId,
        };
      });

      for (let index = 0; index < 12; index += 1) {
        await t.mutation(runAccountDeletionBatchRef, { jobId: seeded.jobId });
        if ((await t.run(ctx => ctx.db.get(seeded.jobId)))?.phase === 'requests') break;
      }

      const state = await t.run(async (ctx) => ({
        skips: await ctx.db.query('campusSocialSkips').collect(),
        thread: await ctx.db.get(seeded.threadId),
        deletedMessage: await ctx.db.get(seeded.deletedMessageId),
        otherMessage: await ctx.db.get(seeded.otherMessageId),
        unreportedDeletedMessage: await ctx.db.get(seeded.unreportedDeletedMessageId),
        threadReportedMessage: await ctx.db.get(seeded.threadReportedMessageId),
        sentResponse: await ctx.db.get(seeded.sentResponseId),
        reportedResponse: await ctx.db.get(seeded.reportedResponseId),
        reportedDeletedSignal: await ctx.db.get(seeded.reportedDeletedSignalId),
        submittedReport: await ctx.db.get(seeded.submittedReportId),
        receivedReport: await ctx.db.get(seeded.receivedReportId),
        responseReport: await ctx.db.get(seeded.responseReportId),
        signalReport: await ctx.db.get(seeded.signalReportId),
        threadReport: await ctx.db.get(seeded.threadReportId),
        job: await ctx.db.get(seeded.jobId),
      }));
      expect(state.deletedMessage).toMatchObject({
        senderTokenIdentifier: expect.stringMatching(/^deleted-account:/),
        body: 'Remove my private message',
        visibility: 'hidden',
        moderationReason: 'account_deleted',
      });
      expect(state.otherMessage).toMatchObject({
        senderTokenIdentifier: otherToken,
        body: 'Preserve the counterparty message',
      });
      expect(state.unreportedDeletedMessage).toMatchObject({
        senderTokenIdentifier: expect.stringMatching(/^deleted-account:/),
        body: 'Delete unreported private text',
        visibility: 'hidden',
      });
      expect(state.threadReportedMessage).toMatchObject({
        senderTokenIdentifier: expect.stringMatching(/^deleted-account:/),
        body: 'Preserve for the report on this thread',
        visibility: 'hidden',
      });
      expect(state.sentResponse?.fromTokenIdentifier).toMatch(/^deleted-account:/);
      expect(state.sentResponse?.status).toBe('withdrawn');
      expect(state.sentResponse).not.toHaveProperty('question');
      expect(state.reportedResponse).toMatchObject({
        fromTokenIdentifier: expect.stringMatching(/^deleted-account:/),
        question: 'Retain only for the linked moderation report',
        status: 'withdrawn',
      });
      expect(state.reportedDeletedSignal).toMatchObject({
        ownerTokenIdentifier: expect.stringMatching(/^deleted-account:/),
        visibility: 'hidden',
        status: 'paused',
        moderationReason: 'account_deleted',
      });
      expect(state.skips).toHaveLength(0);
      for (const field of ['pairKey', 'requestId', 'requesterCard', 'ownerCard', 'lastSenderTokenIdentifier']) expect(state.thread).not.toHaveProperty(field);
      expect(state.thread?.requesterTokenIdentifier).toMatch(/^deleted-account:/);
      expect(state.thread).toMatchObject({ ownerTokenIdentifier: otherToken, status: 'closed' });
      expect(state.submittedReport?.reporterTokenIdentifier).toMatch(/^deleted-account:/);
      expect(state.submittedReport?.targetOwnerTokenIdentifier).toBe(otherToken);
      expect(state.receivedReport?.reporterTokenIdentifier).toBe(otherToken);
      expect(state.receivedReport?.targetOwnerTokenIdentifier).toMatch(/^deleted-account:/);
      expect(state.responseReport?.targetOwnerTokenIdentifier).toMatch(/^deleted-account:/);
      expect(state.signalReport?.targetOwnerTokenIdentifier).toMatch(/^deleted-account:/);
      expect(state.threadReport?.targetOwnerTokenIdentifier).toMatch(/^deleted-account:/);
      expect(state.job?.phase).toBe('requests');
    } finally {
      jest.useRealTimers();
    }
  });
});

function restoreEnv(name: 'TTOWN_ENV' | 'TTOWN_ADMIN_EMAILS', value: string | undefined) {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}
