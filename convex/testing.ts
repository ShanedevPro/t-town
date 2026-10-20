import { assertGovernanceActive } from './campus/governanceRetirement';
import { Doc, Id, TableNames } from './_generated/dataModel';
import { api, internal } from './_generated/api';
import {
  DatabaseReader,
  internalAction,
  internalMutation,
  internalQuery,
  mutation,
  query,
} from './_generated/server';
import { ConvexError, v } from 'convex/values';
import schema from './schema';
import { DELETE_BATCH_SIZE } from './constants';
import { kickEngine, startEngine, stopEngine } from './aiTown/main';
import { insertInput } from './aiTown/insertInput';
import { fetchEmbedding } from './util/llm';
import { chatCompletion } from './util/llm';
import { startConversationMessage } from './agent/conversation';
import { GameId } from './aiTown/ids';
import { DEFAULT_UNIVERSITY_ID, PKU_UNIVERSITY_ID, THU_UNIVERSITY_ID } from './campus/config';
import { resolveUniversityId } from './campus/universityRegistry';
import {
  campusIdentityArgValidators,
  requireAdminActor,
  requireAdminUniversityScope,
} from './campus/identity';
import { isBrowserQaTokenIdentifier, isReleaseQaTokenIdentifier } from './aiTown/browserQaIdentity';
import {
  assertCampusSocialGoldenPathAllowed,
  campusSocialGoldenIdentities,
  campusSocialGoldenIdentityArgs,
  type CampusSocialGoldenRowCounts,
} from './testingSocialGolden';

// Clear all of the tables except for the embeddings cache.
const excludedTables: Array<TableNames> = ['embeddingsCache'];
const BROWSER_QA_CLEANUP_OWNER = '__internal_browser_qa_cleanup__';

function publicTestingControlsAllowed() {
  return (
    !process.env.STOP_NOT_ALLOWED &&
    (process.env.TTOWN_ENV === 'development' || process.env.TTOWN_ENV === 'preview')
  );
}

function assertPublicTestingControlsAllowed() {
  if (!publicTestingControlsAllowed()) {
    throw new ConvexError({
      code: 'TESTING_CONTROLS_DISABLED',
      message: 'Testing controls are disabled in this environment.',
    });
  }
}

function assertBrowserQaCleanupAllowed() {
  if (
    process.env.TTOWN_ENV !== 'development' ||
    process.env.TTOWN_ALLOW_SIMULATED_IDENTITY !== 'true'
  ) {
    throw new Error('Browser QA cleanup is available only in a simulated development deployment.');
  }
}

function assertBrowserQaTokenIdentifier(tokenIdentifier: string) {
  if (isReleaseQaTokenIdentifier(tokenIdentifier)) {
    const configuredUserToken = process.env.TTOWN_SIMULATED_USER_TOKEN_IDENTIFIER?.trim();
    if (configuredUserToken === tokenIdentifier) return;
    throw new Error('Invalid browser QA identity.');
  }
  if (!isBrowserQaTokenIdentifier(tokenIdentifier)) {
    throw new Error('Invalid browser QA identity.');
  }
}

export const wipeAllTables = internalMutation({
  handler: async (ctx) => {
    for (const tableName of Object.keys(schema.tables)) {
      if (excludedTables.includes(tableName as TableNames)) {
        continue;
      }
      await ctx.scheduler.runAfter(0, internal.testing.deletePage, { tableName, cursor: null });
    }
  },
});

export const deletePage = internalMutation({
  args: {
    tableName: v.string(),
    cursor: v.union(v.string(), v.null()),
  },
  handler: async (ctx, args) => {
    const results = await ctx.db
      .query(args.tableName as TableNames)
      .paginate({ cursor: args.cursor, numItems: DELETE_BATCH_SIZE });
    for (const row of results.page) {
      await ctx.db.delete(row._id);
    }
    if (!results.isDone) {
      await ctx.scheduler.runAfter(0, internal.testing.deletePage, {
        tableName: args.tableName,
        cursor: results.continueCursor,
      });
    }
  },
});

export const kick = internalMutation({
  args: {
    universityId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { worldStatus } = await getDefaultWorld(ctx.db, args.universityId);
    await kickEngine(ctx, worldStatus.worldId);
  },
});

export const stopAllowed = query({
  args: {
    ...campusIdentityArgValidators,
  },
  handler: async (ctx, args) => {
    if (!publicTestingControlsAllowed()) {
      return false;
    }
    try {
      await requireAdminActor(ctx, args);
      return true;
    } catch {
      return false;
    }
  },
});

