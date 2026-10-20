import { agentInputs } from './agentInputs';
import { World } from './world';

describe('agent inputs', () => {
  test('budget exhaustion closes the conversation without inventing a sent message', () => {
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
          numMessages: 4,
          isTyping: { playerId: 'p:0', messageUuid: 'pending', since: 1 },
          participants: [0, 1].map((i) => ({
            playerId: `p:${i}`,
            invited: 1,
            status: { kind: 'participating', started: 1 },
          })),
        },
      ],
    });
    const agent = [...world.agents.values()][0];
    agent.inProgressOperation = { operationId: 'op:1', started: 1, name: 'agentGenerateMessage' };
    const conversation = [...world.conversations.values()][0];
    agentInputs.agentFinishSendingMessage.handler({ world } as any, 10, {
      agentId: agent.id,
      conversationId: conversation.id,
      timestamp: 10,
      operationId: 'op:1',
      leaveConversation: true,
      skipMessage: true,
    });
    expect(world.conversations.size).toBe(0);
    expect(conversation.numMessages).toBe(4);
    expect(conversation.isTyping).toBeUndefined();
    expect(agent.inProgressOperation).toBeUndefined();
  });
  test('syncGovernanceAgents updates active agent and player descriptions inside the game state', () => {
    const game = {
      world: {
        agents: new Map([
          ['a:0', { id: 'a:0', playerId: 'p:0' }],
          ['a:1', { id: 'a:1', playerId: 'p:1' }],
        ]),
        players: new Map([
          [
            'p:0',
            {
              id: 'p:0',
              position: { x: 1, y: 1 },
              speed: 1,
              pathfinding: { destination: { x: 2, y: 2 } },
            },
          ],
          ['p:1', { id: 'p:1', position: { x: 2, y: 1 }, speed: 1 }],
        ]),
      },
      worldMap: {
        width: 12,
        height: 12,
        objectTiles: [],
      },
      playerDescriptions: new Map(),
      agentDescriptions: new Map(),
      descriptionsModified: false,
    } as any;

    agentInputs.syncGovernanceAgents.handler(game, Date.now(), { targetAgentCount: 2 });

    expect(game.playerDescriptions.get('p:0').name).toBe('Avery Union');
    expect(game.playerDescriptions.get('p:0').governanceRole).toBe('President');
    expect(game.playerDescriptions.get('p:0').universityId).toBe('default_town');
    expect(game.playerDescriptions.get('p:0').description).not.toContain('You are');
    expect(game.agentDescriptions.get('a:0').identity).toContain('President');
    expect(game.playerDescriptions.get('p:1').name).toBe('Arden Upton');
    expect(game.playerDescriptions.get('p:1').description).not.toContain('You represent');
    expect(game.agentDescriptions.get('a:1').identity).toContain('Policy & Council Coordinator');
    expect(game.world.players.get('p:0').position).toEqual({ x: 1, y: 1 });
    expect(game.world.players.get('p:0').pathfinding).toEqual({
      destination: { x: 2, y: 2 },
    });
    expect(game.world.players.get('p:0').speed).toBe(1);
    expect(game.world.players.get('p:1').position).toEqual({ x: 2, y: 1 });
    expect(game.descriptionsModified).toBe(true);
  });

  test('records an invite search even when no candidate is found', () => {
    const agent: any = {
      id: 'a:0',
      playerId: 'p:0',
      inProgressOperation: { operationId: 'op-1' },
    };
    const game = {
      world: {
        agents: new Map([['a:0', agent]]),
        players: new Map([['p:0', { id: 'p:0' }]]),
      },
    } as any;

    agentInputs.finishDoSomething.handler(game, 5_000, {
      operationId: 'op-1',
      agentId: 'a:0' as any,
      attemptedInvite: true,
    });

    expect(agent.lastInviteAttempt).toBe(5_000);
  });

  test('repairs an NPC outside the playable component without moving valid NPCs', () => {
    const game = {
      world: {
        agents: new Map([['a:0', { id: 'a:0', playerId: 'p:0' }]]),
        players: new Map([
          [
            'p:0',
            {
              id: 'p:0',
              position: { x: 2, y: 0 },
              speed: 1,
              pathfinding: { destination: { x: 2, y: 0 } },
            },
          ],
        ]),
      },
      worldMap: {
        width: 3,
        height: 1,
        objectTiles: [[[-1], [0], [-1]]],
      },
      playerDescriptions: new Map(),
      agentDescriptions: new Map(),
      descriptionsModified: false,
    } as any;

    agentInputs.syncGovernanceAgents.handler(game, Date.now(), {
      targetAgentCount: 1,
    });

    expect(game.world.players.get('p:0').position).toEqual({ x: 0, y: 0 });
    expect(game.world.players.get('p:0').pathfinding).toBeUndefined();
    expect(game.world.players.get('p:0').speed).toBe(0);
  });

  test('summonCouncilSpeakers moves matching governance NPCs and marks them in council', () => {
    const game = {
      world: {
        agents: new Map([
          ['a:0', { id: 'a:0', playerId: 'p:0' }],
          ['a:1', { id: 'a:1', playerId: 'p:1' }],
          ['a:2', { id: 'a:2', playerId: 'p:2' }],
        ]),
        players: new Map([
          ['p:0', { id: 'p:0', position: { x: 1, y: 1 }, speed: 0 }],
          ['p:1', { id: 'p:1', position: { x: 2, y: 1 }, speed: 0 }],
          ['p:2', { id: 'p:2', position: { x: 3, y: 1 }, speed: 0 }],
        ]),
        conversations: new Map(),
      },
      worldMap: {
        width: 64,
        height: 48,
        objectTiles: [],
      },
      playerDescriptions: new Map([
        [
          'p:0',
          {
            playerId: 'p:0',
            name: 'Avery Union',
            governanceRole: 'President',
            universityId: 'default_town',
          },
        ],
        [
          'p:1',
          {
            playerId: 'p:1',
            name: 'Arden Upton',
            governanceRole: 'Policy & Council Coordinator',
            universityId: 'default_town',
          },
        ],
        [
          'p:2',
          {
            playerId: 'p:2',
            name: 'Amara Ulrich',
            governanceRole: 'Student Development & Campus Life Officer',
            universityId: 'default_town',
          },
        ],
      ]),
    } as any;

    const result = agentInputs.summonCouncilSpeakers.handler(game, 1000, {
      roles: ['President', 'Student Development & Campus Life Officer'],
      durationMs: 60_000,
    });

    expect(result).toEqual({ summoned: 0, skipped: 2 });
    for (const player of game.world.players.values()) {
      expect(player.pathfinding).toBeUndefined();
      expect(player.activity).toBeUndefined();
    }
  });
});
