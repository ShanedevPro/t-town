import { v } from 'convex/values';
import { internal } from './_generated/api';
import { internalMutation, MutationCtx } from './_generated/server';
import { Doc, Id } from './_generated/dataModel';
import { Descriptions } from '../data/characters';
import { insertInput } from './aiTown/insertInput';
import { createEngine } from './aiTown/main';
import { ENGINE_ACTION_DURATION } from './constants';
import { seedDefaultCampusTown } from './campus/seed';
import { detectMismatchedLLMProvider } from './util/llm';
import {
  INIT_BOOTSTRAP_VERSION,
  buildInitBootstrapPlan,
  hasCompleteGovernanceMetadata,
  shouldInitializeWorldForLaunchStatus,
} from './initBootstrap';
import { getGovernanceNpcDescriptionsForUniversity } from './campus/npcs';
import {
  listConfiguredUniversityTownConfigs,
  resolveUniversityId,
} from './campus/universityRegistry';
import { getCampusWorldMapVersion, toSerializedCampusWorldMap } from './campus/worldMaps';
import { relocatePlayersToWalkableMapTiles } from './campus/worldMapPlacement';

const init = internalMutation({
  args: {
    numAgents: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    detectMismatchedLLMProvider();
    await seedDefaultCampusTown(ctx);
    const targetAgentCount = args.numAgents !== undefined ? args.numAgents : Descriptions.length;
    for (const config of listConfiguredUniversityTownConfigs().filter((candidate) =>
      candidate.universityId === 'thu_town' && shouldInitializeWorldForLaunchStatus(candidate.launchStatus),
    )) {
      const { worldStatus, engine } = await getOrCreateCampusWorld(ctx, config.universityId);
      await syncCampusWorldAgents(ctx, worldStatus, engine, targetAgentCount, config.universityId);
    }
  },
});
export default init;

async function syncCampusWorldAgents(
  ctx: MutationCtx,
  worldStatus: Doc<'worldStatus'>,
  engine: Doc<'engines'>,
  targetAgentCount: number,
  universityId: string,
) {
  const world = await ctx.db.get(worldStatus.worldId);
  if (!world) {
    throw new Error(`Invalid world ID: ${worldStatus.worldId}`);
  }
  if (universityId === 'thu_town') {
    // Engine input is idempotent and creates new IDs instead of renaming old slots.
    if (worldStatus.status === 'running') {
      await insertInput(ctx, worldStatus.worldId, 'syncResidentAgents', { universityId: 'thu_town' });
    }
    return;
  }
  const bootstrapPlan = buildInitBootstrapPlan({
    existingAgentCount: world.agents.length,
    targetAgentCount,
    worldInitVersion: worldStatus.initVersion,
  });
  const configuredGovernanceNpcs = getGovernanceNpcDescriptionsForUniversity(universityId);
  const expectedAgentCount = Math.min(targetAgentCount, configuredGovernanceNpcs.length);
  const targetRoles = configuredGovernanceNpcs
    .slice(0, Math.min(expectedAgentCount, world.agents.length))
    .map((description) => description.role);
  const storedPlayerDescriptions = await ctx.db
    .query('playerDescriptions')
    .withIndex('worldId', (q) => q.eq('worldId', worldStatus.worldId))
    .collect();
  const metadataComplete =
    world.agents.length >= expectedAgentCount &&
    hasCompleteGovernanceMetadata({
      agentPlayerIds: world.agents.map((agent) => agent.playerId),
      playerDescriptions: storedPlayerDescriptions,
      expectedRoles: targetRoles,
      universityId,
    });
  if (metadataComplete) {
    if (worldStatus.initVersion !== INIT_BOOTSTRAP_VERSION) {
      await ctx.db.patch(worldStatus._id, { initVersion: INIT_BOOTSTRAP_VERSION });
    }
    return;
  }
  if (worldStatus.status !== 'running') {
    console.warn(
      `Engine ${engine._id} is not active! Run "npx convex run testing:resumeInternal" to restart it.`,
    );
    return;
  }
  if (bootstrapPlan.shouldSyncGovernanceAgents || !metadataComplete) {
    for (const i of bootstrapPlan.syncPlan.descriptionIndexesToCreate) {
      await insertInput(ctx, worldStatus.worldId, 'createAgent', {
        descriptionIndex: i % Descriptions.length,
        universityId,
      });
    }
    // New agents must exist before their stable campus role metadata is applied.
    await insertInput(ctx, worldStatus.worldId, 'syncGovernanceAgents', {
      targetAgentCount,
      universityId,
    });
    // Do not mark the migration complete until a later init observes the
    // engine-persisted role metadata. Failed queued inputs therefore self-heal.
    if (worldStatus.initVersion !== undefined) {
      await ctx.db.patch(worldStatus._id, { initVersion: undefined });
    }
  }
}

