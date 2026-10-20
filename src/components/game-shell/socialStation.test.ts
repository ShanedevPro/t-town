import {
  decideSocialStationApproachProgress,
  getSocialStationApproachDestination,
  getSocialStationCategory,
  getSocialStationConfig,
} from './socialStation';
import { resolveCampusWorldMap } from '../../../convex/campus/worldMaps';

describe('social station campus landmark', () => {
  test('keeps THU and PKU placement in the campus registry', () => {
    const thu = getSocialStationConfig('thu_town');
    const pku = getSocialStationConfig('pku_town');

    expect(thu.tile).not.toEqual(pku.tile);
    expect(thu.assetPath).toBe('/ai-town/assets/social/signal-station/station-idle.png');
    expect(pku.assetPath).toBe(thu.assetPath);
    expect(thu.assets.categories).toEqual({
      buddy: '/ai-town/assets/social/signal-station/station-buddy.png',
      interest: '/ai-town/assets/social/signal-station/station-friends.png',
      career: '/ai-town/assets/social/signal-station/station-networking.png',
      new_friends: '/ai-town/assets/social/signal-station/station-dating.png',
    });
    expect(thu.assets.envelope).toContain('station-envelope.png');
    expect(thu.assets.waves).toEqual([
      '/ai-town/assets/social/signal-station/station-wave-a.png',
      '/ai-town/assets/social/signal-station/station-wave-b.png',
    ]);
  });

  test('keeps the THU approach tile walkable, connected, and visually beside the station', () => {
    const thu = getSocialStationConfig('thu_town');
    const worldMap = resolveCampusWorldMap('thu_town');
    const start = thu.approachTile;
    const walkable = (x: number, y: number) =>
      x >= 0 &&
      y >= 0 &&
      x < worldMap.mapwidth &&
      y < worldMap.mapheight &&
      worldMap.objmap.every((layer) => layer[x][y] === -1);

    for (const approach of [thu.approachTile, ...thu.alternateApproachTiles]) {
      expect(walkable(approach.x, approach.y)).toBe(true);
      expect(Math.hypot(approach.x - thu.tile.x, approach.y - thu.tile.y)).toBeLessThanOrEqual(
        thu.interactionRadius,
      );
    }

    const queue = [start];
    const connected = new Set([`${start.x},${start.y}`]);
    for (let index = 0; index < queue.length; index += 1) {
      const current = queue[index];
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const x = current.x + dx;
        const y = current.y + dy;
        const key = `${x},${y}`;
        if (!connected.has(key) && walkable(x, y)) {
          connected.add(key);
          queue.push({ x, y });
        }
      }
    }

    expect(connected.size).toBeGreaterThan(400);
  });

  test('chooses the nearest available approach tile when an NPC occupies the primary tile', () => {
    const station = getSocialStationConfig('thu_town');
    const destination = getSocialStationApproachDestination({
      station,
      playerPosition: { x: 18, y: 24 },
      isPositionAvailable: (position) =>
        position.x !== station.approachTile.x || position.y !== station.approachTile.y,
    });

    expect(destination).toEqual({ x: 19, y: 22 });
  });

  test('uses idle without an active card and lights the active card category', () => {
    expect(getSocialStationCategory(undefined)).toBeNull();
    const state = {
      eligible: true,
      activePostCategory: 'career' as const,
      pendingThreadCount: 2,
      unreadMessageCount: 1,
    };

    expect(getSocialStationCategory(state)).toBe('career');
    expect(getSocialStationCategory({ ...state, activePostCategory: null })).toBeNull();
  });

  test('opens only after arrival and fails when movement ends away from the station', () => {
    const destination = getSocialStationConfig('thu_town').approachTile;
    expect(
      decideSocialStationApproachProgress({
        playerPosition: { x: 20.5, y: 22.25 },
        targetPosition: destination,
        interactionRadius: 1.75,
        movePending: false,
        hasPathfinding: false,
      }),
    ).toBe('open');
    expect(
      decideSocialStationApproachProgress({
        playerPosition: { x: 4, y: 4 },
        targetPosition: destination,
        interactionRadius: 1.75,
        movePending: false,
        hasPathfinding: true,
      }),
    ).toBe('wait');
    expect(
      decideSocialStationApproachProgress({
        playerPosition: { x: 4, y: 4 },
        targetPosition: destination,
        interactionRadius: 1.75,
        movePending: false,
        hasPathfinding: false,
      }),
    ).toBe('failed');
  });
});
