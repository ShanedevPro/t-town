import * as gentleMap from '../../data/gentle';
import * as pkuMap from '../../data/pku_core_map_v2';
import * as tsinghuaMap from '../../data/tsinghua_core_map_v1';
import { type SerializedWorldMap } from '../aiTown/worldMap';
import { PKU_UNIVERSITY_ID, THU_UNIVERSITY_ID } from './config';
import { resolveUniversityId } from './universityRegistry';
import { withCampusPropCollisions } from './mapProps';

type CampusMapModule = {
  tilesetpath: string;
  tiledim: number;
  tilesetpxw: number;
  tilesetpxh: number;
  bgtiles: SerializedWorldMap['bgTiles'];
  objmap: SerializedWorldMap['objectTiles'];
  animatedsprites: SerializedWorldMap['animatedSprites'];
  mapwidth: number;
  mapheight: number;
};

export function resolveCampusWorldMap(universityId?: string): CampusMapModule {
  const resolvedUniversityId = resolveUniversityId(universityId);
  if (resolvedUniversityId === THU_UNIVERSITY_ID) {
    return tsinghuaMap as CampusMapModule;
  }
  if (resolvedUniversityId === PKU_UNIVERSITY_ID) {
    return pkuMap as CampusMapModule;
  }
  return gentleMap as CampusMapModule;
}

export function getCampusWorldMapVersion(universityId?: string) {
  const resolvedUniversityId = resolveUniversityId(universityId);
  if (resolvedUniversityId === THU_UNIVERSITY_ID) {
    return 'tsinghua_core_map_v1';
  }
  if (resolvedUniversityId === PKU_UNIVERSITY_ID) {
    return 'pku_core_map_v2';
  }
  return 'gentle';
}

export function toSerializedCampusWorldMap(universityId?: string): SerializedWorldMap {
  const map = resolveCampusWorldMap(universityId);
  return {
    width: map.mapwidth,
    height: map.mapheight,
    tileSetUrl: map.tilesetpath,
    tileSetDimX: map.tilesetpxw,
    tileSetDimY: map.tilesetpxh,
    tileDim: map.tiledim,
    bgTiles: map.bgtiles,
    objectTiles: withCampusPropCollisions(resolveUniversityId(universityId), map.objmap),
    animatedSprites: map.animatedsprites,
  };
}
