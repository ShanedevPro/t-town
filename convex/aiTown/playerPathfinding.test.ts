import { afterEach, jest } from '@jest/globals';
import { COLLISION_THRESHOLD, CONVERSATION_DISTANCE, PATHFINDING_TIMEOUT } from '../constants';
import { distance } from '../util/geometry';
import { Player } from './player';

afterEach(() => {
  jest.restoreAllMocks();
});

function movingPlayer() {
  return new Player({
    id: 'p:0',
    lastInput: 0,
    position: { x: 0, y: 0 },
    facing: { dx: 1, dy: 0 },
    speed: 0,
    pathfinding: {
      destination: { x: 100, y: 0 },
      started: 0,
      state: {
        kind: 'moving',
        path: [
          [0, 0, 1, 0, 0],
          [100, 0, 1, 0, 100_000],
        ],
      },
    },
  });
}

function openGame(player: Player) {
  return {
    world: {
      players: new Map([[player.id, player]]),
    },
    worldMap: {
      width: 101,
      height: 1,
      objectTiles: [],
    },
  } as any;
}

describe('player pathfinding progress timeout', () => {
  test('keeps a route longer than the timeout alive while the player is moving', () => {
    const player = movingPlayer();
    const game = openGame(player);
    const afterOriginalDeadline = PATHFINDING_TIMEOUT + 1_000;

    player.tickPosition(game, afterOriginalDeadline);
    player.tickPathfinding(game, afterOriginalDeadline + 1);

    expect(player.position.x).toBeCloseTo(61);
    expect(player.pathfinding?.started).toBe(afterOriginalDeadline);
    expect(player.pathfinding).toBeDefined();
  });

  test('still stops a route after a full timeout window without progress', () => {
    const player = movingPlayer();
    const game = openGame(player);
    const lastProgressAt = PATHFINDING_TIMEOUT + 1_000;
    const warning = jest.spyOn(console, 'warn').mockImplementation(() => undefined);

    player.tickPosition(game, lastProgressAt);
    player.tickPathfinding(game, lastProgressAt + PATHFINDING_TIMEOUT + 1);

    expect(player.pathfinding).toBeUndefined();
    expect(player.speed).toBe(0);
    warning.mockRestore();
  });

  test('waits and replans when another player temporarily blocks every first step', () => {
    const player = new Player({
      id: 'p:0',
      human: 'user:student',
      lastInput: 0,
      position: { x: 0, y: 0 },
      facing: { dx: 1, dy: 0 },
      speed: 0,
      pathfinding: {
        destination: { x: 2, y: 0 },
        started: 0,
        state: { kind: 'needsPath' },
      },
    });
    const blocker = new Player({
      id: 'p:1',
      human: 'user:blocker',
      lastInput: 0,
      position: { x: 1, y: 0 },
      facing: { dx: 1, dy: 0 },
      speed: 0,
    });
    const game = {
      world: {
        players: new Map([
          [player.id, player],
          [blocker.id, blocker],
        ]),
      },
      worldMap: {
        width: 3,
        height: 1,
        objectTiles: [],
      },
      numPathfinds: 0,
    } as any;
    const random = jest.spyOn(Math, 'random').mockReturnValue(1);
    const debug = jest.spyOn(console, 'debug').mockImplementation(() => undefined);

    player.tickPathfinding(game, 0);
    expect(player.pathfinding?.state).toEqual({
      kind: 'waiting',
      until: 1_000,
    });

    game.world.players.delete(blocker.id);
    game.numPathfinds = 0;
    player.tickPathfinding(game, 1_001);
    expect(player.pathfinding?.state.kind).toBe('moving');

    random.mockRestore();
    debug.mockRestore();
  });

  test('treats ambient NPCs as soft obstacles during an explicit approach', () => {
    const student = new Player({
      id: 'p:0',
      human: 'user:student',
      lastInput: 0,
      position: { x: 0, y: 0 },
      facing: { dx: 1, dy: 0 },
      speed: 0,
      pathfinding: {
        destination: { x: 3, y: 0 },
        approachTargetPlayerId: 'p:2',
        started: 0,
        state: { kind: 'needsPath' },
      },
    });
    const ambientNpc = new Player({
      id: 'p:1',
      lastInput: 0,
      position: { x: 2, y: 0 },
      facing: { dx: 1, dy: 0 },
      speed: 0,
    });
    const targetNpc = new Player({
      id: 'p:2',
      lastInput: 0,
      position: { x: 4, y: 0 },
      facing: { dx: -1, dy: 0 },
      speed: 0,
    });
    const game = {
      world: {
        players: new Map([
          [student.id, student],
          [ambientNpc.id, ambientNpc],
          [targetNpc.id, targetNpc],
        ]),
        agents: new Map([
          ['a:1', { playerId: ambientNpc.id }],
          ['a:2', { playerId: targetNpc.id }],
        ]),
      },
      worldMap: { width: 5, height: 1, objectTiles: [] },
      numPathfinds: 0,
    } as any;

    student.tickPathfinding(game, 0);

    expect(student.pathfinding?.destination).toEqual({ x: 3, y: 0 });
    expect(student.pathfinding?.state.kind).toBe('moving');
  });

  test('advances an NPC approach to the nearest reachable point and then replans', () => {
    const student = new Player({
      id: 'p:0',
      human: 'user:student',
      lastInput: 0,
      position: { x: 0, y: 0 },
      facing: { dx: 1, dy: 0 },
      speed: 0,
      pathfinding: {
        destination: { x: 3, y: 0 },
        approachTargetPlayerId: 'p:2',
        started: 0,
        state: { kind: 'needsPath' },
      },
    });
    const blocker = new Player({
      id: 'p:1',
      lastInput: 0,
      position: { x: 2, y: 0 },
      facing: { dx: 1, dy: 0 },
      speed: 0,
    });
    const npc = new Player({
      id: 'p:2',
      lastInput: 0,
      position: { x: 4, y: 0 },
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
      worldMap: { width: 5, height: 1, objectTiles: [] },
      numPathfinds: 0,
    } as any;
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);

    student.tickPathfinding(game, 0);
    expect(student.pathfinding?.destination).toEqual({ x: 1, y: 0 });
    expect(student.pathfinding?.approachTargetPlayerId).toBe(npc.id);
    expect(student.pathfinding?.state.kind).toBe('moving');

    game.world.players.delete(blocker.id);
    student.tickPosition(game, 1_000);
    game.numPathfinds = 0;
    student.tickPathfinding(game, 1_001);
    expect(student.pathfinding?.destination).toEqual({ x: 3, y: 0 });
    expect(student.pathfinding?.approachTargetPlayerId).toBe(npc.id);
    expect(student.pathfinding?.state.kind).toBe('moving');
  });

  test('recomputes an NPC approach from the target current position before pathfinding', () => {
    const student = new Player({
      id: 'p:0',
      human: 'user:student',
      lastInput: 0,
      position: { x: 0, y: 0 },
      facing: { dx: 1, dy: 0 },
      speed: 0,
      pathfinding: {
        destination: { x: 1, y: 0 },
        approachTargetPlayerId: 'p:1',
        started: 0,
        state: { kind: 'needsPath' },
      },
    });
    const npc = new Player({
      id: 'p:1',
      lastInput: 0,
      position: { x: 4, y: 0 },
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
      worldMap: { width: 5, height: 1, objectTiles: [] },
      numPathfinds: 0,
    } as any;

    student.tickPathfinding(game, 0);

    expect(student.pathfinding?.destination).toEqual({ x: 3, y: 0 });
    expect(student.pathfinding?.state.kind).toBe('moving');
  });

  test('stops an explicit NPC approach at the shared conversation distance', () => {
    const student = new Player({
      id: 'p:0',
      human: 'user:student',
      lastInput: 0,
      position: { x: 0, y: 0 },
      facing: { dx: 1, dy: 0 },
      speed: 0,
      pathfinding: {
        destination: { x: 5, y: 0 },
        approachTargetPlayerId: 'p:1',
        started: 0,
        state: {
          kind: 'moving',
          path: [
            [0, 0, 1, 0, 0],
            [5, 0, 1, 0, 5_000],
          ],
        },
      },
    });
    const npc = new Player({
      id: 'p:1',
      lastInput: 0,
      position: { x: 5, y: 0 },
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
        width: 6,
        height: 1,
        objectTiles: [],
      },
    } as any;

    student.tickPosition(game, 4_000);

    const stopDistance = distance(student.position, npc.position);
    expect(stopDistance).toBeCloseTo((COLLISION_THRESHOLD + CONVERSATION_DISTANCE) / 2);
    expect(stopDistance).toBeLessThan(CONVERSATION_DISTANCE);
    expect(stopDistance).toBeGreaterThan(COLLISION_THRESHOLD);
    expect(stopDistance + 0.2).toBeLessThan(CONVERSATION_DISTANCE);
    expect(student.pathfinding).toBeUndefined();
    expect(student.speed).toBe(0);
  });

  test('stops safely when a delayed tick would jump into a fractional NPC position', () => {
    const student = new Player({
      id: 'p:0',
      human: 'user:student',
      lastInput: 0,
      position: { x: 0, y: 0 },
      facing: { dx: 1, dy: 0 },
      speed: 0,
      pathfinding: {
        destination: { x: 3, y: 0 },
        approachTargetPlayerId: 'p:1',
        started: 0,
        state: {
          kind: 'moving',
          path: [
            [0, 0, 1, 0, 0],
            [3, 0, 1, 0, 3_000],
          ],
        },
      },
    });
    const npc = new Player({
      id: 'p:1',
      lastInput: 0,
      position: { x: 2.5, y: 0.5 },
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
        width: 4,
        height: 2,
        objectTiles: [],
      },
    } as any;

    student.tickPosition(game, 3_000);

    const finalDistance = distance(student.position, npc.position);
    expect(finalDistance).toBeLessThan(CONVERSATION_DISTANCE);
    expect(finalDistance).toBeGreaterThan(COLLISION_THRESHOLD);
    expect(student.pathfinding).toBeUndefined();
    expect(student.speed).toBe(0);
  });

  test('stops on the near side when one delayed tick crosses the whole conversation radius', () => {
    const student = new Player({
      id: 'p:0',
      human: 'user:student',
      lastInput: 0,
      position: { x: 0, y: 0 },
      facing: { dx: 1, dy: 0 },
      speed: 0,
      pathfinding: {
        destination: { x: 5, y: 0 },
        approachTargetPlayerId: 'p:1',
        started: 0,
        state: {
          kind: 'moving',
          path: [
            [0, 0, 1, 0, 0],
            [5, 0, 1, 0, 5_000],
          ],
        },
      },
    });
    const npc = new Player({
      id: 'p:1',
      lastInput: 0,
      position: { x: 2.5, y: 0 },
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
      worldMap: { width: 6, height: 1, objectTiles: [] },
    } as any;

    student.tickPosition(game, 5_000);

    const finalDistance = distance(student.position, npc.position);
    expect(student.position.x).toBeLessThan(npc.position.x);
    expect(finalDistance).toBeLessThan(CONVERSATION_DISTANCE);
    expect(finalDistance).toBeGreaterThan(COLLISION_THRESHOLD);
    expect(student.pathfinding).toBeUndefined();
  });

  test('does not stop ordinary manual movement merely because an NPC is nearby', () => {
    const student = movingPlayer();
    const npc = new Player({
      id: 'p:1',
      lastInput: 0,
      position: { x: 62, y: 0 },
      facing: { dx: -1, dy: 0 },
      speed: 0,
    });
    const game = openGame(student);
    game.world.players.set(npc.id, npc);

    student.tickPosition(game, 61_000);

    expect(student.pathfinding).toBeDefined();
  });

  test('passes an ambient NPC at runtime only for an explicit NPC approach', () => {
    const student = new Player({
      id: 'p:0',
      human: 'user:student',
      lastInput: 0,
      position: { x: 0, y: 0 },
      facing: { dx: 1, dy: 0 },
      speed: 0,
      pathfinding: {
        destination: { x: 4, y: 0 },
        approachTargetPlayerId: 'p:2',
        started: 0,
        state: {
          kind: 'moving',
          path: [
            [0, 0, 1, 0, 0],
            [4, 0, 1, 0, 4_000],
          ],
        },
      },
    });
    const ambientNpc = new Player({
      id: 'p:1',
      lastInput: 0,
      position: { x: 1, y: 0 },
      facing: { dx: 1, dy: 0 },
      speed: 0,
    });
    const targetNpc = new Player({
      id: 'p:2',
      lastInput: 0,
      position: { x: 5, y: 0 },
      facing: { dx: -1, dy: 0 },
      speed: 0,
    });
    const game = {
      world: {
        players: new Map([
          [student.id, student],
          [ambientNpc.id, ambientNpc],
          [targetNpc.id, targetNpc],
        ]),
        agents: new Map([
          ['a:1', { playerId: ambientNpc.id }],
          ['a:2', { playerId: targetNpc.id }],
        ]),
      },
      worldMap: { width: 6, height: 1, objectTiles: [] },
    } as any;

    student.tickPosition(game, 1_000);

    expect(student.position).toEqual({ x: 1, y: 0 });
    expect(student.pathfinding?.state.kind).toBe('moving');
  });

  test('keeps another human as a hard runtime obstacle during an explicit NPC approach', () => {
    const student = new Player({
      id: 'p:0',
      human: 'user:student',
      lastInput: 0,
      position: { x: 0, y: 0 },
      facing: { dx: 1, dy: 0 },
      speed: 0,
      pathfinding: {
        destination: { x: 4, y: 0 },
        approachTargetPlayerId: 'p:2',
        started: 0,
        state: {
          kind: 'moving',
          path: [
            [0, 0, 1, 0, 0],
            [4, 0, 1, 0, 4_000],
          ],
        },
      },
    });
    const otherStudent = new Player({
      id: 'p:1',
      human: 'user:other-student',
      lastInput: 0,
      position: { x: 1, y: 0 },
      facing: { dx: 1, dy: 0 },
      speed: 0,
    });
    const targetNpc = new Player({
      id: 'p:2',
      lastInput: 0,
      position: { x: 5, y: 0 },
      facing: { dx: -1, dy: 0 },
      speed: 0,
    });
    const game = {
      world: {
        players: new Map([
          [student.id, student],
          [otherStudent.id, otherStudent],
          [targetNpc.id, targetNpc],
        ]),
        agents: new Map([['a:2', { playerId: targetNpc.id }]]),
      },
      worldMap: { width: 6, height: 1, objectTiles: [] },
    } as any;
    const random = jest.spyOn(Math, 'random').mockReturnValue(1);
    const warning = jest.spyOn(console, 'warn').mockImplementation(() => undefined);

    student.tickPosition(game, 1_000);

    expect(student.position).toEqual({ x: 0, y: 0 });
    expect(student.pathfinding?.state).toEqual({ kind: 'waiting', until: 2_000 });

    random.mockRestore();
    warning.mockRestore();
  });

  test('keeps ambient NPC collision for ordinary manual movement', () => {
    const student = new Player({
      id: 'p:0',
      human: 'user:student',
      lastInput: 0,
      position: { x: 0, y: 0 },
      facing: { dx: 1, dy: 0 },
      speed: 0,
      pathfinding: {
        destination: { x: 2, y: 0 },
        started: 0,
        state: {
          kind: 'moving',
          path: [
            [0, 0, 1, 0, 0],
            [2, 0, 1, 0, 2_000],
          ],
        },
      },
    });
    const ambientNpc = new Player({
      id: 'p:1',
      lastInput: 0,
      position: { x: 1, y: 0 },
      facing: { dx: 1, dy: 0 },
      speed: 0,
    });
    const game = {
      world: {
        players: new Map([
          [student.id, student],
          [ambientNpc.id, ambientNpc],
        ]),
        agents: new Map([['a:1', { playerId: ambientNpc.id }]]),
      },
      worldMap: { width: 3, height: 1, objectTiles: [] },
    } as any;
    const random = jest.spyOn(Math, 'random').mockReturnValue(1);
    const warning = jest.spyOn(console, 'warn').mockImplementation(() => undefined);

    student.tickPosition(game, 1_000);

    expect(student.position).toEqual({ x: 0, y: 0 });
    expect(student.pathfinding?.state).toEqual({ kind: 'waiting', until: 2_000 });

    random.mockRestore();
    warning.mockRestore();
  });

  test('signal-station movement passes an NPC at runtime without weakening human collision', () => {
    const stationWalker = new Player({
      id: 'p:0',
      human: 'user:student',
      lastInput: 0,
      position: { x: 0, y: 0 },
      facing: { dx: 1, dy: 0 },
      speed: 0,
      pathfinding: {
        destination: { x: 2, y: 0 },
        ignoreNpcCollisions: true,
        started: 0,
        state: {
          kind: 'moving',
          path: [
            [0, 0, 1, 0, 0],
            [2, 0, 1, 0, 2_000],
          ],
        },
      },
    });
    const npc = new Player({
      id: 'p:1',
      lastInput: 0,
      position: { x: 1, y: 0 },
      facing: { dx: -1, dy: 0 },
      speed: 0,
    });
    const game = {
      world: {
        players: new Map([
          [stationWalker.id, stationWalker],
          [npc.id, npc],
        ]),
        agents: new Map([['a:1', { playerId: npc.id }]]),
      },
      worldMap: { width: 3, height: 1, objectTiles: [] },
    } as any;

    stationWalker.tickPosition(game, 1_000);
    expect(stationWalker.position).toEqual({ x: 1, y: 0 });
    expect(stationWalker.pathfinding?.state.kind).toBe('moving');

    stationWalker.position = { x: 0, y: 0 };
    stationWalker.pathfinding = {
      destination: { x: 2, y: 0 },
      ignoreNpcCollisions: true,
      started: 0,
      state: {
        kind: 'moving',
        path: [
          [0, 0, 1, 0, 0],
          [2, 0, 1, 0, 2_000],
        ],
      },
    };
    npc.human = 'user:other';
    game.world.agents.clear();
    const random = jest.spyOn(Math, 'random').mockReturnValue(1);
    const warning = jest.spyOn(console, 'warn').mockImplementation(() => undefined);

    stationWalker.tickPosition(game, 1_000);
    expect(stationWalker.position).toEqual({ x: 0, y: 0 });
    expect(stationWalker.pathfinding?.state).toEqual({ kind: 'waiting', until: 2_000 });

    random.mockRestore();
    warning.mockRestore();
  });
});