export const stop = mutation({
  args: {
    universityId: v.optional(v.string()),
    ...campusIdentityArgValidators,
  },
  handler: async (ctx, args) => {
    assertPublicTestingControlsAllowed();
    const admin = await requireAdminActor(ctx, args);
    const universityId = requireAdminUniversityScope(admin, args.universityId);
    await stopWorld(ctx, universityId);
  },
});

export const stopInternal = internalMutation({
  args: {
    universityId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await stopWorld(ctx, args.universityId);
  },
});

export const resume = mutation({
  args: {
    universityId: v.optional(v.string()),
    ...campusIdentityArgValidators,
  },
  handler: async (ctx, args) => {
    assertPublicTestingControlsAllowed();
    const admin = await requireAdminActor(ctx, args);
    const universityId = requireAdminUniversityScope(admin, args.universityId);
    await resumeWorld(ctx, universityId);
  },
});

export const resumeInternal = internalMutation({
  args: {
    universityId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await resumeWorld(ctx, args.universityId);
  },
});

export const restoreWorldStatus = mutation({
  args: {
    universityId: v.optional(v.string()),
    status: v.union(v.literal('running'), v.literal('stoppedByDeveloper'), v.literal('inactive')),
    ...campusIdentityArgValidators,
  },
  handler: async (ctx, args) => {
    assertPublicTestingControlsAllowed();
    const admin = await requireAdminActor(ctx, args);
    const universityId = requireAdminUniversityScope(admin, args.universityId);
    await restoreWorld(ctx, universityId, args.status);
  },
});

export const restoreWorldStatusInternal = internalMutation({
  args: {
    universityId: v.optional(v.string()),
    status: v.union(v.literal('running'), v.literal('stoppedByDeveloper'), v.literal('inactive')),
  },
  handler: async (ctx, args) => {
    await restoreWorld(ctx, args.universityId, args.status);
  },
});

export const browserQaPlayerCountInternal = internalQuery({
  args: {
    universityId: v.optional(v.string()),
    tokenIdentifier: v.string(),
  },
  handler: async (ctx, args) => {
    assertBrowserQaCleanupAllowed();
    assertBrowserQaTokenIdentifier(args.tokenIdentifier);
    const { worldStatus } = await getDefaultWorld(ctx.db, args.universityId);
    const world = await ctx.db.get(worldStatus.worldId);
    if (!world) {
      throw new Error(`No world for world ${worldStatus.worldId}`);
    }
    return world.players.filter((player) => player.human === args.tokenIdentifier).length;
  },
});

export const browserQaApproachSnapshotInternal = internalQuery({
  args: {
    universityId: v.optional(v.string()),
    tokenIdentifier: v.string(),
  },
  handler: async (ctx, args) => {
    assertBrowserQaCleanupAllowed();
    assertBrowserQaTokenIdentifier(args.tokenIdentifier);
    const { worldStatus } = await getDefaultWorld(ctx.db, args.universityId);
    const world = await ctx.db.get(worldStatus.worldId);
    if (!world) {
      throw new Error(`No world for world ${worldStatus.worldId}`);
    }
    const player = world.players.find((candidate) => candidate.human === args.tokenIdentifier);
    const targetPlayerId = player?.pathfinding?.approachTargetPlayerId;
    const target = targetPlayerId
      ? world.players.find((candidate) => candidate.id === targetPlayerId)
      : undefined;
    return {
      worldId: worldStatus.worldId,
      player: player ?? null,
      target: target ?? null,
      targetDistance:
        player && target
          ? Math.hypot(player.position.x - target.position.x, player.position.y - target.position.y)
          : null,
      humans: world.players
        .filter((candidate) => candidate.human)
        .map((candidate) => ({
          id: candidate.id,
          human: candidate.human,
          position: candidate.position,
          pathfinding: candidate.pathfinding,
        })),
    };
  },
});

