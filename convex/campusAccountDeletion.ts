import { deleteFeedbackBatch } from './gameFeedback';
import { deleteTownDailyAccountBatch } from './campus/townDailyPrivacy';
import { anonymizeForumBatch } from './campus/forumDeletion';
import { makeFunctionReference } from 'convex/server';
import { ConvexError, v } from 'convex/values';
import type { Doc, Id, TableNames } from './_generated/dataModel';
import { internalMutation, mutation, type MutationCtx } from './_generated/server';
import { Game } from './aiTown/game';
import {
  ACCOUNT_DELETION_BATCH_SIZE,
  ACCOUNT_DELETION_MAX_AUTO_RETRIES,
  accountDeletionRetryDelayMs,
  nextAccountDeletionPhase,
  normalizeClerkUserId,
  safeDeletionFailureCode,
  type AccountDeletionPhase,
} from './campus/accountDeletion';
import { classifyRegistryEmail } from './schoolRegistry/access';
import { validateTtownProductionEnv } from './campus/env';
import { campusIdentityArgValidators, requireAdminActor } from './campus/identity';
import { deletePetAdventureBatch } from './petAdventure/deletion';
import { scrubBetaAccessBatch } from './campus/betaAccessDeletion';

const runAccountDeletionBatchRef = makeFunctionReference<
  'mutation',
  { jobId: Id<'campusAccountDeletionJobs'> },
  null
>('campusAccountDeletion:runAccountDeletionBatch');

const backfillDeletedGovernanceSnapshotsRef = makeFunctionReference<
  'mutation',
  { phase: 'issues' | 'votes'; cursor: string | null; scheduleNext?: boolean },
  null
>('campusAccountDeletion:backfillDeletedGovernanceSnapshots');

export const prepareAccountDeletion = mutation({
  args: {},
  handler: async (ctx) => {
    validateTtownProductionEnv();
    const identity = await ctx.auth.getUserIdentity();
    if (
      !identity?.tokenIdentifier ||
      !identity.subject ||
      !identity.emailVerified ||
      !identity.email
    ) {
      throw new ConvexError('Sign in with a verified school email before deleting your account.');
    }

    const tokenIdentifier = identity.tokenIdentifier;
    const clerkUserId = normalizeClerkUserId(identity.subject);
    const email = identity.email.trim().toLowerCase();
    const classification = await classifyRegistryEmail(ctx.db, email);
    const profiles = await ctx.db
      .query('studentProfiles')
      .withIndex('byTokenIdentifier', (q) => q.eq('tokenIdentifier', tokenIdentifier))
      .collect();
    const existing = await ctx.db
      .query('campusAccountDeletionJobs')
      .withIndex('byClerkUserId', (q) => q.eq('clerkUserId', clerkUserId))
      .unique();
    if (existing) {
      if (existing.status === 'processing') {
        throw new ConvexError('Account deletion is already being processed.');
      }
      await ctx.db.delete(existing._id);
    }

    const now = Date.now();
    return await ctx.db.insert('campusAccountDeletionJobs', {
      clerkUserId,
      tokenIdentifier,
      email,
      universityId:
        profiles[0]?.universityId ??
        (classification.status === 'supported'
          ? (classification.campusId ?? undefined)
          : undefined),
      nicknameSnapshot: profiles[0]?.nickname ?? 'Former student',
      status: 'prepared',
      phase: 'coreIdentity',
      playerIds: [],
      playerRefs: [],
      retryCount: 0,
      requestedAt: now,
      updatedAt: now,
    });
  },
});

export const cancelPreparedAccountDeletion = mutation({
  args: { jobId: v.id('campusAccountDeletionJobs') },
  handler: async (ctx, args) => {
    validateTtownProductionEnv();
    const identity = await ctx.auth.getUserIdentity();
    const job = await ctx.db.get(args.jobId);
    if (!identity?.tokenIdentifier || !job || job.tokenIdentifier !== identity.tokenIdentifier) {
      return { canceled: false };
    }
    if (job.status !== 'prepared') {
      throw new ConvexError('Account deletion can no longer be canceled.');
    }
    const now = Date.now();
    await ctx.db.patch(job._id, {
      status: 'canceled',
      canceledAt: now,
      updatedAt: now,
    });
    return { canceled: true };
  },
});

export const confirmClerkUserDeleted = internalMutation({
  args: { clerkUserId: v.string() },
  handler: async (ctx, args) => {
    const clerkUserId = normalizeClerkUserId(args.clerkUserId);
    const job = await ctx.db
      .query('campusAccountDeletionJobs')
      .withIndex('byClerkUserId', (q) => q.eq('clerkUserId', clerkUserId))
      .unique();
    if (!job) return { accepted: false };

    const now = Date.now();
    await ctx.db.patch(job._id, {
      status: 'processing',
      phase: 'coreIdentity',
      failureCode: undefined,
      clerkDeletedAt: job.clerkDeletedAt ?? now,
      retryCount: job.status === 'failed' ? 0 : job.retryCount,
      updatedAt: now,
    });
    await ctx.scheduler.runAfter(0, runAccountDeletionBatchRef, { jobId: job._id });
    return { accepted: true };
  },
});

export const retryFailedAccountDeletion = mutation({
  args: {
    jobId: v.id('campusAccountDeletionJobs'),
    ...campusIdentityArgValidators,
  },
  handler: async (ctx, args) => {
    const admin = await requireAdminActor(ctx, args);
    const job = await ctx.db.get(args.jobId);
    if (!job || job.status !== 'failed' || !job.clerkDeletedAt) {
      throw new ConvexError('No failed confirmed account deletion was found.');
    }
    const now = Date.now();
    await ctx.db.patch(job._id, {
      status: 'processing',
      phase: 'coreIdentity',
      failureCode: undefined,
      retryCount: 0,
      updatedAt: now,
    });
    await ctx.db.insert('campusAdminAuditLogs', {
      universityId: admin.universityId,
      adminTokenIdentifier: admin.tokenIdentifier,
      adminEmail: admin.verifiedEmail,
      action: 'retry_failed_account_deletion',
      targetTable: 'campusAccountDeletionJobs',
      targetId: String(job._id),
      createdAt: now,
    });
    await ctx.scheduler.runAfter(0, runAccountDeletionBatchRef, { jobId: job._id });
    return { restarted: true };
  },
});

