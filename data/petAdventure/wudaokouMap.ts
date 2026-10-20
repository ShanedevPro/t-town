import type { PetVenueId } from './game';

export type WudaokouPoint = { x: number; y: number };
export type WudaokouWaypoint = WudaokouPoint & { id: string; neighbors: readonly string[] };
const p = (x: number, y: number): WudaokouPoint => ({ x: x / 32, y: y / 32 });
// Source pixels on the shipped 1536×1024 artwork. Feet stay on pavement and crossings.
// Do not replace this graph with unrestricted grid BFS: roofs and the railway are not paths.
const nodes = {
  station: p(270, 850),
  arrival: p(360, 900),
  crossing_south: p(520, 850),
  crossing_north: p(520, 610),
  west_prom: p(300, 610),
  food_south: p(285, 450),
  night_market: p(285, 320),
  cafe: p(472, 575),
  book_junction: p(654, 610),
  book_alley: p(654, 260),
  bookshop: p(570, 260),
  music_junction: p(745, 610),
  music_stage: p(745, 570),
  arcade_junction: p(870, 610),
  arcade: p(870, 570),
  east_crossing_north: p(1200, 610),
  east_crossing_south: p(1200, 850),
  ai_junction: p(1260, 610),
  ai_approach: p(1260, 475),
  ai_landing: p(1450, 475),
  ai_community: p(1450, 472),
};
const edges: Array<[keyof typeof nodes, keyof typeof nodes]> = [
  ['station', 'arrival'],
  ['arrival', 'crossing_south'],
  ['crossing_south', 'crossing_north'],
  ['crossing_north', 'west_prom'],
  ['west_prom', 'food_south'],
  ['food_south', 'night_market'],
  ['crossing_north', 'cafe'],
  ['crossing_north', 'book_junction'],
  ['book_junction', 'book_alley'],
  ['book_alley', 'bookshop'],
  ['book_junction', 'music_junction'],
  ['music_junction', 'music_stage'],
  ['music_junction', 'arcade_junction'],
  ['arcade_junction', 'arcade'],
  ['arcade_junction', 'east_crossing_north'],
  ['east_crossing_north', 'east_crossing_south'],
  ['east_crossing_north', 'ai_junction'],
  ['ai_junction', 'ai_approach'],
  ['ai_approach', 'ai_landing'],
  ['ai_landing', 'ai_community'],
];
export const WUDAOKOU_MAP = {
  image: '/ai-town/assets/pet-adventure/maps/wudaokou.png',
  pixelSize: { width: 1536, height: 1024 },
  gridSize: { width: 48, height: 32 },
  stationSpawn: nodes.station,
  venueAnchors: {
    night_market: nodes.night_market,
    cafe: nodes.cafe,
    music_stage: nodes.music_stage,
    arcade: nodes.arcade,
    bookshop: nodes.bookshop,
    ai_community: nodes.ai_community,
  } satisfies Record<PetVenueId, WudaokouPoint>,
  waypoints: Object.entries(nodes).map(([id, point]) => ({
    id,
    ...point,
    neighbors: edges.flatMap(([a, b]) => (a === id ? [b] : b === id ? [a] : [])),
  })) satisfies WudaokouWaypoint[],
  collisionRegions: [
    { id: 'railway', x: 0, y: 0, width: 3, height: 32 },
    { id: 'bookshop', x: 15, y: 3, width: 5, height: 4.5 },
    { id: 'cafe', x: 11, y: 9, width: 8, height: 8 },
    { id: 'ucenter', x: 21, y: 0, width: 17, height: 17.5 },
    { id: 'ai', x: 40, y: 6, width: 8, height: 8.5 },
  ],
  // Front layers reuse the actual map pixels, never a new illustration or opaque box.
  foregroundMasks: [
    { id: 'station_canopy', polygon: '3% 62%, 26% 61%, 26% 69%, 3% 71%' },
    { id: 'south_trees', polygon: '0% 94%, 100% 94%, 100% 100%, 0% 100%' },
  ],
} as const;
export function wudaokouPercent(point: WudaokouPoint) {
  return { left: `${(point.x / 48) * 100}%`, top: `${(point.y / 32) * 100}%` };
}
export const wudaokouVenuePercent = (venue: PetVenueId) =>
  wudaokouPercent(WUDAOKOU_MAP.venueAnchors[venue]);
const distance = (a: WudaokouPoint, b: WudaokouPoint) => Math.hypot(a.x - b.x, a.y - b.y);
function distanceToSegment(point: WudaokouPoint, a: WudaokouPoint, b: WudaokouPoint) {
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const t = Math.max(
    0,
    Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / (dx * dx + dy * dy || 1)),
  );
  return distance(point, { x: a.x + dx * t, y: a.y + dy * t });
}
export function wudaokouWalkable(point: WudaokouPoint) {
  return (
    point.x >= 0 &&
    point.y >= 0 &&
    point.x < 48 &&
    point.y < 32 &&
    !WUDAOKOU_MAP.collisionRegions.some(
      (box) =>
        point.x >= box.x &&
        point.x < box.x + box.width &&
        point.y >= box.y &&
        point.y < box.y + box.height,
    ) &&
    edges.some(([a, b]) => distanceToSegment(point, nodes[a], nodes[b]) <= 0.4)
  );
}
/** Shortest authored pedestrian route, sampled uniformly for a steady walking speed. */
export function wudaokouRoute(from: WudaokouPoint, to: WudaokouPoint): WudaokouPoint[] {
  const points = WUDAOKOU_MAP.waypoints;
  const start = points.find((point) => distance(point, from) < 0.01),
    end = points.find((point) => distance(point, to) < 0.01);
  if (!start || !end) return [from];
  const costs = new Map<string, number>([[start.id, 0]]),
    parents = new Map<string, string>(),
    visited = new Set<string>();
  while (visited.size < points.length) {
    const current = points
      .filter((point) => !visited.has(point.id) && costs.has(point.id))
      .sort((a, b) => costs.get(a.id)! - costs.get(b.id)!)[0];
    if (!current) return [from];
    if (current.id === end.id) break;
    visited.add(current.id);
    for (const neighborId of current.neighbors) {
      const neighbor = points.find((point) => point.id === neighborId)!;
      const cost = costs.get(current.id)! + distance(current, neighbor);
      if (cost < (costs.get(neighborId) ?? Infinity)) {
        costs.set(neighborId, cost);
        parents.set(neighborId, current.id);
      }
    }
  }
  const route: WudaokouPoint[] = [to];
  let id = end.id;
  while (id !== start.id) {
    const parent = parents.get(id);
    if (!parent) return [from];
    const node = points.find((point) => point.id === parent)!;
    route.unshift({ x: node.x, y: node.y });
    id = parent;
  }
  const samples: WudaokouPoint[] = [from];
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1],
      b = route[i],
      steps = Math.max(1, Math.ceil(distance(a, b) / 0.25));
    for (let j = 1; j <= steps; j++)
      samples.push({ x: a.x + ((b.x - a.x) * j) / steps, y: a.y + ((b.y - a.y) * j) / steps });
  }
  return samples;
}
