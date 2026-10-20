import { relocatePlayersToWalkableMapTiles } from './worldMapPlacement';
import type { SerializedPlayer } from '../aiTown/player';

describe('world map player placement repair', () => {
  test('moves blocked and out-of-bounds players to walkable tiles and clears stale paths', () => {
    const map = {
      width: 4,
      height: 4,
      objectTiles: [
        [
          [1600, 1600, 1600, 1600],
          [1600, -1, -1, 1600],
          [1600, -1, 1600, 1600],
          [1600, 1600, 1600, 1600],
        ],
      ],
    };
    const players: SerializedPlayer[] = [
      {
        id: 'p:0',
        position: { x: 2, y: 2 },
        facing: { dx: 1, dy: 0 },
        lastInput: 1,
        pathfinding: { destination: { x: 3, y: 3 }, started: 1, state: { kind: 'needsPath' } },
        speed: 2,
      },
      {
        id: 'p:1',
        position: { x: 9, y: 9 },
        facing: { dx: 0, dy: 1 },
        lastInput: 1,
        pathfinding: { destination: { x: 0, y: 0 }, started: 1, state: { kind: 'needsPath' } },
        speed: 2,
      },
      {
        id: 'p:2',
        position: { x: 1, y: 1 },
        facing: { dx: -1, dy: 0 },
        lastInput: 1,
        speed: 0,
      },
    ];

    const result = relocatePlayersToWalkableMapTiles(players, map);

    expect(result.relocatedCount).toBe(2);
    expect(result.players[0]).toMatchObject({ position: { x: 2, y: 1 }, speed: 0 });
    expect(result.players[0].pathfinding).toBeUndefined();
    expect(result.players[1]).toMatchObject({ position: { x: 1, y: 2 }, speed: 0 });
    expect(result.players[1].pathfinding).toBeUndefined();
    expect(result.players[2]).toBe(players[2]);
  });

  test('moves a player from an isolated walkable island into the largest component', () => {
    const map = {
      width: 5,
      height: 3,
      objectTiles: [
        [
          [1600, 1600, 1600],
          [1600, -1, 1600],
          [1600, -1, 1600],
          [1600, 1600, 1600],
          [1600, -1, 1600],
        ],
      ],
    };
    const isolatedPlayer: SerializedPlayer = {
      id: 'p:0',
      position: { x: 4, y: 1 },
      facing: { dx: -1, dy: 0 },
      lastInput: 1,
      pathfinding: {
        destination: { x: 4, y: 1 },
        started: 1,
        state: { kind: 'needsPath' },
      },
      speed: 2,
    };

    const result = relocatePlayersToWalkableMapTiles([isolatedPlayer], map);

    expect(result.relocatedCount).toBe(1);
    expect(result.players[0]).toMatchObject({
      position: { x: 2, y: 1 },
      speed: 0,
    });
    expect(result.players[0].pathfinding).toBeUndefined();
  });
});
