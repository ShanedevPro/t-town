import { getGoldiePosition } from './position';
import { toSerializedCampusWorldMap } from '../../../convex/campus/worldMaps';
import { WorldMap } from '../../../convex/aiTown/worldMap';
import { isInLargestWalkableComponent } from '../../../convex/aiTown/spawn';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { goldieSpritesheet, GOLDIE_STANDING, GOLDIE_TEXTURE } from '../../../data/goldie';
test.each(['thu_town', 'pku_town', 'default_town'])(
  'Goldie is fixed and reachable on %s',
  (universityId) => {
    const map = new WorldMap(toSerializedCampusWorldMap(universityId));
    const position = getGoldiePosition(map, universityId);
    expect(position).toBeDefined();
    expect(isInLargestWalkableComponent(map, position!)).toBe(true);
    expect(getGoldiePosition(map, universityId)).toEqual(position);
  },
);
test('the stationary guide samples valid frames from the approved transparent sprite', () => {
  const png = readFileSync(join(process.cwd(), 'public', GOLDIE_TEXTURE));
  expect(png.subarray(1, 4).toString()).toBe('PNG');
  const width = png.readUInt32BE(16);
  const height = png.readUInt32BE(20);
  expect(png[25]).toBe(6); // PNG color type RGBA, with actual alpha available to Pixi.
  for (const [direction, name] of Object.entries(GOLDIE_STANDING)) {
    expect(goldieSpritesheet.animations![direction]).toContain(name);
    const { frame } = goldieSpritesheet.frames[name];
    expect(frame.x + frame.w).toBeLessThanOrEqual(width);
    expect(frame.y + frame.h).toBeLessThanOrEqual(height);
  }
});
