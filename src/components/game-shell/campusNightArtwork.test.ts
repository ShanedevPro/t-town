import { WorldMap } from '../../../convex/aiTown/worldMap';
import { toSerializedCampusWorldMap } from '../../../convex/campus/worldMaps';
import { getCampusNightArtwork, THU_NIGHT_ATLAS_URL } from './campusNightArtwork';

describe('registered THU night artwork', () => {
  const map = new WorldMap(toSerializedCampusWorldMap('thu_town'));
  test('uses the registered atlas for the existing THU world', () => {
    expect(getCampusNightArtwork('thu_town', map)).toBe(THU_NIGHT_ATLAS_URL);
  });
  test.each(['pku_town', 'default_town', undefined])(
    'does not place THU artwork on %p',
    (campus) => {
      expect(getCampusNightArtwork(campus, map)).toBeUndefined();
    },
  );
  test('leaves unloaded and future map layouts alone', () => {
    expect(getCampusNightArtwork('thu_town')).toBeUndefined();
    for (const change of [
      { width: 41 },
      { tileDim: 16 },
      { tileSetDimY: 1280 },
      { tileSetUrl: '/future-map.png' },
    ]) {
      expect(
        getCampusNightArtwork('thu_town', new WorldMap({ ...map.serialize(), ...change })),
      ).toBeUndefined();
    }
  });
});
