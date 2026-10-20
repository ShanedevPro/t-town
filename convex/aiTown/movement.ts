import { movementSpeed } from '../../data/characters';
import { COLLISION_THRESHOLD } from '../constants';
import { compressPath, distance, manhattanDistance, pointsEqual } from '../util/geometry';
import { MinHeap } from '../util/minheap';
import { Path, Point, Vector } from '../util/types';
import type { Game } from './game';

export type MovementContext = Pick<Game, 'world' | 'worldMap'>;
import { GameId } from './ids';
import { Player } from './player';
import { WorldMap } from './worldMap';

type PathCandidate = {
  position: Point;
  facing?: Vector;
  t: number;
  length: number;
  cost: number;
  prev?: PathCandidate;
};

type RouteSearchResult = {
  path: Path;
  destination: Point;
  exact: boolean;
};

export const humanNpcApproachMovementSpeed = movementSpeed * 3;

export function stopPlayer(player: Player) {
  delete player.pathfinding;
  player.speed = 0;
}

export function movePlayer(
  game: MovementContext,
  now: number,
  player: Player,
  destination: Point,
  allowInConversation?: boolean,
  approachTargetPlayerId?: GameId<'players'>,
  ignoreNpcCollisions?: boolean,
) {
  if (Math.floor(destination.x) !== destination.x || Math.floor(destination.y) !== destination.y) {
    throw new Error(`Non-integral destination: ${JSON.stringify(destination)}`);
  }
  const { position } = player;
  // Close enough to current position or destination => no-op.
  if (pointsEqual(position, destination)) {
    return;
  }
  // Don't allow players in a conversation to move.
  const inConversation = [...game.world.conversations.values()].some(
    (c) => c.participants.get(player.id)?.status.kind === 'participating',
  );
  if (inConversation && !allowInConversation) {
    throw new Error(`Can't move when in a conversation. Leave the conversation first!`);
  }
  player.pathfinding = {
    destination: destination,
    approachTargetPlayerId,
    ignoreNpcCollisions: ignoreNpcCollisions || undefined,
    started: now,
    state: {
      kind: 'needsPath',
    },
  };
  return;
}

export function findRoute(game: MovementContext, now: number, player: Player, destination: Point) {
  const approachTargetPlayerId = player.pathfinding?.approachTargetPlayerId;
  const ignoredNpcPlayerIds = player.pathfinding?.ignoreNpcCollisions ? npcPlayerIds(game) : [];
  const result = searchRoute(game, now, player, [destination], {
    allowPartial: true,
    ignoredPlayerIds: approachTargetPlayerId
      ? [...ignoredNpcPlayerIds, approachTargetPlayerId as GameId<'players'>]
      : ignoredNpcPlayerIds,
  });
  if (!result) {
    return null;
  }
  return {
    path: result.path,
    newDestination: result.exact ? null : result.destination,
  };
}

export function npcPlayerIds(game: MovementContext): GameId<'players'>[] {
  return [...(game.world.agents?.values() ?? [])].map((agent) => agent.playerId);
}

export function findExactRouteToAny(
  game: MovementContext,
  now: number,
  player: Player,
  destinations: readonly Point[],
  ignoredPlayerIds: readonly GameId<'players'>[] = [],
) {
  const result = searchRoute(game, now, player, destinations, {
    allowPartial: false,
    ignoredPlayerIds,
  });
  if (!result) {
    return null;
  }
  return { path: result.path, destination: result.destination };
}

export function findNpcApproachRoute(
  game: MovementContext,
  now: number,
  player: Player,
  destinations: readonly Point[],
  ignoredPlayerIds: readonly GameId<'players'>[] = [],
) {
  return searchRoute(game, now, player, destinations, {
    allowPartial: true,
    ignoredPlayerIds,
  });
}

