import {
  advancePetTrail,
  initialPetTrail,
  petRoute,
  petWalkable,
  type PetTrail,
} from './petFollower';
import * as thuMap from '../data/tsinghua_core_map_v1.js';
import { getLargestWalkableComponent } from '../convex/aiTown/spawn';
import { PET_METRO_APPROACH_CELLS, isNearMetro } from '../data/petAdventure/game';
import { advancePetWalkPhase } from '../data/petAdventure/animation';

test('all metro approaches belong to the real THU campus walking network', () => {
  const map = { width: thuMap.mapwidth, height: thuMap.mapheight, objectTiles: thuMap.objmap };
  const connected = getLargestWalkableComponent(map);
  for (const point of PET_METRO_APPROACH_CELLS) {
    expect(connected).toContainEqual(point);
    expect(isNearMetro(point)).toBe(true);
  }
});

function map() {
  return {
    width: 12,
    height: 12,
    objectTiles: [Array.from({ length: 12 }, () => Array(12).fill(-1))],
  };
}
test('slow continuous walking stays smooth and settles when the owner stops', () => {
  const world = map();
  let state = initialPetTrail({ x: 2, y: 2 }, { x: 1, y: 0 }, world);
  const steps: number[] = [];
  let phase = 0;
  const poses = new Set<number>();
  for (let frame = 0; frame < 480; frame++) {
    const previous = state.position;
    state = advancePetTrail(state, { x: 2 + (0.75 * frame) / 60, y: 2 }, world, 1 / 60);
    if (frame > 120) {
      expect(state.moving).toBe(true);
      steps.push(Math.hypot(state.position.x - previous.x, state.position.y - previous.y));
      phase = advancePetWalkPhase(phase, steps.at(-1)!, 1 / 60);
      poses.add(Math.floor(phase));
    }
  }
  expect(Math.max(...steps) - Math.min(...steps)).toBeLessThan(0.002);
  expect(poses.size).toBe(4);
  const owner = { x: 2 + (0.75 * 479) / 60, y: 2 };
  for (let frame = 0; frame < 120; frame++) state = advancePetTrail(state, owner, world, 1 / 60);
  expect(state.moving).toBe(false);
  expect(Math.hypot(owner.x - state.position.x, owner.y - state.position.y)).toBeCloseTo(0.85, 2);
});

test('stride phase survives pauses and catch-up cadence remains readable', () => {
  const phase = advancePetWalkPhase(0, 0.07, 1 / 60);
  expect(advancePetWalkPhase(phase, 0, 1 / 60)).toBe(phase);
  expect(advancePetWalkPhase(0, 0.5, 1 / 60)).toBeCloseTo(10 / 60);
});

test('initial companion spacing respects obstacles instead of overlapping the owner', () => {
  const world = map();
  world.objectTiles[0][1][2] = 1;
  const owner = { x: 2.5, y: 2.5 };
  const state = initialPetTrail(owner, { x: 1, y: 0 }, world);
  expect(petWalkable(world, state.position)).toBe(true);
  expect(Math.hypot(state.position.x - owner.x, state.position.y - owner.y)).toBeCloseTo(0.85);
});
test('walkability uses the same floor-based cells as campus movement', () => {
  const world = map();
  world.objectTiles[0][2][2] = 1;
  expect(petWalkable(world, { x: 1.9, y: 2 })).toBe(true);
  expect(petWalkable(world, { x: 2.1, y: 2 })).toBe(false);
  expect(petWalkable(world, { x: -0.1, y: 2 })).toBe(false);
});
test('station entry reaches the door without the normal follow gap', () => {
  const world = map();
  let state: PetTrail = {
    position: { x: 2, y: 2 },
    trail: [],
    facing: { x: 1, y: 0 },
    moving: false,
  };
  for (let frame = 0; frame < 60; frame++)
    state = advancePetTrail(state, { x: 4, y: 2 }, world, 1 / 60, 0);
  expect(state.position.x).toBeCloseTo(4);
  expect(state.position.y).toBe(2);
});
test('following preserves a corner trail, spacing, and blocked cells', () => {
  const world = map();
  world.objectTiles[0][3][3] = 1;
  let state: PetTrail = {
    position: { x: 2, y: 2 },
    trail: [],
    facing: { x: 0, y: 1 },
    moving: false,
  };
  for (const owner of [
    { x: 3, y: 2 },
    { x: 4, y: 2 },
    { x: 4, y: 3 },
    { x: 4, y: 4 },
  ]) {
    for (let frame = 0; frame < 30; frame++) {
      state = advancePetTrail(state, owner, world, 1 / 60);
      expect(petWalkable(world, state.position)).toBe(true);
    }
  }
  expect(Math.hypot(state.position.x - 4, state.position.y - 4)).toBeCloseTo(0.85, 1);
});

test('a skipped corner is repaired rather than leaving the pet stuck or teleporting', () => {
  const world = map();
  for (let y = 0; y < 8; y++) world.objectTiles[0][3][y] = 1;
  let state: PetTrail = {
    position: { x: 2, y: 2 },
    trail: [{ x: 4, y: 2 }],
    facing: { x: 1, y: 0 },
    moving: false,
  };
  for (let frame = 0; frame < 400; frame++) {
    const previous = state.position;
    state = advancePetTrail(state, { x: 4, y: 2 }, world, 1 / 60, 0);
    expect(petWalkable(world, state.position)).toBe(true);
    expect(Math.hypot(previous.x - state.position.x, previous.y - state.position.y)).toBeLessThan(
      0.09,
    );
  }
  expect(state.position.x).toBeCloseTo(4);
  expect(state.position.y).toBeCloseTo(2);
});

test('real THU hedge paths and all station approaches reach the entrance without collision', () => {
  const world = { width: thuMap.mapwidth, height: thuMap.mapheight, objectTiles: thuMap.objmap };
  const entrance = PET_METRO_APPROACH_CELLS[2];
  const nearby = getLargestWalkableComponent(world).filter(
    (point) => Math.hypot(point.x - entrance.x, point.y - entrance.y) < 7,
  );
  for (const position of nearby) {
    expect(petRoute(world, position, entrance).length).toBeGreaterThan(0);
    let state: PetTrail = { position, trail: [], facing: { x: 0, y: 1 }, moving: false };
    for (let frame = 0; frame < 800; frame++) {
      const previous = state.position;
      state = advancePetTrail(state, entrance, world, 1 / 60, 0);
      expect(petWalkable(world, state.position)).toBe(true);
      expect(Math.hypot(previous.x - state.position.x, previous.y - state.position.y)).toBeLessThan(
        0.09,
      );
    }
    expect(Math.hypot(state.position.x - entrance.x, state.position.y - entrance.y)).toBeLessThan(
      0.01,
    );
  }
});