export const runAccountDeletionBatch = internalMutation({
  args: { jobId: v.id('campusAccountDeletionJobs') },
  handler: async (ctx, args) => {
    let job = await ctx.db.get(args.jobId);
    if (!job || job.status !== 'processing' || !job.clerkDeletedAt) return null;

    try {
      if (await scrubBetaAccessBatch(ctx, job)) {
        await ctx.scheduler.runAfter(0, runAccountDeletionBatchRef, { jobId: job._id });
        return null;
      }
      job = (await ctx.db.get(job._id))!;
      const repeatPhase = await runDeletionPhase(ctx, job);
      const nextPhase = repeatPhase ? job.phase : nextAccountDeletionPhase(job.phase);
      if (!nextPhase) {
        await ctx.db.delete(job._id);
        return null;
      }
      await ctx.db.patch(job._id, {
        phase: nextPhase,
        ...(repeatPhase ? {} : { currentSessionId: undefined, currentSocialThreadId: undefined }),
        updatedAt: Date.now(),
      });
      await ctx.scheduler.runAfter(0, runAccountDeletionBatchRef, { jobId: job._id });
    } catch (error) {
      job = (await ctx.db.get(args.jobId))!;
      const retryCount = job.retryCount + 1;
      const failureCode = safeDeletionFailureCode(error);
      const now = Date.now();
      if (retryCount <= ACCOUNT_DELETION_MAX_AUTO_RETRIES) {
        await ctx.db.patch(job._id, { retryCount, failureCode, updatedAt: now });
        await ctx.scheduler.runAfter(
          accountDeletionRetryDelayMs(retryCount),
          runAccountDeletionBatchRef,
          {
            jobId: job._id,
          },
        );
        console.error('account_deletion_retry_scheduled');
      } else {
        const reconciliationUniversityId =
          job.universityId ?? (await classifyRegistryEmail(ctx.db, job.email)).campusId;
        await ctx.db.patch(job._id, {
          status: 'failed',
          retryCount,
          failureCode,
          // A failed audit pass still needs its private email snapshot on retry.
          // Clear it only after all beta invitation/audit copies were scrubbed.
          ...(job.betaAccessAuditCursor === 'complete' ? { email: '' } : {}),
          nicknameSnapshot: 'Former student',
          ...(reconciliationUniversityId ? { universityId: reconciliationUniversityId } : {}),
          updatedAt: now,
        });
        console.error('account_deletion_retry_exhausted');
      }
    }
    return null;
  },
});

export const backfillDeletedGovernanceSnapshots = internalMutation({
  args: {
    phase: v.union(v.literal('issues'), v.literal('votes')),
    cursor: v.union(v.string(), v.null()),
    scheduleNext: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    if (args.phase === 'issues') {
      const page = await ctx.db
        .query('campusIssues')
        .withIndex('byAuthorTokenIdentifier', (q) => q.eq('authorTokenIdentifier', undefined))
        .paginate({ cursor: args.cursor, numItems: ACCOUNT_DELETION_BATCH_SIZE });
      for (const issue of page.page) {
        if (
          issue.authorNickname !== 'Former student' ||
          issue.authorSchoolOrDepartment !== '' ||
          issue.authorResidentialCollege !== '' ||
          issue.authorDisciplineFaction !== ''
        ) {
          await ctx.db.patch(issue._id, {
            authorNickname: 'Former student',
            authorSchoolOrDepartment: '',
            authorResidentialCollege: '',
            authorDisciplineFaction: '',
          });
        }
      }
      if (args.scheduleNext !== false) {
        await ctx.scheduler.runAfter(0, backfillDeletedGovernanceSnapshotsRef, {
          phase: page.isDone ? 'votes' : 'issues',
          cursor: page.isDone ? null : page.continueCursor,
          scheduleNext: true,
        });
      }
      return null;
    }

    const page = await ctx.db
      .query('campusIssueVotes')
      .withIndex('byTokenIdentifier', (q) => q.eq('tokenIdentifier', undefined))
      .paginate({ cursor: args.cursor, numItems: ACCOUNT_DELETION_BATCH_SIZE });
    for (const vote of page.page) {
      if (vote.voterNicknameSnapshot !== undefined) {
        await ctx.db.patch(vote._id, { voterNicknameSnapshot: undefined });
      }
    }
    if (!page.isDone && args.scheduleNext !== false) {
      await ctx.scheduler.runAfter(0, backfillDeletedGovernanceSnapshotsRef, {
        phase: 'votes',
        cursor: page.continueCursor,
        scheduleNext: true,
      });
    } else if (page.isDone) {
      console.log('deleted_governance_snapshot_backfill_complete');
    }
    return null;
  },
});

