export type PetPoint = { x: number; y: number };
export type PetWalkMap = { width: number; height: number; objectTiles: number[][][] };
export type PetTrail = { position: PetPoint; trail: PetPoint[]; facing: PetPoint; moving: boolean };
const distance = (a: PetPoint, b: PetPoint) => Math.hypot(a.x - b.x, a.y - b.y);
export function petWalkable(map: PetWalkMap, point: PetPoint) {
  const x = Math.floor(point.x),
    y = Math.floor(point.y);
  return (
    x >= 0 &&
    y >= 0 &&
    x < map.width &&
    y < map.height &&
    map.objectTiles.every((layer) => layer[x]?.[y] === -1)
  );
}
function segmentWalkable(map: PetWalkMap, start: PetPoint, end: PetPoint) {
  const steps = Math.max(1, Math.ceil(distance(start, end) / 0.1));
  for (let i = 0; i <= steps; i++) {
    if (
      !petWalkable(map, {
        x: start.x + ((end.x - start.x) * i) / steps,
        y: start.y + ((end.y - start.y) * i) / steps,
      })
    )
      return false;
  }
  return true;
}

/** Start beside/behind the owner, using only a clear nearby ground position. */
export function initialPetTrail(owner: PetPoint, facing: PetPoint, map: PetWalkMap): PetTrail {
  const offsets = [
    { x: -facing.x * 0.85, y: -facing.y * 0.85 },
    { x: -0.85, y: 0 },
    { x: 0.85, y: 0 },
    { x: 0, y: 0.85 },
    { x: 0, y: -0.85 },
  ];
  const position =
    offsets
      .map((offset) => ({ x: owner.x + offset.x, y: owner.y + offset.y }))
      .find((point) => distance(point, owner) > 0.5 && segmentWalkable(map, owner, point)) ?? owner;
  return { position: { ...position }, trail: [{ ...owner }], facing, moving: false };
}

/** Repair a skipped/cut corner using the campus collision grid, never a straight teleport. */
export function petRoute(map: PetWalkMap, start: PetPoint, end: PetPoint): PetPoint[] {
  if (!petWalkable(map, start) || !petWalkable(map, end)) return [];
  if (segmentWalkable(map, start, end)) return [{ ...end }];
  const key = (point: PetPoint) => Math.floor(point.y) * map.width + Math.floor(point.x);
  const first = key(start),
    goal = key(end);
  const queue = [first];
  const parents = new Map<number, number>([[first, first]]);
  for (let cursor = 0; cursor < queue.length && !parents.has(goal); cursor++) {
    const current = queue[cursor],
      x = current % map.width,
      y = Math.floor(current / map.width);
    for (const next of [
      { x: x + 1, y },
      { x: x - 1, y },
      { x, y: y + 1 },
      { x, y: y - 1 },
    ]) {
      if (!petWalkable(map, next) || parents.has(key(next))) continue;
      parents.set(key(next), current);
      queue.push(key(next));
    }
  }
  if (!parents.has(goal)) return [];
  const cells = [goal];
  while (cells.at(-1) !== first) cells.push(parents.get(cells.at(-1)!)!);
  return [
    ...cells.reverse().map((cell) => ({
      x: (cell % map.width) + 0.5,
      y: Math.floor(cell / map.width) + 0.5,
    })),
    { ...end },
  ];
}
export function advancePetTrail(
  state: PetTrail,
  owner: PetPoint,
  map: PetWalkMap,
  seconds: number,
  stopDistance = 0.85,
): PetTrail {
  let trail = [...state.trail];
  const last = trail.at(-1) ?? state.position;
  if (!petWalkable(map, state.position) || !petWalkable(map, owner))
    return { ...state, moving: false };
  // Keep a live endpoint between sampled waypoints. Otherwise slow owner
  // movement arrives in bursts and the follower repeatedly starts and stops.
  if (distance(last, owner) > 0.0001) {
    const sample = trail.at(-2);
    if (sample && distance(sample, owner) < 0.08 && segmentWalkable(map, sample, owner))
      trail[trail.length - 1] = { ...owner };
    else trail.push({ ...owner });
  }
  // Historical snapshots and trail trimming can skip a corner. Dropping old
  // waypoints used to leave the pet permanently walking into the hedge.
  if (
    trail.length > 120 ||
    distance(last, owner) > 4 ||
    (trail[0] && !segmentWalkable(map, state.position, trail[0]))
  )
    trail = petRoute(map, state.position, owner);
  let position = { ...state.position },
    facing = state.facing;
  let length = trail.reduce((sum, p, i) => sum + distance(i ? trail[i - 1] : position, p), 0);
  const spacing = Math.max(0, stopDistance);
  // Ease into the follow gap instead of sprinting to it every frame. The
  // speed cap still permits catch-up and station entry without teleporting.
  const speed = Math.min(length > 3 ? 5 : 3.5, Math.max(0, length - spacing) * 8);
  let remaining = Math.min(0.1, Math.max(0, seconds)) * speed;
  while (trail.length && remaining > 0 && length > spacing) {
    const target = trail[0],
      segment = distance(position, target);
    if (segment < 0.001) {
      trail.shift();
      continue;
    }
    const amount = Math.min(segment, remaining, length - spacing);
    const next = {
      x: position.x + ((target.x - position.x) * amount) / segment,
      y: position.y + ((target.y - position.y) * amount) / segment,
    };
    if (!segmentWalkable(map, position, next)) {
      trail = petRoute(map, position, owner);
      break;
    }
    facing = { x: (next.x - position.x) / amount, y: (next.y - position.y) / amount };
    position = next;
    remaining -= amount;
    length -= amount;
    if (amount >= segment) trail.shift();
  }
  return {
    position,
    trail,
    facing,
    moving: distance(position, state.position) > 0.001,
  };
}
