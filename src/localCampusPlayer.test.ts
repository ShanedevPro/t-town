import { LocalCampusPlayer, LOCAL_CAMPUS_PLAYER_ID } from './localCampusPlayer';
import { World } from '../convex/aiTown/world';
import { WorldMap } from '../convex/aiTown/worldMap';
import { blockedWithPositions } from '../convex/aiTown/movement';
import { distance } from '../convex/util/geometry';
import { parseGameId } from '../convex/aiTown/ids';
import { CONVERSATION_DISTANCE } from '../convex/constants';
import { reactionEmoji } from '../data/characterReactions';

test('personal reactions expire without changing movement or broadcasting a server player', () => {
  const { world, controller, serverWorld } = fixture();
  controller.moveTo(world, { x: 7, y: 2 });
  const path = controller.player.pathfinding;
  controller.react('love', 1000);
  expect(reactionEmoji(controller.player.reaction, 3999)).toBe('❤️');
  expect(reactionEmoji(controller.player.reaction, 4000)).toBeUndefined();
  expect(controller.player.pathfinding).toBe(path);
  expect(serverWorld.players.has(LOCAL_CAMPUS_PLAYER_ID)).toBe(false);
  expect(() => controller.react('happy', 2999)).toThrow('Wait');
  controller.react('attention', 3000);
  expect(controller.player.reaction?.kind).toBe('attention');
});

function fixture() {
  const objects = Array.from({ length: 10 }, () => Array(10).fill(-1));
  for (let y = 0; y < 7; y++) objects[4][y] = 1;
  const map = new WorldMap({
    width: 10,
    height: 10,
    tileDim: 32,
    tileSetUrl: '',
    tileSetDimX: 32,
    tileSetDimY: 32,
    bgTiles: [],
    objectTiles: [objects],
    animatedSprites: [],
  });
  const serverWorld = new World({
    nextId: 2,
    conversations: [],
    agents: [{ id: 'a:1', playerId: 'p:1' }],
    players: [
      { id: 'p:1', lastInput: 0, position: { x: 8, y: 2 }, facing: { dx: 0, dy: 1 }, speed: 0 },
    ],
  });
  const controller = new LocalCampusPlayer(map);
  const world = controller.attachWorld(serverWorld);
  controller.player.position = { x: 1, y: 2 };
  return { map, world, serverWorld, controller };
}

test('walks around walls without adding the local student to the server snapshot', () => {
  const { map, world, serverWorld, controller } = fixture();
  const before = serverWorld.serialize();
  controller.moveTo(world, { x: 7, y: 2 });
  for (let tick = 0; tick < 2_000 && controller.player.pathfinding; tick++) {
    controller.advance(world, 16);
    expect(blockedWithPositions(controller.player.position, [], map)).toBeNull();
  }
  expect(controller.player.position).toEqual({ x: 7, y: 2 });
  expect(serverWorld.serialize()).toEqual(before);
  expect(serverWorld.players.has(LOCAL_CAMPUS_PLAYER_ID)).toBe(false);
});

test('retains local progress across server snapshots and stops immediately on cancellation', () => {
  const { world, serverWorld, controller } = fixture();
  const command = controller.moveTo(world, { x: 2, y: 6 });
  controller.advance(world, 16);
  const position = { ...controller.player.position };
  const updatedWorld = controller.attachWorld(new World(serverWorld.serialize()));
  expect(updatedWorld.players.get(LOCAL_CAMPUS_PLAYER_ID)?.position).toEqual(position);
  const stop = controller.moveTo(updatedWorld, null);
  expect(stop.movementRequestId).not.toBe(command.movementRequestId);
  controller.advance(updatedWorld, 5_000);
  expect(controller.player.position).toEqual(position);
  expect(controller.player.speed).toBe(0);
  expect(controller.player.pathfinding).toBeUndefined();
});

test('approaches an NPC locally and follows its updated position without moving the shared NPC', () => {
  const { world, serverWorld, controller } = fixture();
  const npcId = parseGameId('players', 'p:1');
  controller.moveTo(world, { x: 7, y: 2 }, npcId);
  const updated = new World(serverWorld.serialize());
  updated.players.get(npcId)!.position = { x: 8, y: 6 };
  const updatedWorld = controller.attachWorld(updated);
  for (let tick = 0; tick < 2_000 && controller.player.pathfinding; tick++) {
    controller.advance(updatedWorld, 16);
  }
  expect(distance(controller.player.position, { x: 8, y: 6 })).toBeLessThan(CONVERSATION_DISTANCE);
  expect(updated.players.get(npcId)!.position).toEqual({ x: 8, y: 6 });
  expect(serverWorld.players.get(npcId)!.position).toEqual({ x: 8, y: 2 });
});

test('bounds elapsed time after a hidden tab and rejects invalid destinations and NPCs', () => {
  const { world, controller } = fixture();
  controller.moveTo(world, { x: 1, y: 8 });
  const before = { ...controller.player.position };
  controller.advance(world, 60_000);
  expect(distance(before, controller.player.position)).toBeLessThan(1);
  expect(() => controller.moveTo(world, { x: NaN, y: 2 })).toThrow('valid map');
  expect(() => controller.moveTo(world, { x: 2, y: 2 }, parseGameId('players', 'p:9'))).toThrow(
    'NPC',
  );
});
