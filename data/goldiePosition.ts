import { getLargestWalkableComponent } from '../convex/aiTown/spawn';
import type { WorldMap } from '../convex/aiTown/worldMap';
/** A fixed, reachable service position beside the campus arrival / social area. */
export function getGoldiePosition(
  map: Pick<WorldMap, 'width' | 'height' | 'objectTiles'>,
  universityId: string,
) {
  const target =
    universityId === 'thu_town'
      ? { x: 23, y: 23 }
      : universityId === 'pku_town'
        ? { x: 26, y: 33 }
        : { x: 22, y: 22 };
  return getLargestWalkableComponent(map).reduce<{ x: number; y: number } | undefined>(
    (best, point) =>
      !best ||
      Math.hypot(point.x - target.x, point.y - target.y) <
        Math.hypot(best.x - target.x, best.y - target.y)
        ? point
        : best,
    undefined,
  );
}
