import { advancePetTrail, initialPetTrail, petWalkable } from '../../src/petFollower';
import { THU_MAP_PROPS } from './mapProps';
import { TOWN_TODAY_PAVILION } from '../../data/townTodayPavilion';
import { PET_METRO_APPROACH_CELLS } from '../../data/petAdventure/game';
import { toSerializedCampusWorldMap, resolveCampusWorldMap } from './worldMaps';
import { WorldMap } from '../aiTown/worldMap';
import { blockedWithPositions, findRoute } from '../aiTown/movement';
import { Player } from '../aiTown/player';
import type { Game } from '../aiTown/game';
import { getLargestWalkableComponent } from '../aiTown/spawn';
import { relocatePlayersToWalkableMapTiles } from './worldMapPlacement';

const map = () => new WorldMap(toSerializedCampusWorldMap('thu_town'));
const propTiles = Object.values(THU_MAP_PROPS).flatMap((prop) => [...prop.blockedTiles]);

describe('THU prop collision footprints', () => {
  test('blocks both object bases and keeps station interaction tiles open', () => {
    for (const tile of propTiles)
      expect(blockedWithPositions(tile, [], map())).toBe('world blocked');
    for (const tile of [
      ...PET_METRO_APPROACH_CELLS,
      { x: 20, y: 22 },
      { x: 21, y: 22 },
      { x: 19, y: 22 },
      { x: 22, y: 22 },
      { x: 32, y: 10 },
      { x: 33, y: 9 },
    ]) {
      expect(blockedWithPositions(tile, [], map())).toBeNull();
      expect(getLargestWalkableComponent(map())).toContainEqual(tile);
    }
  });
  test('changes only the prop footprints and pavilion route, preserving other campuses', () => {
    const original = resolveCampusWorldMap('thu_town').objmap;
    const updated = map().objectTiles;
    const changed = [];
    for (let x = 0; x < 40; x++)
      for (let y = 0; y < 40; y++)
        if (original[0][x][y] !== updated[0][x][y]) changed.push({ x, y });
    const opened = TOWN_TODAY_PAVILION.walkableTiles.filter(
      (tile) => original[0][tile.x][tile.y] !== -1,
    );
    const closed = TOWN_TODAY_PAVILION.blockedTiles.filter(
      (tile) => original[0][tile.x][tile.y] !== 1600,
    );
    expect(changed).toHaveLength(4 + opened.length + closed.length);
    expect(changed).toEqual(expect.arrayContaining([...propTiles, ...opened, ...closed]));
    expect(changed).toEqual(expect.arrayContaining(propTiles));
    for (const tile of propTiles) expect(original[0][tile.x][tile.y]).toBe(-1);
    expect(toSerializedCampusWorldMap('pku_town').objectTiles).toEqual(
      resolveCampusWorldMap('pku_town').objmap,
    );
    expect(toSerializedCampusWorldMap('default_town').objectTiles).toEqual(
      resolveCampusWorldMap('default_town').objmap,
    );
  });
  test('routes from the campus road across the bridge to the pavilion, keeping water and rails blocked', () => {
    const player = new Player({
      id: 'p:0',
      lastInput: 0,
      position: { x: 13, y: 11 },
      facing: { dx: -1, dy: 0 },
      speed: 0,
      human: 'test',
    });
    const game = {
      world: { players: new Map([[player.id, player]]), agents: new Map() },
      worldMap: map(),
    } as unknown as Game;
    const route = findRoute(game, 0, player, TOWN_TODAY_PAVILION.readingTile);
    expect(route).not.toBeNull();
    expect(route?.newDestination).toBeNull();
    for (const tile of TOWN_TODAY_PAVILION.walkableTiles) {
      expect(blockedWithPositions(tile, [], game.worldMap)).toBeNull();
      expect(getLargestWalkableComponent(map())).toContainEqual(tile);
    }
    for (const tile of [
      { x: 10, y: 9 },
      { x: 10, y: 11 },
      { x: 8, y: 13 },
      { x: 6, y: 15 },
      { x: 3, y: 14 },
    ])
      expect(blockedWithPositions(tile, [], game.worldMap)).toBe('world blocked');
    for (const [x, y] of route!.path)
      expect(blockedWithPositions({ x, y }, [], game.worldMap)).toBeNull();
  });
  test.each([false, true])('crosses the deck in both directions (human=%s)', (human) => {
    const points = [
      { x: 13, y: 11 },
      { x: 4, y: 14 },
    ];
    for (const [start, destination] of [points, [...points].reverse()]) {
      const player = new Player({
        id: 'p:0',
        lastInput: 0,
        position: start,
        facing: { dx: -1, dy: 0 },
        speed: 0,
        ...(human ? { human: 'test' } : {}),
      });
      const game = {
        world: { players: new Map([[player.id, player]]), agents: new Map() },
        worldMap: map(),
      } as unknown as Game;
      const route = findRoute(game, 0, player, destination);
      expect(route).not.toBeNull();
      expect(route!.newDestination).toBeNull();
      let deckSamples = 0;
      let follower = initialPetTrail(start, { x: -1, y: 0 }, game.worldMap);
      for (let i = 1; i < route!.path.length; i++) {
        const [ax, ay] = route!.path[i - 1],
          [bx, by] = route!.path[i];
        for (let step = 0; step <= 40; step++) {
          const p = { x: ax + ((bx - ax) * step) / 40, y: ay + ((by - ay) * step) / 40 };
          expect(blockedWithPositions(p, [], game.worldMap)).toBeNull();
          follower = advancePetTrail(follower, p, game.worldMap, 1 / 30);
          expect(petWalkable(game.worldMap, follower.position)).toBe(true);
          if (p.x >= 9 && p.x <= 11) {
            // Independent artwork measurement: feet cross at y=352, not facade y=384.
            expect(p.y * 32 + 32).toBe(352);
            deckSamples++;
          }
        }
      }
      expect(deckSamples).toBeGreaterThan(0);
      for (let frame = 0; frame < 900; frame++) {
        follower = advancePetTrail(follower, destination, game.worldMap, 1 / 60);
        expect(petWalkable(game.worldMap, follower.position)).toBe(true);
      }
      expect(
        Math.hypot(follower.position.x - destination.x, follower.position.y - destination.y),
      ).toBeLessThan(0.9);
      for (const tile of [
        { x: 9, y: 11 },
        { x: 11, y: 11 },
        { x: 8, y: 12 },
        { x: 7, y: 13 },
      ]) {
        expect(blockedWithPositions(tile, [], game.worldMap)).toBe('world blocked');
        const rejected = findRoute(game, 0, player, tile);
        expect(!rejected || rejected.newDestination !== null).toBe(true);
      }
    }
  });
  test.each([false, true])('routes around the station for a human=%s', (human) => {
    const player = new Player({
      id: 'p:0',
      lastInput: 0,
      position: { x: 19, y: 21 },
      facing: { dx: 1, dy: 0 },
      speed: 0,
      ...(human ? { human: 'user:test' } : {}),
    });
    const game = {
      world: { players: new Map([[player.id, player]]), agents: new Map() },
      worldMap: map(),
    } as unknown as Game;
    const route = findRoute(game, 0, player, { x: 21, y: 21 });
    expect(route).not.toBeNull();
    expect(route?.newDestination).toBeNull();
    for (const [x, y] of route!.path)
      expect(blockedWithPositions({ x, y }, [], game.worldMap)).toBeNull();
    expect(route!.path.some(([, y]) => y !== 21)).toBe(true);
    for (const tile of propTiles) {
      const blockedRoute = findRoute(game, 0, player, tile);
      expect(blockedRoute === null || blockedRoute.newDestination !== null).toBe(true);
    }
  });
  test.each([
    { x: 20, y: 21 },
    { x: 9, y: 11 },
    { x: 11, y: 11 },
  ])('moves an occupant off blocked tile %j and clears its old route', (position) => {
    const player = {
      id: 'p:1' as const,
      lastInput: 0,
      position,
      facing: { dx: 1, dy: 0 },
      speed: 1,
      pathfinding: {
        destination: { x: 23, y: 21 },
        started: 0,
        state: { kind: 'needsPath' as const },
      },
    };
    const repaired = relocatePlayersToWalkableMapTiles([player], map());
    expect(repaired.relocatedCount).toBe(1);
    expect(blockedWithPositions(repaired.players[0].position, [], map())).toBeNull();
    expect(repaired.players[0].pathfinding).toBeUndefined();
  });

  test.each([false, true])('routes around the blackboard base for a human=%s', (human) => {
    const crossings = [
      [
        { x: 32, y: 10 },
        { x: 36, y: 10 },
      ],
      [
        { x: 33, y: 9 },
        { x: 33, y: 11 },
      ],
    ];
    for (const [a, b] of crossings) {
      for (const [start, destination] of [
        [a, b],
        [b, a],
      ]) {
        const player = new Player({
          id: 'p:0',
          lastInput: 0,
          position: start,
          facing: { dx: 1, dy: 0 },
          speed: 0,
          ...(human ? { human: 'user:test' } : {}),
        });
        const game = {
          world: { players: new Map([[player.id, player]]), agents: new Map() },
          worldMap: map(),
        } as unknown as Game;
        const route = findRoute(game, 0, player, destination);
        expect(route).not.toBeNull();
        expect(route!.newDestination).toBeNull();
        // Check the travelled segments too, not only the route's turning points.
        for (let i = 1; i < route!.path.length; i++) {
          const [x0, y0] = route!.path[i - 1];
          const [x1, y1] = route!.path[i];
          for (let step = 0; step <= 20; step++) {
            expect(
              blockedWithPositions(
                {
                  x: x0 + ((x1 - x0) * step) / 20,
                  y: y0 + ((y1 - y0) * step) / 20,
                },
                [],
                game.worldMap,
              ),
            ).toBeNull();
          }
        }
      }
    }
  });
});
