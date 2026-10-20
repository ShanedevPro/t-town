import { preparationErrorMessage } from './preparationError';
test('departure failures show an authored message, never a server stack or request ID', () => {
  const safe = 'Your pet needs at least 20 energy before departure.';
  expect(preparationErrorMessage({ data: safe }, 'en')).toBe(safe);
  expect(preparationErrorMessage(new Error(`[Request ID: secret] Server Error\nUncaught ConvexError: ${safe}\n at handler (private.ts:123)`), 'en')).toBe(safe);
  expect(preparationErrorMessage({ data: safe }, 'zh')).toContain('20');
  expect(preparationErrorMessage(new Error('provider token or private details'), 'en')).toBe('Could not depart. Your draft is saved; please try again.');
});