async function runDeletionPhase(
  ctx: MutationCtx,
  job: Doc<'campusAccountDeletionJobs'>,
): Promise<boolean> {
  switch (job.phase as AccountDeletionPhase) {
    case 'coreIdentity':
      {
        const admission = await ctx.db
          .query('accountAdmissions')
          .withIndex('byAccount', (q) => q.eq('tokenIdentifier', job.tokenIdentifier))
          .unique();
        if (admission) await ctx.db.delete(admission._id);
      }
      if (await deleteFeedbackBatch(ctx, job.tokenIdentifier)) return true;
      if (await deleteTownDailyAccountBatch(ctx, job.tokenIdentifier)) return true;
      return await deleteCoreIdentityBatch(ctx, job);
    case 'worlds':
      return await removeOneActiveWorldPresence(ctx, job);
    case 'archivedPlayers':
      return await removeOnePlayerArtifactBatch(ctx, job);
    case 'inputs':
      return await deleteIndexedBatch(ctx, 'inputs', 'byOwner', job.tokenIdentifier);
    case 'privateChats':
      return await deleteOnePrivateChatBatch(ctx, job);
    case 'social':
      return await deleteOneSocialBatch(ctx, job);
    case 'requests':
      return await deleteIndexedBatch(
        ctx,
        'campusRequests',
        'byTokenIdentifier',
        job.tokenIdentifier,
      );
    case 'quotas':
      return await deleteIndexedBatch(
        ctx,
        'campusUserDailyQuotas',
        'byTokenIdentifier',
        job.tokenIdentifier,
      );
    case 'votes':
      return await anonymizeVotes(ctx, job);
    case 'issues':
      if (await anonymizeForumBatch(ctx, job.tokenIdentifier)) return true;
      return await anonymizeIssues(ctx, job);
    case 'adminRecords':
      return await anonymizeAdminRecords(ctx, job);
    case 'profiles':
      return await deleteIndexedBatch(
        ctx,
        'studentProfiles',
        'byTokenIdentifier',
        job.tokenIdentifier,
      );
    case 'invite':
      return await deleteInviteAndApplications(ctx, job);
  }
}

async function deleteCoreIdentityBatch(ctx: MutationCtx, job: Doc<'campusAccountDeletionJobs'>) {
  const upload = await ctx.db.query('profilePortraitUploads').withIndex('byOwner', q => q.eq('tokenIdentifier', job.tokenIdentifier)).first();
  if (upload) { await ctx.storage.delete(upload.storageId); await ctx.db.delete(upload._id); return true; }
  const registration = await ctx.db.query('townRegistrations').withIndex('byAccount', q => q.eq('tokenIdentifier', job.tokenIdentifier)).unique();
  if (registration) { await ctx.db.delete(registration._id); return true; }
  const attempt = await ctx.db.query('betaCodeAttempts').withIndex('byAccount', q => q.eq('tokenIdentifier', job.tokenIdentifier)).unique();
  if (attempt) { await ctx.db.delete(attempt._id); return true; }
  const presence = await ctx.db
    .query('campusWorldPresence')
    .withIndex('byTokenIdentifier', (q) => q.eq('tokenIdentifier', job.tokenIdentifier))
    .first();
  if (presence) {
    await ctx.db.delete(presence._id);
    return true;
  }
  const orientation = await ctx.db
    .query('campusOnboarding')
    .withIndex('byTokenIdentifier', (q) => q.eq('tokenIdentifier', job.tokenIdentifier))
    .first();
  if (orientation) {
    await ctx.db.delete(orientation._id);
    return true;
  }
  if (await deleteIndexedBatch(ctx, 'studentProfiles', 'byTokenIdentifier', job.tokenIdentifier)) {
    return true;
  }

  const application = await ctx.db
    .query('campusBetaApplications')
    .withIndex('byApplicantTokenIdentifier', (q) =>
      q.eq('applicantTokenIdentifier', job.tokenIdentifier),
    )
    .first();
  if (application) {
    return await deleteIdentityBoundApplication(ctx, application);
  }

  if (await deleteIndexedBatch(ctx, 'campusRequests', 'byTokenIdentifier', job.tokenIdentifier)) {
    return true;
  }

  const tokenInvite = await ctx.db
    .query('campusBetaInvites')
    .withIndex('byTokenIdentifier', (q) => q.eq('tokenIdentifier', job.tokenIdentifier))
    .first();
  if (tokenInvite) {
    await ctx.db.delete(tokenInvite._id);
    return true;
  }

  return false;
}

async function removeOneActiveWorldPresence(
  ctx: MutationCtx,
  job: Doc<'campusAccountDeletionJobs'>,
) {
  const worlds = await ctx.db.query('worlds').paginate({
    cursor: job.worldScanCursor ?? null,
    numItems: ACCOUNT_DELETION_BATCH_SIZE,
  });
  const world = worlds.page.find((candidate) =>
    candidate.players.some((player) => player.human === job.tokenIdentifier),
  );
  if (!world) {
    await ctx.db.patch(job._id, {
      worldScanCursor: worlds.isDone ? undefined : worlds.continueCursor,
      updatedAt: Date.now(),
    });
    return !worlds.isDone;
  }

  const worldStatus = await ctx.db
    .query('worldStatus')
    .withIndex('worldId', (q) => q.eq('worldId', world._id))
    .unique();
  if (!worldStatus) throw new Error('WorldStatusMissing');
  const engine = await ctx.db.get(worldStatus.engineId);
  if (!engine) throw new Error('WorldEngineMissing');
  const { gameState } = await Game.load(ctx.db, world._id, engine.generationNumber);
  const game = new Game(engine, world._id, gameState);
  const playerIds = [...game.world.players.values()]
    .filter((player) => player.human === job.tokenIdentifier)
    .map((player) => player.id);
  const now = Date.now();
  for (const playerId of playerIds) game.world.players.get(playerId)?.leave(game, now);
  await Game.saveDiff(ctx, world._id, game.takeDiff());

  const accumulatedPlayerIds = new Set([...job.playerIds, ...playerIds]);
  const playerRefs = job.playerRefs ?? [];
  const accumulatedPlayerRefs = new Map(
    playerRefs.map((reference) => [`${reference.worldId}:${reference.playerId}`, reference]),
  );
  for (const playerId of playerIds) {
    accumulatedPlayerRefs.set(`${world._id}:${playerId}`, {
      worldId: world._id,
      playerId,
    });
    const description = await ctx.db
      .query('playerDescriptions')
      .withIndex('worldId', (q) => q.eq('worldId', world._id).eq('playerId', playerId))
      .unique();
    if (description) await ctx.db.delete(description._id);
    const archived = await ctx.db
      .query('archivedPlayers')
      .withIndex('worldId', (q) => q.eq('worldId', world._id).eq('id', playerId))
      .unique();
    if (archived) await ctx.db.delete(archived._id);
  }
  await ctx.db.patch(job._id, {
    playerIds: [...accumulatedPlayerIds],
    playerRefs: [...accumulatedPlayerRefs.values()],
    updatedAt: now,
  });
  return true;
}

