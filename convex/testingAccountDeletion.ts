import { makeFunctionReference } from 'convex/server';
import { ConvexError, v } from 'convex/values';
import type { Id } from './_generated/dataModel';
import {
  internalAction,
  internalMutation,
  internalQuery,
  type ActionCtx,
} from './_generated/server';
import { THU_UNIVERSITY_ID } from './campus/config';

const resultArgs = {
  jobId: v.id('campusAccountDeletionJobs'),
  issueId: v.id('campusIssues'),
  moderatedIssueId: v.id('campusIssues'),
  voteId: v.id('campusIssueVotes'),
  adminInviteId: v.id('campusBetaInvites'),
  socialAuditId: v.id('campusSocialAuditLogs'),
  moderatedSocialProfileId: v.id('campusSocialProfiles'),
  moderatedSocialSignalId: v.id('campusSocialSignals'),
  reviewedSocialReportId: v.id('campusSocialReports'),
  tokenIdentifier: v.string(),
  email: v.string(),
  clerkUserId: v.string(),
};
const resultShape = v.object(resultArgs);

type Fixture = {
  jobId: Id<'campusAccountDeletionJobs'>;
  issueId: Id<'campusIssues'>;
  moderatedIssueId: Id<'campusIssues'>;
  voteId: Id<'campusIssueVotes'>;
  adminInviteId: Id<'campusBetaInvites'>;
  socialAuditId: Id<'campusSocialAuditLogs'>;
  moderatedSocialProfileId: Id<'campusSocialProfiles'>;
  moderatedSocialSignalId: Id<'campusSocialSignals'>;
  reviewedSocialReportId: Id<'campusSocialReports'>;
  tokenIdentifier: string;
  email: string;
  clerkUserId: string;
};

type FixtureState = {
  complete: boolean;
  failed: boolean;
  phase: string | null;
  publicIssueRetained: boolean;
  publicVoteRetained: boolean;
  privateProfileRemoved: boolean;
  privateChatRemoved: boolean;
  inviteRemoved: boolean;
  adminInviteAnonymized: boolean;
  moderatedIssueAnonymized: boolean;
  socialPrivateDataRemoved: boolean;
  socialAuditAnonymized: boolean;
  socialModerationAnonymized: boolean;
};

const seedFixtureRef = makeFunctionReference<'mutation', { marker: string }, Fixture>(
  'testingAccountDeletion:seedFixture',
);
const confirmDeletionRef = makeFunctionReference<
  'mutation',
  { clerkUserId: string },
  { accepted: boolean }
>('campusAccountDeletion:confirmClerkUserDeleted');
const readFixtureStateRef = makeFunctionReference<'query', Fixture, FixtureState>(
  'testingAccountDeletion:readFixtureState',
);
const cleanupPublicSnapshotsRef = makeFunctionReference<'mutation', Fixture, null>(
  'testingAccountDeletion:cleanupPublicSnapshots',
);
const markFixtureFailedRef = makeFunctionReference<
  'mutation',
  { jobId: Id<'campusAccountDeletionJobs'> },
  null
>('testingAccountDeletion:markFixtureFailed');

export const testAccountDeletionPipeline = internalAction({
  args: {},
  handler: async (ctx): Promise<FixtureState> => await runDeletionFixture(ctx, false),
});

export const testFailedAccountDeletionRetryPipeline = internalAction({
  args: {},
  handler: async (ctx): Promise<FixtureState> => await runDeletionFixture(ctx, true),
});

