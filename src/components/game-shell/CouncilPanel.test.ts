import { type GameId } from '../../../convex/aiTown/ids';
import { type CampusNpcView } from './npcInteraction';
import { resolveCouncilStatementCharacter } from './councilPortrait';

const authoritativeNpc = {
  universityId: 'thu_town',
  role: 'President',
  playerId: 'player:president' as GameId<'players'>,
  name: 'President Lin',
  character: 'f8',
  portraitKey: 'president',
} satisfies CampusNpcView;

describe('resolveCouncilStatementCharacter', () => {
  test('uses the authoritative map character for the statement role', () => {
    expect(resolveCouncilStatementCharacter('President', [authoritativeNpc])).toBe('f8');
  });

  test('uses the stable role fallback when an authoritative view is unavailable', () => {
    expect(resolveCouncilStatementCharacter('President', [])).toBe('npc-president');
    expect(resolveCouncilStatementCharacter('Finance & Operations Officer', [])).toBe('npc-finance');
  });

  test('uses a stable fallback for malformed legacy statement roles', () => {
    expect(resolveCouncilStatementCharacter('unknown-role', [])).toBe('npc-president');
  });
});
