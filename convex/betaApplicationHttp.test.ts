import { readFileSync } from 'node:fs';
import {
  isPublicBetaApplicationEnabled,
  parseAllowedApplicationOrigins,
  readSourceAddress,
  safeApplicationError,
} from './betaApplicationHttp';

const httpSource = readFileSync(new URL('./betaApplicationHttp.ts', import.meta.url), 'utf8');
const routerSource = readFileSync(new URL('./http.ts', import.meta.url), 'utf8');

describe('public beta application HTTP boundary', () => {
  test('keeps the anonymous website form closed unless a protected deployment opts in exactly', () => {
    expect(isPublicBetaApplicationEnabled({})).toBe(false);
    expect(isPublicBetaApplicationEnabled({ TTOWN_ALLOW_PUBLIC_BETA_APPLICATIONS: 'false' })).toBe(
      false,
    );
    expect(isPublicBetaApplicationEnabled({ TTOWN_ALLOW_PUBLIC_BETA_APPLICATIONS: 'TRUE' })).toBe(
      false,
    );
    expect(
      isPublicBetaApplicationEnabled({
        TTOWN_ENV: 'production',
        TTOWN_ALLOW_PUBLIC_BETA_APPLICATIONS: 'true',
      }),
    ).toBe(false);
    expect(
      isPublicBetaApplicationEnabled({
        TTOWN_ENV: 'preview',
        TTOWN_ALLOW_PUBLIC_BETA_APPLICATIONS: 'true',
      }),
    ).toBe(false);
    expect(
      isPublicBetaApplicationEnabled({
        TTOWN_ENV: 'development',
        TTOWN_ALLOW_PUBLIC_BETA_APPLICATIONS: 'true',
      }),
    ).toBe(true);
    expect(httpSource).toContain('if (isProtectedDeploymentEnv()) return null;');
    expect(httpSource).toContain('if (!isPublicBetaApplicationEnabled()) return null;');
  });

  test('accepts only exact credential-free HTTP origins', () => {
    expect(
      parseAllowedApplicationOrigins(
        'https://ttown.example.com, http://localhost:5173, javascript:alert(1), https://user:pass@example.com',
      ),
    ).toEqual(['https://ttown.example.com', 'http://localhost:5173']);
  });

  test('registers POST and OPTIONS routes with bounded bodies and server rate limiting', () => {
    expect(routerSource).toContain("path: '/api/beta/applications'");
    expect(routerSource).toContain("method: 'OPTIONS'");
    expect(routerSource).toContain("method: 'POST'");
    expect(httpSource).toContain('MAX_APPLICATION_BODY_BYTES');
    expect(httpSource).toContain('hashRateLimitKey(readSourceAddress(request))');
    expect(httpSource).toContain('salt.length < 32');
    expect(httpSource).not.toContain('console.log');
  });

  test('uses only Cloudflare client addresses in protected deployments', () => {
    const request = new Request('https://ttown.example.com/api/beta/applications', {
      headers: {
        'cf-connecting-ip': '203.0.113.10',
        'x-forwarded-for': '198.51.100.77',
        'x-real-ip': '198.51.100.88',
      },
    });

    expect(readSourceAddress(request, { TTOWN_ENV: 'production' })).toBe('203.0.113.10');
    expect(readSourceAddress(request, { TTOWN_ENV: 'preview' })).toBe('203.0.113.10');
    expect(readSourceAddress(request, {})).toBe('203.0.113.10');
    expect(readSourceAddress(request, { TTOWN_ENV: 'prodution' })).toBe('203.0.113.10');
  });

  test('fails closed to one shared bucket when Cloudflare omits the protected header', () => {
    const request = new Request('https://ttown.example.com/api/beta/applications', {
      headers: { 'x-forwarded-for': '198.51.100.77', 'x-real-ip': '198.51.100.88' },
    });

    expect(readSourceAddress(request, { TTOWN_ENV: 'production' })).toBe('unknown');
    expect(readSourceAddress(request, {})).toBe('unknown');
    expect(readSourceAddress(request, { TTOWN_ENV: 'prodution' })).toBe('unknown');
  });

  test('preserves local proxy fallbacks for development only', () => {
    const request = new Request('http://localhost:3211/api/beta/applications', {
      headers: { 'x-forwarded-for': '198.51.100.77, 127.0.0.1' },
    });

    expect(readSourceAddress(request, { TTOWN_ENV: 'development' })).toBe('198.51.100.77');
  });

  test('returns the known validation message instead of a Convex stack location', () => {
    expect(
      safeApplicationError(
        new Error(
          '[Request ID: qa] Server Error\nUncaught ConvexError: Review and accept the current closed-beta privacy notice.\n    at submitApplication (../convex/campusBetaApplications.ts:447:18)',
        ),
      ),
    ).toEqual({
      status: 400,
      message: 'Review and accept the current closed-beta privacy notice.',
    });
  });

  test('keeps unknown server errors generic', () => {
    expect(
      safeApplicationError(
        new Error('Unexpected database failure\n    at submitApplication (../convex/file.ts:1:1)'),
      ),
    ).toEqual({ status: 400, message: 'Unable to submit application.' });
  });

  test('does not treat a known fragment in a stack location as a safe message', () => {
    expect(
      safeApplicationError(
        new Error(
          'Unexpected database failure\n    at characters (../convex/privateProvider.ts:1:1)',
        ),
      ),
    ).toEqual({ status: 400, message: 'Unable to submit application.' });
  });
});
