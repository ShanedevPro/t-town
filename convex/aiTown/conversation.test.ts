import { Conversation, conversationInputs } from './conversation';

function makeGame() {
  return {
    allocId: () => 'c:1',
    world: {
      players: new Map([
        ['p:1', { id: 'p:1', lastInput: 0 }],
        ['p:2', { id: 'p:2', lastInput: 0 }],
      ]),
      conversations: new Map(),
    },
  } as any;
}

describe('conversation preferred language', () => {
  test('startConversation stores the preferred language on the conversation', () => {
    const game = makeGame();

    conversationInputs.startConversation.handler(game, 1000, {
      playerId: 'p:1',
      invitee: 'p:2',
      language: 'zh',
    } as any);

    expect(game.world.conversations.get('c:1').preferredLanguage).toBe('zh');
  });

  test('finishSendingMessage updates the preferred language when provided', () => {
    const conversation = new Conversation({
      id: 'c:1',
      creator: 'p:1',
      created: 1000,
      numMessages: 0,
      preferredLanguage: 'zh',
      participants: [
        { playerId: 'p:1', invited: 1000, status: { kind: 'participating', started: 1000 } },
        { playerId: 'p:2', invited: 1000, status: { kind: 'participating', started: 1000 } },
      ],
    } as any);
    const game = {
      world: {
        players: new Map([['p:1', { id: 'p:1', lastInput: 0 }]]),
        conversations: new Map([['c:1', conversation]]),
      },
    } as any;

    conversationInputs.finishSendingMessage.handler(game, 2000, {
      playerId: 'p:1',
      conversationId: 'c:1',
      timestamp: 2000,
      language: 'en',
    } as any);

    expect(conversation.preferredLanguage).toBe('en');
  });

  test('older serialized conversations without preferred language still load', () => {
    const conversation = new Conversation({
      id: 'c:1',
      creator: 'p:1',
      created: 1000,
      numMessages: 0,
      participants: [
        { playerId: 'p:1', invited: 1000, status: { kind: 'walkingOver' } },
        { playerId: 'p:2', invited: 1000, status: { kind: 'invited' } },
      ],
    } as any);

    expect(conversation.preferredLanguage).toBeUndefined();
    expect(conversation.serialize().preferredLanguage).toBeUndefined();
  });

  test('student conversations do not become NPC memory', () => {
    const conversation = new Conversation({
      id: 'c:1',
      creator: 'p:1',
      created: 1000,
      numMessages: 1,
      participants: [
        { playerId: 'p:1', invited: 1000, status: { kind: 'participating', started: 1000 } },
        { playerId: 'p:2', invited: 1000, status: { kind: 'participating', started: 1000 } },
      ],
    } as any);
    const npcAgent = { id: 'a:1', playerId: 'p:2' };
    const game = {
      world: {
        players: new Map([
          ['p:1', { id: 'p:1', human: 'student-token' }],
          ['p:2', { id: 'p:2' }],
        ]),
        agents: new Map([['a:1', npcAgent]]),
        conversations: new Map([['c:1', conversation]]),
      },
    } as any;

    conversation.stop(game, 2000);

    expect(npcAgent).toMatchObject({ lastConversation: 2000 });
    expect(npcAgent).not.toHaveProperty('toRemember');
  });

  test('NPC-NPC conversations still become NPC memory', () => {
    const conversation = new Conversation({
      id: 'c:1',
      creator: 'p:1',
      created: 1000,
      numMessages: 1,
      participants: [
        { playerId: 'p:1', invited: 1000, status: { kind: 'participating', started: 1000 } },
        { playerId: 'p:2', invited: 1000, status: { kind: 'participating', started: 1000 } },
      ],
    } as any);
    const agent1 = { id: 'a:1', playerId: 'p:1' };
    const agent2 = { id: 'a:2', playerId: 'p:2' };
    const game = {
      world: {
        players: new Map([
          ['p:1', { id: 'p:1' }],
          ['p:2', { id: 'p:2' }],
        ]),
        agents: new Map([
          ['a:1', agent1],
          ['a:2', agent2],
        ]),
        conversations: new Map([['c:1', conversation]]),
      },
    } as any;

    conversation.stop(game, 2000);

    expect(agent1).toMatchObject({ lastConversation: 2000, toRemember: 'c:1' });
    expect(agent2).toMatchObject({ lastConversation: 2000, toRemember: 'c:1' });
  });
});
