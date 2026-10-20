import { ConvexError } from 'convex/values';
import { DEFAULT_UNIVERSITY_ID } from '../campus/config';
import { MAX_HUMAN_PLAYERS, WORLD_HEARTBEAT_INTERVAL } from '../constants';
import type { SerializedWorld } from './world';
import type { SerializedWorldMap } from './worldMap';

export type WorldRuntimeStatus = 'running' | 'inactive' | 'stoppedByDeveloper';

export type WorldInputDecision =
  | { kind: 'accept' }
  | { kind: 'wake' }
  | { kind: 'markRunning' }
  | { kind: 'reject'; message: string };

export function decideWorldInputState(
  status: WorldRuntimeStatus,
  engineRunning: boolean,
): WorldInputDecision {
  if (status === 'stoppedByDeveloper') {
    return {
      kind: 'reject',
      message: 'This campus world is paused for maintenance.',
    };
  }
  if (status === 'inactive') {
    return engineRunning ? { kind: 'markRunning' } : { kind: 'wake' };
  }
  return engineRunning ? { kind: 'accept' } : { kind: 'wake' };
}

export function assertWorldCampusAccess(
  actorUniversityId: string | undefined,
  worldUniversityId: string | undefined,
  allowUnscopedDevelopmentAccess = false,
) {
  if (!actorUniversityId) {
    if (allowUnscopedDevelopmentAccess) {
      return;
    }
    throw new ConvexError('Sign in with a verified school email.');
  }
  const resolvedWorldUniversityId = worldUniversityId ?? DEFAULT_UNIVERSITY_ID;
  if (actorUniversityId !== resolvedWorldUniversityId) {
    throw new ConvexError('This world belongs to another university.');
  }
}

type PlayerWithHuman = {
  id: string;
  human?: string;
};

export type PublicPlayer<Player extends PlayerWithHuman> = Omit<Player, 'human'> & {
  isCurrentUser: boolean;
  isMine: boolean;
};

export function redactPlayerForClient<Player extends PlayerWithHuman>(
  player: Player,
  currentPlayerId?: string,
): PublicPlayer<Player> {
  const { human: _human, ...publicPlayer } = player;
  const isCurrentUser = player.id === currentPlayerId;
  return {
    ...publicPlayer,
    isCurrentUser,
    isMine: isCurrentUser,
  };
}

export function redactWorldForClient<World extends { players: PlayerWithHuman[] }>(
  world: World,
  currentPlayerId?: string,
): Omit<World, 'players'> & { players: Array<PublicPlayer<World['players'][number]>> } {
  return {
    ...world,
    players: world.players.map((player) => redactPlayerForClient(player, currentPlayerId)),
  };
}

export function redactWorldForVisitor(
  world: SerializedWorld,
  _excludedHumanIdentifier?: string,
): SerializedWorld {
  return redactWorldForPublicPreview(world);
}

/** Keep the shared NPC simulation visible without publishing legacy human avatars. */
export function redactWorldForPersonalCampus(world: SerializedWorld): SerializedWorld {
  const npcIds = new Set(world.agents.map((agent) => agent.playerId));
  const players = world.players.filter((player) => !player.human && npcIds.has(player.id));
  const visibleIds = new Set(players.map((player) => player.id));
  return {
    ...world,
    players,
    agents: world.agents.filter((agent) => visibleIds.has(agent.playerId)),
    conversations: world.conversations.filter(
      (conversation) =>
        visibleIds.has(conversation.creator) &&
        (!conversation.isTyping || visibleIds.has(conversation.isTyping.playerId)) &&
        (!conversation.lastMessage || visibleIds.has(conversation.lastMessage.author)) &&
        conversation.participants.every((participant) => visibleIds.has(participant.playerId)),
    ),
    historicalLocations: world.historicalLocations?.filter((location) =>
      visibleIds.has(location.playerId),
    ),
  };
}