async function removeOnePlayerArtifactBatch(
  ctx: MutationCtx,
  job: Doc<'campusAccountDeletionJobs'>,
) {
  for (const { worldId, playerId } of job.playerRefs ?? []) {
    const messages = await ctx.db
      .query('messages')
      .withIndex('byWorldAuthor', (q) => q.eq('worldId', worldId).eq('author', playerId as never))
      .take(ACCOUNT_DELETION_BATCH_SIZE);
    if (messages.length > 0) {
      for (const message of messages) await ctx.db.delete(message._id);
      return true;
    }
  }

  const archivedPlayers = await ctx.db
    .query('archivedPlayers')
    .withIndex('byHuman', (q) => q.eq('human', job.tokenIdentifier))
    .take(1);
  const archived = archivedPlayers[0];
  if (!archived) return false;
  const description = await ctx.db
    .query('playerDescriptions')
    .withIndex('worldId', (q) => q.eq('worldId', archived.worldId).eq('playerId', archived.id))
    .unique();
  if (description) await ctx.db.delete(description._id);
  await ctx.db.delete(archived._id);
  const hasPlayerId = job.playerIds.includes(archived.id);
  const hasPlayerRef = (job.playerRefs ?? []).some(
    (reference) => reference.worldId === archived.worldId && reference.playerId === archived.id,
  );
  if (!hasPlayerId || !hasPlayerRef) {
    await ctx.db.patch(job._id, {
      playerIds: hasPlayerId ? job.playerIds : [...job.playerIds, archived.id],
      playerRefs: hasPlayerRef
        ? job.playerRefs
        : [...(job.playerRefs ?? []), { worldId: archived.worldId, playerId: archived.id }],
      updatedAt: Date.now(),
    });
  }
  return true;
}

async function deleteOnePrivateChatBatch(ctx: MutationCtx, job: Doc<'campusAccountDeletionJobs'>) {
  if (await deletePetAdventureBatch(ctx, job.tokenIdentifier)) return true;

  const drafts = await ctx.db
    .query('campusProposalDrafts')
    .withIndex('byStudent', (q) => q.eq('studentToken', job.tokenIdentifier))
    .take(ACCOUNT_DELETION_BATCH_SIZE);
  if (drafts.length) {
    for (const draft of drafts) await ctx.db.delete(draft._id);
    return true;
  }
  const notices = await ctx.db
    .query('campusIssueReplyNotices')
    .withIndex('byRecipientRead', (q) => q.eq('recipientToken', job.tokenIdentifier))
    .take(ACCOUNT_DELETION_BATCH_SIZE);
  if (notices.length) {
    for (const notice of notices) await ctx.db.delete(notice._id);
    return true;
  }
  const memories = await ctx.db
    .query('campusNpcMemories')
    .withIndex('byStudentToken', (q) => q.eq('studentToken', job.tokenIdentifier))
    .take(ACCOUNT_DELETION_BATCH_SIZE);
  if (memories.length) {
    for (const memory of memories) await ctx.db.delete(memory._id);
    return true;
  }
  const session = job.currentSessionId
    ? await ctx.db.get(job.currentSessionId)
    : await ctx.db
        .query('campusNpcChatSessions')
        .withIndex('byStudentToken', (q) => q.eq('studentToken', job.tokenIdentifier))
        .first();
  if (!session) return false;
  if (!job.currentSessionId) {
    await ctx.db.patch(job._id, { currentSessionId: session._id, updatedAt: Date.now() });
  }

  const messages = await ctx.db
    .query('campusNpcChatMessages')
    .withIndex('session', (q) => q.eq('sessionId', session._id))
    .take(ACCOUNT_DELETION_BATCH_SIZE);
  if (messages.length > 0) {
    for (const message of messages) await ctx.db.delete(message._id);
    return true;
  }
  const turns = await ctx.db
    .query('campusNpcChatTurns')
    .withIndex('sessionStatus', (q) => q.eq('sessionId', session._id))
    .take(ACCOUNT_DELETION_BATCH_SIZE);
  if (turns.length > 0) {
    for (const turn of turns) await ctx.db.delete(turn._id);
    return true;
  }
  await ctx.db.delete(session._id);
  await ctx.db.patch(job._id, { currentSessionId: undefined, updatedAt: Date.now() });
  return true;
}

