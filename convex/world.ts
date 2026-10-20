import { assertTownWorldAccess, townProfile } from './schoolRegistry/town';
import { acceptedStudentAppearanceIds } from '../data/characterCatalog';
import { REACTION_COOLDOWN_MS } from '../data/characterReactions';
import { ConvexError, v } from 'convex/values';
import {
  DatabaseReader,
  internalMutation,
  internalQuery,
  MutationCtx,
  mutation,
  query,
  QueryCtx,
} from './_generated/server';
import type { Doc, Id } from './_generated/dataModel';
import { insertInput } from './aiTown/insertInput';
import { ENGINE_ACTION_DURATION, WORLD_HEARTBEAT_INTERVAL } from './constants';
import { playerId } from './aiTown/ids';
import { kickEngine, startEngine, stopEngine } from './aiTown/main';
import {
  buildStudentProfileDescription,
  getDisciplineFactionDisplayName,
  getStudentStageDisplayName,
  type StudentProfileFields,
  validateStudentProfileInput,
} from './campus/studentProfile';
import { DEFAULT_UNIVERSITY_ID } from './campus/config';
import { getActiveCampusNpcs } from './campus/npcs';
import {
  campusIdentityArgValidators,
  type CampusIdentityArgs,
  requireCampusActor,
  requireInvitedCampusActor,
} from './campus/identity';
import { resolveUniversityId } from './campus/universityRegistry';
import {
  engineInsertInput,
  engineInsertOrReplacePendingMovement,
  engineInsertOrReturnPendingLifecycleInput,
} from './engine/abstractGame';
import { authorizePublicWorldInput } from './aiTown/publicInputAuthorization';
import { shouldStopInactiveWorld } from './aiTown/worldIdle';
import {
  assertLegacyPlayerInputAllowed,
  isPersonalCampusEnabled,
  requirePersonalCampusProfile,
} from './campus/personalMode';
import {
  cleanupStaleCampusWorldPresence,
  latestCampusWorldPresenceAt,
  touchCampusWorldPresence,
} from './campus/worldPresence';
import {
  decideWorldInputState,
  filterPublicPreviewDescriptions,
  filterVisibleVisitorDescriptions,
  isObserverAtCapacity,
  redactPlayerForClient,
  redactWorldForClient,
  redactWorldForPersonalCampus,
  redactWorldForPublicPreview,
  redactWorldForVisitor,
  redactWorldMapForPublicPreview,
  shouldTouchPlayerPresence,
} from './aiTown/worldSecurity';

type WorldActor = {
  tokenIdentifier: string;
  universityId?: string;
  townId: 'ttown';
};

export const defaultWorldStatus = query({
  args: campusIdentityArgValidators,
  handler: async (ctx, args) => {
    const actor = await requireInvitedCampusActor(ctx, args);
    return await getWorldStatusForUniversity(ctx.db, actor.universityId);
  },
});

export const worldStatusForUniversity = query({
  args: {
    universityId: v.optional(v.string()),
    ...campusIdentityArgValidators,
  },
  handler: async (ctx, args) => {
    const actor = await requireInvitedCampusActor(ctx, args);
    const universityId = resolveUniversityId(args.universityId ?? actor.universityId);
    assertTownWorldAccess(actor, { universityId });
    return await getWorldStatusForUniversity(ctx.db, universityId);
  },
});

export const visitorWorldStatusForUniversity = query({
  args: {
    universityId: v.optional(v.string()),
    ...campusIdentityArgValidators,
  },
  handler: async (ctx, args) => {
    const actor = await requireCampusActor(ctx, args);
    const universityId = resolveUniversityId(args.universityId ?? actor.universityId);
    assertTownWorldAccess(actor, { universityId });
    const worldStatus = await getWorldStatusForUniversity(ctx.db, universityId);
    if (!worldStatus) return null;
    return {
      worldId: worldStatus.worldId,
      engineId: worldStatus.engineId,
      status: worldStatus.status,
    };
  },
});

const publicCampusIdValidator = v.literal('thu_town');
type PublicCampusId = 'thu_town';

export const publicWorldStatusForUniversity = query({
  args: {
    campusId: publicCampusIdValidator,
  },
  handler: async (ctx, args) => {
    const worldStatus = await getWorldStatusForUniversity(ctx.db, args.campusId);
    if (!worldStatus) return null;
    return {
      worldId: worldStatus.worldId,
      engineId: worldStatus.engineId,
      status: worldStatus.status,
    };
  },
});