export type PublicWorldPreview = SerializedWorld;

export function redactWorldForPublicPreview(world: SerializedWorld): PublicWorldPreview {
  const agentPlayerIds = new Set(world.agents.map(({ playerId }) => playerId));
  const visiblePlayers = world.players.filter(
    (player) => player.human === undefined && agentPlayerIds.has(player.id),
  );
  const visiblePlayerIds = new Set(visiblePlayers.map(({ id }) => id));
  return {
    nextId: world.nextId,
    conversations: [],
    players: visiblePlayers.map(({ id, lastInput, position, facing, speed }) => ({
      id,
      lastInput,
      position,
      facing,
      speed,
    })),
    agents: world.agents
      .filter(({ playerId }) => visiblePlayerIds.has(playerId))
      .map(({ id, playerId }) => ({
        id,
        playerId,
      })),
    ...(world.historicalLocations
      ? {
          historicalLocations: world.historicalLocations.filter(({ playerId }) =>
            visiblePlayerIds.has(playerId),
          ),
        }
      : {}),
  };
}

export function redactWorldMapForPublicPreview(worldMap: SerializedWorldMap): SerializedWorldMap {
  const {
    width,
    height,
    tileSetUrl,
    tileSetDimX,
    tileSetDimY,
    tileDim,
    bgTiles,
    objectTiles,
    animatedSprites,
  } = worldMap;
  return {
    width,
    height,
    tileSetUrl,
    tileSetDimX,
    tileSetDimY,
    tileDim,
    bgTiles,
    objectTiles,
    animatedSprites,
  };
}

export function filterPublicPreviewDescriptions<
  PlayerDescription extends {
    playerId: string;
    name: string;
    character: string;
    governanceRole?: string;
  },
>(publicWorld: PublicWorldPreview, playerDescriptions: readonly PlayerDescription[]) {
  const visiblePlayerIds = new Set(publicWorld.players.map(({ id }) => id));
  const visibleAgentIds = new Set(publicWorld.agents.map(({ id }) => id));
  return {
    playerDescriptions: playerDescriptions
      .filter(({ playerId }) => visiblePlayerIds.has(playerId))
      .map(({ playerId, name, character, governanceRole }) => ({
        playerId,
        name,
        description: '',
        character,
        ...(governanceRole ? { governanceRole } : {}),
      })),
    agentDescriptions: publicWorld.agents
      .filter(({ id }) => visibleAgentIds.has(id))
      .map(({ id }) => ({ agentId: id, identity: '', plan: '' })),
  };
}

export function filterVisibleVisitorDescriptions<
  PlayerDescription extends { playerId: string },
  AgentDescription extends { agentId: string },
>(
  visitorWorld: Pick<SerializedWorld, 'players' | 'agents'>,
  playerDescriptions: readonly PlayerDescription[],
  agentDescriptions: readonly AgentDescription[],
) {
  const visiblePlayerIds = new Set(visitorWorld.players.map((player) => player.id));
  const visibleAgentIds = new Set(visitorWorld.agents.map((agent) => agent.id));
  return {
    playerDescriptions: playerDescriptions.filter(({ playerId }) => visiblePlayerIds.has(playerId)),
    agentDescriptions: agentDescriptions.filter(({ agentId }) => visibleAgentIds.has(agentId)),
  };
}

export function shouldTouchPlayerPresence(
  lastInput: number,
  now: number,
  interval = WORLD_HEARTBEAT_INTERVAL,
) {
  return lastInput <= now - interval;
}

export function isObserverAtCapacity(
  players: readonly { human?: string }[],
  actorTokenIdentifier: string,
) {
  const hasPlayer = players.some((player) => player.human === actorTokenIdentifier);
  const humanPlayerCount = players.filter((player) => Boolean(player.human)).length;
  return !hasPlayer && humanPlayerCount >= MAX_HUMAN_PLAYERS;
}
