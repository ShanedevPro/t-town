import {
  DEFAULT_UNIVERSITY_ID,
  PKU_UNIVERSITY_ID,
  THU_UNIVERSITY_ID,
} from './config';
import {
  getCampusWorldMapVersion,
  resolveCampusWorldMap,
  toSerializedCampusWorldMap,
} from './worldMaps';

describe('campus world map resolver', () => {
  test('resolves THU and PKU to generated campus maps and default town to gentle', () => {
    expect(resolveCampusWorldMap(THU_UNIVERSITY_ID).tilesetpath).toBe(
      '/ai-town/assets/tsinghua/tsinghua_core_tileset.png',
    );
    expect(getCampusWorldMapVersion(THU_UNIVERSITY_ID)).toBe('tsinghua_core_map_v1');

    expect(resolveCampusWorldMap(PKU_UNIVERSITY_ID).tilesetpath).toBe(
      '/ai-town/assets/pku/v2/pku_core_tileset.png',
    );
    expect(getCampusWorldMapVersion(PKU_UNIVERSITY_ID)).toBe('pku_core_map_v2');

    expect(resolveCampusWorldMap(DEFAULT_UNIVERSITY_ID).tilesetpath).toBe(
      '/ai-town/assets/gentle-obj.png',
    );
  });

  test('serializes resolved maps for Convex map documents', () => {
    const serialized = toSerializedCampusWorldMap(THU_UNIVERSITY_ID);

    expect(serialized).toMatchObject({
      width: 40,
      height: 40,
      tileSetUrl: '/ai-town/assets/tsinghua/tsinghua_core_tileset.png',
      tileSetDimX: 1280,
      tileSetDimY: 1312,
      tileDim: 32,
    });
    expect(serialized.bgTiles).toHaveLength(1);
    expect(serialized.objectTiles).toHaveLength(1);
    expect(serialized.objectTiles.flat(2).some((tile) => tile !== -1)).toBe(true);
  });

  test('serializes the PKU map for Convex map documents', () => {
    const serialized = toSerializedCampusWorldMap(PKU_UNIVERSITY_ID);

    expect(serialized).toMatchObject({
      width: 40,
      height: 40,
      tileSetUrl: '/ai-town/assets/pku/v2/pku_core_tileset.png',
      tileSetDimX: 1280,
      tileSetDimY: 1312,
      tileDim: 32,
    });
    expect(serialized.bgTiles).toHaveLength(1);
    expect(serialized.objectTiles).toHaveLength(1);
    expect(serialized.objectTiles.flat(2).some((tile) => tile !== -1)).toBe(true);
  });
});