export const cleanupBrowserQaPlayersInternal = internalMutation({
  args: {
    universityId: v.optional(v.string()),
    requestId: v.string(),
    tokenIdentifier: v.string(),
  },
  handler: async (ctx, args) => {
    assertBrowserQaCleanupAllowed();
    assertBrowserQaTokenIdentifier(args.tokenIdentifier);
    if (!args.requestId || args.requestId.length > 200) {
      throw new Error('Invalid browser QA cleanup request ID.');
    }
    const { worldStatus } = await getDefaultWorld(ctx.db, args.universityId);
    const cleanupInputs = await ctx.db
      .query('inputs')
      .withIndex('byEngineOwnerName', (q) =>
        q
          .eq('engineId', worldStatus.engineId)
          .eq('ownerTokenIdentifier', BROWSER_QA_CLEANUP_OWNER)
          .eq('name', 'cleanupBrowserQaPlayers'),
      )
      .order('desc')
      .collect();
    const existingInput = cleanupInputs.find(
      (input) =>
        input.args &&
        typeof input.args === 'object' &&
        input.args.requestId === args.requestId &&
        input.args.tokenIdentifier === args.tokenIdentifier,
    );
    if (existingInput) {
      return existingInput._id;
    }
    return await insertInput(
      ctx,
      worldStatus.worldId,
      'cleanupBrowserQaPlayers',
      { requestId: args.requestId, tokenIdentifier: args.tokenIdentifier },
      BROWSER_QA_CLEANUP_OWNER,
    );
  },
});

export const browserQaCleanupStateInternal = internalQuery({
  args: {
    universityId: v.optional(v.string()),
    requestId: v.string(),
    tokenIdentifier: v.string(),
  },
  handler: async (ctx, args) => {
    assertBrowserQaCleanupAllowed();
    assertBrowserQaTokenIdentifier(args.tokenIdentifier);
    const { worldStatus } = await getDefaultWorld(ctx.db, args.universityId);
    const cleanupInputs = await ctx.db
      .query('inputs')
      .withIndex('byEngineOwnerName', (q) =>
        q
          .eq('engineId', worldStatus.engineId)
          .eq('ownerTokenIdentifier', BROWSER_QA_CLEANUP_OWNER)
          .eq('name', 'cleanupBrowserQaPlayers'),
      )
      .order('desc')
      .collect();
    const input = cleanupInputs.find(
      (candidate) =>
        candidate.args &&
        typeof candidate.args === 'object' &&
        candidate.args.requestId === args.requestId &&
        candidate.args.tokenIdentifier === args.tokenIdentifier,
    );
    if (!input) {
      return null;
    }
    return {
      inputId: input._id,
      result: input.returnValue ?? null,
    };
  },
});

