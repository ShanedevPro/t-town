import { THU_UNIVERSITY_ID } from './config';
import type { TileLayer } from '../aiTown/worldMap';
import { PET_METRO_ANCHOR } from '../../data/petAdventure/game';
import { TOWN_TODAY_PAVILION } from '../../data/townTodayPavilion';

/** Bottom-center sprite anchors and occupied ground tiles share one source. */
export const THU_MAP_PROPS = {
  petMetro: {
    anchor: PET_METRO_ANCHOR,
    // Keep the west-side approach lane connected to the authored campus path.
    blockedTiles: [{ x: 38, y: 4 }],
  },
  signalStation: {
    anchor: { x: 20.5, y: 21.5 },
    blockedTiles: [{ x: 20, y: 21 }],
  },
  sponsorBoard: {
    anchor: { x: 34, y: 10.5 },
    blockedTiles: [
      { x: 33, y: 10 },
      { x: 34, y: 10 },
    ],
  },
} as const;

export function withCampusPropCollisions(
  universityId: string,
  objectTiles: TileLayer[],
): TileLayer[] {
  if (universityId !== THU_UNIVERSITY_ID) return objectTiles;
  const layers = objectTiles.map((layer) => layer.map((column) => [...column]));
  for (const { x, y } of TOWN_TODAY_PAVILION.walkableTiles) {
    for (const layer of layers) layer[x][y] = -1;
  }
  for (const { x, y } of TOWN_TODAY_PAVILION.blockedTiles) layers[0][x][y] = 1600;
  // THU's generated transparent collision tile (first tile below the 40x40 map).
  // The upper sprite pixels and surrounding interaction space remain walkable.
  for (const prop of Object.values(THU_MAP_PROPS)) {
    for (const { x, y } of prop.blockedTiles) layers[0][x][y] = 1600;
  }
  return layers;
}
