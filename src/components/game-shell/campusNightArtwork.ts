import type { WorldMap } from '../../../convex/aiTown/worldMap';

export const THU_NIGHT_ATLAS_URL = '/ai-town/assets/tsinghua/tsinghua_core_night_v2.png';

/** This artwork is registered only to the current 40 × 40 THU map. */
export function getCampusNightArtwork(universityId: string | undefined, map?: WorldMap) {
  return universityId === 'thu_town' &&
    map?.tileSetUrl === '/ai-town/assets/tsinghua/tsinghua_core_tileset.png' &&
    map.width === 40 &&
    map.height === 40 &&
    map.tileDim === 32 &&
    map.tileSetDimX === 1280 &&
    map.tileSetDimY === 1312
    ? THU_NIGHT_ATLAS_URL
    : undefined;
}