export const cleanupBrowserQaDataInternal = internalMutation({
  args: {
    universityId: v.optional(v.string()),
    tokenIdentifier: v.string(),
  },
  handler: async (ctx, args) => {
    assertBrowserQaCleanupAllowed();
    assertBrowserQaTokenIdentifier(args.tokenIdentifier);
    const universityId = resolveUniversityId(args.universityId ?? THU_UNIVERSITY_ID);
    const { worldStatus } = await getDefaultWorld(ctx.db, universityId);

    const sessions = await ctx.db
      .query('campusNpcChatSessions')
      .withIndex('studentUniversityNpcUpdatedAt', (q) =>
        q.eq('universityId', universityId).eq('studentToken', args.tokenIdentifier),
      )
      .collect();
    const turns = [] as Array<Doc<'campusNpcChatTurns'>>;
    const messageIds = [] as Id<'campusNpcChatMessages'>[];
    for (const session of sessions) {
      const messages = await ctx.db
        .query('campusNpcChatMessages')
        .withIndex('session', (q) => q.eq('sessionId', session._id))
        .collect();
      messageIds.push(...messages.map((message) => message._id));
      const sessionTurns = await ctx.db
        .query('campusNpcChatTurns')
        .withIndex('sessionStatus', (q) => q.eq('sessionId', session._id))
        .collect();
      turns.push(...sessionTurns);
    }

    const issues = await ctx.db
      .query('campusIssues')
      .withIndex('byUniversityId', (q) => q.eq('universityId', universityId))
      .filter((q) => q.eq(q.field('authorTokenIdentifier'), args.tokenIdentifier))
      .collect();
    const councils = await ctx.db
      .query('dailyCouncils')
      .withIndex('byUniversityId', (q) => q.eq('universityId', universityId))
      .collect();
    const councilIssueIds = new Set(councils.flatMap((council) => council.issueIds));
    const unsafeIssue = issues.find(
      (issue) => issue.status !== 'active' || councilIssueIds.has(issue._id),
    );
    if (unsafeIssue) {
      throw new Error('Browser QA data cleanup cannot remove an issue that entered council.');
    }

    const voteIds = new Set<Id<'campusIssueVotes'>>();
    const actorVotes = await ctx.db
      .query('campusIssueVotes')
      .withIndex('byUniversityId', (q) => q.eq('universityId', universityId))
      .filter((q) => q.eq(q.field('tokenIdentifier'), args.tokenIdentifier))
      .collect();
    const ownedIssueIds = new Set(issues.map((issue) => issue._id));
    for (const vote of actorVotes) {
      voteIds.add(vote._id);
      if (!ownedIssueIds.has(vote.issueId)) {
        const retainedIssue = await ctx.db.get(vote.issueId);
        if (retainedIssue) {
          const countField = vote.voteType === 'support' ? 'supportCount' : 'opposeCount';
          await ctx.db.patch(retainedIssue._id, {
            [countField]: Math.max(0, retainedIssue[countField] - 1),
            updatedAt: Date.now(),
          });
        }
      }
    }
    for (const issue of issues) {
      const issueVotes = await ctx.db
        .query('campusIssueVotes')
        .withIndex('byIssueId', (q) => q.eq('issueId', issue._id))
        .collect();
      for (const vote of issueVotes) {
        voteIds.add(vote._id);
      }
    }

    const quotas = await ctx.db
      .query('campusUserDailyQuotas')
      .withIndex('byUserDay', (q) =>
        q.eq('universityId', universityId).eq('tokenIdentifier', args.tokenIdentifier),
      )
      .collect();
    const profiles = await ctx.db
      .query('studentProfiles')
      .withIndex('byTokenIdentifierUniversityId', (q) =>
        q.eq('tokenIdentifier', args.tokenIdentifier).eq('universityId', universityId),
      )
      .collect();
    const requests = await ctx.db
      .query('campusRequests')
      .withIndex('byTokenIdentifier', (q) => q.eq('tokenIdentifier', args.tokenIdentifier))
      .filter((q) => q.eq(q.field('homeUniversityId'), universityId))
      .collect();
    const archivedPlayers = await ctx.db
      .query('archivedPlayers')
      .withIndex('worldId', (q) => q.eq('worldId', worldStatus.worldId))
      .filter((q) => q.eq(q.field('human'), args.tokenIdentifier))
      .collect();
    const sponsorCampaigns = await ctx.db
      .query('sponsorCampaigns')
      .withIndex('byCreatedBy', (q) => q.eq('createdBy', args.tokenIdentifier))
      .collect();
    const sponsorAuditLogs = await ctx.db
      .query('campusAdminAuditLogs')
      .withIndex('byUniversityCreatedAt', (q) => q.eq('universityId', universityId))
      .filter((q) =>
        q.and(
          q.eq(q.field('adminTokenIdentifier'), args.tokenIdentifier),
          q.eq(q.field('targetTable'), 'sponsorCampaigns'),
        ),
      )
      .collect();
    const playerDescriptionIds = [] as Id<'playerDescriptions'>[];
    for (const player of archivedPlayers) {
      const description = await ctx.db
        .query('playerDescriptions')
        .withIndex('worldId', (q) => q.eq('worldId', worldStatus.worldId).eq('playerId', player.id))
        .unique();
      if (description) playerDescriptionIds.push(description._id);
    }

    for (const id of messageIds) await ctx.db.delete(id);
    for (const turn of turns) await ctx.db.delete(turn._id);
    for (const id of voteIds) await ctx.db.delete(id);
    for (const issue of issues) await ctx.db.delete(issue._id);
    for (const session of sessions) await ctx.db.delete(session._id);
    for (const quota of quotas) await ctx.db.delete(quota._id);
    for (const profile of profiles) await ctx.db.delete(profile._id);
    for (const request of requests) await ctx.db.delete(request._id);
    for (const id of playerDescriptionIds) await ctx.db.delete(id);
    for (const player of archivedPlayers) await ctx.db.delete(player._id);
    for (const campaign of sponsorCampaigns) await ctx.db.delete(campaign._id);
    for (const auditLog of sponsorAuditLogs) await ctx.db.delete(auditLog._id);
    for (const campaign of sponsorCampaigns) {
      if (!campaign.artworkStorageId) continue;
      const remainingReference = await ctx.db
        .query('sponsorCampaigns')
        .withIndex('byArtworkStorageId', (q) => q.eq('artworkStorageId', campaign.artworkStorageId))
        .first();
      if (!remainingReference && (await ctx.storage.getMetadata(campaign.artworkStorageId))) {
        await ctx.storage.delete(campaign.artworkStorageId);
      }
    }

    return {
      messages: messageIds.length,
      turns: turns.length,
      votes: voteIds.size,
      issues: issues.length,
      sessions: sessions.length,
      quotas: quotas.length,
      profiles: profiles.length,
      requests: requests.length,
      playerDescriptions: playerDescriptionIds.length,
      archivedPlayers: archivedPlayers.length,
      sponsorCampaigns: sponsorCampaigns.length,
      sponsorAuditLogs: sponsorAuditLogs.length,
    };
  },
});