export async function getOrCreateCampusWorld(ctx: MutationCtx, universityId: string) {
  const now = Date.now();
  const resolvedUniversityId = resolveUniversityId(universityId);
  const mapVersion = getCampusWorldMapVersion(resolvedUniversityId);

  let worldStatus = await ctx.db
    .query('worldStatus')
    .withIndex('byUniversityId', (q) => q.eq('universityId', resolvedUniversityId))
    .filter((q) => q.eq(q.field('isDefault'), true))
    .first();


  if (!worldStatus && resolvedUniversityId === 'thu_town') {
    const legacyDefaults = await ctx.db
      .query('worldStatus')
      .withIndex('byUniversityId', (q) => q.eq('universityId', undefined))
      .filter((q) => q.eq(q.field('isDefault'), true))
      .take(2);
    if (legacyDefaults.length > 1) {
      throw new Error('Multiple untagged default worlds require operator reconciliation.');
    }
    worldStatus = legacyDefaults[0] ?? null;
  }

  if (worldStatus) {
    await ctx.db.patch(worldStatus._id, {
      universityId: resolvedUniversityId,
      townId: 'ttown',
      mapVersion,
    });
    await syncWorldMap(
      ctx,
      worldStatus.worldId,
      resolvedUniversityId,
      worldStatus.mapVersion !== mapVersion,
    );
    worldStatus = (await ctx.db.get(worldStatus._id))!;
    const engine = (await ctx.db.get(worldStatus.engineId))!;
    return { worldStatus, engine };
  }

  const engineId = await createEngine(ctx);
  const engine = (await ctx.db.get(engineId))!;
  const worldId = await ctx.db.insert('worlds', {
    nextId: 0,
    agents: [],
    conversations: [],
    players: [],
  });
  const worldStatusId = await ctx.db.insert('worldStatus', {
    engineId: engineId,
    isDefault: true,
    lastViewed: now,
    mapVersion,
    status: 'running',
    universityId: resolvedUniversityId,
    townId: 'ttown',
    worldId: worldId,
  });
  worldStatus = (await ctx.db.get(worldStatusId))!;
  await syncWorldMap(ctx, worldId, resolvedUniversityId);
  await ctx.scheduler.runAfter(0, internal.aiTown.main.runStep, {
    worldId,
    generationNumber: engine.generationNumber,
    maxDuration: ENGINE_ACTION_DURATION,
  });
  return { worldStatus, engine };
}

/** Apply a map-only release without reseeding accounts or changing the NPC roster. */
export const syncCampusMap = internalMutation({
  args: { universityId: v.literal('thu_town'), dryRun: v.optional(v.boolean()) },
  handler: async (ctx, { universityId, dryRun }) => {
    const worldStatus = await ctx.db
      .query('worldStatus')
      .withIndex('byUniversityId', (q) => q.eq('universityId', universityId))
      .filter((q) => q.eq(q.field('isDefault'), true))
      .first();
    if (!worldStatus)
      throw new Error('Campus world must already exist before map synchronization.');
    const nextMap = toSerializedCampusWorldMap(universityId);
    const existingMap = await ctx.db
      .query('maps')
      .withIndex('worldId', (q) => q.eq('worldId', worldStatus.worldId))
      .unique();
    if (!existingMap) throw new Error('Campus map must exist before synchronization.');
    const changedTiles: { x: number; y: number }[] = [];
    for (let x = 0; x < nextMap.width; x++)
      for (let y = 0; y < nextMap.height; y++) {
        if (
          existingMap.objectTiles.some(
            (layer, index) => layer[x][y] !== nextMap.objectTiles[index]?.[x]?.[y],
          )
        )
          changedTiles.push({ x, y });
      }
    const world = await ctx.db.get(worldStatus.worldId);
    if (!world) throw new Error('Campus world was removed before synchronization.');
    const relocatedPlayers = relocatePlayersToWalkableMapTiles(
      world.players,
      nextMap,
    ).relocatedCount;
    const mapVersion = getCampusWorldMapVersion(universityId);
    if (dryRun)
      return {
        worldId: worldStatus.worldId,
        mapVersion,
        changedTiles,
        relocatedPlayers,
        dryRun: true,
      };
    await syncWorldMap(ctx, worldStatus.worldId, universityId);
    await ctx.db.patch(worldStatus._id, { mapVersion });
    return {
      worldId: worldStatus.worldId,
      mapVersion,
      changedTiles,
      relocatedPlayers,
      dryRun: false,
    };
  },
});

async function syncWorldMap(
  ctx: MutationCtx,
  worldId: Id<'worlds'>,
  universityId: string,
  forceReplace = false,
) {
  const map = toSerializedCampusWorldMap(universityId);
  const existing = await ctx.db
    .query('maps')
    .withIndex('worldId', (q) => q.eq('worldId', worldId))
    .unique();
  if (!existing) {
    await ctx.db.insert('maps', { worldId, ...map });
    await repairWorldPlayerPlacements(ctx, worldId, map);
    return;
  }
  const sameMapContract =
    existing.width === map.width &&
    existing.height === map.height &&
    existing.tileSetUrl === map.tileSetUrl &&
    existing.tileSetDimX === map.tileSetDimX &&
    existing.tileSetDimY === map.tileSetDimY &&
    existing.tileDim === map.tileDim;
  const sameObjectTiles = JSON.stringify(existing.objectTiles) === JSON.stringify(map.objectTiles);
  if (!forceReplace && sameMapContract && sameObjectTiles) {
    await repairWorldPlayerPlacements(ctx, worldId, map);
    return;
  }
  await ctx.db.replace(existing._id, { worldId, ...map });
  await repairWorldPlayerPlacements(ctx, worldId, map);
}

async function repairWorldPlayerPlacements(
  ctx: MutationCtx,
  worldId: Id<'worlds'>,
  map: ReturnType<typeof toSerializedCampusWorldMap>,
) {
  const world = await ctx.db.get(worldId);
  if (!world) {
    throw new Error(`Invalid world ID: ${worldId}`);
  }
  const { players, relocatedCount } = relocatePlayersToWalkableMapTiles(world.players, map);
  if (relocatedCount === 0) {
    return;
  }
  console.warn(`Relocated ${relocatedCount} players to walkable tiles after campus map sync.`);
  await ctx.db.patch(worldId, { players });
}
