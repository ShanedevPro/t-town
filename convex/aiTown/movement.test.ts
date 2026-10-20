import {
  findExactRouteToAny,
  findNpcApproachRoute,
  findRoute,
  humanNpcApproachMovementSpeed,
  segmentBlockedWithPositions,
} from './movement';
import { Player } from './player';
import { toSerializedCampusWorldMap } from '../campus/worldMaps';

describe('dynamic-player path routing', () => {
  test('detects a player crossing a segment even when both endpoints are clear', () => {
    expect(segmentBlockedWithPositions({ x: 1, y: 0 }, { x: 2, y: 0 }, [{ x: 1.5, y: 0.7 }])).toBe(
      true,
    );
  });

  test('routes around a player who blocks only the middle of the direct edge', () => {
    const player = new Player({
      id: 'p:0',
      lastInput: 0,
      position: { x: 0, y: 0 },
      facing: { dx: 1, dy: 0 },
      speed: 0,
    });
    const blockingPlayer = new Player({
      id: 'p:1',
      lastInput: 0,
      position: { x: 1.5, y: 0.7 },
      facing: { dx: 1, dy: 0 },
      speed: 0,
    });
    const game = {
      world: {
        players: new Map([
          [player.id, player],
          [blockingPlayer.id, blockingPlayer],
        ]),
        conversations: new Map(),
      },
      worldMap: {
        width: 4,
        height: 3,
        objectTiles: [],
      },
    } as any;

    const route = findRoute(game, 0, player, { x: 3, y: 0 });

    expect(route).not.toBeNull();
    expect(route?.newDestination).toBeNull();
    expect(route?.path.some((component) => component[1] === 2)).toBe(true);
  });

  test('signal-station routing ignores NPCs but keeps humans and world tiles as hard obstacles', () => {
    const student = new Player({
      id: 'p:0',
      human: 'user:student',
      lastInput: 0,
      position: { x: 0, y: 0 },
      facing: { dx: 1, dy: 0 },
      speed: 0,
      pathfinding: {
        destination: { x: 3, y: 0 },
        ignoreNpcCollisions: true,
        started: 0,
        state: { kind: 'needsPath' },
      },
    });
    const npc = new Player({
      id: 'p:1',
      lastInput: 0,
      position: { x: 1, y: 0 },
      facing: { dx: 1, dy: 0 },
      speed: 0,
    });
    const otherStudent = new Player({
      id: 'p:2',
      human: 'user:other',
      lastInput: 0,
      position: { x: 2, y: 0 },
      facing: { dx: 1, dy: 0 },
      speed: 0,
    });
    const game = {
      world: {
        players: new Map([
          [student.id, student],
          [npc.id, npc],
        ]),
        agents: new Map([['a:1', { playerId: npc.id }]]),
      },
      worldMap: { width: 4, height: 1, objectTiles: [] },
    } as any;

    expect(findRoute(game, 0, student, { x: 3, y: 0 })?.newDestination).toBeNull();

    game.world.players.set(otherStudent.id, otherStudent);
    expect(findRoute(game, 0, student, { x: 3, y: 0 })?.newDestination).toEqual({ x: 1, y: 0 });

    game.world.players.delete(otherStudent.id);
    game.worldMap.objectTiles = [[[-1], [0], [-1], [-1]]];
    expect(findRoute(game, 0, student, { x: 3, y: 0 })).toBeNull();
  });

  test('reaches the THU signal station instead of pinning the destination at the NPC choke', () => {
    const student = new Player({
      id: 'p:837',
      human: 'user:student',
      lastInput: 0,
      position: { x: 35, y: 16 },
      facing: { dx: 1, dy: 0 },
      speed: 0,
      pathfinding: {
        destination: { x: 21, y: 22 },
        started: 0,
        state: { kind: 'needsPath' },
      },
    });
    const npc = new Player({
      id: 'p:838',
      lastInput: 0,
      position: { x: 27, y: 19 },
      facing: { dx: 0, dy: 1 },
      speed: 0,
    });
    const game = {
      world: {
        players: new Map([
          [student.id, student],
          [npc.id, npc],
        ]),
        agents: new Map([['a:1', { playerId: npc.id }]]),
      },
      worldMap: toSerializedCampusWorldMap('thu_town'),
    } as any;

    expect(findRoute(game, 0, student, { x: 21, y: 22 })?.newDestination).toEqual({
      x: 27,
      y: 18,
    });

    student.pathfinding!.ignoreNpcCollisions = true;
    expect(findRoute(game, 0, student, { x: 21, y: 22 })?.newDestination).toBeNull();
  });

  test('uses an exact adjacent goal for an explicit NPC approach', () => {
    const student = new Player({
      id: 'p:0',
      human: 'user:student',
      lastInput: 0,
      position: { x: 0, y: 0 },
      facing: { dx: 1, dy: 0 },
      speed: 0,
      pathfinding: {
        destination: { x: 2, y: 0 },
        approachTargetPlayerId: 'p:1',
        started: 0,
        state: { kind: 'needsPath' },
      },
    });
    const npc = new Player({
      id: 'p:1',
      lastInput: 0,
      position: { x: 2, y: 0 },
      facing: { dx: -1, dy: 0 },
      speed: 0,
    });
    const game = {
      world: {
        players: new Map([
          [student.id, student],
          [npc.id, npc],
        ]),
        conversations: new Map(),
      },
      worldMap: {
        width: 3,
        height: 1,
        objectTiles: [],
      },
    } as any;

    const route = findExactRouteToAny(game, 0, student, [{ x: 1, y: 0 }], [npc.id]);

    expect(route?.destination).toEqual({ x: 1, y: 0 });
    expect(route?.path.at(-1)?.slice(0, 2)).toEqual([1, 0]);
    expect(route?.path.at(-1)?.[4]).toBeCloseTo(1_000 / humanNpcApproachMovementSpeed);
  });

  test('does not ignore map walls while ignoring NPC collision for an explicit approach', () => {
    const student = new Player({
      id: 'p:0',
      human: 'user:student',
      lastInput: 0,
      position: { x: 0, y: 0 },
      facing: { dx: 1, dy: 0 },
      speed: 0,
    });
    const npc = new Player({
      id: 'p:1',
      lastInput: 0,
      position: { x: 2, y: 0 },
      facing: { dx: -1, dy: 0 },
      speed: 0,
    });
    const game = {
      world: {
        players: new Map([
          [student.id, student],
          [npc.id, npc],
        ]),
      },
      worldMap: {
        width: 3,
        height: 1,
        objectTiles: [[[-1], [0], [-1]]],
      },
    } as any;

    expect(findExactRouteToAny(game, 0, student, [{ x: 2, y: 0 }], [npc.id])).toBeNull();
  });

  test('does not turn a partial path into an NPC approach destination', () => {
    const student = new Player({
      id: 'p:0',
      human: 'user:student',
      lastInput: 0,
      position: { x: 0, y: 0 },
      facing: { dx: 1, dy: 0 },
      speed: 0,
    });
    const blocker = new Player({
      id: 'p:1',
      lastInput: 0,
      position: { x: 2, y: 0 },
      facing: { dx: 1, dy: 0 },
      speed: 0,
    });
    const game = {
      world: {
        players: new Map([
          [student.id, student],
          [blocker.id, blocker],
        ]),
      },
      worldMap: { width: 4, height: 1, objectTiles: [] },
    } as any;

    expect(findExactRouteToAny(game, 0, student, [{ x: 3, y: 0 }])).toBeNull();
    expect(findRoute(game, 0, student, { x: 3, y: 0 })?.newDestination).toEqual({ x: 1, y: 0 });
    expect(findNpcApproachRoute(game, 0, student, [{ x: 3, y: 0 }])).toMatchObject({
      destination: { x: 1, y: 0 },
      exact: false,
    });
  });

  test('chooses another exact NPC side when the nearest side is occupied', () => {
    const student = new Player({
      id: 'p:0',
      human: 'user:student',
      lastInput: 0,
      position: { x: 0, y: 1 },
      facing: { dx: 1, dy: 0 },
      speed: 0,
    });
    const blocker = new Player({
      id: 'p:1',
      lastInput: 0,
      position: { x: 3, y: 1 },
      facing: { dx: 1, dy: 0 },
      speed: 0,
    });
    const npc = new Player({
      id: 'p:2',
      lastInput: 0,
      position: { x: 4, y: 1 },
      facing: { dx: -1, dy: 0 },
      speed: 0,
    });
    const game = {
      world: {
        players: new Map([
          [student.id, student],
          [blocker.id, blocker],
          [npc.id, npc],
        ]),
      },
      worldMap: { width: 5, height: 3, objectTiles: [] },
    } as any;

    const route = findExactRouteToAny(
      game,
      0,
      student,
      [
        { x: 3, y: 1 },
        { x: 4, y: 0 },
        { x: 4, y: 2 },
      ],
      [npc.id],
    );

    expect(route?.destination).not.toEqual({ x: 3, y: 1 });
    expect([
      { x: 4, y: 0 },
      { x: 4, y: 2 },
    ]).toContainEqual(route?.destination);
  });
});