export const worldStatusForUniversityInternal = internalQuery({
  args: {
    universityId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    return await getWorldStatusForUniversity(ctx.db, resolveUniversityId(args.universityId));
  },
});

export const stopInactiveWorlds = internalMutation({
  handler: async (ctx) => {
    const now = Date.now();
    const worlds = await ctx.db.query('worldStatus').collect();
    for (const worldStatus of worlds) {
      const latestPresenceAt = await latestCampusWorldPresenceAt(ctx, worldStatus.worldId);
      if (!shouldStopInactiveWorld(worldStatus, now, latestPresenceAt)) {
        continue;
      }
      console.log(`Stopping inactive world ${worldStatus._id}`);
      await ctx.db.patch(worldStatus._id, { status: 'inactive' });
      await stopEngine(ctx, worldStatus.worldId);
    }
  },
});

export const cleanupStaleWorldPresence = internalMutation({
  args: {},
  handler: async (ctx) => {
    return await cleanupStaleCampusWorldPresence(ctx, Date.now());
  },
});

export const restartDeadWorlds = internalMutation({
  handler: async (ctx) => {
    const now = Date.now();

    // Restart an engine if it hasn't run for 2x its action duration.
    const engineTimeout = now - ENGINE_ACTION_DURATION * 2;
    const worlds = await ctx.db.query('worldStatus').collect();
    for (const worldStatus of worlds) {
      if (worldStatus.status !== 'running') {
        continue;
      }
      const engine = await ctx.db.get(worldStatus.engineId);
      if (!engine) {
        throw new Error(`Invalid engine ID: ${worldStatus.engineId}`);
      }
      if (engine.currentTime && engine.currentTime < engineTimeout) {
        console.warn(`Restarting dead engine ${engine._id}...`);
        await kickEngine(ctx, worldStatus.worldId);
      }
    }
  },
});

export const userStatus = query({
  args: {
    worldId: v.id('worlds'),
    ...campusIdentityArgValidators,
  },
  handler: async (ctx, args) => {
    const { world, actor } = await loadAuthorizedWorld(ctx, args.worldId, args);
    return {
      currentPlayerId:
        world.players.find((player) => player.human === actor.tokenIdentifier)?.id ?? null,
    };
  },
});

export const currentPlayer = query({
  args: {
    worldId: v.id('worlds'),
    ...campusIdentityArgValidators,
  },
  handler: async (ctx, args) => {
    const { world, actor } = await loadAuthorizedWorld(ctx, args.worldId, args);
    const player = world.players.find((candidate) => candidate.human === actor.tokenIdentifier);
    return player ? redactPlayerForClient(player, player.id) : null;
  },
});