function assertCampusSocialGoldenStep(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(`Campus Social golden path failed: ${message}`);
  }
}

/**
 * Local integration smoke test for the real public Social Square API. It uses
 * two unique simulated identities and returns only aggregate proof, then always
 * removes their profiles and every indexed social record in a finally block.
 */
export const testCampusSocialGoldenPath = internalAction({
  args: {},
  handler: async (
    ctx,
  ): Promise<{
    runId: string;
    universityIds: string[];
    verified: Record<string, boolean>;
    cleanup: CampusSocialGoldenRowCounts;
    residue: CampusSocialGoldenRowCounts;
  }> => {
    assertCampusSocialGoldenPathAllowed();
    const randomSuffix = Math.random().toString(36).slice(2, 10).padEnd(8, '0');
    const runId = `${Date.now()}-${randomSuffix}`;
    const { thu, pku } = campusSocialGoldenIdentities(runId);
    const thuIdentityArgs = campusSocialGoldenIdentityArgs(thu);
    const pkuIdentityArgs = campusSocialGoldenIdentityArgs(pku);
    let result:
      | {
          runId: string;
          universityIds: string[];
          verified: Record<string, boolean>;
        }
      | undefined;
    let cleanup: CampusSocialGoldenRowCounts | undefined;
    let residue: CampusSocialGoldenRowCounts | undefined;

    try {
      const [thuCampusProfile, pkuCampusProfile] = await Promise.all([
        ctx.runMutation(api.campusEntry.saveCampusProfile, {
          nickname: 'Social Golden THU',
          avatar: 'f1',
          stage: 'undergraduate',
          schoolOrDepartment: 'Social Golden QA',
          major: 'Computer Science',
          academicField: 'engineering',
          tokenIdentifier: thu.tokenIdentifier,
          verifiedEmail: thu.email,
        }),
        ctx.runMutation(api.campusEntry.saveCampusProfile, {
          nickname: 'Social Golden PKU',
          avatar: 'f2',
          stage: 'undergraduate',
          schoolOrDepartment: 'Social Golden QA',
          major: 'Computer Science',
          academicField: 'engineering',
          tokenIdentifier: pku.tokenIdentifier,
          verifiedEmail: pku.email,
        }),
      ]);
      assertCampusSocialGoldenStep(
        thuCampusProfile && pkuCampusProfile,
        'campus profiles were not created for both identities',
      );

      const [thuPost, pkuPost] = await Promise.all([
        ctx.runMutation(api.campusSocial.upsertSocialPost, {
          category: 'career',
          title: '找秋招模拟面试搭子',
          body: '希望每周线上模拟一次产品面试，互相整理问题并给反馈。',
          tags: ['job_hunting', 'interview'],
          availability: 'weekday_evenings',
          ...thuIdentityArgs,
        }),
        ctx.runMutation(api.campusSocial.upsertSocialPost, {
          category: 'interest',
          title: '周末一起玩桌游',
          body: '想找两校同学周末在校园里玩轻量桌游，新手也完全欢迎。',
          tags: ['board_games', 'freshman'],
          availability: 'weekends',
          ...pkuIdentityArgs,
        }),
      ]);
      assertCampusSocialGoldenStep(thuPost && pkuPost, 'both campus cards must be published');

      const thuSquare = await ctx.runQuery(api.campusSocial.listSocialPosts, {
        universityFilter: 'alliance',
        page: 0,
        ...thuIdentityArgs,
      });
      assertCampusSocialGoldenStep(
        thuSquare.posts.some((post: any) => String(post.signalId) === String(pkuPost._id)),
        'THU identity cannot discover the PKU campus card',
      );

      const request = await ctx.runMutation(api.campusSocial.createSocialThreadRequest, {
        signalId: pkuPost._id as Id<'campusSocialSignals'>,
        body: '我也喜欢轻量桌游，周六下午有空，可以一起组局。',
        ...thuIdentityArgs,
      });
      assertCampusSocialGoldenStep(request.status === 'pending', 'message request was not created');

      let preAcceptanceBlocked = false;
      try {
        await ctx.runMutation(api.campusSocial.sendSocialMessage, {
          threadId: request.threadId,
          body: '接受前不应该发送成功。',
          ...thuIdentityArgs,
        });
      } catch {
        preAcceptanceBlocked = true;
      }
      assertCampusSocialGoldenStep(
        preAcceptanceBlocked,
        'a second message was allowed before the owner accepted the request',
      );

      const pkuStation = await ctx.runQuery(
        api.campusSocial.getSocialStationState,
        pkuIdentityArgs,
      );
      assertCampusSocialGoldenStep(
        pkuStation.pendingThreadCount === 1,
        'the pending request did not light the owner station state',
      );

      const accepted = await ctx.runMutation(api.campusSocial.resolveSocialThreadRequest, {
        threadId: request.threadId,
        action: 'accept',
        ...pkuIdentityArgs,
      });
      assertCampusSocialGoldenStep(accepted.status === 'active', 'request was not accepted');

      await ctx.runMutation(api.campusSocial.sendSocialMessage, {
        threadId: request.threadId,
        body: '可以呀，周六下午两点怎么样？',
        ...pkuIdentityArgs,
      });
      await ctx.runMutation(api.campusSocial.sendSocialMessage, {
        threadId: request.threadId,
        body: '没问题，我带一款合作类桌游。',
        ...thuIdentityArgs,
      });

      const [thuThread, pkuThread] = await Promise.all([
        ctx.runQuery(api.campusSocial.getSocialThread, {
          threadId: request.threadId,
          ...thuIdentityArgs,
        }),
        ctx.runQuery(api.campusSocial.getSocialThread, {
          threadId: request.threadId,
          ...pkuIdentityArgs,
        }),
      ]);
      assertCampusSocialGoldenStep(
        thuThread.messages.length === 3 &&
          pkuThread.messages.length === 3 &&
          thuThread.messages.some((message: any) => message.fromMe) &&
          pkuThread.messages.some((message: any) => message.fromMe),
        'accepted chat did not preserve the request and both user messages',
      );

      await ctx.runMutation(api.campusSocial.blockSocialUser, {
        threadId: request.threadId,
        ...thuIdentityArgs,
      });
      const [blockedThuSquare, blockedPkuSquare, blockedThuThreads, blockedPkuThreads] =
        await Promise.all([
          ctx.runQuery(api.campusSocial.listSocialPosts, thuIdentityArgs),
          ctx.runQuery(api.campusSocial.listSocialPosts, pkuIdentityArgs),
          ctx.runQuery(api.campusSocial.listSocialThreads, thuIdentityArgs),
          ctx.runQuery(api.campusSocial.listSocialThreads, pkuIdentityArgs),
        ]);
      assertCampusSocialGoldenStep(
        !blockedThuSquare.posts.some(
          (post: any) => String(post.signalId) === String(pkuPost._id),
        ) &&
          !blockedPkuSquare.posts.some(
            (post: any) => String(post.signalId) === String(thuPost._id),
          ) &&
          blockedThuThreads.length === 0 &&
          blockedPkuThreads.length === 0,
        'blocking must immediately remove both cards and the chat for both identities',
      );

      result = {
        runId,
        universityIds: [THU_UNIVERSITY_ID, PKU_UNIVERSITY_ID],
        verified: {
          profiles: true,
          cards: true,
          discovery: true,
          request: true,
          preAcceptanceGate: true,
          acceptance: true,
          bilateralChat: true,
          stationNotification: true,
          blockDisappearance: true,
        },
      };
    } finally {
      const cleanupResult: CampusSocialGoldenRowCounts = await ctx.runMutation(
        internal.testingSocialGolden.cleanupCampusSocialGoldenPathInternal,
        {
          runId,
        },
      );
      const residueResult: CampusSocialGoldenRowCounts = await ctx.runQuery(
        internal.testingSocialGolden.getCampusSocialGoldenPathResidueInternal,
        { runId },
      );
      assertCampusSocialGoldenStep(
        residueResult.total === 0,
        `cleanup left ${residueResult.total} simulated social records behind`,
      );
      cleanup = cleanupResult;
      residue = residueResult;
    }

    assertCampusSocialGoldenStep(result, 'the test ended without a result');
    assertCampusSocialGoldenStep(cleanup && residue, 'the test ended without cleanup evidence');
    return { ...result, cleanup, residue };
  },
});