async function runDeletionFixture(ctx: ActionCtx, startFailed: boolean) {
  const marker = `${Date.now()}${Math.floor(Math.random() * 1_000_000)}`;
  const fixture = await ctx.runMutation(seedFixtureRef, { marker });
  if (startFailed) await ctx.runMutation(markFixtureFailedRef, { jobId: fixture.jobId });
  await ctx.runMutation(confirmDeletionRef, { clerkUserId: fixture.clerkUserId });

  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    const state: FixtureState = await ctx.runQuery(readFixtureStateRef, fixture);
    if (state.complete) {
      await ctx.runMutation(cleanupPublicSnapshotsRef, fixture);
      return state;
    }
    if (state.failed) {
      throw new ConvexError(`Account deletion fixture failed in phase ${state.phase}.`);
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new ConvexError('Account deletion fixture timed out.');
}

export const seedFixture = internalMutation({
  args: { marker: v.string() },
  returns: resultShape,
  handler: async (ctx, args) => {
    const tokenIdentifier = `qa:account-delete:${args.marker}`;
    const clerkUserId = `user_QA${args.marker}`;
    const email = `account-delete+${args.marker}@mails.tsinghua.edu.cn`;
    const now = Date.now();

    await ctx.db.insert('campusBetaInvites', {
      email,
      universityId: THU_UNIVERSITY_ID,
      status: 'used',
      tokenIdentifier,
      invitedBy: 'internal-qa',
      usedAt: now,
      createdAt: now,
      updatedAt: now,
    });
    const adminInviteId = await ctx.db.insert('campusBetaInvites', {
      email: `account-delete-admin-target+${args.marker}@mails.tsinghua.edu.cn`,
      universityId: THU_UNIVERSITY_ID,
      status: 'revoked',
      invitedBy: tokenIdentifier,
      revokedBy: tokenIdentifier,
      revokedAt: now,
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.insert('studentProfiles', {
      tokenIdentifier,
      universityId: THU_UNIVERSITY_ID,
      nickname: 'Deletion QA Student',
      avatar: 'f1',
      entryYear: 2026,
      studentStage: 'undergraduate',
      schoolOrDepartment: 'Deletion QA',
      residentialCollege: '',
      disciplineFaction: 'engineering_information',
      verifiedEmail: email,
      verifiedEmailDomain: 'mails.tsinghua.edu.cn',
      homeUniversityId: THU_UNIVERSITY_ID,
      campusId: THU_UNIVERSITY_ID,
      affiliationType: 'student',
      stage: 'undergraduate',
      academicField: 'engineering',
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.insert('campusRequests', {
      tokenIdentifier,
      verifiedEmail: email,
      verifiedEmailDomain: 'mails.tsinghua.edu.cn',
      homeUniversityId: THU_UNIVERSITY_ID,
      status: 'completed',
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.insert('campusUserDailyQuotas', {
      universityId: THU_UNIVERSITY_ID,
      tokenIdentifier,
      dateKey: '2026-08-10',
      issuePublishAttempts: 1,
      issueDraftAttempts: 1,
      chatMessageAttempts: 30,
      createdAt: now,
      updatedAt: now,
    });

    const allianceId = 'thu_pku_alliance';
    await ctx.db.insert('campusSocialProfiles', {
      tokenIdentifier,
      universityId: THU_UNIVERSITY_ID,
      allianceId,
      createdAt: now,
      updatedAt: now,
    });
    const moderatedSocialProfileId = await ctx.db.insert('campusSocialProfiles', {
      tokenIdentifier: `qa:moderated-profile:${args.marker}`,
      universityId: THU_UNIVERSITY_ID,
      allianceId,
      socialBannedAt: now,
      socialBannedBy: tokenIdentifier,
      socialBanReason: 'Deletion QA moderation fixture.',
      createdAt: now,
      updatedAt: now,
    });
    const socialSignalId = await ctx.db.insert('campusSocialSignals', {
      allianceId,
      universityId: THU_UNIVERSITY_ID,
      ownerTokenIdentifier: tokenIdentifier,
      intent: 'buddy',
      promptKey: 'qa',
      promptAnswer: 'Deletion QA social card',
      displayGender: false,
      displayHometown: false,
      schemaVersion: 2,
      category: 'buddy',
      title: 'Deletion QA social card',
      body: 'Private social fixture.',
      tags: ['study'],
      status: 'active',
      visibility: 'visible',
      expiresAt: now + 86_400_000,
      createdAt: now,
      updatedAt: now,
    });
    const moderatedSocialSignalId = await ctx.db.insert('campusSocialSignals', {
      allianceId,
      universityId: THU_UNIVERSITY_ID,
      ownerTokenIdentifier: `qa:moderated-signal:${args.marker}`,
      intent: 'buddy',
      promptKey: 'qa',
      promptAnswer: 'Retained moderated signal.',
      displayGender: false,
      displayHometown: false,
      schemaVersion: 2,
      category: 'buddy',
      title: 'Retained moderated signal',
      body: 'The owner is not being deleted.',
      tags: ['study'],
      status: 'paused',
      visibility: 'hidden',
      moderationReason: 'Deletion QA fixture.',
      hiddenAt: now,
      hiddenBy: tokenIdentifier,
      expiresAt: now + 86_400_000,
      createdAt: now,
      updatedAt: now,
    });
    const socialThreadId = await ctx.db.insert('campusSocialThreads', {
      allianceId,
      requesterUniversityId: THU_UNIVERSITY_ID,
      ownerUniversityId: THU_UNIVERSITY_ID,
      signalId: socialSignalId,
      requesterTokenIdentifier: tokenIdentifier,
      ownerTokenIdentifier: `qa:social-partner:${args.marker}`,
      status: 'active',
      lastMessageAt: now,
      expiresAt: now + 86_400_000,
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.insert('campusSocialMessages', {
      allianceId,
      threadId: socialThreadId,
      senderTokenIdentifier: tokenIdentifier,
      body: 'Private social message fixture.',
      visibility: 'visible',
      createdAt: now,
    });
    await ctx.db.insert('campusSocialReports', {
      allianceId,
      reporterUniversityId: THU_UNIVERSITY_ID,
      reporterTokenIdentifier: tokenIdentifier,
      targetUniversityId: THU_UNIVERSITY_ID,
      targetOwnerTokenIdentifier: tokenIdentifier,
      targetTable: 'campusSocialSignals',
      targetId: socialSignalId,
      reason: 'other',
      status: 'pending',
      createdAt: now,
      updatedAt: now,
    });
    const reviewedSocialReportId = await ctx.db.insert('campusSocialReports', {
      allianceId,
      reporterUniversityId: THU_UNIVERSITY_ID,
      reporterTokenIdentifier: `qa:reporter:${args.marker}`,
      targetUniversityId: THU_UNIVERSITY_ID,
      targetOwnerTokenIdentifier: `qa:moderated-signal:${args.marker}`,
      targetTable: 'campusSocialSignals',
      targetId: moderatedSocialSignalId,
      reason: 'other',
      status: 'dismissed',
      reviewedBy: tokenIdentifier,
      reviewedAt: now,
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.insert('campusSocialDailyLimits', {
      allianceId,
      tokenIdentifier,
      dateKey: '2026-08-24',
      signalUpdateAttempts: 1,
      responseAttempts: 1,
      reportAttempts: 1,
      createdAt: now,
      updatedAt: now,
    });
    const socialAuditId = await ctx.db.insert('campusSocialAuditLogs', {
      allianceId,
      universityId: THU_UNIVERSITY_ID,
      actorTokenIdentifier: tokenIdentifier,
      action: 'qa_account_deletion',
      targetTable: 'campusSocialSignals',
      targetId: socialSignalId,
      targetOwnerTokenIdentifier: tokenIdentifier,
      createdAt: now,
    });

    const worldStatus = await ctx.db
      .query('worldStatus')
      .withIndex('byUniversityId', (q) => q.eq('universityId', THU_UNIVERSITY_ID))
      .unique();
    if (!worldStatus) throw new ConvexError('THU world is required for deletion QA.');
    const sessionId = await ctx.db.insert('campusNpcChatSessions', {
      worldId: worldStatus.worldId,
      universityId: THU_UNIVERSITY_ID,
      studentToken: tokenIdentifier,
      npcRole: 'President',
      preferredLanguage: 'en',
      status: 'ended',
      createdAt: now,
      updatedAt: now,
      endedAt: now,
    });
    for (let index = 0; index < 30; index += 1) {
      await ctx.db.insert('campusNpcChatMessages', {
        sessionId,
        worldId: worldStatus.worldId,
        universityId: THU_UNIVERSITY_ID,
        author: index % 2 === 0 ? 'student' : 'npc',
        authorName: index % 2 === 0 ? 'Deletion QA Student' : 'President',
        text: `private fixture ${index}`,
        createdAt: now + index,
      });
    }
    await ctx.db.insert('campusNpcChatTurns', {
      sessionId,
      worldId: worldStatus.worldId,
      universityId: THU_UNIVERSITY_ID,
      studentToken: tokenIdentifier,
      requestId: `delete-${args.marker}`,
      studentText: 'private fixture',
      status: 'completed',
      reply: 'fixture reply',
      createdAt: now,
      updatedAt: now,
      completedAt: now,
    });

    const issueId = await ctx.db.insert('campusIssues', {
      universityId: THU_UNIVERSITY_ID,
      title: 'Deletion QA public issue',
      description: 'Public snapshot retained for deletion QA.',
      category: 'campus_life',
      authorTokenIdentifier: tokenIdentifier,
      authorPlayerId: 'p:deletion-qa',
      authorNickname: 'Deletion QA Student',
      authorSchoolOrDepartment: 'Deletion QA',
      authorResidentialCollege: '',
      authorDisciplineFaction: 'engineering_information',
      sourceConversationId: 'c:deletion-qa',
      sourceSessionId: sessionId,
      supportCount: 1,
      opposeCount: 0,
      status: 'active',
      visibility: 'visible',
      createdAt: now,
      updatedAt: now,
    });
    const moderatedIssueId = await ctx.db.insert('campusIssues', {
      universityId: THU_UNIVERSITY_ID,
      title: 'Deletion QA moderated issue',
      description: 'Administrator identity must be anonymized.',
      category: 'campus_life',
      authorTokenIdentifier: `qa:other-author:${args.marker}`,
      authorNickname: 'Other QA Student',
      authorSchoolOrDepartment: 'Deletion QA',
      authorResidentialCollege: '',
      authorDisciplineFaction: 'engineering_information',
      supportCount: 0,
      opposeCount: 0,
      status: 'active',
      visibility: 'visible',
      hiddenAt: now,
      hiddenBy: tokenIdentifier,
      restoredAt: now,
      restoredBy: tokenIdentifier,
      createdAt: now,
      updatedAt: now,
    });
    const voteId = await ctx.db.insert('campusIssueVotes', {
      universityId: THU_UNIVERSITY_ID,
      issueId,
      tokenIdentifier,
      voteType: 'support',
      createdAt: now,
    });
    const jobId = await ctx.db.insert('campusAccountDeletionJobs', {
      clerkUserId,
      tokenIdentifier,
      email,
      nicknameSnapshot: 'Deletion QA Student',
      status: 'prepared',
      phase: 'coreIdentity',
      playerIds: [],
      retryCount: 0,
      requestedAt: now,
      updatedAt: now,
    });
    return {
      jobId,
      issueId,
      moderatedIssueId,
      voteId,
      adminInviteId,
      socialAuditId,
      moderatedSocialProfileId,
      moderatedSocialSignalId,
      reviewedSocialReportId,
      tokenIdentifier,
      email,
      clerkUserId,
    };
  },
});

export const readFixtureState = internalQuery({
  args: resultArgs,
  handler: async (ctx, args) => {
    const [
      job,
      issue,
      moderatedIssue,
      vote,
      profile,
      invite,
      adminInvite,
      session,
      socialProfile,
      socialSignal,
      socialThread,
      socialMessage,
      socialReport,
      socialLimit,
      socialAudit,
      moderatedSocialProfile,
      moderatedSocialSignal,
      reviewedSocialReport,
    ] = await Promise.all([
      ctx.db.get(args.jobId),
      ctx.db.get(args.issueId),
      ctx.db.get(args.moderatedIssueId),
      ctx.db.get(args.voteId),
      ctx.db
        .query('studentProfiles')
        .withIndex('byTokenIdentifier', (q) => q.eq('tokenIdentifier', args.tokenIdentifier))
        .first(),
      ctx.db
        .query('campusBetaInvites')
        .withIndex('byEmail', (q) => q.eq('email', args.email))
        .unique(),
      ctx.db.get(args.adminInviteId),
      ctx.db
        .query('campusNpcChatSessions')
        .withIndex('byStudentToken', (q) => q.eq('studentToken', args.tokenIdentifier))
        .first(),
      ctx.db
        .query('campusSocialProfiles')
        .withIndex('byTokenIdentifier', (q) => q.eq('tokenIdentifier', args.tokenIdentifier))
        .first(),
      ctx.db
        .query('campusSocialSignals')
        .withIndex('byOwner', (q) => q.eq('ownerTokenIdentifier', args.tokenIdentifier))
        .first(),
      ctx.db
        .query('campusSocialThreads')
        .withIndex('byRequester', (q) => q.eq('requesterTokenIdentifier', args.tokenIdentifier))
        .first(),
      ctx.db
        .query('campusSocialMessages')
        .withIndex('bySenderCreatedAt', (q) => q.eq('senderTokenIdentifier', args.tokenIdentifier))
        .first(),
      ctx.db
        .query('campusSocialReports')
        .withIndex('byReporter', (q) => q.eq('reporterTokenIdentifier', args.tokenIdentifier))
        .first(),
      ctx.db
        .query('campusSocialDailyLimits')
        .withIndex('byTokenIdentifier', (q) => q.eq('tokenIdentifier', args.tokenIdentifier))
        .first(),
      ctx.db.get(args.socialAuditId),
      ctx.db.get(args.moderatedSocialProfileId),
      ctx.db.get(args.moderatedSocialSignalId),
      ctx.db.get(args.reviewedSocialReportId),
    ]);
    const socialPrivateDataRemoved =
      !socialProfile &&
      !socialSignal &&
      !socialThread &&
      !socialMessage &&
      !socialReport &&
      !socialLimit;
    const socialAuditAnonymized =
      socialAudit?.actorTokenIdentifier === 'deleted-account' &&
      socialAudit.targetOwnerTokenIdentifier === 'deleted-account';
    const socialModerationAnonymized =
      moderatedSocialProfile?.socialBannedBy === 'deleted-account' &&
      moderatedSocialSignal?.hiddenBy === 'deleted-account' &&
      reviewedSocialReport?.reviewedBy === 'deleted-account';
    const complete =
      !job &&
      !profile &&
      !invite &&
      !session &&
      issue?.authorTokenIdentifier === undefined &&
      issue?.sourceSessionId === undefined &&
      issue?.authorNickname === 'Former student' &&
      issue?.authorSchoolOrDepartment === '' &&
      issue?.authorResidentialCollege === '' &&
      issue?.authorDisciplineFaction === '' &&
      vote?.tokenIdentifier === undefined &&
      vote?.voterNicknameSnapshot === undefined &&
      adminInvite?.invitedBy === 'deleted-account' &&
      adminInvite?.revokedBy === 'deleted-account' &&
      moderatedIssue?.hiddenBy === 'deleted-account' &&
      moderatedIssue?.restoredBy === 'deleted-account' &&
      socialPrivateDataRemoved &&
      socialAuditAnonymized &&
      socialModerationAnonymized;
    return {
      complete,
      failed: job?.status === 'failed',
      phase: job?.phase ?? null,
      publicIssueRetained: Boolean(issue),
      publicVoteRetained: Boolean(vote),
      privateProfileRemoved: !profile,
      privateChatRemoved: !session,
      inviteRemoved: !invite,
      adminInviteAnonymized:
        adminInvite?.invitedBy === 'deleted-account' &&
        adminInvite?.revokedBy === 'deleted-account',
      moderatedIssueAnonymized:
        moderatedIssue?.hiddenBy === 'deleted-account' &&
        moderatedIssue?.restoredBy === 'deleted-account',
      socialPrivateDataRemoved,
      socialAuditAnonymized,
      socialModerationAnonymized,
    };
  },
});

export const markFixtureFailed = internalMutation({
  args: { jobId: v.id('campusAccountDeletionJobs') },
  handler: async (ctx, args) => {
    const job = await ctx.db.get(args.jobId);
    if (!job) throw new ConvexError('Deletion QA job was not found.');
    await ctx.db.patch(job._id, {
      status: 'failed',
      clerkDeletedAt: Date.now(),
      failureCode: 'InjectedQaFailure',
      updatedAt: Date.now(),
    });
    return null;
  },
});

export const cleanupPublicSnapshots = internalMutation({
  args: resultArgs,
  handler: async (ctx, args) => {
    if (await ctx.db.get(args.voteId)) await ctx.db.delete(args.voteId);
    if (await ctx.db.get(args.issueId)) await ctx.db.delete(args.issueId);
    if (await ctx.db.get(args.moderatedIssueId)) await ctx.db.delete(args.moderatedIssueId);
    if (await ctx.db.get(args.adminInviteId)) await ctx.db.delete(args.adminInviteId);
    if (await ctx.db.get(args.socialAuditId)) await ctx.db.delete(args.socialAuditId);
    if (await ctx.db.get(args.moderatedSocialProfileId)) {
      await ctx.db.delete(args.moderatedSocialProfileId);
    }
    if (await ctx.db.get(args.moderatedSocialSignalId)) {
      await ctx.db.delete(args.moderatedSocialSignalId);
    }
    if (await ctx.db.get(args.reviewedSocialReportId)) {
      await ctx.db.delete(args.reviewedSocialReportId);
    }
    return null;
  },
});
