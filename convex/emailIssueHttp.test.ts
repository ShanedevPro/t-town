import { emailIssueOrigin, emailIssueSourceHash } from './emailIssueHttp';
import { convexTest } from 'convex-test';
import schema from './schema';

test('uses exact allowed HTTPS origins in protected deployments and localhost only in development', () => {
  const req = (origin: string) => new Request('https://backend.invalid', { headers: { origin } });
  const env = {
    TTOWN_ENV: 'production',
    TTOWN_BETA_APPLICATION_ORIGINS: 'https://town.example.invalid',
  };
  expect(emailIssueOrigin(req('https://town.example.invalid'), env)).toBe(
    'https://town.example.invalid',
  );
  expect(emailIssueOrigin(req('https://town.example.invalid.evil.test'), env)).toBeNull();
  expect(emailIssueOrigin(req('http://localhost:5207'), env)).toBeNull();
  expect(emailIssueOrigin(req('http://localhost:5207'), { TTOWN_ENV: 'development' })).toBe(
    'http://localhost:5207',
  );
  expect(emailIssueOrigin(new Request('https://backend.invalid'), env)).toBeNull();
});

test('requires salt and ignores spoofable forwarded header in protected mode', async () => {
  const request = new Request('https://backend.invalid', {
    headers: { 'x-forwarded-for': '203.0.113.1' },
  });
  await expect(emailIssueSourceHash(request, { TTOWN_ENV: 'production' })).rejects.toThrow(
    'unavailable',
  );
  const env = { TTOWN_ENV: 'production', TTOWN_BETA_RATE_LIMIT_SALT: 'x'.repeat(32) };
  const second = new Request('https://backend.invalid', {
    headers: { 'x-forwarded-for': '203.0.113.2' },
  });
  expect(await emailIssueSourceHash(request, env)).toBe(await emailIssueSourceHash(second, env));
});

test('returns 400 for a malformed request before reaching storage', async () => {
  const original = process.env.TTOWN_ENV;
  process.env.TTOWN_ENV = 'development';
  try {
    const backend = convexTest(schema, {
      './_generated/server.js': () => import('./_generated/server.js'),
      './http.ts': () => import('./http'),
    });
    const response = await backend.fetch('/api/registration/email-issues', {
      method: 'POST',
      headers: { origin: 'http://localhost:5207', 'content-type': 'application/json' },
      body: '{invalid',
    });
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'invalid_report' });
  } finally {
    if (original === undefined) delete process.env.TTOWN_ENV;
    else process.env.TTOWN_ENV = original;
  }
});
