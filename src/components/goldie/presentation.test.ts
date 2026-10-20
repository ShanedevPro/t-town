import { goldieAnchorLeft, goldieTargetCopy, resolveGoldieTarget } from './presentation';

test('returning from a private draft points to the editor entrance and preserves the current objective', () => {
  const resolved = resolveGoldieTarget(
    'socialDraft',
    'social-save-draft',
    new Set(['social-compose', 'social-board']),
  );
  expect(resolved).toEqual({ id: 'social-compose', recovering: true });
  expect(goldieTargetCopy('socialDraft', resolved.id, true)).toContain('Open your card editor');
  expect(
    resolveGoldieTarget('socialDraft', 'social-title', new Set(['social-title', 'social-compose'])),
  ).toEqual({ id: 'social-title', recovering: false });
});

test('a list objective recovers from messages without acknowledging unavailable cards', () => {
  expect(
    resolveGoldieTarget('requests', 'social-detail', new Set(['social-board', 'social-messages'])),
  ).toEqual({ id: 'social-board', recovering: true });
  expect(
    resolveGoldieTarget('square', 'social-empty', new Set(['social-empty', 'social-board'])),
  ).toEqual({ id: 'social-empty', recovering: false });
});

test('floating coaches stay within the available map width near targets at either edge', () => {
  expect(goldieAnchorLeft(24, 480, 960)).toBe(16);
  expect(goldieAnchorLeft(936, 480, 960)).toBe(464);
  expect(goldieAnchorLeft(180, 338, 370)).toBe(16);
});

test('an existing real proposal is reviewed before attempting another generation', () => {
  const available = new Set(['npc-draft', 'npc-existing-draft']);
  expect(resolveGoldieTarget('proposalDraft', 'npc-draft', available)).toEqual({
    id: 'npc-existing-draft',
    recovering: false,
  });
  expect(goldieTargetCopy('proposalDraft', 'npc-existing-draft', false)).toContain('看看草稿');
  expect(resolveGoldieTarget('endChat', 'npc-end', available).id).toBe('npc-end');
  expect(resolveGoldieTarget('proposalDraft', 'npc-draft', new Set(['npc-draft'])).id).toBe(
    'npc-draft',
  );
});
