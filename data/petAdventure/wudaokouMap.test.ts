import { petVenues } from './game';
import { WUDAOKOU_MAP, wudaokouRoute, wudaokouWalkable } from './wudaokouMap';

describe('Wudaokou watch map', () => {
  test('every venue has a collision-free route from every other venue', () => {
    const points = [WUDAOKOU_MAP.stationSpawn, ...Object.values(WUDAOKOU_MAP.venueAnchors)];
    for (const from of points) for (const to of points) {
      const route = wudaokouRoute(from, to);
      expect(route.at(-1)).toEqual(to);
      expect(route.every(wudaokouWalkable)).toBe(true);
    }
  });
  test('all anchors and waypoints are inside the 48x32 grid', () => {
    const points = [WUDAOKOU_MAP.stationSpawn, ...Object.values(WUDAOKOU_MAP.venueAnchors), ...WUDAOKOU_MAP.waypoints];
    for (const point of points) {
      expect(point.x).toBeGreaterThanOrEqual(0);
      expect(point.x).toBeLessThan(WUDAOKOU_MAP.gridSize.width);
      expect(point.y).toBeGreaterThanOrEqual(0);
      expect(point.y).toBeLessThan(WUDAOKOU_MAP.gridSize.height);
    }
  });

  test('each venue has a connected path from the station', () => {
    const waypoints = new Map(WUDAOKOU_MAP.waypoints.map((waypoint) => [waypoint.id, waypoint]));
    const visited = new Set<string>();
    const queue = ['station'];
    while (queue.length) {
      const id = queue.shift();
      if (!id || visited.has(id)) continue;
      visited.add(id);
      queue.push(...(waypoints.get(id)?.neighbors ?? []));
    }
    for (const venue of petVenues) expect(visited).toContain(venue);
  });

  test('all waypoint neighbor links are reciprocal', () => {
    const waypoints = new Map(WUDAOKOU_MAP.waypoints.map((waypoint) => [waypoint.id, waypoint]));
    for (const waypoint of WUDAOKOU_MAP.waypoints) {
      for (const neighbor of waypoint.neighbors) {
        expect(waypoints.get(neighbor)?.neighbors).toContain(waypoint.id);
      }
    }
  });
});
