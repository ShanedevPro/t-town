import {
  assertWorldCampusAccess,
  decideWorldInputState,
  filterPublicPreviewDescriptions,
  filterVisibleVisitorDescriptions,
  isObserverAtCapacity,
  redactPlayerForClient,
  redactWorldForClient,
  redactWorldForPersonalCampus,
  redactWorldForPublicPreview,
  redactWorldForVisitor,
  shouldTouchPlayerPresence,
} from './worldSecurity';

describe('world runtime input state', () => {
  test('rejects developer-stopped worlds instead of waking or accepting input', () => {
    expect(decideWorldInputState('stoppedByDeveloper', false)).toEqual({
      kind: 'reject',
      message: 'This campus world is paused for maintenance.',
    });
  });

  test('wakes inactive or unexpectedly stopped engines, and accepts a running engine', () => {
    expect(decideWorldInputState('inactive', false)).toEqual({ kind: 'wake' });
    expect(decideWorldInputState('inactive', true)).toEqual({ kind: 'markRunning' });
    expect(decideWorldInputState('running', false)).toEqual({ kind: 'wake' });
    expect(decideWorldInputState('running', true)).toEqual({ kind: 'accept' });
  });
});

describe('world campus isolation and client redaction', () => {
  test('personal campus removes human avatars and conversations with residual human references', () => {
    const baseConversation = {
      id: 'c:1',
      creator: 'p:1',
      created: 0,
      numMessages: 1,
      participants: [],
    };
    const result = redactWorldForPersonalCampus({
      nextId: 5,
      agents: [{ id: 'a:1', playerId: 'p:1' }],
      players: [
        { id: 'p:1', lastInput: 0, position: { x: 1, y: 1 }, facing: { dx: 1, dy: 0 }, speed: 0 },
        {
          id: 'p:2',
          human: 'private-person',
          lastInput: 0,
          position: { x: 2, y: 1 },
          facing: { dx: 1, dy: 0 },
          speed: 0,
        },
      ],
      conversations: [
        baseConversation,
        { ...baseConversation, id: 'c:2', creator: 'p:2' },
        { ...baseConversation, id: 'c:3', lastMessage: { author: 'p:2', timestamp: 1 } },
        {
          ...baseConversation,
          id: 'c:4',
          isTyping: { playerId: 'p:2', messageUuid: 'private-message', since: 1 },
        },
      ],
    });
    expect(result.players.map((player) => player.id)).toEqual(['p:1']);
    expect(result.conversations.map((conversation) => conversation.id)).toEqual(['c:1']);
    expect(JSON.stringify(result)).not.toMatch(/private-person|private-message|p:2/);
  });
  test('allows the matching campus and treats a legacy world as the default campus', () => {
    expect(() => assertWorldCampusAccess('thu_town', 'thu_town')).not.toThrow();
    expect(() => assertWorldCampusAccess('default_town', undefined)).not.toThrow();
  });

  test('rejects another campus, including a PKU actor reading a legacy THU world', () => {
    expect(() => assertWorldCampusAccess('pku_town', 'thu_town')).toThrow(
      'This world belongs to another university.',
    );
    expect(() => assertWorldCampusAccess('pku_town', undefined)).toThrow(
      'This world belongs to another university.',
    );
  });

  test('omits stable human identifiers and marks only the current player', () => {
    const world = {
      nextId: 3,
      players: [
        { id: 'p:1', human: 'https://clerk.example|user_abc', lastInput: 10 },
        { id: 'p:2', human: 'https://clerk.example|user_xyz', lastInput: 20 },
        { id: 'p:3', lastInput: 30 },
      ],
      conversations: [],
      agents: [],
    };

    const redacted = redactWorldForClient(world, 'p:2');

    expect(redacted.players).toEqual([
      { id: 'p:1', lastInput: 10, isCurrentUser: false, isMine: false },
      { id: 'p:2', lastInput: 20, isCurrentUser: true, isMine: true },
      { id: 'p:3', lastInput: 30, isCurrentUser: false, isMine: false },
    ]);
    expect(JSON.stringify(redacted)).not.toContain('"human"');
    expect(JSON.stringify(redacted)).not.toContain('user_abc');
    expect(JSON.stringify(redacted)).not.toContain('user_xyz');
    expect(world.players[0].human).toBe('https://clerk.example|user_abc');
  });

  test('returns a redacted current player view', () => {
    expect(
      redactPlayerForClient(
        {
          id: 'p:1',
          human: 'https://clerk.example|user_abc',
          lastInput: 10,
        },
        'p:1',
      ),
    ).toEqual({
      id: 'p:1',
      lastInput: 10,
      isCurrentUser: true,
      isMine: true,
    });
  });

  test('visitor projection hides every human, private conversation, and runtime internal', () => {
    const visitorWorld = redactWorldForVisitor(
      {
        nextId: 10,
        conversations: [
          {
            id: 'c:1',
            creator: 'p:1',
            created: 1,
            numMessages: 2,
            participants: [],
          },
        ],
        players: [
          {
            id: 'p:1',
            human: 'visitor-token',
            lastInput: 10,
            lastMovementRequestId: 'private-request',
            position: { x: 1, y: 1 },
            facing: { dx: 1, dy: 0 },
            speed: 0,
          },
          {
            id: 'p:2',
            human: 'another-player',
            lastInput: 20,
            pathfinding: {
              destination: { x: 9, y: 9 },
              started: 20,
              state: { kind: 'needsPath' },
            },
            position: { x: 2, y: 2 },
            facing: { dx: 0, dy: 1 },
            speed: 1,
          },
          {
            id: 'p:3',
            lastInput: 30,
            activity: { description: 'private activity', until: 100 },
            position: { x: 3, y: 3 },
            facing: { dx: -1, dy: 0 },
            speed: 0,
          },
        ],
        agents: [
          {
            id: 'a:1',
            playerId: 'p:3',
            inProgressOperation: { name: 'secret', operationId: 'op', started: 1 },
          },
        ],
      } as never,
      'visitor-token',
    );

    expect(visitorWorld.conversations).toEqual([]);
    expect(visitorWorld.players.map((player) => player.id)).toEqual(['p:3']);
    expect(visitorWorld.agents).toEqual([{ id: 'a:1', playerId: 'p:3' }]);
    expect(JSON.stringify(visitorWorld)).not.toContain('visitor-token');
    expect(JSON.stringify(visitorWorld)).not.toContain('another-player');
    expect(JSON.stringify(visitorWorld)).not.toContain('"p:2"');
    expect(JSON.stringify(visitorWorld)).not.toContain('private');
    expect(JSON.stringify(visitorWorld)).not.toContain('operationId');
  });

  test('visitor descriptions include only entities that remain in the redacted live world', () => {
    const visitorWorld = {
      players: [{ id: 'p:live' }],
      agents: [{ id: 'a:live', playerId: 'p:live' }],
    } as never;

    const descriptions = filterVisibleVisitorDescriptions(
      visitorWorld,
      [
        { playerId: 'p:live', name: 'Live player' },
        { playerId: 'p:departed', name: 'Departed player' },
      ],
      [
        { agentId: 'a:live', identity: 'Live agent' },
        { agentId: 'a:departed', identity: 'Departed agent' },
      ],
    );

    expect(descriptions.playerDescriptions).toEqual([{ playerId: 'p:live', name: 'Live player' }]);
    expect(descriptions.agentDescriptions).toEqual([{ agentId: 'a:live', identity: 'Live agent' }]);
  });

  test('public preview includes only AI players and exposes no human or agent internals', () => {
    const humanLocation = new Uint8Array([1]).buffer;
    const aiLocation = new Uint8Array([2]).buffer;
    const publicWorld = redactWorldForPublicPreview({
      nextId: 4,
      conversations: [],
      players: [
        {
          id: 'p:1',
          human: 'https://clerk.example|user_private',
          lastInput: 100,
          position: { x: 1, y: 1 },
          facing: { dx: 1, dy: 0 },
          speed: 1,
        },
        {
          id: 'p:2',
          lastInput: 200,
          pathfinding: {
            destination: { x: 9, y: 9 },
            started: 200,
            state: { kind: 'needsPath' },
          },
          activity: { description: 'private runtime content', until: 300 },
          position: { x: 2, y: 2 },
          facing: { dx: 0, dy: 1 },
          speed: 0,
        },
        {
          id: 'p:3',
          lastInput: 300,
          position: { x: 3, y: 3 },
          facing: { dx: -1, dy: 0 },
          speed: 0,
        },
      ],
      agents: [
        {
          id: 'a:1',
          playerId: 'p:1',
          inProgressOperation: { name: 'private-human-op', operationId: 'op:1', started: 100 },
        },
        {
          id: 'a:2',
          playerId: 'p:2',
          toRemember: 'c:1',
          lastConversation: 150,
          inProgressOperation: { name: 'private-ai-op', operationId: 'op:2', started: 200 },
        },
      ],
      historicalLocations: [
        { playerId: 'p:1', location: humanLocation },
        { playerId: 'p:2', location: aiLocation },
      ],
    });

    expect(publicWorld).toEqual({
      nextId: 4,
      conversations: [],
      players: [
        {
          id: 'p:2',
          lastInput: 200,
          position: { x: 2, y: 2 },
          facing: { dx: 0, dy: 1 },
          speed: 0,
        },
      ],
      agents: [{ id: 'a:2', playerId: 'p:2' }],
      historicalLocations: [{ playerId: 'p:2', location: aiLocation }],
    });
    const serialized = JSON.stringify(publicWorld);
    expect(serialized).not.toContain('human');
    expect(serialized).not.toContain('user_private');
    expect(serialized).not.toContain('pathfinding');
    expect(serialized).not.toContain('activity');
    expect(serialized).not.toContain('operation');
    expect(publicWorld.conversations).toEqual([]);
  });

  test('public descriptions expose only visible AI names, character keys, and roles', () => {
    const publicWorld = {
      nextId: 3,
      conversations: [],
      players: [
        {
          id: 'p:2',
          lastInput: 200,
          position: { x: 2, y: 2 },
          facing: { dx: 0, dy: 1 },
          speed: 0,
        },
      ],
      agents: [{ id: 'a:2', playerId: 'p:2' }],
      historicalLocations: [],
    };
    const descriptions = filterPublicPreviewDescriptions(publicWorld, [
      {
        playerId: 'p:1',
        name: 'Private Human Nickname',
        character: 'human-avatar',
        governanceRole: 'Student',
        description: 'private user content',
      },
      {
        playerId: 'p:2',
        name: 'Public NPC',
        character: 'npc-avatar',
        governanceRole: 'President',
        description: 'internal NPC prompt',
      },
    ]);

    expect(descriptions).toEqual({
      playerDescriptions: [
        {
          playerId: 'p:2',
          name: 'Public NPC',
          description: '',
          character: 'npc-avatar',
          governanceRole: 'President',
        },
      ],
      agentDescriptions: [{ agentId: 'a:2', identity: '', plan: '' }],
    });
    expect(JSON.stringify(descriptions)).not.toContain('Private Human Nickname');
    expect(descriptions.playerDescriptions[0].description).toBe('');
    expect(descriptions.agentDescriptions[0]).toMatchObject({ identity: '', plan: '' });
  });
});

describe('authorized presence throttling', () => {
  test('touches presence no more than once per heartbeat interval', () => {
    expect(shouldTouchPlayerPresence(1_000, 60_999)).toBe(false);
    expect(shouldTouchPlayerPresence(1_000, 61_000)).toBe(true);
  });

  test('derives observer eligibility from server world capacity', () => {
    const fullWorld = Array.from({ length: 8 }, (_, index) => ({ human: `user-${index}` }));
    expect(isObserverAtCapacity(fullWorld, 'observer')).toBe(true);
    expect(isObserverAtCapacity(fullWorld, 'user-1')).toBe(false);
    expect(isObserverAtCapacity(fullWorld.slice(0, 7), 'observer')).toBe(false);
  });
});
