import { PKU_UNIVERSITY_ID, THU_UNIVERSITY_ID } from '../campus/config';
import { toSerializedCampusWorldMap } from '../campus/worldMaps';
import {
  chooseCampusSpawnPosition,
  chooseCampusWanderDestination,
  getLargestWalkableComponent,
  isInLargestWalkableComponent,
} from './spawn';
import { WorldMap } from './worldMap';

function campusMap(universityId: string) {
  return new WorldMap(toSerializedCampusWorldMap(universityId));
}

describe('campus player placement', () => {
  test.each([THU_UNIVERSITY_ID, PKU_UNIVERSITY_ID])(
    'uses the largest connected walkable area for %s',
    (universityId) => {
      const map = campusMap(universityId);
      const playablePositions = getLargestWalkableComponent(map);

      expect(playablePositions.length).toBeGreaterThan(24);
      expect(isInLargestWalkableComponent(map, playablePositions[0])).toBe(true);
    },
  );

  test('never selects an occupied playable tile', () => {
    const map = campusMap(PKU_UNIVERSITY_ID);
    const playablePositions = getLargestWalkableComponent(map);
    const selected = chooseCampusSpawnPosition({
      map,
      occupiedPositions: playablePositions.slice(0, playablePositions.length - 1),
      random: () => 0,
    });

    expect(selected).toEqual(playablePositions.at(-1));
  });

  test('keeps routine NPC wandering inside the playable component', () => {
    const map = campusMap(THU_UNIVERSITY_ID);
    const playablePositions = getLargestWalkableComponent(map);

    expect(chooseCampusWanderDestination(map, () => 0)).toEqual(playablePositions[0]);
    expect(chooseCampusWanderDestination(map, () => 0.999)).toEqual(
      playablePositions.at(-1),
    );
  });
});