async function stopWorld(ctx: Parameters<typeof stopEngine>[0], universityId?: string) {
  const { worldStatus, engine } = await getDefaultWorld(ctx.db, universityId);
  if (worldStatus.status === 'inactive' || worldStatus.status === 'stoppedByDeveloper') {
    if (engine.running) {
      throw new Error(`Engine ${engine._id} isn't stopped?`);
    }
    console.debug(`World ${worldStatus.worldId} is already inactive`);
    return;
  }
  console.log(`Stopping engine ${engine._id}...`);
  await ctx.db.patch(worldStatus._id, { status: 'stoppedByDeveloper' });
  await stopEngine(ctx, worldStatus.worldId);
}

async function resumeWorld(ctx: Parameters<typeof startEngine>[0], universityId?: string) {
  const { worldStatus, engine } = await getDefaultWorld(ctx.db, universityId);
  if (worldStatus.status === 'running') {
    if (!engine.running) {
      throw new Error(`Engine ${engine._id} isn't running?`);
    }
    console.debug(`World ${worldStatus.worldId} is already running`);
    return;
  }
  console.log(
    `Resuming engine ${engine._id} for world ${worldStatus.worldId} (state: ${worldStatus.status})...`,
  );
  await ctx.db.patch(worldStatus._id, { status: 'running' });
  await startEngine(ctx, worldStatus.worldId);
}