async function deleteOneSocialBatch(ctx: MutationCtx, job: Doc<'campusAccountDeletionJobs'>) {
  const tokenIdentifier = job.tokenIdentifier;
  const deletedToken = deletedAccountToken(job);

  const skipped = await ctx.db
    .query('campusSocialSkips')
    .withIndex('byActorCreated', (q) => q.eq('actorTokenIdentifier', tokenIdentifier))
    .take(ACCOUNT_DELETION_BATCH_SIZE);
  const targeted = await ctx.db
    .query('campusSocialSkips')
    .withIndex('byTarget', (q) => q.eq('targetTokenIdentifier', tokenIdentifier))
    .take(ACCOUNT_DELETION_BATCH_SIZE);
  const skips = [...new Map([...skipped, ...targeted].map((row) => [row._id, row])).values()];
  if (skips.length) {
    for (const row of skips) await ctx.db.delete(row._id);
    return true;
  }

  // Message bodies belong to their sender. Unreported messages are removed. A
  // reported message is retained only as hidden, anonymized moderation evidence
  // so the report target does not become an unusable dangling reference.
  const sentMessages = await ctx.db
    .query('campusSocialMessages')
    .withIndex('bySenderCreatedAt', (q) => q.eq('senderTokenIdentifier', tokenIdentifier))
    .take(ACCOUNT_DELETION_BATCH_SIZE);
  if (sentMessages.length > 0) {
    for (const message of sentMessages) {
      const directlyReported = await hasSocialReportForTarget(
        ctx,
        'campusSocialMessages',
        message._id,
      );
      const threadReported = await hasSocialReportForTarget(
        ctx,
        'campusSocialThreads',
        message.threadId,
      );
      if (directlyReported || threadReported) {
        await ctx.db.patch(message._id, {
          senderTokenIdentifier: deletedToken,
          visibility: 'hidden',
          moderationReason: message.moderationReason ?? 'account_deleted',
        });
      } else {
        await ctx.db.delete(message._id);
      }
    }
    return true;
  }

  const requestedThread = await ctx.db
    .query('campusSocialThreads')
    .withIndex('byRequester', (q) => q.eq('requesterTokenIdentifier', tokenIdentifier))
    .first();
  const ownedThread = requestedThread
    ? null
    : await ctx.db
        .query('campusSocialThreads')
        .withIndex('byOwner', (q) => q.eq('ownerTokenIdentifier', tokenIdentifier))
        .first();
  const thread = requestedThread ?? ownedThread;
  if (thread) {
    const now = Date.now();
    await ctx.db.patch(thread._id, {
      ...(thread.requesterTokenIdentifier === tokenIdentifier
        ? { requesterTokenIdentifier: deletedToken }
        : { ownerTokenIdentifier: deletedToken }),
      status: 'closed',
      pairKey: undefined,
      requestId: undefined,
      requesterCard: undefined,
      ownerCard: undefined,
      lastSenderTokenIdentifier: undefined,
      resolvedAt: thread.resolvedAt ?? now,
      updatedAt: now,
    });
    return true;
  }

  const receivedResponses = await ctx.db
    .query('campusSocialResponses')
    .withIndex('byRecipient', (q) => q.eq('toTokenIdentifier', tokenIdentifier))
    .take(ACCOUNT_DELETION_BATCH_SIZE);
  if (receivedResponses.length > 0) {
    const now = Date.now();
    for (const response of receivedResponses) {
      await ctx.db.patch(response._id, {
        toTokenIdentifier: deletedToken,
        ...(response.status === 'pending' ? { status: 'withdrawn' as const, resolvedAt: now } : {}),
        updatedAt: now,
      });
    }
    return true;
  }
  const sentResponses = await ctx.db
    .query('campusSocialResponses')
    .withIndex('bySender', (q) => q.eq('fromTokenIdentifier', tokenIdentifier))
    .take(ACCOUNT_DELETION_BATCH_SIZE);
  if (sentResponses.length > 0) {
    const now = Date.now();
    for (const response of sentResponses) {
      const preserveQuestion = await hasSocialReportForTarget(
        ctx,
        'campusSocialResponses',
        response._id,
      );
      await ctx.db.patch(response._id, {
        fromTokenIdentifier: deletedToken,
        question: preserveQuestion ? response.question : undefined,
        ...(response.status === 'pending' ? { status: 'withdrawn' as const, resolvedAt: now } : {}),
        updatedAt: now,
      });
    }
    return true;
  }

  const initiatedTasks = await ctx.db
    .query('campusSocialTasks')
    .withIndex('byInitiator', (q) => q.eq('initiatorTokenIdentifier', tokenIdentifier))
    .take(ACCOUNT_DELETION_BATCH_SIZE);
  if (initiatedTasks.length > 0) {
    const now = Date.now();
    for (const task of initiatedTasks) {
      await ctx.db.patch(task._id, {
        initiatorTokenIdentifier: deletedToken,
        initiatorLandmarkChoice: undefined,
        initiatorMomentChoice: undefined,
        initiatorExpression: undefined,
        ...(task.status === 'active' ? { status: 'cancelled' as const } : {}),
        updatedAt: now,
      });
    }
    return true;
  }
  const joinedTasks = await ctx.db
    .query('campusSocialTasks')
    .withIndex('byParticipant', (q) => q.eq('participantTokenIdentifier', tokenIdentifier))
    .take(ACCOUNT_DELETION_BATCH_SIZE);
  if (joinedTasks.length > 0) {
    const now = Date.now();
    for (const task of joinedTasks) {
      await ctx.db.patch(task._id, {
        participantTokenIdentifier: deletedToken,
        participantLandmarkChoice: undefined,
        participantMomentChoice: undefined,
        participantExpression: undefined,
        ...(task.status === 'active' ? { status: 'cancelled' as const } : {}),
        updatedAt: now,
      });
    }
    return true;
  }

  const firstContacts = await ctx.db
    .query('campusSocialContacts')
    .withIndex('byFirst', (q) => q.eq('firstTokenIdentifier', tokenIdentifier))
    .take(ACCOUNT_DELETION_BATCH_SIZE);
  if (firstContacts.length > 0) {
    for (const contact of firstContacts) {
      await anonymizeSocialContact(ctx, contact, tokenIdentifier, deletedToken);
    }
    return true;
  }
  const secondContacts = await ctx.db
    .query('campusSocialContacts')
    .withIndex('bySecond', (q) => q.eq('secondTokenIdentifier', tokenIdentifier))
    .take(ACCOUNT_DELETION_BATCH_SIZE);
  if (secondContacts.length > 0) {
    for (const contact of secondContacts) {
      await anonymizeSocialContact(ctx, contact, tokenIdentifier, deletedToken);
    }
    return true;
  }

  const receivedGreetings = await ctx.db
    .query('campusSocialContactGreetings')
    .withIndex('byRecipientCreatedAt', (q) => q.eq('toTokenIdentifier', tokenIdentifier))
    .take(ACCOUNT_DELETION_BATCH_SIZE);
  if (receivedGreetings.length > 0) {
    for (const greeting of receivedGreetings) {
      await ctx.db.patch(greeting._id, { toTokenIdentifier: deletedToken });
    }
    return true;
  }
  const sentGreetings = await ctx.db
    .query('campusSocialContactGreetings')
    .withIndex('bySenderCreatedAt', (q) => q.eq('fromTokenIdentifier', tokenIdentifier))
    .take(ACCOUNT_DELETION_BATCH_SIZE);
  if (sentGreetings.length > 0) {
    for (const greeting of sentGreetings) {
      await ctx.db.patch(greeting._id, { fromTokenIdentifier: deletedToken });
    }
    return true;
  }

  const outgoingBlocks = await ctx.db
    .query('campusSocialBlocks')
    .withIndex('byBlocker', (q) => q.eq('blockerTokenIdentifier', tokenIdentifier))
    .take(ACCOUNT_DELETION_BATCH_SIZE);
  if (await deleteSocialRows(ctx, outgoingBlocks)) return true;
  const incomingBlocks = await ctx.db
    .query('campusSocialBlocks')
    .withIndex('byBlocked', (q) => q.eq('blockedTokenIdentifier', tokenIdentifier))
    .take(ACCOUNT_DELETION_BATCH_SIZE);
  if (await deleteSocialRows(ctx, incomingBlocks)) return true;

  const submittedReports = await ctx.db
    .query('campusSocialReports')
    .withIndex('byReporter', (q) => q.eq('reporterTokenIdentifier', tokenIdentifier))
    .take(ACCOUNT_DELETION_BATCH_SIZE);
  if (submittedReports.length > 0) {
    for (const report of submittedReports) {
      await ctx.db.patch(report._id, {
        reporterTokenIdentifier: deletedToken,
        details: undefined,
        updatedAt: Date.now(),
      });
    }
    return true;
  }
  const receivedReports = await ctx.db
    .query('campusSocialReports')
    .withIndex('byTargetOwner', (q) => q.eq('targetOwnerTokenIdentifier', tokenIdentifier))
    .take(ACCOUNT_DELETION_BATCH_SIZE);
  if (receivedReports.length > 0) {
    for (const report of receivedReports) {
      await ctx.db.patch(report._id, {
        targetOwnerTokenIdentifier: deletedToken,
        updatedAt: Date.now(),
      });
    }
    return true;
  }

  const signals = await ctx.db
    .query('campusSocialSignals')
    .withIndex('byOwner', (q) => q.eq('ownerTokenIdentifier', tokenIdentifier))
    .take(ACCOUNT_DELETION_BATCH_SIZE);
  if (signals.length > 0) {
    const now = Date.now();
    for (const signal of signals) {
      if (await hasSocialReportForTarget(ctx, 'campusSocialSignals', signal._id)) {
        await ctx.db.patch(signal._id, {
          ownerTokenIdentifier: deletedToken,
          status: 'paused',
          visibility: 'hidden',
          hiddenAt: signal.hiddenAt ?? now,
          hiddenBy: 'deleted-account',
          moderationReason: signal.moderationReason ?? 'account_deleted',
          updatedAt: now,
        });
      } else {
        await ctx.db.delete(signal._id);
      }
    }
    return true;
  }
  const limits = await ctx.db
    .query('campusSocialDailyLimits')
    .withIndex('byTokenIdentifier', (q) => q.eq('tokenIdentifier', tokenIdentifier))
    .take(ACCOUNT_DELETION_BATCH_SIZE);
  if (await deleteSocialRows(ctx, limits)) return true;
  const profiles = await ctx.db
    .query('campusSocialProfiles')
    .withIndex('byTokenIdentifier', (q) => q.eq('tokenIdentifier', tokenIdentifier))
    .take(ACCOUNT_DELETION_BATCH_SIZE);
  if (await deleteSocialRows(ctx, profiles)) return true;

  const actorAudit = await ctx.db
    .query('campusSocialAuditLogs')
    .withIndex('byActor', (q) => q.eq('actorTokenIdentifier', tokenIdentifier))
    .first();
  if (actorAudit) {
    await ctx.db.patch(actorAudit._id, { actorTokenIdentifier: 'deleted-account' });
    return true;
  }
  const targetAudit = await ctx.db
    .query('campusSocialAuditLogs')
    .withIndex('byTargetOwner', (q) => q.eq('targetOwnerTokenIdentifier', tokenIdentifier))
    .first();
  if (targetAudit) {
    await ctx.db.patch(targetAudit._id, { targetOwnerTokenIdentifier: 'deleted-account' });
    return true;
  }
  return false;
}

