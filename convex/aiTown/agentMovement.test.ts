import { jest } from '@jest/globals';
import { Agent, isHumanApproachingTarget, shouldStartAgentDoSomething } from './agent';
import { Player } from './player';

describe('agent movement scheduling', () => {
  test('searches for a conversation once during a walk', () => {
    expect(
      shouldStartAgentDoSomething({
        hasConversation: false,
        doingActivity: false,
        hasPathfinding: true,
        recentlyAttemptedInvite: false,
      }),
    ).toBe(true);
    expect(
      shouldStartAgentDoSomething({
        hasConversation: false,
        doingActivity: false,
        hasPathfinding: true,
        recentlyAttemptedInvite: true,
      }),
    ).toBe(false);
  });

  test('only starts a free idle agent decision', () => {
    expect(
      shouldStartAgentDoSomething({
        hasConversation: false,
        doingActivity: false,
        hasPathfinding: false,
        recentlyAttemptedInvite: false,
      }),
    ).toBe(true);
    expect(
      shouldStartAgentDoSomething({
        hasConversation: true,
        doingActivity: false,
        hasPathfinding: false,
        recentlyAttemptedInvite: false,
      }),
    ).toBe(false);
    expect(
      shouldStartAgentDoSomething({
        hasConversation: false,
        doingActivity: true,
        hasPathfinding: false,
        recentlyAttemptedInvite: false,
      }),
    ).toBe(false);
  });

  test('yields natural roaming while a human is walking over to talk', () => {
    expect(
      isHumanApproachingTarget('p:npc', { x: 10, y: 10 }, [
        {
          id: 'p:student',
          human: 'user:student',
          position: { x: 2, y: 2 },
          pathfinding: { destination: { x: 10, y: 9 } },
        },
      ]),
    ).toBe(true);
  });

  test('allows normal input latency before yielding to an approaching human', () => {
    expect(
      isHumanApproachingTarget('p:npc', { x: 10, y: 10 }, [
        {
          id: 'p:student',
          human: 'user:student',
          position: { x: 2, y: 2 },
          pathfinding: { destination: { x: 13, y: 10 } },
        },
      ]),
    ).toBe(true);
  });

  test('uses explicit approach intent when the NPC has already moved away', () => {
    expect(
      isHumanApproachingTarget('p:npc', { x: 30, y: 30 }, [
        {
          id: 'p:student',
          human: 'user:student',
          position: { x: 2, y: 2 },
          pathfinding: {
            destination: { x: 10, y: 9 },
            approachTargetPlayerId: 'p:npc',
          },
        },
      ]),
    ).toBe(true);
  });

  test('does not yield to explicit approach intent for another NPC', () => {
    expect(
      isHumanApproachingTarget('p:npc', { x: 30, y: 30 }, [
        {
          id: 'p:student',
          human: 'user:student',
          position: { x: 2, y: 2 },
          pathfinding: {
            destination: { x: 10, y: 9 },
            approachTargetPlayerId: 'p:other-npc',
          },
        },
      ]),
    ).toBe(false);
  });

  test('keeps yielding while the human is already beside the NPC', () => {
    expect(
      isHumanApproachingTarget('p:npc', { x: 10, y: 10 }, [
        {
          id: 'p:student',
          human: 'user:student',
          position: { x: 10, y: 9 },
        },
      ]),
    ).toBe(true);
  });

  test('keeps natural roaming when no human is approaching', () => {
    expect(
      isHumanApproachingTarget('p:npc', { x: 10, y: 10 }, [
        {
          id: 'p:student',
          human: 'user:student',
          position: { x: 2, y: 2 },
          pathfinding: { destination: { x: 4, y: 4 } },
        },
        {
          id: 'p:ambient-npc',
          position: { x: 10, y: 9 },
        },
      ]),
    ).toBe(false);
  });

  test('holds an NPC still for an approaching human during an ambient conversation', () => {
    const npc = {
      id: 'p:1',
      lastInput: 0,
      position: { x: 10, y: 10 },
      facing: { dx: 1, dy: 0 },
      speed: 0.75,
      pathfinding: {
        destination: { x: 20, y: 20 },
        started: 0,
        state: { kind: 'needsPath' },
      },
    };
    const student = {
      id: 'p:2',
      human: 'user:student',
      position: { x: 2, y: 2 },
      pathfinding: {
        destination: { x: 10, y: 9 },
        approachTargetPlayerId: 'p:1',
      },
    };
    const ambientConversation = {
      participants: new Map([['p:1', { status: { kind: 'participating' } }]]),
    };
    const agent = new Agent({
      id: 'a:1',
      playerId: 'p:1',
      inProgressOperation: {
        name: 'agentGenerateMessage',
        operationId: 'op:ambient-message',
        started: 0,
      },
    });
    const players = new Map<string, any>();
    players.set(npc.id, npc);
    players.set(student.id, student);
    const game = {
      world: {
        players,
        playerConversation: () => ambientConversation,
      },
    } as any;

    agent.tick(game, 1_000);

    expect(npc.pathfinding).toBeUndefined();
    expect(npc.speed).toBe(0);
    expect(agent.inProgressOperation?.operationId).toBe('op:ambient-message');
  });

  test('resumes natural behavior after the nearby human moves away', () => {
    const npc = new Player({
      id: 'p:1',
      lastInput: 0,
      position: { x: 10, y: 10 },
      facing: { dx: 1, dy: 0 },
      speed: 0,
    });
    const student = new Player({
      id: 'p:2',
      human: 'user:student',
      lastInput: 0,
      position: { x: 10, y: 9 },
      facing: { dx: 1, dy: 0 },
      speed: 0,
    });
    const scheduleOperation = jest.fn();
    const players = new Map<string, any>([
      [npc.id, npc],
      [student.id, student],
    ]);
    const game = {
      worldId: 'w:1',
      world: {
        players,
        conversations: new Map(),
        playerConversation: () => undefined,
      },
      worldMap: { serialize: () => ({}) },
      allocId: () => 'o:1',
      scheduleOperation,
    } as any;
    const agent = new Agent({ id: 'a:1', playerId: 'p:1' });

    agent.tick(game, 1_000);
    expect(scheduleOperation).not.toHaveBeenCalled();

    student.position = { x: 1, y: 1 };
    agent.tick(game, 1_001);

    expect(scheduleOperation).toHaveBeenCalledTimes(1);
    expect(scheduleOperation).toHaveBeenCalledWith(
      'agentDoSomething',
      expect.objectContaining({ operationId: 'o:1' }),
    );
  });
});