async function restoreWorld(
  ctx: Parameters<typeof startEngine>[0],
  universityId: string | undefined,
  status: 'running' | 'stoppedByDeveloper' | 'inactive',
) {
  const { worldStatus, engine } = await getDefaultWorld(ctx.db, universityId);
  if (status === 'running') {
    if (!engine.running) {
      await startEngine(ctx, worldStatus.worldId);
    }
    await ctx.db.patch(worldStatus._id, { status: 'running' });
    return;
  }
  if (engine.running) {
    await stopEngine(ctx, worldStatus.worldId);
  }
  await ctx.db.patch(worldStatus._id, { status });
}

export const archive = internalMutation({
  handler: async (ctx) => {
    const { worldStatus, engine } = await getDefaultWorld(ctx.db);
    if (engine.running) {
      throw new Error(`Engine ${engine._id} is still running!`);
    }
    console.log(`Archiving world ${worldStatus.worldId}...`);
    await ctx.db.patch(worldStatus._id, { isDefault: false });
  },
});

async function getDefaultWorld(db: DatabaseReader, universityId?: string) {
  const resolvedUniversityId = resolveUniversityId(universityId);
  let worldStatus = await db
    .query('worldStatus')
    .withIndex('byUniversityId', (q) => q.eq('universityId', resolvedUniversityId))
    .filter((q) => q.eq(q.field('isDefault'), true))
    .first();
  if (!worldStatus && resolvedUniversityId === DEFAULT_UNIVERSITY_ID) {
    const legacyDefaultWorldStatuses = await db
      .query('worldStatus')
      .filter((q) => q.eq(q.field('isDefault'), true))
      .collect();
    worldStatus =
      legacyDefaultWorldStatuses.find((status) => status.universityId === undefined) ?? null;
  }
  if (!worldStatus) {
    throw new Error(`No default world found for ${resolvedUniversityId}`);
  }
  const engine = await db.get(worldStatus.engineId);
  if (!engine) {
    throw new Error(`Engine ${worldStatus.engineId} not found`);
  }
  return { worldStatus, engine };
}

export const debugCreatePlayers = internalMutation({
  args: {
    numPlayers: v.number(),
  },
  handler: async (ctx, args) => {
    const { worldStatus } = await getDefaultWorld(ctx.db);
    for (let i = 0; i < args.numPlayers; i++) {
      const inputId = await insertInput(ctx, worldStatus.worldId, 'join', {
        name: `Robot${i}`,
        description: `This player is a robot.`,
        character: `f${1 + (i % 8)}`,
      });
    }
  },
});

export const randomPositions = internalMutation({
  handler: async (ctx) => {
    const { worldStatus } = await getDefaultWorld(ctx.db);
    const map = await ctx.db
      .query('maps')
      .withIndex('worldId', (q) => q.eq('worldId', worldStatus.worldId))
      .unique();
    if (!map) {
      throw new Error(`No map for world ${worldStatus.worldId}`);
    }
    const world = await ctx.db.get(worldStatus.worldId);
    if (!world) {
      throw new Error(`No world for world ${worldStatus.worldId}`);
    }
    for (const player of world.players) {
      await insertInput(ctx, world._id, 'moveTo', {
        playerId: player.id,
        destination: {
          x: 1 + Math.floor(Math.random() * (map.width - 2)),
          y: 1 + Math.floor(Math.random() * (map.height - 2)),
        },
      });
    }
  },
});

export const testEmbedding = internalAction({
  args: { input: v.string() },
  handler: async (_ctx, args) => {
    return await fetchEmbedding(args.input);
  },
});

