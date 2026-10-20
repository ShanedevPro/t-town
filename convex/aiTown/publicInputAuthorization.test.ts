import { assertInputOwner, authorizePublicWorldInput } from './publicInputAuthorization';

const world = {
  players: [
    { id: 'p:1', human: 'user:a', position: { x: 1, y: 1 } },
    { id: 'p:2', human: 'user:b', position: { x: 5, y: 5 } },
    { id: 'p:3', position: { x: 2, y: 2 } },
    { id: 'p:4', position: { x: 3, y: 3 } },
  ],
  agents: [{ playerId: 'p:3' }],
  conversations: [
    {
      id: 'c:1',
      participants: [{ playerId: 'p:1' }, { playerId: 'p:3' }],
    },
    {
      id: 'c:2',
      participants: [{ playerId: 'p:2' }, { playerId: 'p:3' }],
    },
  ],
};

describe('public world input authorization', () => {
  test('allows a signed-in user to move only their own player', () => {
    expect(
      authorizePublicWorldInput({
        world,
        actorTokenIdentifier: 'user:a',
        allowSimulatedIdentity: false,
        name: 'moveTo',
        args: { playerId: 'p:1', destination: { x: 2, y: 3 } },
      }),
    ).toEqual({
      playerId: 'p:1',
      ownerTokenIdentifier: 'user:a',
      inputArgs: { playerId: 'p:1', destination: { x: 2, y: 3 } },
    });
  });

  test('rejects cross-player control', () => {
    expect(() =>
      authorizePublicWorldInput({
        world,
        actorTokenIdentifier: 'user:a',
        allowSimulatedIdentity: false,
        name: 'moveTo',
        args: {
          playerId: 'p:2',
          destination: { x: 2, y: 3 },
          ignoreNpcCollisions: true,
        },
      }),
    ).toThrow('You can only control your own player.');
  });

  test('accepts only a boolean NPC-soft-obstacle marker on an owned move', () => {
    expect(
      authorizePublicWorldInput({
        world,
        actorTokenIdentifier: 'user:a',
        allowSimulatedIdentity: false,
        name: 'moveTo',
        args: {
          playerId: 'p:1',
          destination: { x: 2, y: 3 },
          ignoreNpcCollisions: true,
        },
      }),
    ).toEqual({
      playerId: 'p:1',
      ownerTokenIdentifier: 'user:a',
      inputArgs: {
        playerId: 'p:1',
        destination: { x: 2, y: 3 },
        ignoreNpcCollisions: true,
      },
    });
    expect(() =>
      authorizePublicWorldInput({
        world,
        actorTokenIdentifier: 'user:a',
        allowSimulatedIdentity: false,
        name: 'moveTo',
        args: {
          playerId: 'p:1',
          destination: { x: 2, y: 3 },
          ignoreNpcCollisions: 'true',
        },
      }),
    ).toThrow('Invalid player input.');
  });

  test('accepts a typed NPC approach target on the controlled player move', () => {
    expect(
      authorizePublicWorldInput({
        world,
        actorTokenIdentifier: 'user:a',
        allowSimulatedIdentity: false,
        name: 'moveTo',
        args: {
          playerId: 'p:1',
          destination: { x: 2, y: 3 },
          approachTargetPlayerId: 'p:3',
        },
      }),
    ).toEqual({
      playerId: 'p:1',
      ownerTokenIdentifier: 'user:a',
      inputArgs: {
        playerId: 'p:1',
        destination: { x: 2, y: 3 },
        approachTargetPlayerId: 'p:3',
      },
    });
  });

  test('rejects malformed NPC approach targets', () => {
    expect(() =>
      authorizePublicWorldInput({
        world,
        actorTokenIdentifier: 'user:a',
        allowSimulatedIdentity: false,
        name: 'moveTo',
        args: {
          playerId: 'p:1',
          destination: { x: 2, y: 3 },
          approachTargetPlayerId: 3,
        },
      }),
    ).toThrow('Invalid player input.');
  });

  test('accepts a stale NPC destination hint while preserving the active target check', () => {
    expect(
      authorizePublicWorldInput({
        world,
        actorTokenIdentifier: 'user:a',
        allowSimulatedIdentity: false,
        name: 'moveTo',
        args: {
          playerId: 'p:1',
          destination: { x: 20, y: 20 },
          approachTargetPlayerId: 'p:3',
        },
      }),
    ).toEqual({
      playerId: 'p:1',
      ownerTokenIdentifier: 'user:a',
      inputArgs: {
        playerId: 'p:1',
        destination: { x: 20, y: 20 },
        approachTargetPlayerId: 'p:3',
      },
    });
  });

  test('rejects a non-finite NPC destination hint', () => {
    expect(() =>
      authorizePublicWorldInput({
        world,
        actorTokenIdentifier: 'user:a',
        allowSimulatedIdentity: false,
        name: 'moveTo',
        args: {
          playerId: 'p:1',
          destination: { x: Number.NaN, y: 2 },
          approachTargetPlayerId: 'p:3',
        },
      }),
    ).toThrow('Invalid player input.');
  });

  test('rejects malformed destinations before they can be persisted', () => {
    for (const destination of [
      undefined,
      { x: Number.POSITIVE_INFINITY, y: 2 },
      { x: 2, y: 3, padding: 'unexpected' },
      [2, 3],
    ]) {
      expect(() =>
        authorizePublicWorldInput({
          world,
          actorTokenIdentifier: 'user:a',
          allowSimulatedIdentity: false,
          name: 'moveTo',
          args: { playerId: 'p:1', destination },
        }),
      ).toThrow('Invalid player input.');
    }
  });

  test('rejects unknown fields and oversized padding before persistence', () => {
    expect(() =>
      authorizePublicWorldInput({
        world,
        actorTokenIdentifier: 'user:a',
        allowSimulatedIdentity: false,
        name: 'moveTo',
        args: {
          playerId: 'p:1',
          destination: { x: 2, y: 3 },
          padding: 'x'.repeat(100_000),
        },
      }),
    ).toThrow('Invalid player input.');
  });

  test('bounds movement request IDs while preserving defined optional fields', () => {
    expect(
      authorizePublicWorldInput({
        world,
        actorTokenIdentifier: 'user:a',
        allowSimulatedIdentity: false,
        name: 'moveTo',
        args: {
          playerId: 'p:1',
          destination: null,
          movementRequestId: 'm'.repeat(200),
          approachTargetPlayerId: undefined,
        },
      }).inputArgs,
    ).toEqual({
      playerId: 'p:1',
      destination: null,
      movementRequestId: 'm'.repeat(200),
    });
    expect(() =>
      authorizePublicWorldInput({
        world,
        actorTokenIdentifier: 'user:a',
        allowSimulatedIdentity: false,
        name: 'moveTo',
        args: {
          playerId: 'p:1',
          destination: null,
          movementRequestId: 'm'.repeat(201),
        },
      }),
    ).toThrow('Invalid player input.');
  });

  test('rejects an approach marker for a non-agent player', () => {
    expect(() =>
      authorizePublicWorldInput({
        world,
        actorTokenIdentifier: 'user:a',
        allowSimulatedIdentity: false,
        name: 'moveTo',
        args: {
          playerId: 'p:1',
          destination: { x: 3, y: 3 },
          approachTargetPlayerId: 'p:4',
        },
      }),
    ).toThrow('Invalid NPC approach input.');
  });

  test('rejects agent-only and join inputs from the public endpoint', () => {
    for (const name of [
      'finishDoSomething',
      'summonCouncilSpeakers',
      'join',
      'cleanupBrowserQaPlayers',
    ]) {
      expect(() =>
        authorizePublicWorldInput({
          world,
          actorTokenIdentifier: 'user:a',
          allowSimulatedIdentity: false,
          name,
          args: { playerId: 'p:1' },
        }),
      ).toThrow('This world input is not available to clients.');
    }
  });

  test('keeps the legacy shared conversation protocol internal-only', () => {
    for (const name of [
      'startConversation',
      'startTyping',
      'acceptInvite',
      'rejectInvite',
      'leaveConversation',
    ]) {
      expect(() =>
        authorizePublicWorldInput({
          world,
          actorTokenIdentifier: 'user:a',
          allowSimulatedIdentity: false,
          name,
          args: { playerId: 'p:1', conversationId: 'c:1' },
        }),
      ).toThrow('This world input is not available to clients.');
    }
  });

  test('preserves explicit development-only simulated player control', () => {
    expect(
      authorizePublicWorldInput({
        world,
        actorTokenIdentifier: null,
        allowSimulatedIdentity: true,
        name: 'moveTo',
        args: { playerId: 'p:1', destination: null },
      }),
    ).toEqual({
      playerId: 'p:1',
      ownerTokenIdentifier: 'user:a',
      inputArgs: { playerId: 'p:1', destination: null },
    });
  });

  test('rejects anonymous control when simulation is disabled', () => {
    expect(() =>
      authorizePublicWorldInput({
        world,
        actorTokenIdentifier: null,
        allowSimulatedIdentity: false,
        name: 'moveTo',
        args: { playerId: 'p:1', destination: null },
      }),
    ).toThrow('Sign in before controlling a player.');
  });
});

describe('input result ownership', () => {
  test('allows only the owner to read a public input result', () => {
    expect(() => assertInputOwner('user:a', 'user:a')).not.toThrow();
    expect(() => assertInputOwner('user:a', 'user:b')).toThrow('Input result is not available.');
  });

  test('does not expose internal inputs through the public status query', () => {
    expect(() => assertInputOwner(undefined, 'user:a')).toThrow('Input result is not available.');
  });

  test('requires an exact simulated development identity instead of a wildcard', () => {
    expect(() => assertInputOwner('simulated:user', 'simulated:user')).not.toThrow();
    expect(() => assertInputOwner('simulated:user', 'simulated:other')).toThrow(
      'Input result is not available.',
    );
  });
});
