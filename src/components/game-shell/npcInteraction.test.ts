import {
  decideNpcApproachProgress,
  distanceBetweenPositions,
  fallbackCharacterForRole,
  findNpcViewByPlayerId,
  getNpcApproachDestination,
  getNpcConversationToWatch,
  hasObservedNpcMoveCommand,
  isNpcDestinationStale,
  portraitKeyForRole,
  shouldSubmitNpcStop,
  type CampusNpcView,
} from './npcInteraction';
import { type GameId } from '../../../convex/aiTown/ids';
import { World } from '../../../convex/aiTown/world';

const president = {
  universityId: 'thu_town',
  role: 'President',
  playerId: 'p:1' as GameId<'players'>,
  name: 'Tessa Hua',
  character: 'f1',
  portraitKey: 'president',
} satisfies CampusNpcView;

describe('NPC RPG interaction helpers', () => {
  test('either talking NPC selects the same public conversation, without selecting human chats', () => {
    const world = new World({
      nextId: 20,
      players: [0, 1].map((i) => ({
        id: `p:${i}`,
        position: { x: i, y: 1 },
        facing: { dx: 1, dy: 0 },
        speed: 0,
        lastInput: 0,
      })),
      agents: [0, 1].map((i) => ({ id: `a:${i}`, playerId: `p:${i}` })),
      conversations: [
        {
          id: 'c:10',
          creator: 'p:0',
          created: 1,
          numMessages: 2,
          participants: [0, 1].map((i) => ({
            playerId: `p:${i}`,
            invited: 1,
            status: { kind: 'participating', started: 1 },
          })),
        },
      ],
    });
    const [first, second] = [...world.players.values()];
    expect(getNpcConversationToWatch(world, first.id)).toBe('c:10');
    expect(getNpcConversationToWatch(world, second.id)).toBe('c:10');
    second.human = 'private-student';
    expect(getNpcConversationToWatch(world, first.id)).toBeUndefined();
    delete second.human;
    [...world.conversations.values()][0].participants.get(first.id)!.status = {
      kind: 'walkingOver',
    };
    expect(getNpcConversationToWatch(world, first.id)).toBeUndefined();
    world.conversations.clear();
    expect(getNpcConversationToWatch(world, first.id)).toBeUndefined();
  });
  test('measures authoritative map distance', () => {
    expect(distanceBetweenPositions({ x: 2, y: 3 }, { x: 5, y: 7 })).toBe(5);
  });

  test('retargets only when the destination is no longer close enough to the NPC', () => {
    expect(isNpcDestinationStale({ x: 5, y: 4 }, { x: 5, y: 5 })).toBe(false);
    expect(isNpcDestinationStale({ x: 5, y: 4 }, { x: 7, y: 5 })).toBe(true);
  });

  test('keeps a long valid engine path active without a UI journey deadline', () => {
    expect(
      decideNpcApproachProgress({
        playerPosition: { x: 0, y: 0 },
        npcPosition: { x: 30, y: 0 },
        destination: { x: 29, y: 0 },
        movePending: false,
        hasPathfinding: true,
      }),
    ).toBe('wait');
  });

  test('does not reset an active engine path while the NPC keeps moving', () => {
    expect(
      decideNpcApproachProgress({
        playerPosition: { x: 0, y: 0 },
        npcPosition: { x: 34, y: 0 },
        destination: { x: 29, y: 0 },
        movePending: false,
        hasPathfinding: true,
      }),
    ).toBe('wait');
  });

  test('waits until the world subscription observes the completed move command', () => {
    expect(hasObservedNpcMoveCommand('move:old', 'move:new')).toBe(false);
    expect(hasObservedNpcMoveCommand('move:new', 'move:new')).toBe(true);
    expect(hasObservedNpcMoveCommand('move:old', undefined)).toBe(true);
  });

  test('submits at most one stop command for each approach generation', () => {
    expect(shouldSubmitNpcStop(-1, 0)).toBe(true);
    expect(shouldSubmitNpcStop(0, 0)).toBe(false);
    expect(shouldSubmitNpcStop(1, 0)).toBe(false);
    expect(shouldSubmitNpcStop(0, 1)).toBe(true);
  });

  test('fails only after engine pathfinding has actually ended out of range', () => {
    expect(
      decideNpcApproachProgress({
        playerPosition: { x: 28, y: 0 },
        npcPosition: { x: 30, y: 0 },
        destination: { x: 29, y: 0 },
        movePending: false,
        hasPathfinding: false,
      }),
    ).toBe('failed');
  });

  test('chooses the nearest unblocked cardinal tile around the NPC', () => {
    expect(
      getNpcApproachDestination({
        npcPosition: { x: 5.4, y: 5.2 },
        playerPosition: { x: 2, y: 5 },
        isWorldBlocked: (position) => position.x === 4 && position.y === 5,
      }),
    ).toEqual({ x: 5, y: 6 });
  });

  test('reports no approach destination when every adjacent tile is blocked', () => {
    expect(
      getNpcApproachDestination({
        npcPosition: { x: 5, y: 5 },
        playerPosition: { x: 2, y: 5 },
        isWorldBlocked: () => true,
      }),
    ).toBeUndefined();
  });

  test('never selects a cardinal tile outside the shared conversation distance', () => {
    expect(
      getNpcApproachDestination({
        npcPosition: { x: 5.9, y: 5.9 },
        playerPosition: { x: 0, y: 5 },
        isWorldBlocked: () => false,
      }),
    ).toEqual({ x: 5, y: 6 });
  });

  test('lets runtime collision stop a route toward a fractional NPC', () => {
    expect(
      getNpcApproachDestination({
        npcPosition: { x: 5.8, y: 5 },
        playerPosition: { x: 8, y: 5 },
        isWorldBlocked: () => false,
      }),
    ).toEqual({ x: 6, y: 5 });
  });

  test('prefers an unoccupied side of a crowded NPC', () => {
    expect(
      getNpcApproachDestination({
        npcPosition: { x: 5, y: 5 },
        playerPosition: { x: 8, y: 5 },
        isWorldBlocked: () => false,
        occupiedPositions: [{ x: 6, y: 5 }],
      }),
    ).toEqual({ x: 5, y: 6 });
  });

  test('maps player selection to a stable campus NPC view', () => {
    expect(findNpcViewByPlayerId([president], 'p:1' as GameId<'players'>)).toEqual(president);
    expect(findNpcViewByPlayerId([president], 'p:2' as GameId<'players'>)).toBeUndefined();
  });

  test('builds stable portrait keys from governance roles', () => {
    expect(portraitKeyForRole('Research & Academic Quality Officer')).toBe(
      'research-and-academic-quality-officer',
    );
  });

  test('gives all governance roles a stable existing sprite portrait', () => {
    expect(fallbackCharacterForRole('President')).toBe('npc-president');
    expect(fallbackCharacterForRole('Finance & Operations Officer')).toBe('npc-finance');
    expect(fallbackCharacterForRole('External Cooperation Officer')).toBe('npc-external');
  });
});
