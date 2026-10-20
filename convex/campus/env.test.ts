import { isProtectedDeploymentEnv, validateTtownProductionEnv } from './env';

const protectedEnv = {
  CLERK_JWT_ISSUER_DOMAIN: 'https://example.clerk.accounts.dev',
  CLERK_WEBHOOK_SIGNING_SECRET: 'whsec_test',
  TTOWN_ADMIN_EMAILS: 'admin@mails.tsinghua.edu.cn',
  TTOWN_BETA_APPLICATION_ORIGINS: 'https://ttown.example.com',
  TTOWN_BETA_RATE_LIMIT_SALT: 'test-rate-limit-salt-with-32-chars',
  TTOWN_EMAIL_MODE: 'shadow',
  TTOWN_EMAIL_DAILY_LIMIT: '200',
  TTOWN_EMAIL_RECIPIENT_DAILY_LIMIT: '5',
  LLM_API_URL: 'https://llm.example.com',
  LLM_API_KEY: 'test-key',
  LLM_MODEL: 'qwen3.7-plus',
  LLM_FAST_MODEL: 'deepseek-v4-flash',
  LLM_COMPLEX_MODEL: 'qwen3.5-flash',
  LLM_EMBEDDING_MODEL: 'text-embedding-v4',
};

describe('T-Town production env', () => {
  test('rejects production without Clerk issuer', () => {
    expect(() => validateTtownProductionEnv({ TTOWN_ENV: 'production' })).toThrow(
      'CLERK_JWT_ISSUER_DOMAIN is required in protected deployments.',
    );
  });

  test('rejects simulated identity in production', () => {
    expect(() =>
      validateTtownProductionEnv({
        ...protectedEnv,
        TTOWN_ENV: 'production',
        TTOWN_ALLOW_SIMULATED_IDENTITY: 'true',
      }),
    ).toThrow('Simulated identity must be disabled in protected deployments.');
  });

  test('rejects simulated identity token bindings in protected deployments', () => {
    expect(() =>
      validateTtownProductionEnv({
        ...protectedEnv,
        TTOWN_ENV: 'preview',
        TTOWN_SIMULATED_USER_TOKEN_IDENTIFIER: 'demo:release-candidate',
      }),
    ).toThrow('Simulated identity tokens must be unset in protected deployments.');
    expect(() =>
      validateTtownProductionEnv({
        ...protectedEnv,
        TTOWN_ENV: 'production',
        TTOWN_SIMULATED_ADMIN_TOKEN_IDENTIFIER: 'not-permitted-in-production',
      }),
    ).toThrow('Simulated identity tokens must be unset in protected deployments.');
  });

  test('rejects a protected deployment without the Clerk deletion webhook secret', () => {
    const { CLERK_WEBHOOK_SIGNING_SECRET: _secret, ...missingWebhookSecret } = protectedEnv;
    expect(() =>
      validateTtownProductionEnv({
        ...missingWebhookSecret,
        TTOWN_ENV: 'preview',
      }),
    ).toThrow('CLERK_WEBHOOK_SIGNING_SECRET is required in protected deployments.');
  });

  test('requires explicit safe email mode and quotas in protected deployments', () => {
    const { TTOWN_EMAIL_MODE: _mode, ...missingMode } = protectedEnv;
    expect(() => validateTtownProductionEnv({ ...missingMode, TTOWN_ENV: 'preview' })).toThrow(
      'TTOWN_EMAIL_MODE must be shadow or aliyun.',
    );
    expect(() =>
      validateTtownProductionEnv({
        ...protectedEnv,
        TTOWN_ENV: 'production',
        TTOWN_EMAIL_DAILY_LIMIT: '1201',
      }),
    ).toThrow('between 1 and 1200');
    expect(() =>
      validateTtownProductionEnv({
        ...protectedEnv,
        TTOWN_ENV: 'production',
        TTOWN_EMAIL_RECIPIENT_DAILY_LIMIT: '6',
      }),
    ).toThrow('between 1 and 5');
  });

  test('requires DirectMail credentials only when aliyun mode is enabled', () => {
    expect(() =>
      validateTtownProductionEnv({
        ...protectedEnv,
        TTOWN_ENV: 'production',
        TTOWN_EMAIL_MODE: 'aliyun',
      }),
    ).toThrow('ALIYUN_DM_ACCESS_KEY_ID is required when TTOWN_EMAIL_MODE=aliyun.');

    expect(
      validateTtownProductionEnv({
        ...protectedEnv,
        TTOWN_ENV: 'production',
        TTOWN_EMAIL_MODE: 'aliyun',
        ALIYUN_DM_ACCESS_KEY_ID: 'test-access-key-id',
        ALIYUN_DM_ACCESS_KEY_SECRET: 'test-access-key-secret',
        ALIYUN_DM_ACCOUNT_NAME: 'noreply@example.com',
        ALIYUN_DM_ENDPOINT: 'dm.aliyuncs.com',
      }),
    ).toEqual({ ok: true });
  });

  test('rejects anonymous identity in production', () => {
    expect(() =>
      validateTtownProductionEnv({
        ...protectedEnv,
        TTOWN_ENV: 'production',
        TTOWN_ALLOW_ANONYMOUS_IDENTITY: 'true',
      }),
    ).toThrow('Anonymous identity must be disabled in protected deployments.');
  });

  test('requires application origin and rate-limit protection in protected deployments', () => {
    const { TTOWN_BETA_APPLICATION_ORIGINS: _origins, ...missingOrigins } = protectedEnv;
    expect(() => validateTtownProductionEnv({ ...missingOrigins, TTOWN_ENV: 'preview' })).toThrow(
      'TTOWN_BETA_APPLICATION_ORIGINS is required in protected deployments.',
    );

    const { TTOWN_BETA_RATE_LIMIT_SALT: _salt, ...missingSalt } = protectedEnv;
    expect(() => validateTtownProductionEnv({ ...missingSalt, TTOWN_ENV: 'preview' })).toThrow(
      'TTOWN_BETA_RATE_LIMIT_SALT must be a random value of at least 32 characters',
    );
    expect(() =>
      validateTtownProductionEnv({
        ...protectedEnv,
        TTOWN_ENV: 'preview',
        TTOWN_BETA_APPLICATION_ORIGINS: 'http://ttown.example.com/path',
      }),
    ).toThrow('must contain exact credential-free HTTPS origins');
  });

  test('protects Preview with the same identity boundaries as Production', () => {
    expect(isProtectedDeploymentEnv({ TTOWN_ENV: 'preview' })).toBe(true);
    expect(() =>
      validateTtownProductionEnv({
        ...protectedEnv,
        TTOWN_ENV: 'preview',
        TTOWN_ALLOW_SIMULATED_IDENTITY: 'true',
      }),
    ).toThrow('Simulated identity must be disabled in protected deployments.');
  });

  test('accepts development env without Clerk issuer', () => {
    expect(validateTtownProductionEnv({ TTOWN_ENV: 'development' })).toEqual({ ok: true });
  });

  test.each([
    ['missing', undefined],
    ['unknown', 'prodution'],
  ])('fails closed when TTOWN_ENV is %s without echoing its value', (_label, value) => {
    const env = value === undefined ? {} : { TTOWN_ENV: value };
    let message = '';
    try {
      validateTtownProductionEnv(env);
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }

    expect(isProtectedDeploymentEnv(env)).toBe(true);
    expect(message).toBe('TTOWN_ENV must explicitly select a protected deployment mode.');
    if (value) expect(message).not.toContain(value);
  });

  test('accepts split-only chat and embedding provider configuration', () => {
    const { LLM_API_URL: _url, LLM_API_KEY: _key, ...shared } = protectedEnv;
    expect(
      validateTtownProductionEnv({
        ...shared,
        TTOWN_ENV: 'production',
        LLM_CHAT_API_URL: 'https://chat.example.com',
        LLM_CHAT_API_KEY: 'chat-key',
        LLM_EMBEDDING_API_URL: 'https://embedding.example.com',
        LLM_EMBEDDING_API_KEY: 'embedding-key',
      }),
    ).toEqual({ ok: true });
  });

  test('reuses a chat key when the split-only configuration shares one endpoint', () => {
    const { LLM_API_URL: _url, LLM_API_KEY: _key, ...shared } = protectedEnv;
    expect(
      validateTtownProductionEnv({
        ...shared,
        TTOWN_ENV: 'preview',
        LLM_CHAT_API_URL: 'https://shared.example.com',
        LLM_CHAT_API_KEY: 'shared-key',
      }),
    ).toEqual({ ok: true });
  });

  test('rejects a separate embedding endpoint without an embedding key', () => {
    const { LLM_API_URL: _url, LLM_API_KEY: _key, ...shared } = protectedEnv;
    expect(() =>
      validateTtownProductionEnv({
        ...shared,
        TTOWN_ENV: 'production',
        LLM_CHAT_API_URL: 'https://chat.example.com',
        LLM_CHAT_API_KEY: 'chat-key',
        LLM_EMBEDDING_API_URL: 'https://embedding.example.com',
      }),
    ).toThrow(
      'LLM_EMBEDDING_API_KEY or LLM_API_KEY is required for the configured embedding provider.',
    );
  });

  test.each([
    ['LLM_API_URL', 'http://llm.example.com', 'LLM chat endpoint'],
    ['LLM_API_URL', 'not-a-url', 'LLM chat endpoint'],
    ['LLM_EMBEDDING_API_URL', 'http://embedding.example.com', 'LLM embedding endpoint'],
  ])('rejects an unsafe protected provider URL in %s', (key, value, expectedName) => {
    expect(() =>
      validateTtownProductionEnv({
        ...protectedEnv,
        TTOWN_ENV: 'preview',
        [key]: value,
        ...(key === 'LLM_EMBEDDING_API_URL' ? { LLM_EMBEDDING_API_KEY: 'embedding-key' } : {}),
      }),
    ).toThrow(`${expectedName} must be a credential-free HTTPS URL`);
  });

  test('rejects provider URLs containing inline credentials without echoing them', () => {
    const unsafeUrl = 'https://user:top-secret@llm.example.com';
    let message = '';
    try {
      validateTtownProductionEnv({
        ...protectedEnv,
        TTOWN_ENV: 'production',
        LLM_API_URL: unsafeUrl,
      });
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(message).toContain('LLM chat endpoint must be a credential-free HTTPS URL');
    expect(message).not.toContain('top-secret');
    expect(message).not.toContain(unsafeUrl);
  });
});
