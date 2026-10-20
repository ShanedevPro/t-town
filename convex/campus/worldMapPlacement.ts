import type { SerializedPlayer } from '../aiTown/player';
import type { SerializedWorldMap } from '../aiTown/worldMap';
import { getLargestWalkableComponent } from '../aiTown/spawn';

type PlacementMap = Pick<SerializedWorldMap, 'width' | 'height' | 'objectTiles'>;

function findNearestWalkableTile(
  position: { x: number; y: number },
  playablePositions: readonly { x: number; y: number }[],
  occupiedTiles: Set<string>,
): { x: number; y: number } | null {
  const startX = Math.floor(position.x);
  const startY = Math.floor(position.y);
  let best: { x: number; y: number } | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;

  for (const candidate of playablePositions) {
    if (occupiedTiles.has(tileKey(candidate))) {
      continue;
    }
    const distance = Math.abs(candidate.x - startX) + Math.abs(candidate.y - startY);
    if (distance < bestDistance) {
      best = candidate;
      bestDistance = distance;
    }
  }
  return best;
}

function tileKey(position: { x: number; y: number }) {
  return `${Math.floor(position.x)},${Math.floor(position.y)}`;
}

export function relocatePlayersToWalkableMapTiles(
  players: SerializedPlayer[],
  map: PlacementMap,
): { players: SerializedPlayer[]; relocatedCount: number } {
  let relocatedCount = 0;
  const playablePositions = getLargestWalkableComponent(map);
  const playableTileKeys = new Set(playablePositions.map(tileKey));
  const isPlayable = (position: { x: number; y: number }) =>
    playableTileKeys.has(tileKey(position));
  const occupiedTiles = new Set(
    players
      .filter((player) => isPlayable(player.position))
      .map((player) => tileKey(player.position)),
  );
  const repairedPlayers = players.map((player) => {
    if (isPlayable(player.position)) {
      return player;
    }
    const position = findNearestWalkableTile(player.position, playablePositions, occupiedTiles);
    if (!position) {
      return player;
    }
    occupiedTiles.add(tileKey(position));
    relocatedCount += 1;
    const { pathfinding: _pathfinding, ...rest } = player;
    return {
      ...rest,
      position,
      speed: 0,
    };
  });
  return { players: repairedPlayers, relocatedCount };
}
