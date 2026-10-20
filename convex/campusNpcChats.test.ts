import { readFileSync } from 'fs';
import {
  PENDING_TURN_STALE_AFTER_MS,
  assertStudentTurnCanStartAttempt,
  assertNpcInteractionGate,
  isPendingTurnStale,
  toSafeCampusAiFailure,
} from './campusNpcChats';

const source = readFileSync(new URL('./campusNpcChats.ts', import.meta.url), 'utf8');
const schemaSource = readFileSync(new URL('./campus/schema.ts', import.meta.url), 'utf8');

describe('private NPC chats', () => {
  test('derive the student token from the campus actor on the backend', () => {
    expect(source).toContain('const scope = await currentStudentScope(ctx, args)');
    expect(source).toContain('requireInvitedCampusActor');
    expect(source).toContain('actor.tokenIdentifier');
    expect(source).toContain('shouldAllowAnonymousIdentity');
    expect(source).not.toContain('return `anonymous:${anonymousClientId}`;');
    expect(source).not.toContain('DEFAULT_NAME');
  });

  test('private chat sessions are university-scoped', () => {
    expect(schemaSource).toContain('universityId: v.string()');
    expect(schemaSource).toContain(".index('studentUniversityNpc'");
    expect(source).toContain('actor.universityId');
    expect(source).toContain('requireActiveCampusNpc(scope.universityId');
  });

  test('protected deployments do not create anonymous student tokens', () => {
    expect(source).not.toContain('return `anonymous:${anonymousClientId}`;');
    expect(source).toContain('shouldAllowAnonymousIdentity');
    expect(source).toContain('!isProtectedDeploymentEnv()');
    expect(source).toContain('throw error;');
  });

  test('do not write private chats into map conversations or NPC memory', () => {
    expect(source).not.toContain('Conversation.start');
    expect(source).not.toContain('world.conversations');
    expect(source).not.toContain('rememberConversation');
  });

  test('uses model-driven ending for private NPC replies', () => {
    expect(source).toContain('If the conversation is complete, end politely.');
    expect(source).toContain('endConversation');
    expect(source).toContain("status: args.endConversation ? 'ended' : session.status");
  });

  test('reuses an ended empty session before inserting another durable row', () => {
    const startSessionSource = source.slice(
      source.indexOf('export const startSession'),
      source.indexOf('export async function reactivateReusableEndedEmptySession'),
    );
    expect(startSessionSource).toContain('reactivateReusableEndedEmptySession');
    expect(startSessionSource.indexOf('reactivateReusableEndedEmptySession')).toBeLessThan(
      startSessionSource.indexOf("ctx.db.insert('campusNpcChatSessions'"),
    );
  });

  test('does not append late NPC replies after a student ends the session', () => {
    expect(source).toContain("if (session.status !== 'active')");
    const completionStart = source.indexOf('export const completeStudentTurn');
    const completionEnd = source.indexOf('export const failStudentTurn');
    const completionSource = source.slice(completionStart, completionEnd);
    expect(completionSource).toContain("turn.status !== 'pending'");
    expect(completionSource).toContain('return turnResult(turn)');
    expect(completionSource.indexOf("turn.status !== 'pending'")).toBeLessThan(
      completionSource.indexOf("author: 'npc'"),
    );
  });

  test('does not rely on a no-op transcript logging flag', () => {
    expect(source).not.toContain('redactLogs');
  });

  test('reserves the user request before storage and charges additional provider retries', () => {
    expect(source).toContain('beforeRequestAttempt');
    expect(source).toContain('authorizeStudentTurnAttempt');
    expect(source).toContain('consumeAdditionalQuota: providerAttempt > 0');
    expect(source).toContain("reserveCampusQuota(ctx, actor, 'chat_message'");
    expect(
      source.indexOf("const quota = await reserveCampusQuota(ctx, actor, 'chat_message', now)"),
    ).toBeLessThan(source.indexOf("const turnId = await ctx.db.insert('campusNpcChatTurns'"));
    expect(source).toContain('MAX_CHAT_MESSAGE_LENGTH');
    expect(source).toContain("throw new ConvexError('Message must be 800 characters or fewer.')");
    expect(source).not.toContain('releaseCampusQuota');
  });

  test('uses idempotent turn records for private chat generation', () => {
    expect(schemaSource).toContain('campusNpcChatTurns: defineTable');
    expect(schemaSource).toContain("v.literal('pending')");
    expect(schemaSource).toContain("v.literal('completed')");
    expect(schemaSource).toContain("v.literal('failed')");
    expect(schemaSource).toContain(".index('sessionRequest'");
    expect(schemaSource).toContain(".index('sessionStatus'");
    expect(source).toContain('requestId: v.string()');
    expect(source).toContain('prepareStudentTurn');
    expect(source).toContain('completeStudentTurn');
    expect(source).toContain('failStudentTurn');
  });

  test('prevents duplicate pending work and duplicate replies', () => {
    expect(source).toContain("q.eq('sessionId', session._id).eq('status', 'pending')");
    expect(source).toContain("if (existing.status === 'pending')");
    expect(source).toContain("turn.status !== 'pending'");
    expect(source).toContain('npcMessageId: npcMessageId');
  });

  test('never refunds an external attempt when generation fails or the session ends', () => {
    expect(source).not.toContain('releaseTurnQuota');
    expect(source).not.toContain('releaseCampusQuota');
    expect(source).toContain('This conversation ended before the NPC replied.');
    expect(source).toContain("status: 'failed'");
  });

  test('closes the end-session race before reserving or starting a later attempt', () => {
    expect(() => assertStudentTurnCanStartAttempt('pending', 'active')).not.toThrow();
    expect(() => assertStudentTurnCanStartAttempt('failed', 'active')).toThrow(
      'This conversation ended before the NPC request started.',
    );
    expect(() => assertStudentTurnCanStartAttempt('pending', 'ended')).toThrow(
      'This conversation ended before the NPC request started.',
    );

    const reservationStart = source.indexOf('export const authorizeStudentTurnAttempt');
    const reservationEnd = source.indexOf('export const completeStudentTurn');
    const reservationSource = source.slice(reservationStart, reservationEnd);
    expect(reservationSource.indexOf('assertStudentTurnCanStartAttempt')).toBeLessThan(
      reservationSource.indexOf("reserveCampusQuota(ctx, actor, 'chat_message'"),
    );
  });

  test('validates the private reply again inside the write mutation', () => {
    const completionStart = source.indexOf('export const completeStudentTurn');
    const completionEnd = source.indexOf('export const failStudentTurn');
    const completionSource = source.slice(completionStart, completionEnd);
    expect(completionSource).toContain('validatePrivateNpcReply(args.text)');
    expect(completionSource.indexOf('validatePrivateNpcReply(args.text)')).toBeLessThan(
      completionSource.indexOf("author: 'npc'"),
    );
  });

  test('returns the durable turn id and status to the client', () => {
    expect(source).toContain("status: 'pending'");
    expect(source).toContain("status: 'completed'");
    expect(source).toContain("status: 'failed'");
    expect(source).toContain('turnId:');
    expect(source).toContain('getTurnForRequest');
    expect(source).toContain('CampusNpcChatTurnView');
  });

  test('returns stable safe error codes instead of provider error text', () => {
    expect(source).toContain('toSafeCampusAiFailure');
    expect(source).toContain("v.literal('ai_timeout')");
    expect(source).toContain("v.literal('ai_unavailable')");
    expect(source).not.toContain('explicitGenerationError');
    expect(
      toSafeCampusAiFailure(
        new Error('Chat completion failed with code 500: provider-secret-body'),
        'npc_reply',
      ),
    ).toEqual({
      code: 'ai_unavailable',
      message: 'The AI service is temporarily unavailable. Please try again.',
    });
    expect(
      toSafeCampusAiFailure(new Error('Chat completion timed out after 60000ms.'), 'npc_reply'),
    ).toMatchObject({ code: 'ai_timeout' });
  });

  test('allows an abandoned pending turn to self-heal after the model deadline', () => {
    expect(isPendingTurnStale(1_000, 1_000 + PENDING_TURN_STALE_AFTER_MS)).toBe(false);
    expect(isPendingTurnStale(1_000, 1_001 + PENDING_TURN_STALE_AFTER_MS)).toBe(true);
    expect(source).toContain("campusAiFailure('ai_timeout', 'npc_reply')");
  });

  test('only drafts issues from ended sessions with a completed exchange', () => {
    expect(source).toContain('loadCompletedIssueDraftSource');
    expect(source).toContain("if (session.status !== 'ended')");
    expect(source).toContain("eq('status', 'completed')");
    expect(source).toContain('completeTurnIds.size === 0');
  });

  test('requires an authoritative nearby governance NPC before starting a session', () => {
    expect(source).toContain('targetPlayerId: playerId');
    expect(source).toContain('requireNearbyGovernanceNpc');
    expect(source).toContain('CONVERSATION_DISTANCE');
    expect(schemaSource).toContain('targetPlayerId: v.optional(playerId)');
    expect(source.indexOf('await requireNearbyGovernanceNpc')).toBeLessThan(
      source.indexOf("query('campusNpcChatSessions')"),
    );
  });

  test('rechecks server-derived player or observer eligibility before every generated turn', () => {
    const prepareStart = source.indexOf('export const prepareStudentTurn');
    const prepareEnd = source.indexOf('export const completeStudentTurn');
    const prepareSource = source.slice(prepareStart, prepareEnd);
    expect(prepareSource).toContain('await requireNearbyGovernanceNpc(ctx');
    expect(prepareSource.indexOf('await requireNearbyGovernanceNpc(ctx')).toBeLessThan(
      prepareSource.indexOf("reserveCampusQuota(ctx, actor, 'chat_message'"),
    );
    expect(prepareSource).toContain('worldId: session.worldId');
    expect(prepareSource).toContain('targetPlayerId: session.targetPlayerId');
  });
});

