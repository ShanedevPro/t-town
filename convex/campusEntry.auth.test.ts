import { resolveEntryIdentity } from './campusEntry';

describe('campus entry Clerk auth', () => {
  test('does not trust client identity fallback unless simulated identity is enabled', async () => {
    const context = {
      auth: {
        getUserIdentity: async () => null,
      },
    };
    const spoofedArgs = {
      tokenIdentifier: 'spoofed_token',
      verifiedEmail: 'ada@mails.tsinghua.edu.cn',
    };

    await expect(
      resolveEntryIdentity(context, spoofedArgs, { TTOWN_ENV: 'development' }),
    ).resolves.toEqual({
      tokenIdentifier: null,
      verifiedEmail: null,
    });

    await expect(
      resolveEntryIdentity(context, spoofedArgs, {
        TTOWN_ENV: 'development',
        TTOWN_ALLOW_SIMULATED_IDENTITY: 'true',
      }),
    ).resolves.toEqual(spoofedArgs);
  });

  test.each([
    ['missing', undefined],
    ['misspelled', 'prodution'],
  ])('rejects simulated entry identity when TTOWN_ENV is %s', async (_label, value) => {
    const env = {
      ...(value === undefined ? {} : { TTOWN_ENV: value }),
      TTOWN_ALLOW_SIMULATED_IDENTITY: 'true',
    };

    await expect(
      resolveEntryIdentity(
        {
          auth: {
            getUserIdentity: async () => null,
          },
        },
        {
          tokenIdentifier: 'spoofed_token',
          verifiedEmail: 'ada@mails.tsinghua.edu.cn',
        },
        env,
      ),
    ).rejects.toThrow('TTOWN_ENV must explicitly select a protected deployment mode.');
  });

  test('rejects simulated entry identity when production env disables it', async () => {
    await expect(
      resolveEntryIdentity(
        {
          auth: {
            getUserIdentity: async () => null,
          },
        },
        {
          tokenIdentifier: 'spoofed_token',
          verifiedEmail: 'ada@mails.tsinghua.edu.cn',
        },
        {
          TTOWN_ENV: 'production',
          CLERK_JWT_ISSUER_DOMAIN: 'https://example.clerk.accounts.dev',
          CLERK_WEBHOOK_SIGNING_SECRET: 'whsec_test',
          TTOWN_ADMIN_EMAILS: 'admin@mails.tsinghua.edu.cn',
          TTOWN_BETA_APPLICATION_ORIGINS: 'https://ttown.example.com',
          TTOWN_BETA_RATE_LIMIT_SALT: 'test-rate-limit-salt-with-32-chars',
          LLM_API_URL: 'https://llm.example.com',
          LLM_API_KEY: 'test-key',
          LLM_MODEL: 'qwen3.7-plus',
          LLM_FAST_MODEL: 'deepseek-v4-flash',
          LLM_COMPLEX_MODEL: 'qwen3.5-flash',
          LLM_EMBEDDING_MODEL: 'text-embedding-v4',
          TTOWN_ALLOW_SIMULATED_IDENTITY: 'true',
        },
      ),
    ).rejects.toThrow('Simulated identity must be disabled in protected deployments.');
  });

  test('ignores client email fallbacks when Clerk identity is present but unverified', async () => {
    await expect(
      resolveEntryIdentity(
        {
          auth: {
            getUserIdentity: async () => ({
              tokenIdentifier: 'clerk_user_123',
              subject: 'clerk_user_123',
              issuer: 'https://exciting-termite-30.clerk.accounts.dev',
              emailVerified: false,
              email: undefined,
            }),
          },
        },
        {
          tokenIdentifier: 'spoofed_token',
          verifiedEmail: 'ada@mails.tsinghua.edu.cn',
        },
        { TTOWN_ENV: 'development' },
      ),
    ).resolves.toEqual({
      tokenIdentifier: 'clerk_user_123',
      verifiedEmail: null,
    });
  });
});