function deletedAccountToken(job: Doc<'campusAccountDeletionJobs'>) {
  // The job id is opaque and the job is removed when cleanup completes. It keeps
  // retained indexes collision-free without preserving Clerk or Convex identity.
  return `deleted-account:${job._id}`;
}

async function hasSocialReportForTarget(ctx: MutationCtx, targetTable: string, targetId: string) {
  return Boolean(
    await ctx.db
      .query('campusSocialReports')
      .withIndex('byTarget', (q) => q.eq('targetTable', targetTable).eq('targetId', targetId))
      .first(),
  );
}

async function anonymizeSocialContact(
  ctx: MutationCtx,
  contact: Doc<'campusSocialContacts'>,
  tokenIdentifier: string,
  deletedToken: string,
) {
  const otherTokenIdentifier =
    contact.firstTokenIdentifier === tokenIdentifier
      ? contact.secondTokenIdentifier
      : contact.firstTokenIdentifier;
  const [firstTokenIdentifier, secondTokenIdentifier] = [deletedToken, otherTokenIdentifier].sort();
  await ctx.db.patch(contact._id, {
    pairKey: `${firstTokenIdentifier}:${secondTokenIdentifier}`,
    firstTokenIdentifier,
    secondTokenIdentifier,
    status: 'removed',
    updatedAt: Date.now(),
  });
}

