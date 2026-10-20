import { Player, playerInputs } from './player';
import { PlayerDescription } from './playerDescription';
import { authorizePublicWorldInput } from './publicInputAuthorization';
import { reactionEmoji } from '../../data/characterReactions';

function fixture() {
  const player = new Player({
    id: 'p:1',
    human: 'student:a',
    lastInput: 1,
    position: { x: 5, y: 5 },
    facing: { dx: 1, dy: 0 },
    speed: 0.75,
    activity: { description: 'Reading', emoji: '📖', until: 10000 },
  });
  const description = new PlayerDescription({
    playerId: 'p:1',
    name: 'Student',
    description: 'A student',
    character: 'f2',
  });
  const game = {
    world: { players: new Map([[player.id, player]]) },
    playerDescriptions: new Map([[player.id, description]]),
    descriptionsModified: false,
  } as any;
  return { game, player, description };
}

test('a reaction survives world serialization without altering movement or activity', () => {
  const { game, player } = fixture();
  playerInputs.react.handler(game, 1000, { playerId: player.id, kind: 'love' });
  const restored = new Player(player.serialize());
  expect(restored.reaction).toEqual({ kind: 'love', startedAt: 1000, expiresAt: 4000 });
  expect(restored.speed).toBe(0.75);
  expect(restored.activity?.emoji).toBe('📖');
  expect(reactionEmoji(restored.reaction, 3999)).toBe('❤️');
  expect(reactionEmoji(restored.reaction, 4000)).toBeUndefined();
  expect(reactionEmoji(restored.reaction, 999)).toBeUndefined();
});

test('server cooldown rejects a fast repeat and permits replacement after two seconds', () => {
  const { game, player } = fixture();
  playerInputs.react.handler(game, 1000, { playerId: player.id, kind: 'love' });
  expect(() =>
    playerInputs.react.handler(game, 2999, { playerId: player.id, kind: 'happy' }),
  ).toThrow('Wait');
  playerInputs.react.handler(game, 3000, { playerId: player.id, kind: 'attention' });
  expect(player.reaction?.kind).toBe('attention');
});

test('public input rejects another student, NPC, unknown reaction, and internal appearance command', () => {
  const world = {
    players: [
      { id: 'p:1', human: 'student:a', position: { x: 0, y: 0 } },
      { id: 'p:2', position: { x: 1, y: 0 } },
    ],
    agents: [{ playerId: 'p:2' }],
    conversations: [],
  };
  const authorize = (actor: string, playerId: string, kind: string, name = 'react') =>
    authorizePublicWorldInput({
      world,
      actorTokenIdentifier: actor,
      allowSimulatedIdentity: false,
      name,
      args: { playerId, kind },
    });
  expect(authorize('student:a', 'p:1', 'happy').playerId).toBe('p:1');
  expect(() => authorize('student:b', 'p:1', 'happy')).toThrow();
  expect(() => authorize('student:a', 'p:2', 'happy')).toThrow();
  expect(() => authorize('student:a', 'p:1', 'custom')).toThrow();
  expect(() => authorize('student:a', 'p:1', 'happy', 'setPlayerAppearance')).toThrow();
});

test('appearance refresh preserves a connected player and rejects NPC-only avatars', () => {
  const { game, player, description } = fixture();
  playerInputs.setPlayerAppearance.handler(game, 1000, {
    playerId: player.id,
    tokenIdentifier: 'student:a',
    character: 'student-plum-overalls',
  });
  expect(description.character).toBe('student-plum-overalls');
  expect(description.name).toBe('Student');
  expect(player.position).toEqual({ x: 5, y: 5 });
  expect(game.descriptionsModified).toBe(true);
  expect(() =>
    playerInputs.setPlayerAppearance.handler(game, 1000, {
      playerId: player.id,
      tokenIdentifier: 'student:a',
      character: 'npc-president',
    }),
  ).toThrow();
});