export const joinWorld = mutation({
  args: {
    worldId: v.id('worlds'),
    universityId: v.optional(v.string()),
    ...campusIdentityArgValidators,
  },
  handler: async (ctx, args) => {
    const world = await ctx.db.get(args.worldId);
    if (!world) {
      throw new ConvexError(`Invalid world ID: ${args.worldId}`);
    }
    const actor = await resolveWorldActor(ctx, args);
    const worldStatus = await ctx.db
      .query('worldStatus')
      .withIndex('worldId', (q) => q.eq('worldId', world._id))
      .unique();
    if (!worldStatus) {
      throw new ConvexError(`Invalid world ID: ${args.worldId}`);
    }
    assertActorCanAccessWorld(actor, worldStatus);
    assertLegacyPlayerInputAllowed();
    const engine = await ctx.db.get(worldStatus.engineId);
    if (!engine) {
      throw new ConvexError(`Invalid engine ID: ${worldStatus.engineId}`);
    }
    const now = Date.now();
    if (
      worldStatus.lastViewed === undefined ||
      worldStatus.lastViewed < now - WORLD_HEARTBEAT_INTERVAL / 2
    ) {
      await ctx.db.patch(worldStatus._id, { lastViewed: now });
    }
    await applyWorldInputDecision(ctx, worldStatus, engine.running);
    const existingPlayer = world.players.find((player) => player.human === actor.tokenIdentifier);
    const pendingJoin = await ctx.db
      .query('inputs')
      .withIndex('byEngineOwnerName', (q) =>
        q
          .eq('engineId', engine._id)
          .eq('ownerTokenIdentifier', actor.tokenIdentifier)
          .eq('name', 'join'),
      )
      .order('desc')
      .filter((q) => q.eq(q.field('returnValue'), undefined))
      .first();
    if (pendingJoin) {
      return pendingJoin._id;
    }
    const universityId = actor.universityId ?? resolveUniversityId(args.universityId);
    const savedProfile = await townProfile(ctx.db, actor.tokenIdentifier);
    if (!savedProfile) {
      throw new ConvexError({
        code: 'PROFILE_REQUIRED',
        message: 'Create your student profile before joining the town.',
      });
    }

    let profile: StudentProfileFields;
    try {
      profile = validateStudentProfileInput(savedProfile, acceptedStudentAppearanceIds);
    } catch (error) {
      throw new ConvexError(error instanceof Error ? error.message : 'Invalid student profile');
    }

    if (existingPlayer) {
      const description = await ctx.db
        .query('playerDescriptions')
        .withIndex('worldId', (q) => q.eq('worldId', world._id))
        .filter((q) => q.eq(q.field('playerId'), existingPlayer.id))
        .unique();
      if (description?.character === profile.avatar) return null;
      return await insertInput(
        ctx,
        world._id,
        'setPlayerAppearance',
        {
          playerId: existingPlayer.id,
          tokenIdentifier: actor.tokenIdentifier,
          character: profile.avatar,
        },
        actor.tokenIdentifier,
      );
    }

    const town = await ctx.db
      .query('universityTowns')
      .withIndex('byUniversityId', (q) => q.eq('universityId', profile.universityId))
      .unique();
    const description = buildStudentProfileDescription(profile, {
      universityShortName: town?.shortName ?? profile.universityId,
      disciplineFactionDisplayName: getDisciplineFactionDisplayName(profile.disciplineFaction),
      studentStageDisplayName: getStudentStageDisplayName(profile.studentStage),
    });

    const lifecycleInput = await engineInsertOrReturnPendingLifecycleInput(
      ctx,
      worldStatus.engineId,
      'join',
      {
        name: profile.nickname,
        character: profile.avatar,
        description,
        tokenIdentifier: actor.tokenIdentifier,
      },
      actor.tokenIdentifier,
      universityId,
    );
    if (lifecycleInput.status === 'quotaLimited') {
      throw new ConvexError({
        code: 'LIFECYCLE_RATE_LIMITED',
        message: 'Too many world lifecycle requests. Try again shortly.',
      });
    }
    return lifecycleInput.inputId;
  },
});

export const leaveWorld = mutation({
  args: {
    worldId: v.id('worlds'),
    ...campusIdentityArgValidators,
  },
  handler: async (ctx, args) => {
    const { world, worldStatus, actor } = await loadAuthorizedWorld(ctx, args.worldId, args);
    const existingPlayer = world.players.find((p) => p.human === actor.tokenIdentifier);
    if (!existingPlayer) {
      return null;
    }
    if (worldStatus.status === 'stoppedByDeveloper') {
      return null;
    }
    const engine = await ctx.db.get(worldStatus.engineId);
    if (!engine) {
      throw new Error(`Invalid engine ID: ${worldStatus.engineId}`);
    }
    await applyWorldInputDecision(ctx, worldStatus, engine.running);
    const lifecycleInput = await engineInsertOrReturnPendingLifecycleInput(
      ctx,
      worldStatus.engineId,
      'leave',
      {
        playerId: existingPlayer.id,
      },
      actor.tokenIdentifier,
      resolveUniversityId(worldStatus.universityId ?? actor.universityId),
    );
    if (lifecycleInput.status === 'quotaLimited') {
      throw new ConvexError({
        code: 'LIFECYCLE_RATE_LIMITED',
        message: 'Too many world lifecycle requests. Try again shortly.',
      });
    }
    return lifecycleInput.inputId;
  },
});

async function resolveWorldActor(
  ctx: Parameters<typeof requireInvitedCampusActor>[0],
  args: CampusIdentityArgs & { universityId?: string },
): Promise<WorldActor> {
  const actor = await requireInvitedCampusActor(ctx, args);
  return {
    tokenIdentifier: actor.tokenIdentifier,
    universityId: actor.universityId,
    townId: actor.townId,
  };
}

function assertActorCanAccessWorld(
  actor: Pick<WorldActor, 'townId'>,
  worldStatus: { universityId?: string },
) {
  assertTownWorldAccess(actor, worldStatus);
}

