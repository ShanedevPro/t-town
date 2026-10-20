import { MAX_HUMAN_PLAYERS } from '../constants';
import { Player, playerInputs } from './player';
import { WorldInputError } from './inputErrors';

describe('player presence input', () => {
  test('refreshes lastInput only for an existing human player', () => {
    const human = { id: 'p:1', human: 'user:a', lastInput: 1_000 };
    const npc = { id: 'p:2', lastInput: 1_000 };
    const game = {
      world: {
        players: new Map([
          ['p:1', human],
          ['p:2', npc],
        ]),
      },
    } as any;

    playerInputs.touchPresence.handler(game, 61_000, { playerId: 'p:1' });

    expect(human.lastInput).toBe(61_000);
    expect(() => playerInputs.touchPresence.handler(game, 61_000, { playerId: 'p:2' })).toThrow(
      'Presence can only be refreshed for a human player.',
    );
  });

  test('returns the authoritative world timestamp for a move command', () => {
    const human = new Player({
      id: 'p:1',
      human: 'user:a',
      lastInput: 1_000,
      position: { x: 1, y: 1 },
      facing: { dx: 1, dy: 0 },
      speed: 0,
    });
    const game = {
      world: {
        players: new Map([[human.id, human]]),
        conversations: new Map(),
        agents: new Map(),
      },
    } as any;

    expect(
      playerInputs.moveTo.handler(game, 2_000, {
        playerId: human.id,
        destination: { x: 2, y: 1 },
        movementRequestId: 'move:test',
      }),
    ).toEqual({
      movementRequestId: 'move:test',
      resolvedDestination: { x: 2, y: 1 },
    });
    expect(human.lastInput).toBe(2_000);
    expect(human.lastMovementRequestId).toBe('move:test');
    expect(human.pathfinding).toBeDefined();
    expect(human.pathfinding?.ignoreNpcCollisions).toBeUndefined();
  });

  test('persists the scoped NPC-soft-obstacle marker only when requested', () => {
    const human = new Player({
      id: 'p:1',
      human: 'user:a',
      lastInput: 1_000,
      position: { x: 1, y: 1 },
      facing: { dx: 1, dy: 0 },
      speed: 0,
    });
    const game = {
      world: {
        players: new Map([[human.id, human]]),
        conversations: new Map(),
        agents: new Map(),
      },
    } as any;

    playerInputs.moveTo.handler(game, 2_000, {
      playerId: human.id,
      destination: { x: 2, y: 1 },
      ignoreNpcCollisions: true,
      movementRequestId: 'move:signal-station',
    });

    expect(human.pathfinding?.ignoreNpcCollisions).toBe(true);
  });

  test('resolves NPC approach intent from the target current authoritative position', () => {
    const human = new Player({
      id: 'p:1',
      human: 'user:a',
      lastInput: 1_000,
      position: { x: 1, y: 1 },
      facing: { dx: 1, dy: 0 },
      speed: 0,
    });
    const npc = new Player({
      id: 'p:2',
      lastInput: 1_000,
      position: { x: 5, y: 5 },
      facing: { dx: -1, dy: 0 },
      speed: 0,
    });
    const game = {
      world: {
        players: new Map([
          [human.id, human],
          [npc.id, npc],
        ]),
        conversations: new Map(),
        agents: new Map([['a:1', { playerId: npc.id }]]),
      },
      worldMap: openWorldMap(),
    } as any;

    const firstMove = playerInputs.moveTo.handler(game, 2_001, {
        playerId: human.id,
        destination: { x: 20, y: 20 },
        approachTargetPlayerId: npc.id,
        movementRequestId: 'move:far-untrusted-hint',
      });
    expect(firstMove.resolvedDestination).toEqual(human.pathfinding?.destination);
    expect(human.pathfinding?.destination).not.toEqual({ x: 20, y: 20 });
    expect(human.pathfinding?.approachTargetPlayerId).toBe(npc.id);
    expect(distanceBetween(human.pathfinding!.destination, npc.position)).toBeLessThan(1.3);

    npc.position = { x: 12, y: 12 };
    const retargetedMove = playerInputs.moveTo.handler(game, 2_002, {
        playerId: human.id,
        destination: { x: 5, y: 4 },
        approachTargetPlayerId: npc.id,
        movementRequestId: 'move:stale-retarget',
      });
    expect(retargetedMove.resolvedDestination).toEqual(human.pathfinding?.destination);
    expect(distanceBetween(human.pathfinding!.destination, npc.position)).toBeLessThan(1.3);
    expect(human.pathfinding?.destination).not.toEqual({ x: 5, y: 4 });
  });

  test('rejects an NPC approach when every adjacent tile is blocked', () => {
    const human = new Player({
      id: 'p:1',
      human: 'user:a',
      lastInput: 1_000,
      position: { x: 1, y: 1 },
      facing: { dx: 1, dy: 0 },
      speed: 0,
    });
    const npc = new Player({
      id: 'p:2',
      lastInput: 1_000,
      position: { x: 5, y: 5 },
      facing: { dx: -1, dy: 0 },
      speed: 0,
    });
    const worldMap = openWorldMap();
    for (const [x, y] of [
      [6, 5],
      [4, 5],
      [5, 6],
      [5, 4],
    ]) {
      worldMap.objectTiles[0][x][y] = 1;
    }
    const game = {
      world: {
        players: new Map([
          [human.id, human],
          [npc.id, npc],
        ]),
        conversations: new Map(),
        agents: new Map([['a:1', { playerId: npc.id }]]),
      },
      worldMap,
    } as any;

    try {
      playerInputs.moveTo.handler(game, 2_000, {
        playerId: human.id,
        destination: { x: 5, y: 4 },
        approachTargetPlayerId: npc.id,
        movementRequestId: 'move:blocked',
      });
      throw new Error('Expected NPC approach to fail.');
    } catch (error) {
      expect(error).toBeInstanceOf(WorldInputError);
      expect((error as WorldInputError).code).toBe('NPC_APPROACH_UNREACHABLE');
    }
  });
});

function openWorldMap(size = 20) {
  return {
    width: size,
    height: size,
    objectTiles: [Array.from({ length: size }, () => Array(size).fill(-1))],
  };
}

function distanceBetween(a: { x: number; y: number }, b: { x: number; y: number }) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

describe('campus human capacity', () => {
  test('accepts eight distinct humans and rejects the ninth with a stable code', () => {
    let nextPlayer = 0;
    const game = {
      world: { players: new Map() },
      worldMap: {
        width: 20,
        height: 20,
        objectTiles: [],
      },
      playerDescriptions: new Map(),
      descriptionsModified: false,
      allocId: () => `p:${nextPlayer++}`,
    } as any;

    for (let index = 0; index < MAX_HUMAN_PLAYERS; index += 1) {
      Player.join(game, 1_000, `Student ${index + 1}`, 'f1', 'Campus student', `user:${index + 1}`);
    }

    expect([...game.world.players.values()].filter((player: Player) => player.human)).toHaveLength(
      MAX_HUMAN_PLAYERS,
    );
    try {
      Player.join(game, 1_000, 'Student 9', 'f1', 'Campus student', 'user:9');
      throw new Error('Expected the ninth human to be rejected.');
    } catch (error) {
      expect(error).toBeInstanceOf(WorldInputError);
      expect((error as WorldInputError).code).toBe('WORLD_FULL');
    }
  });
});
