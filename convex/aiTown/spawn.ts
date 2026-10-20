import { COLLISION_THRESHOLD } from '../constants';
import { distance } from '../util/geometry';
import { type Point } from '../util/types';
import { WorldMap } from './worldMap';

type WalkableMap = Pick<WorldMap, 'width' | 'height' | 'objectTiles'>;

const cardinalOffsets = [
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0, y: 1 },
  { x: 0, y: -1 },
] as const;

function positionKey(position: Point) {
  return `${position.x},${position.y}`;
}

function isWalkableTile(map: WalkableMap, position: Point) {
  if (position.x < 0 || position.y < 0 || position.x >= map.width || position.y >= map.height) {
    return false;
  }
  return map.objectTiles.every((layer) => layer[position.x][position.y] === -1);
}

function connectedComponentFrom(map: WalkableMap, start: Point, globallyVisited: Set<string>) {
  const queue = [start];
  const component: Point[] = [];
  globallyVisited.add(positionKey(start));

  for (let index = 0; index < queue.length; index += 1) {
    const current = queue[index];
    component.push(current);
    for (const offset of cardinalOffsets) {
      const candidate = {
        x: current.x + offset.x,
        y: current.y + offset.y,
      };
      const key = positionKey(candidate);
      if (globallyVisited.has(key) || !isWalkableTile(map, candidate)) {
        continue;
      }
      globallyVisited.add(key);
      queue.push(candidate);
    }
  }

  return component;
}

export function getLargestWalkableComponent(map: WalkableMap) {
  const globallyVisited = new Set<string>();
  let largestComponent: Point[] = [];

  for (let x = 0; x < map.width; x += 1) {
    for (let y = 0; y < map.height; y += 1) {
      const candidate = { x, y };
      if (!isWalkableTile(map, candidate) || globallyVisited.has(positionKey(candidate))) {
        continue;
      }
      const component = connectedComponentFrom(map, candidate, globallyVisited);
      if (component.length > largestComponent.length) {
        largestComponent = component;
      }
    }
  }

  return largestComponent;
}

export function isInLargestWalkableComponent(map: WalkableMap, position: Point) {
  const tile = { x: Math.floor(position.x), y: Math.floor(position.y) };
  return getLargestWalkableComponent(map).some(
    (candidate) => candidate.x === tile.x && candidate.y === tile.y,
  );
}

function choosePosition(candidates: Point[], random: () => number) {
  if (candidates.length === 0) return undefined;
  const randomIndex = Math.floor(random() * candidates.length);
  const boundedIndex = Math.max(0, Math.min(randomIndex, candidates.length - 1));
  return candidates[boundedIndex];
}

function isFreeFromPlayers(position: Point, occupiedPositions: readonly Point[]) {
  return occupiedPositions.every(
    (occupiedPosition) => distance(occupiedPosition, position) >= COLLISION_THRESHOLD,
  );
}

export function chooseCampusSpawnPosition({
  map,
  occupiedPositions,
  random = Math.random,
}: {
  map: WalkableMap;
  occupiedPositions: readonly Point[];
  random?: () => number;
}) {
  const playablePositions = getLargestWalkableComponent(map).filter((position) =>
    isFreeFromPlayers(position, occupiedPositions),
  );
  return choosePosition(playablePositions, random);
}

export function chooseCampusWanderDestination(
  map: WalkableMap,
  random: () => number = Math.random,
) {
  return choosePosition(getLargestWalkableComponent(map), random);
}