export const sendWorldInput = mutation({
  args: {
    engineId: v.id('engines'),
    name: v.string(),
    args: v.any(),
    ...campusIdentityArgValidators,
  },
  handler: async (ctx, args) => {
    const worldStatus = await ctx.db
      .query('worldStatus')
      .withIndex('byEngineId', (q) => q.eq('engineId', args.engineId))
      .unique();
    if (!worldStatus) {
      throw new Error(`Invalid engine ID: ${args.engineId}`);
    }
    const world = await ctx.db.get(worldStatus.worldId);
    if (!world) {
      throw new Error(`Invalid world ID: ${worldStatus.worldId}`);
    }
    const actor = await requireInvitedCampusActor(ctx, args);
    assertTownWorldAccess(actor, worldStatus);
    assertLegacyPlayerInputAllowed();
    const authorization = authorizePublicWorldInput({
      world,
      actorTokenIdentifier: actor.tokenIdentifier,
      allowSimulatedIdentity: false,
      name: args.name,
      args: args.args,
    });
    const engine = await ctx.db.get(worldStatus.engineId);
    if (!engine) {
      throw new Error(`Invalid engine ID: ${worldStatus.engineId}`);
    }
    await applyWorldInputDecision(ctx, worldStatus, engine.running);
    if (args.name === 'moveTo' && 'destination' in authorization.inputArgs) {
      const movement = await engineInsertOrReplacePendingMovement(
        ctx,
        args.engineId,
        authorization.inputArgs,
        authorization.ownerTokenIdentifier,
        resolveUniversityId(worldStatus.universityId ?? actor.universityId),
      );
      if (movement.status === 'rateLimited' || movement.status === 'quotaLimited') {
        throw new ConvexError({
          code: 'MOVEMENT_RATE_LIMITED',
          message: 'Too many movement updates. Try again shortly.',
        });
      }
      if (movement.status === 'replaced') {
        await kickEngine(ctx, worldStatus.worldId);
      }
      return movement.inputId;
    }
    const latestReaction = await ctx.db
      .query('inputs')
      .withIndex('byEngineOwnerName', (q) => q.eq('engineId', args.engineId)
        .eq('ownerTokenIdentifier', authorization.ownerTokenIdentifier).eq('name', 'react'))
      .order('desc')
      .first();
    if (latestReaction && Date.now() - latestReaction._creationTime < REACTION_COOLDOWN_MS) {
      throw new ConvexError({ code: 'REACTION_RATE_LIMITED', message: 'Wait two seconds before reacting again.' });
    }
    return await engineInsertInput(
      ctx,
      args.engineId,
      args.name,
      authorization.inputArgs,
      authorization.ownerTokenIdentifier,
    );
  },
});

