import { assertSimulatedIdentityBinding } from './simulatedIdentity';

describe('simulated identity binding', () => {
  test('allows ordinary local simulated identities when no shared QA token is configured', () => {
    expect(
      assertSimulatedIdentityBinding({
        tokenIdentifier: 'demo:local-user',
        isAdmin: false,
        env: {},
      }),
    ).toBe('demo:local-user');
  });

  test('binds ordinary QA identities to the configured fixed token', () => {
    const env = { TTOWN_SIMULATED_USER_TOKEN_IDENTIFIER: 'demo:release-candidate' };
    expect(
      assertSimulatedIdentityBinding({
        tokenIdentifier: 'demo:release-candidate',
        isAdmin: false,
        env,
      }),
    ).toBe('demo:release-candidate');
    expect(() =>
      assertSimulatedIdentityBinding({
        tokenIdentifier: 'demo:release-attacker-selected',
        isAdmin: false,
        env,
      }),
    ).toThrow('Simulated identity is not authorized for this QA deployment.');
  });

  test('always requires a high-entropy server-bound token for simulated administrators', () => {
    const token = 'qa-admin-token-0123456789abcdef0123456789abcdef';
    expect(
      assertSimulatedIdentityBinding({
        tokenIdentifier: token,
        isAdmin: true,
        env: { TTOWN_SIMULATED_ADMIN_TOKEN_IDENTIFIER: token },
      }),
    ).toBe(token);
    expect(() =>
      assertSimulatedIdentityBinding({
        tokenIdentifier: token,
        isAdmin: true,
        env: {},
      }),
    ).toThrow('Simulated administrator identity is not authorized.');
    expect(() =>
      assertSimulatedIdentityBinding({
        tokenIdentifier: 'short',
        isAdmin: true,
        env: { TTOWN_SIMULATED_ADMIN_TOKEN_IDENTIFIER: 'short' },
      }),
    ).toThrow('Simulated administrator identity is not authorized.');
  });
});