function searchRoute(
  game: MovementContext,
  now: number,
  player: Player,
  destinations: readonly Point[],
  options: {
    allowPartial: boolean;
    ignoredPlayerIds: readonly GameId<'players'>[];
  },
): RouteSearchResult | null {
  if (destinations.length === 0) {
    return null;
  }
  const minDistances: PathCandidate[][] = [];
  const routeMovementSpeed =
    player.human && player.pathfinding?.approachTargetPlayerId
      ? humanNpcApproachMovementSpeed
      : movementSpeed;
  const ignoredPlayerIds = new Set<GameId<'players'>>([player.id, ...options.ignoredPlayerIds]);
  const otherPlayerPositions = [...game.world.players.values()]
    .filter((candidate) => !ignoredPlayerIds.has(candidate.id))
    .map((candidate) => candidate.position);
  const remainingDistance = (position: Point) =>
    Math.min(...destinations.map((destination) => manhattanDistance(position, destination)));
  const isDestination = (position: Point) =>
    destinations.some((destination) => pointsEqual(position, destination));
  const explore = (current: PathCandidate): Array<PathCandidate> => {
    const { x, y } = current.position;
    const neighbors = [];

    // If we're not on a grid point, first try to move horizontally
    // or vertically to a grid point. Note that this can create very small
    // deltas between the current position and the nearest grid point so
    // be careful to preserve the `facing` vectors rather than trying to
    // derive them anew.
    if (x !== Math.floor(x)) {
      neighbors.push(
        { position: { x: Math.floor(x), y }, facing: { dx: -1, dy: 0 } },
        { position: { x: Math.floor(x) + 1, y }, facing: { dx: 1, dy: 0 } },
      );
    }
    if (y !== Math.floor(y)) {
      neighbors.push(
        { position: { x, y: Math.floor(y) }, facing: { dx: 0, dy: -1 } },
        { position: { x, y: Math.floor(y) + 1 }, facing: { dx: 0, dy: 1 } },
      );
    }
    // Otherwise, just move to adjacent grid points.
    if (x == Math.floor(x) && y == Math.floor(y)) {
      neighbors.push(
        { position: { x: x + 1, y }, facing: { dx: 1, dy: 0 } },
        { position: { x: x - 1, y }, facing: { dx: -1, dy: 0 } },
        { position: { x, y: y + 1 }, facing: { dx: 0, dy: 1 } },
        { position: { x, y: y - 1 }, facing: { dx: 0, dy: -1 } },
      );
    }
    const next = [];
    for (const { position, facing } of neighbors) {
      const segmentLength = distance(current.position, position);
      const length = current.length + segmentLength;
      if (
        blockedWithPositions(position, otherPlayerPositions, game.worldMap) ||
        segmentBlockedWithPositions(current.position, position, otherPlayerPositions)
      ) {
        continue;
      }
      const remaining = remainingDistance(position);
      const path = {
        position,
        facing,
        // Movement speed is in tiles per second.
        t: current.t + (segmentLength / routeMovementSpeed) * 1000,
        length,
        cost: length + remaining,
        prev: current,
      };
      const existingMin = minDistances[position.y]?.[position.x];
      if (existingMin && existingMin.cost <= path.cost) {
        continue;
      }
      minDistances[position.y] ??= [];
      minDistances[position.y][position.x] = path;
      next.push(path);
    }
    return next;
  };

  const startingLocation = player.position;
  const startingPosition = { x: startingLocation.x, y: startingLocation.y };
  let current: PathCandidate | undefined = {
    position: startingPosition,
    facing: player.facing,
    t: now,
    length: 0,
    cost: remainingDistance(startingPosition),
    prev: undefined,
  };
  let bestCandidate = current;
  const minheap = MinHeap<PathCandidate>((p0, p1) => p0.cost > p1.cost);
  while (current) {
    if (isDestination(current.position)) {
      break;
    }
    if (remainingDistance(current.position) < remainingDistance(bestCandidate.position)) {
      bestCandidate = current;
    }
    for (const candidate of explore(current)) {
      minheap.push(candidate);
    }
    current = minheap.pop();
  }
  let exact = true;
  if (!current) {
    if (!options.allowPartial || bestCandidate.length === 0) {
      return null;
    }
    current = bestCandidate;
    exact = false;
  }
  const resolvedDestination = current.position;
  const densePath = [];
  let facing = current.facing!;
  while (current) {
    densePath.push({ position: current.position, t: current.t, facing });
    facing = current.facing!;
    current = current.prev;
  }
  densePath.reverse();

  return {
    path: compressPath(densePath),
    destination: resolvedDestination,
    exact,
  };
}

export function blocked(
  game: MovementContext,
  now: number,
  pos: Point,
  playerId?: GameId<'players'>,
  ignoredPlayerIds: readonly GameId<'players'>[] = [],
) {
  const ignored = new Set(ignoredPlayerIds);
  const otherPositions = [...game.world.players.values()]
    .filter((p) => p.id !== playerId && !ignored.has(p.id))
    .map((p) => p.position);
  return blockedWithPositions(pos, otherPositions, game.worldMap);
}

export function blockedWithPositions(position: Point, otherPositions: Point[], map: WorldMap) {
  if (isNaN(position.x) || isNaN(position.y)) {
    throw new Error(`NaN position in ${JSON.stringify(position)}`);
  }
  if (position.x < 0 || position.y < 0 || position.x >= map.width || position.y >= map.height) {
    return 'out of bounds';
  }
  for (const layer of map.objectTiles) {
    if (layer[Math.floor(position.x)][Math.floor(position.y)] !== -1) {
      return 'world blocked';
    }
  }
  for (const otherPosition of otherPositions) {
    if (distance(otherPosition, position) < COLLISION_THRESHOLD) {
      return 'player';
    }
  }
  return null;
}

export function segmentBlockedWithPositions(
  start: Point,
  end: Point,
  otherPositions: readonly Point[],
) {
  const segmentDx = end.x - start.x;
  const segmentDy = end.y - start.y;
  const segmentLengthSquared = segmentDx * segmentDx + segmentDy * segmentDy;

  return otherPositions.some((otherPosition) => {
    const projection =
      segmentLengthSquared === 0
        ? 0
        : ((otherPosition.x - start.x) * segmentDx + (otherPosition.y - start.y) * segmentDy) /
          segmentLengthSquared;
    const boundedProjection = Math.max(0, Math.min(1, projection));
    const nearestPoint = {
      x: start.x + boundedProjection * segmentDx,
      y: start.y + boundedProjection * segmentDy,
    };
    return distance(nearestPoint, otherPosition) < COLLISION_THRESHOLD;
  });
}
