import { findResident } from '../../../data/campusResidents';
import { npcAppearanceByRole } from '../../../data/characterCatalog';
import { type GameId } from '../../../convex/aiTown/ids';
import { type CampusNpcRole } from '../../../data/campusResidents';
import { COLLISION_THRESHOLD, CONVERSATION_DISTANCE } from '../../../convex/constants';
import { type Id } from '../../../convex/_generated/dataModel';
import type { World } from '../../../convex/aiTown/world';

export function getNpcConversationToWatch(world: World, playerId: GameId<'players'>) {
  const player = world.players.get(playerId);
  if (!player) return undefined;
  const conversation = world.playerConversation(player);
  if (conversation?.participants.get(playerId)?.status.kind !== 'participating') return undefined;
  const npcIds = new Set([...world.agents.values()].map((agent) => agent.playerId));
  return conversation.participants.size === 2 &&
    [...conversation.participants.keys()].every(
      (id) => npcIds.has(id) && world.players.get(id)?.human === undefined,
    )
    ? conversation.id
    : undefined;
}

export type CampusNpcView = {
  universityId: string;
  role: CampusNpcRole;
  playerId: GameId<'players'>;
  name: string;
  character: string;
  portraitKey: string;
};

export type NpcInteractionState =
  | { kind: 'idle' }
  | {
      kind: 'approaching';
      npc: CampusNpcView;
      destination: MapPosition;
      movePending: boolean;
      movementRequestId?: string;
    }
  | {
      kind: 'failed';
      npc: CampusNpcView;
      message: string;
      pendingInputId?: Id<'inputs'>;
      destination?: MapPosition;
    };

export type MapPosition = { x: number; y: number };

export function distanceBetweenPositions(a: MapPosition, b: MapPosition) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

export function isNpcDestinationStale(destination: MapPosition, npcPosition: MapPosition) {
  return distanceBetweenPositions(destination, npcPosition) >= CONVERSATION_DISTANCE;
}

export function decideNpcApproachProgress({
  playerPosition,
  npcPosition,
  destination,
  movePending,
  hasPathfinding,
}: {
  playerPosition: MapPosition;
  npcPosition: MapPosition;
  destination: MapPosition;
  movePending: boolean;
  hasPathfinding: boolean;
}) {
  if (distanceBetweenPositions(playerPosition, npcPosition) < CONVERSATION_DISTANCE) {
    return 'talk' as const;
  }
  if (movePending) {
    return 'wait' as const;
  }
  if (hasPathfinding) {
    return 'wait' as const;
  }
  if (isNpcDestinationStale(destination, npcPosition)) {
    return 'retarget' as const;
  }
  return 'failed' as const;
}

export function hasObservedNpcMoveCommand(
  playerLastMovementRequestId: string | undefined,
  movementRequestId: string | undefined,
) {
  return movementRequestId === undefined || playerLastMovementRequestId === movementRequestId;
}

export function shouldSubmitNpcStop(lastStoppedGeneration: number, generation: number) {
  return generation > lastStoppedGeneration;
}

export function getNpcApproachDestination({
  npcPosition,
  playerPosition,
  isWorldBlocked,
  occupiedPositions = [],
}: {
  npcPosition: MapPosition;
  playerPosition: MapPosition;
  isWorldBlocked: (position: MapPosition) => boolean;
  occupiedPositions?: readonly MapPosition[];
}) {
  const npcTile = {
    x: Math.floor(npcPosition.x),
    y: Math.floor(npcPosition.y),
  };
  const candidates = [
    { x: npcTile.x + 1, y: npcTile.y },
    { x: npcTile.x - 1, y: npcTile.y },
    { x: npcTile.x, y: npcTile.y + 1 },
    { x: npcTile.x, y: npcTile.y - 1 },
  ]
    .filter(
      (candidate) =>
        distanceBetweenPositions(candidate, npcPosition) < CONVERSATION_DISTANCE &&
        !isWorldBlocked(candidate),
    )
    .sort(
      (a, b) =>
        distanceBetweenPositions(a, playerPosition) - distanceBetweenPositions(b, playerPosition),
    );
  const currentlyOpenCandidates = candidates.filter((candidate) =>
    occupiedPositions.every(
      (occupied) => distanceBetweenPositions(candidate, occupied) >= COLLISION_THRESHOLD,
    ),
  );
  // Prefer a free side now, but let the engine handle temporary crowding when
  // every otherwise valid side is occupied.
  return currentlyOpenCandidates[0] ?? candidates[0];
}

export function findNpcViewByPlayerId(
  npcViews: readonly CampusNpcView[],
  playerId: GameId<'players'>,
) {
  return npcViews.find((npc) => npc.playerId === playerId);
}

export function portraitKeyForRole(role: CampusNpcRole) {
  return role
    .toLowerCase()
    .replaceAll('&', 'and')
    .replaceAll(/[^a-z0-9]+/g, '-')
    .replaceAll(/(^-|-$)/g, '');
}

export function fallbackCharacterForRole(role: CampusNpcRole) {
  return (
    findResident(role)?.character ??
    npcAppearanceByRole[role as keyof typeof npcAppearanceByRole] ??
    'f1'
  );
}