async function deleteSocialRows<TableName extends TableNames>(
  ctx: MutationCtx,
  rows: Array<{ _id: Id<TableName> }>,
) {
  for (const row of rows) await ctx.db.delete(row._id);
  return rows.length > 0;
}

async function anonymizeVotes(ctx: MutationCtx, job: Doc<'campusAccountDeletionJobs'>) {
  const votes = await ctx.db
    .query('campusIssueVotes')
    .withIndex('byTokenIdentifier', (q) => q.eq('tokenIdentifier', job.tokenIdentifier))
    .take(ACCOUNT_DELETION_BATCH_SIZE);
  for (const vote of votes) {
    await ctx.db.patch(vote._id, {
      tokenIdentifier: undefined,
      voterNicknameSnapshot: undefined,
    });
  }
  return votes.length > 0;
}

async function anonymizeIssues(ctx: MutationCtx, job: Doc<'campusAccountDeletionJobs'>) {
  const comments = await ctx.db
    .query('campusIssueComments')
    .withIndex('byAuthorCreatedAt', (q) => q.eq('authorTokenIdentifier', job.tokenIdentifier))
    .take(ACCOUNT_DELETION_BATCH_SIZE);
  if (comments.length) {
    for (const comment of comments)
      await ctx.db.patch(comment._id, {
        authorTokenIdentifier: undefined,
        authorNickname: 'Former student',
        portraitId: undefined,
        avatar: 'f1',
      });
    return true;
  }
  const reports = await ctx.db
    .query('campusIssueCommentReports')
    .withIndex('byReporterCreatedAt', (q) => q.eq('reporterToken', job.tokenIdentifier))
    .take(ACCOUNT_DELETION_BATCH_SIZE);
  if (reports.length) {
    for (const report of reports) await ctx.db.patch(report._id, { reporterToken: undefined });
    return true;
  }
  const issues = await ctx.db
    .query('campusIssues')
    .withIndex('byAuthorTokenIdentifier', (q) => q.eq('authorTokenIdentifier', job.tokenIdentifier))
    .take(ACCOUNT_DELETION_BATCH_SIZE);
  for (const issue of issues) {
    await ctx.db.patch(issue._id, {
      authorTokenIdentifier: undefined,
      authorPlayerId: undefined,
      authorNickname: 'Former student',
      authorSchoolOrDepartment: '',
      authorResidentialCollege: '',
      authorDisciplineFaction: '',
      sourceConversationId: undefined,
      sourceSessionId: undefined,
      sourceDraftId: undefined,
      publishRequestId: undefined,
    });
  }
  return issues.length > 0;
}

async function anonymizeAdminRecords(ctx: MutationCtx, job: Doc<'campusAccountDeletionJobs'>) {
  const reviewedFeedback = await ctx.db
    .query('gameFeedback')
    .withIndex('byReviewedBy', (q) => q.eq('reviewedBy', job.tokenIdentifier))
    .first();
  if (reviewedFeedback) {
    await ctx.db.patch(reviewedFeedback._id, { reviewedBy: 'deleted-account' });
    return true;
  }

  const reviewedEmailIssue = await ctx.db
    .query('registrationEmailIssues')
    .withIndex('byReviewedBy', (q) => q.eq('reviewedBy', job.tokenIdentifier))
    .first();
  if (reviewedEmailIssue) {
    await ctx.db.patch(reviewedEmailIssue._id, { reviewedBy: 'deleted-account' });
    return true;
  }

  const registryAudit = await ctx.db
    .query('schoolRegistryAudit')
    .withIndex('byAdministrator', (q) => q.eq('administrator', job.tokenIdentifier))
    .first();
  if (registryAudit) {
    await ctx.db.patch(registryAudit._id, { administrator: 'deleted-account' });
    return true;
  }

  const socialBannedProfile = await ctx.db
    .query('campusSocialProfiles')
    .withIndex('bySocialBannedBy', (q) => q.eq('socialBannedBy', job.tokenIdentifier))
    .first();
  if (socialBannedProfile) {
    await ctx.db.patch(socialBannedProfile._id, { socialBannedBy: 'deleted-account' });
    return true;
  }

  const hiddenSocialSignal = await ctx.db
    .query('campusSocialSignals')
    .withIndex('byHiddenBy', (q) => q.eq('hiddenBy', job.tokenIdentifier))
    .first();
  if (hiddenSocialSignal) {
    await ctx.db.patch(hiddenSocialSignal._id, { hiddenBy: 'deleted-account' });
    return true;
  }

  const reviewedSocialReport = await ctx.db
    .query('campusSocialReports')
    .withIndex('byReviewedBy', (q) => q.eq('reviewedBy', job.tokenIdentifier))
    .first();
  if (reviewedSocialReport) {
    await ctx.db.patch(reviewedSocialReport._id, { reviewedBy: 'deleted-account' });
    return true;
  }

  const createdCampaign = await ctx.db
    .query('sponsorCampaigns')
    .withIndex('byCreatedBy', (q) => q.eq('createdBy', job.tokenIdentifier))
    .first();
  if (createdCampaign) {
    await ctx.db.patch(createdCampaign._id, { createdBy: 'deleted-account' });
    return true;
  }

  const updatedCampaign = await ctx.db
    .query('sponsorCampaigns')
    .withIndex('byUpdatedBy', (q) => q.eq('updatedBy', job.tokenIdentifier))
    .first();
  if (updatedCampaign) {
    await ctx.db.patch(updatedCampaign._id, { updatedBy: 'deleted-account' });
    return true;
  }

  const invited = await ctx.db
    .query('campusBetaInvites')
    .withIndex('byInvitedBy', (q) => q.eq('invitedBy', job.tokenIdentifier))
    .first();
  if (invited) {
    await ctx.db.patch(invited._id, { invitedBy: 'deleted-account' });
    return true;
  }

  const revoked = await ctx.db
    .query('campusBetaInvites')
    .withIndex('byRevokedBy', (q) => q.eq('revokedBy', job.tokenIdentifier))
    .first();
  if (revoked) {
    await ctx.db.patch(revoked._id, { revokedBy: 'deleted-account' });
    return true;
  }

  const reviewedApplication = await ctx.db
    .query('campusBetaApplications')
    .withIndex('byReviewedBy', (q) => q.eq('reviewedBy', job.tokenIdentifier))
    .first();
  if (reviewedApplication) {
    await ctx.db.patch(reviewedApplication._id, { reviewedBy: 'deleted-account' });
    return true;
  }

  const updatedSettings = await ctx.db
    .query('campusBetaSettings')
    .withIndex('byUpdatedBy', (q) => q.eq('updatedBy', job.tokenIdentifier))
    .first();
  if (updatedSettings) {
    await ctx.db.patch(updatedSettings._id, { updatedBy: 'deleted-account' });
    return true;
  }

  const hiddenIssue = await ctx.db
    .query('campusIssues')
    .withIndex('byHiddenBy', (q) => q.eq('hiddenBy', job.tokenIdentifier))
    .first();
  if (hiddenIssue) {
    await ctx.db.patch(hiddenIssue._id, { hiddenBy: 'deleted-account' });
    return true;
  }

  const restoredIssue = await ctx.db
    .query('campusIssues')
    .withIndex('byRestoredBy', (q) => q.eq('restoredBy', job.tokenIdentifier))
    .first();
  if (restoredIssue) {
    await ctx.db.patch(restoredIssue._id, { restoredBy: 'deleted-account' });
    return true;
  }

  const log = await ctx.db
    .query('campusAdminAuditLogs')
    .withIndex('byAdminTokenIdentifier', (q) => q.eq('adminTokenIdentifier', job.tokenIdentifier))
    .first();
  if (!log) return false;
  await ctx.db.patch(log._id, {
    adminTokenIdentifier: 'deleted-account',
    adminEmail: 'deleted-account',
  });
  return true;
}

