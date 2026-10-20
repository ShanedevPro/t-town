import {
  accountDeletionPhases,
  nextAccountDeletionPhase,
  normalizeClerkUserId,
  safeDeletionFailureCode,
  tokenIdentifierForClerkUserId,
} from './accountDeletion';

describe('account deletion state machine', () => {
  test('walks every bounded cleanup phase and then completes', () => {
    expect(accountDeletionPhases).toEqual([
      'coreIdentity',
      'worlds',
      'archivedPlayers',
      'inputs',
      'privateChats',
      'social',
      'requests',
      'quotas',
      'votes',
      'issues',
      'adminRecords',
      'profiles',
      'invite',
    ]);
    expect(nextAccountDeletionPhase('coreIdentity')).toBe('worlds');
    expect(nextAccountDeletionPhase('worlds')).toBe('archivedPlayers');
    expect(nextAccountDeletionPhase('invite')).toBeNull();
  });

  test('reconstructs the stable Convex identity without storing another email or nickname binding', () => {
    expect(
      tokenIdentifierForClerkUserId(
        ' user_abc123 ',
        'https://example.clerk.accounts.dev',
      ),
    ).toBe('https://example.clerk.accounts.dev|user_abc123');
    expect(() => tokenIdentifierForClerkUserId('user_abc123', '')).toThrow(
      'valid Clerk issuer',
    );
    expect(() =>
      tokenIdentifierForClerkUserId('user_abc123', 'https://user:pass@example.com'),
    ).toThrow('valid Clerk issuer');
  });

  test('accepts Clerk user ids and rejects arbitrary webhook identifiers', () => {
    expect(normalizeClerkUserId(' user_abc123 ')).toBe('user_abc123');
    expect(() => normalizeClerkUserId('https://issuer|user_abc')).toThrow(
      'valid Clerk user identity',
    );
    expect(() => normalizeClerkUserId('../user_abc')).toThrow('valid Clerk user identity');
  });

  test('never stores arbitrary exception text in a failed deletion job', () => {
    expect(safeDeletionFailureCode(new TypeError('private conversation text'))).toBe('TypeError');
    expect(safeDeletionFailureCode({ message: 'secret' })).toBe('Error');
  });
});