export const touchPlayerPresence = mutation({
  args: {
    worldId: v.id('worlds'),
    ...campusIdentityArgValidators,
  },
  handler: async (ctx, args) => {
    if (isPersonalCampusEnabled()) {
      const { worldStatus, actor } = await loadAuthorizedWorldMetadata(ctx, args.worldId, args);
      const universityId = resolveUniversityId(worldStatus.universityId ?? actor.universityId);
      await requirePersonalCampusProfile(ctx.db, actor.tokenIdentifier, universityId);
      if (worldStatus.status === 'stoppedByDeveloper') {
        return {
          status: worldStatus.status,
          touched: false,
          currentPlayerId: null,
        };
      }
      const now = Date.now();
      const presence = await touchCampusWorldPresence(ctx, {
        worldId: worldStatus.worldId,
        universityId,
        tokenIdentifier: actor.tokenIdentifier,
        now,
      });
      if (worldStatus.status === 'running') {
        return {
          status: 'running' as const,
          touched: presence.touched,
          currentPlayerId: null,
        };
      }
      const engine = await ctx.db.get(worldStatus.engineId);
      if (!engine) {
        throw new Error(`Invalid engine ID: ${worldStatus.engineId}`);
      }
      await applyWorldInputDecision(ctx, worldStatus, engine.running);
      return {
        status: 'running' as const,
        touched: presence.touched,
        currentPlayerId: null,
      };
    }

    const { world, worldStatus, actor } = await loadAuthorizedWorld(ctx, args.worldId, args);
    const currentPlayer = world.players.find(
      (candidate) => candidate.human === actor.tokenIdentifier,
    );
    const isObserver = isObserverAtCapacity(world.players, actor.tokenIdentifier);
    if (!currentPlayer && !isObserver) {
      return {
        status: worldStatus.status,
        touched: false,
        currentPlayerId: null,
      };
    }
    if (worldStatus.status === 'stoppedByDeveloper') {
      return {
        status: worldStatus.status,
        touched: false,
        currentPlayerId: currentPlayer?.id ?? null,
      };
    }

    const now = Date.now();
    if (
      worldStatus.lastViewed === undefined ||
      worldStatus.lastViewed < now - WORLD_HEARTBEAT_INTERVAL / 2
    ) {
      await ctx.db.patch(worldStatus._id, { lastViewed: now });
    }
    const engine = await ctx.db.get(worldStatus.engineId);
    if (!engine) {
      throw new Error(`Invalid engine ID: ${worldStatus.engineId}`);
    }
    await applyWorldInputDecision(ctx, worldStatus, engine.running);
    if (isObserver) {
      return {
        status: 'running' as const,
        touched: false,
        currentPlayerId: null,
      };
    }
    if (!currentPlayer) {
      throw new Error('Authorized world presence was not found.');
    }
    if (!shouldTouchPlayerPresence(currentPlayer.lastInput, now)) {
      return {
        status: 'running' as const,
        touched: false,
        currentPlayerId: currentPlayer.id,
      };
    }
    const lifecycleInput = await engineInsertOrReturnPendingLifecycleInput(
      ctx,
      worldStatus.engineId,
      'touchPresence',
      { playerId: currentPlayer.id },
      actor.tokenIdentifier,
      resolveUniversityId(worldStatus.universityId ?? actor.universityId),
    );
    if (lifecycleInput.status === 'quotaLimited') {
      throw new ConvexError({
        code: 'LIFECYCLE_RATE_LIMITED',
        message: 'Too many world lifecycle requests. Try again shortly.',
      });
    }
    return {
      status: 'running' as const,
      touched: lifecycleInput.status === 'inserted',
      currentPlayerId: currentPlayer.id,
    };
  },
});

export const worldState = query({
  args: {
    worldId: v.id('worlds'),
    ...campusIdentityArgValidators,
  },
  handler: async (ctx, args) => {
    const { world, worldStatus, actor } = await loadAuthorizedWorld(ctx, args.worldId, args);
    const engine = await ctx.db.get(worldStatus.engineId);
    if (!engine) {
      throw new Error(`Invalid engine ID: ${worldStatus.engineId}`);
    }
    const currentPlayerId = world.players.find(
      (candidate) => candidate.human === actor.tokenIdentifier,
    )?.id;
    return {
      world: redactWorldForClient(
        isPersonalCampusEnabled() ? redactWorldForPersonalCampus(world) : world,
        isPersonalCampusEnabled() ? undefined : currentPlayerId,
      ),
      engine,
      personalMode: isPersonalCampusEnabled(),
      currentPlayerId: isPersonalCampusEnabled() ? null : (currentPlayerId ?? null),
    };
  },
});

export const gameDescriptions = query({
  args: {
    worldId: v.id('worlds'),
    ...campusIdentityArgValidators,
  },
  handler: async (ctx, args) => {
    const { worldStatus } = await loadAuthorizedWorldMetadata(ctx, args.worldId, args);
    const playerDescriptions = await ctx.db
      .query('playerDescriptions')
      .withIndex('worldId', (q) => q.eq('worldId', args.worldId))
      .collect();
    const agentDescriptions = await ctx.db
      .query('agentDescriptions')
      .withIndex('worldId', (q) => q.eq('worldId', args.worldId))
      .collect();
    const worldMap = await ctx.db
      .query('maps')
      .withIndex('worldId', (q) => q.eq('worldId', args.worldId))
      .first();
    if (!worldMap) {
      throw new Error(`No map for world: ${args.worldId}`);
    }
    const universityId = resolveUniversityId(worldStatus.universityId);
    const npcRoles = new Set(
      getActiveCampusNpcs(universityId).map((npc) => npc.role as string),
    );
    return {
      worldMap,
      playerDescriptions: isPersonalCampusEnabled()
        ? playerDescriptions.filter(
            (description) =>
              description.governanceRole !== undefined &&
              npcRoles.has(description.governanceRole) &&
              (description.universityId === undefined || description.universityId === universityId),
          )
        : playerDescriptions,
      agentDescriptions,
    };
  },
});