async function deleteInviteAndApplications(
  ctx: MutationCtx,
  job: Doc<'campusAccountDeletionJobs'>,
) {
  const delivery = await ctx.db
    .query('campusInviteEmailDeliveries')
    .withIndex('byRecipient', (q) => q.eq('recipientTokenIdentifier', job.tokenIdentifier))
    .first();
  if (delivery) {
    await ctx.db.delete(delivery._id);
    return true;
  }
  const tokenInvite = await ctx.db
    .query('campusBetaInvites')
    .withIndex('byTokenIdentifier', (q) => q.eq('tokenIdentifier', job.tokenIdentifier))
    .first();
  if (tokenInvite) {
    await ctx.db.delete(tokenInvite._id);
    return true;
  }

  const identityBoundApplication = await ctx.db
    .query('campusBetaApplications')
    .withIndex('byApplicantTokenIdentifier', (q) =>
      q.eq('applicantTokenIdentifier', job.tokenIdentifier),
    )
    .first();
  if (identityBoundApplication) {
    return await deleteIdentityBoundApplication(ctx, identityBoundApplication);
  }
  return false;
}

async function deleteIdentityBoundApplication(
  ctx: MutationCtx,
  application: Doc<'campusBetaApplications'>,
) {
  const linkedInvite = await ctx.db
    .query('campusBetaInvites')
    .withIndex('byEmail', (q) => q.eq('email', application.email))
    .unique();
  if (
    linkedInvite?.applicationId === application._id &&
    linkedInvite.tokenIdentifier === application.applicantTokenIdentifier
  ) {
    await ctx.db.delete(linkedInvite._id);
    return true;
  }
  await ctx.db.delete(application._id);
  return true;
}

async function deleteIndexedBatch(
  ctx: MutationCtx,
  tableName: 'inputs' | 'campusRequests' | 'campusUserDailyQuotas' | 'studentProfiles',
  indexName: 'byOwner' | 'byTokenIdentifier',
  tokenIdentifier: string,
) {
  let rows: Array<{ _id: Id<typeof tableName> }>;
  if (tableName === 'inputs') {
    rows = await ctx.db
      .query('inputs')
      .withIndex('byOwner', (q) => q.eq('ownerTokenIdentifier', tokenIdentifier))
      .take(ACCOUNT_DELETION_BATCH_SIZE);
  } else if (tableName === 'campusRequests') {
    rows = await ctx.db
      .query('campusRequests')
      .withIndex('byTokenIdentifier', (q) => q.eq('tokenIdentifier', tokenIdentifier))
      .take(ACCOUNT_DELETION_BATCH_SIZE);
  } else if (tableName === 'campusUserDailyQuotas') {
    rows = await ctx.db
      .query('campusUserDailyQuotas')
      .withIndex('byTokenIdentifier', (q) => q.eq('tokenIdentifier', tokenIdentifier))
      .take(ACCOUNT_DELETION_BATCH_SIZE);
  } else {
    rows = await ctx.db
      .query('studentProfiles')
      .withIndex('byTokenIdentifier', (q) => q.eq('tokenIdentifier', tokenIdentifier))
      .take(ACCOUNT_DELETION_BATCH_SIZE);
  }
  void indexName;
  for (const row of rows) await ctx.db.delete(row._id);
  return rows.length > 0;
}