export const testCompletion = internalAction({
  args: {},
  handler: async (ctx, args) => {
    return await chatCompletion({
      messages: [
        { content: 'You are helpful', role: 'system' },
        { content: 'Where is pizza?', role: 'user' },
      ],
    });
  },
});

export const testConvo = internalAction({
  args: {},
  handler: async (ctx, args) => {
    const a: any = (await startConversationMessage(
      ctx,
      'm1707m46wmefpejw1k50rqz7856qw3ew' as Id<'worlds'>,
      'c:115' as GameId<'conversations'>,
      'p:0' as GameId<'players'>,
      'p:6' as GameId<'players'>,
    )) as any;
    return await a.readAll();
  },
});

export const testCouncilPipeline = internalAction({
  args: {},
  handler: async (
    ctx,
  ): Promise<{
    universityId: string;
    seededIssues: number;
    councilId: string;
    status: string;
    issueCount: number;
    newsCount: number;
    campusState: unknown;
    rankingRow: unknown;
    cleanedSmokeIssues: number;
  }> => {
    assertGovernanceActive();
    const universityId = THU_UNIVERSITY_ID;
    const runId = `core-loop-${Date.now()}`;
    const dateKey = `qa-${runId}`;
    const loadRankingRow = async () => {
      const ranking: any = await ctx.runQuery(internal.campus.getCampusRankingInternal, {});
      const rankingRow = ranking?.rows?.find((row: any) => row.universityId === universityId);
      if (!rankingRow) {
        throw new Error(`Council pipeline completed without ranking row for ${universityId}.`);
      }
      return rankingRow;
    };
    const validateCouncilResult = (latest: any, news: any[], expectedIssueIds: string[]) => {
      if (!latest?.council) {
        throw new Error('Council pipeline did not create or return a council.');
      }
      if (latest.council.status !== 'completed') {
        throw new Error(`Council pipeline did not complete. Status: ${latest.council.status}`);
      }
      if (latest.council.dateKey !== dateKey) {
        throw new Error(`Council pipeline returned unexpected date key: ${latest.council.dateKey}`);
      }
      if (latest.council.issueIds.length === 0) {
        throw new Error('Council pipeline completed without selecting any issues.');
      }
      const selectedIssueIds = new Set(
        latest.council.issueIds.map((issueId: unknown) => String(issueId)),
      );
      const missingSeededIssueIds = expectedIssueIds.filter(
        (issueId) => !selectedIssueIds.has(issueId),
      );
      if (missingSeededIssueIds.length > 0) {
        throw new Error('Council pipeline did not select the seeded smoke issues.');
      }
      if (!latest.campusState) {
        throw new Error('Council pipeline completed without campus state.');
      }
      const missingArtifacts = latest.issues.filter(
        (issue: any) => !issue.decision || !issue.policyEffect || !issue.news,
      );
      if (missingArtifacts.length > 0) {
        throw new Error('Council pipeline completed with missing decisions, effects, or news.');
      }
      const missingMetricChange = latest.issues.filter((issue: any) => {
        const delta = issue.policyEffect?.delta ?? {};
        return !Object.values(delta).some((value) => typeof value === 'number' && value !== 0);
      });
      if (missingMetricChange.length > 0) {
        throw new Error('Council pipeline completed without metric changes.');
      }
      if (news.length === 0) {
        throw new Error('Council pipeline completed without campus news.');
      }
    };
    const cleanupResult: { resolved: number } = await ctx.runMutation(
      internal.testingCouncil.resolveSmokeTestIssues,
      { universityId },
    );
    const seedResult: { seeded: number; issueIds: Array<Id<'campusIssues'>> } =
      await ctx.runMutation(internal.testingCouncil.seedCouncilPipelineIssues, {
        universityId,
        runId,
      });
    const seededIssueIds = seedResult.issueIds.map((issueId) => String(issueId));
    await ctx.runAction(internal.campusCouncil.runDailyCouncilForTown, { universityId, dateKey });

    const latest: any = await ctx.runQuery(internal.campus.getLatestDailyCouncilInternal, {
      universityId,
    });
    const news: any[] = await ctx.runQuery(internal.campus.listCampusNewsInternal, {
      universityId,
      limit: 5,
    });
    validateCouncilResult(latest, news, seededIssueIds);
    const rankingRow = await loadRankingRow();

    return {
      universityId,
      seededIssues: seedResult.seeded,
      cleanedSmokeIssues: cleanupResult.resolved,
      councilId: latest.council._id,
      status: latest.council.status,
      issueCount: latest.council.issueIds.length,
      newsCount: news.length,
      campusState: latest.campusState,
      rankingRow,
    };
  },
});