export const visitorWorldState = query({
  args: {
    worldId: v.id('worlds'),
    ...campusIdentityArgValidators,
  },
  handler: async (ctx, args) => {
    const { world, worldStatus, actor } = await loadVisitorWorld(ctx, args.worldId, args);
    const engine = await ctx.db.get(worldStatus.engineId);
    if (!engine) {
      throw new Error(`Invalid engine ID: ${worldStatus.engineId}`);
    }
    return {
      world: redactWorldForVisitor(world, actor.tokenIdentifier),
      engine,
      currentPlayerId: null,
    };
  },
});

export const visitorGameDescriptions = query({
  args: {
    worldId: v.id('worlds'),
    ...campusIdentityArgValidators,
  },
  handler: async (ctx, args) => {
    const { world, actor } = await loadVisitorWorld(ctx, args.worldId, args);
    const visitorWorld = redactWorldForVisitor(world, actor.tokenIdentifier);
    const playerDescriptions = await ctx.db
      .query('playerDescriptions')
      .withIndex('worldId', (q) => q.eq('worldId', args.worldId))
      .collect();
    const agentDescriptions = await ctx.db
      .query('agentDescriptions')
      .withIndex('worldId', (q) => q.eq('worldId', args.worldId))
      .collect();
    const worldMap = await ctx.db
      .query('maps')
      .withIndex('worldId', (q) => q.eq('worldId', args.worldId))
      .first();
    if (!worldMap) {
      throw new Error(`No map for world: ${args.worldId}`);
    }
    const visibleDescriptions = filterVisibleVisitorDescriptions(
      visitorWorld,
      playerDescriptions,
      agentDescriptions,
    );
    return {
      worldMap,
      playerDescriptions: visibleDescriptions.playerDescriptions.map(
        ({ playerId, name, character }) => ({
          playerId,
          name,
          description: '',
          character,
        }),
      ),
      agentDescriptions: visibleDescriptions.agentDescriptions.map(({ agentId }) => ({
        agentId,
        identity: '',
        plan: '',
      })),
    };
  },
});

export const publicWorldState = query({
  args: {
    campusId: publicCampusIdValidator,
  },
  handler: async (ctx, args) => {
    const loaded = await loadPublicWorld(ctx, args.campusId);
    if (!loaded) return null;
    const engine = await ctx.db.get(loaded.worldStatus.engineId);
    if (!engine) {
      throw new Error(`Invalid engine ID: ${loaded.worldStatus.engineId}`);
    }
    return {
      world: redactWorldForPublicPreview(loaded.world),
      engine: {
        running: engine.running,
        ...(engine.currentTime !== undefined ? { currentTime: engine.currentTime } : {}),
        ...(engine.lastStepTs !== undefined ? { lastStepTs: engine.lastStepTs } : {}),
      },
      currentPlayerId: null,
    };
  },
});

export const publicGameDescriptions = query({
  args: {
    campusId: publicCampusIdValidator,
  },
  handler: async (ctx, args) => {
    const loaded = await loadPublicWorld(ctx, args.campusId);
    if (!loaded) return null;
    const publicWorld = redactWorldForPublicPreview(loaded.world);
    const playerDescriptions = await ctx.db
      .query('playerDescriptions')
      .withIndex('worldId', (q) => q.eq('worldId', loaded.world._id))
      .collect();
    const worldMap = await ctx.db
      .query('maps')
      .withIndex('worldId', (q) => q.eq('worldId', loaded.world._id))
      .first();
    if (!worldMap) {
      throw new Error(`No map for world: ${loaded.world._id}`);
    }
    return {
      worldMap: redactWorldMapForPublicPreview(worldMap),
      ...filterPublicPreviewDescriptions(publicWorld, playerDescriptions),
    };
  },
});

export const previousConversation = query({
  args: {
    worldId: v.id('worlds'),
    playerId,
    ...campusIdentityArgValidators,
  },
  handler: async (ctx, args) => {
    const { world, actor } = await loadAuthorizedWorld(ctx, args.worldId, args);
    const actorPlayer = world.players.find(
      (candidate) => candidate.human === actor.tokenIdentifier,
    );
    if (!actorPlayer) {
      return null;
    }

    // Walk the player's history in descending order, looking for a nonempty
    // conversation.
    const members = ctx.db
      .query('participatedTogether')
      .withIndex('edge', (q) =>
        q.eq('worldId', args.worldId).eq('player1', actorPlayer.id).eq('player2', args.playerId),
      )
      .order('desc');

    for await (const member of members) {
      const conversation = await ctx.db
        .query('archivedConversations')
        .withIndex('worldId', (q) => q.eq('worldId', args.worldId).eq('id', member.conversationId))
        .unique();
      if (!conversation) {
        throw new Error(`Invalid conversation ID: ${member.conversationId}`);
      }
      if (conversation.numMessages > 0) {
        return conversation;
      }
    }
    return null;
  },
});