describe('private NPC start gate', () => {
  const runningStatus = {
    universityId: 'thu_town',
    status: 'running' as const,
  };
  const nearbyWorld = {
    players: [
      {
        id: 'p:1',
        human: 'user:student',
        position: { x: 4, y: 4 },
      },
      {
        id: 'p:2',
        position: { x: 5, y: 4 },
      },
    ],
    agents: [{ playerId: 'p:2' }],
  };

  test('accepts a student and the matching NPC less than 1.3 tiles apart', () => {
    expect(() =>
      assertNpcInteractionGate({
        worldStatus: runningStatus,
        world: nearbyWorld,
        universityId: 'thu_town',
        studentToken: 'user:student',
        targetPlayerId: 'p:2',
        targetPlayerRole: 'President',
        targetPlayerUniversityId: 'thu_town',
        expectedNpcRole: 'President',
      }),
    ).not.toThrow();
  });

  test.each([
    [
      'wrong campus',
      {
        worldStatus: { universityId: 'pku_town', status: 'running' as const },
      },
      'This world belongs to another university.',
    ],
    [
      'stopped world',
      {
        worldStatus: { universityId: 'thu_town', status: 'stoppedByDeveloper' as const },
      },
      'Campus conversations are unavailable while the world is not running.',
    ],
    [
      'inactive world',
      {
        worldStatus: { universityId: 'thu_town', status: 'inactive' as const },
      },
      'Campus conversations are unavailable while the world is not running.',
    ],
    [
      'student not in town',
      {
        studentToken: 'user:missing',
      },
      'A player slot is available. Enter campus before starting a conversation.',
    ],
    [
      'human target',
      {
        world: {
          ...nearbyWorld,
          players: nearbyWorld.players.map((player) =>
            player.id === 'p:2' ? { ...player, human: 'user:other' } : player,
          ),
        },
      },
      'The selected player is not a campus NPC.',
    ],
    [
      'wrong governance role',
      {
        targetPlayerRole: 'Policy & Council Coordinator',
      },
      'The selected NPC does not match this governance role.',
    ],
    [
      'NPC metadata from another campus',
      {
        targetPlayerUniversityId: 'pku_town',
      },
      'The selected NPC does not match this governance role.',
    ],
    [
      'non-agent target without a human marker',
      {
        world: {
          ...nearbyWorld,
          agents: [],
        },
      },
      'The selected player is not a campus NPC.',
    ],
    [
      'too far away',
      {
        world: {
          ...nearbyWorld,
          players: nearbyWorld.players.map((player) =>
            player.id === 'p:2' ? { ...player, position: { x: 5.4, y: 4 } } : player,
          ),
        },
      },
      'Move closer to the NPC before starting a conversation.',
    ],
  ])('rejects %s', (_label, overrides, expectedMessage) => {
    expect(() =>
      assertNpcInteractionGate({
        worldStatus: runningStatus,
        world: nearbyWorld,
        universityId: 'thu_town',
        studentToken: 'user:student',
        targetPlayerId: 'p:2',
        targetPlayerRole: 'President',
        targetPlayerUniversityId: 'thu_town',
        expectedNpcRole: 'President',
        ...overrides,
      }),
    ).toThrow(expectedMessage);
  });

  test('allows a server-derived observer to start NPC chat only when all 8 player slots are full', () => {
    const fullWorld = {
      players: [
        ...Array.from({ length: 8 }, (_, index) => ({
          id: `p:h${index}`,
          human: `user:${index}`,
          position: { x: index, y: 1 },
        })),
        { id: 'p:npc', position: { x: 20, y: 20 } },
      ],
      agents: [{ playerId: 'p:npc' }],
    };
    expect(
      assertNpcInteractionGate({
        worldStatus: runningStatus,
        world: fullWorld,
        universityId: 'thu_town',
        studentToken: 'user:observer',
        targetPlayerId: 'p:npc',
        targetPlayerRole: 'President',
        targetPlayerUniversityId: 'thu_town',
        expectedNpcRole: 'President',
      }).presenceMode,
    ).toBe('observer');

    expect(() =>
      assertNpcInteractionGate({
        worldStatus: runningStatus,
        world: {
          ...fullWorld,
          players: fullWorld.players.filter((player) => player.id !== 'p:h7'),
        },
        universityId: 'thu_town',
        studentToken: 'user:observer',
        targetPlayerId: 'p:npc',
        targetPlayerRole: 'President',
        targetPlayerUniversityId: 'thu_town',
        expectedNpcRole: 'President',
      }),
    ).toThrow('A player slot is available. Enter campus before starting a conversation.');
  });
});
