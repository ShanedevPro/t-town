import { boardAdminError } from './boardAdminErrors';
test.each(['This entry changed. Reload before saving.', 'Settings changed. Reload before saving.'])(
  'keeps stale reload recovery with localized safe copy: %s',
  (message) => {
    const wrapped = new Error(
      `[CONVEX M(private)] [Request ID: secret] Server Error\nUncaught ConvexError: ${message}\n at handler (private.ts:771) Called by client`,
    );
    for (const zh of [true, false]) {
      const result = boardAdminError(wrapped, zh);
      expect(result.stale).toBe(true);
      expect(result.message).not.toMatch(/CONVEX|Request ID|handler|secret|Called by client/);
      expect(result.message).toBe(boardAdminError({ data: message }, zh).message);
    }
  },
);
test.each([
  { data: 'private database failure' },
  new Error('[CONVEX M(private)] Server Error'),
  { data: 'This entry changed. Reload before saving.\nprivate detail' },
  new Error('Uncaught ConvexError: private detail'),
])('never displays unrecognized errors: %p', (error) => {
  expect(boardAdminError(error, false)).toEqual({
    message: 'Unable to save. Please try again.',
    stale: false,
  });
});