async function loadAuthorizedWorld(
  ctx: Pick<QueryCtx | MutationCtx, 'auth' | 'db'>,
  worldId: Id<'worlds'>,
  identityArgs: CampusIdentityArgs,
) {
  const world = await ctx.db.get(worldId);
  if (!world) {
    throw new Error(`Invalid world ID: ${worldId}`);
  }
  const worldStatus = await ctx.db
    .query('worldStatus')
    .withIndex('worldId', (q) => q.eq('worldId', world._id))
    .unique();
  if (!worldStatus) {
    throw new Error(`Invalid world status ID: ${world._id}`);
  }
  const actor = await requireInvitedCampusActor(ctx, identityArgs);
  assertTownWorldAccess(actor, worldStatus);
  return { world, worldStatus, actor };
}

async function loadAuthorizedWorldMetadata(
  ctx: Pick<QueryCtx | MutationCtx, 'auth' | 'db'>,
  worldId: Id<'worlds'>,
  identityArgs: CampusIdentityArgs,
) {
  // The status record owns campus authorization. Reading the moving world here
  // would rerun all map/description reads on every simulation update.
  const worldStatus = await ctx.db
    .query('worldStatus')
    .withIndex('worldId', (q) => q.eq('worldId', worldId))
    .unique();
  if (!worldStatus) throw new Error(`Invalid world status ID: ${worldId}`);
  const actor = await requireInvitedCampusActor(ctx, identityArgs);
  assertTownWorldAccess(actor, worldStatus);
  return { worldStatus, actor };
}

async function loadVisitorWorld(
  ctx: Pick<QueryCtx, 'auth' | 'db'>,
  worldId: Id<'worlds'>,
  identityArgs: CampusIdentityArgs,
) {
  const world = await ctx.db.get(worldId);
  if (!world) {
    throw new Error(`Invalid world ID: ${worldId}`);
  }
  const worldStatus = await ctx.db
    .query('worldStatus')
    .withIndex('worldId', (q) => q.eq('worldId', world._id))
    .unique();
  if (!worldStatus) {
    throw new Error(`Invalid world status ID: ${world._id}`);
  }
  const actor = await requireCampusActor(ctx, identityArgs);
  assertTownWorldAccess(actor, worldStatus);
  return { world, worldStatus, actor };
}

async function loadPublicWorld(ctx: Pick<QueryCtx, 'db'>, campusId: PublicCampusId) {
  const worldStatus = await getWorldStatusForUniversity(ctx.db, campusId);
  if (!worldStatus) {
    return null;
  }
  const world = await ctx.db.get(worldStatus.worldId);
  if (!world) {
    throw new Error(`Invalid world ID: ${worldStatus.worldId}`);
  }
  return { world, worldStatus };
}

async function applyWorldInputDecision(
  ctx: MutationCtx,
  worldStatus: Doc<'worldStatus'>,
  engineRunning: boolean,
) {
  const decision = decideWorldInputState(worldStatus.status, engineRunning);
  if (decision.kind === 'reject') {
    throw new ConvexError({
      code: 'WORLD_MAINTENANCE',
      message: decision.message,
    });
  }
  if (decision.kind === 'markRunning') {
    await ctx.db.patch(worldStatus._id, { status: 'running' });
    return;
  }
  if (decision.kind === 'wake') {
    if (worldStatus.status !== 'running') {
      await ctx.db.patch(worldStatus._id, { status: 'running' });
    }
    await startEngine(ctx, worldStatus.worldId);
  }
}

async function getWorldStatusForUniversity(db: DatabaseReader, universityId: string) {
  const worldStatus = await db
    .query('worldStatus')
    .withIndex('byUniversityId', (q) => q.eq('universityId', universityId))
    .filter((q) => q.eq(q.field('isDefault'), true))
    .first();
  if (worldStatus) {
    return worldStatus;
  }

  return null; // Never adopt an old, unscoped default simulation.

}
