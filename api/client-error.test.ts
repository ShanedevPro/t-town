import { jest } from '@jest/globals';
import { readFileSync } from 'node:fs';
import handler from './client-error.mjs';

const source = readFileSync(new URL('./client-error.mjs', import.meta.url), 'utf8');

describe('client error ingestion privacy boundary', () => {
  test('logs only allowlisted structured fields', () => {
    expect(source).toContain("code: allowedCodes.has(input.code) ? input.code : 'UNEXPECTED_ERROR'");
    expect(source).toContain("path: input.path === '/ai-town' ? '/ai-town' : '/'");
    expect(source).not.toContain('input.message');
    expect(source).not.toContain("'message'");
  });

  test('is fail-closed outside explicit Preview and labels events as untrusted', async () => {
    const previous = {
      TTOWN_ENV: process.env.TTOWN_ENV,
      VERCEL_ENV: process.env.VERCEL_ENV,
      enabled: process.env.TTOWN_CLIENT_ERROR_INGESTION_ENABLED,
    };
    process.env.TTOWN_CLIENT_ERROR_INGESTION_ENABLED = 'true';
    const response = {
      setHeader: jest.fn(),
      status: jest.fn().mockReturnThis(),
      end: jest.fn().mockReturnThis(),
    };
    try {
      for (const environment of [undefined, 'development', 'production', 'previeew']) {
        if (environment === undefined) delete process.env.TTOWN_ENV;
        else process.env.TTOWN_ENV = environment;
        delete process.env.VERCEL_ENV;
        await handler({} as any, response as any);
        expect(response.status).toHaveBeenLastCalledWith(404);
      }
      process.env.TTOWN_ENV = 'preview';
      process.env.VERCEL_ENV = 'production';
      await handler({} as any, response as any);
      expect(response.status).toHaveBeenLastCalledWith(404);

      delete process.env.VERCEL_ENV;
      for (const enabled of [undefined, 'false']) {
        if (enabled === undefined) delete process.env.TTOWN_CLIENT_ERROR_INGESTION_ENABLED;
        else process.env.TTOWN_CLIENT_ERROR_INGESTION_ENABLED = enabled;
        await handler({} as any, response as any);
        expect(response.status).toHaveBeenLastCalledWith(404);
      }

      process.env.TTOWN_CLIENT_ERROR_INGESTION_ENABLED = 'true';
      const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
      try {
        await handler(
          {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              'content-length': '2',
              'sec-fetch-site': 'same-origin',
              host: 'preview.example',
              origin: 'https://preview.example',
            },
            body: {},
          } as any,
          response as any,
        );
        expect(response.status).toHaveBeenLastCalledWith(204);
        expect(consoleError).toHaveBeenCalledWith(
          '[T-Town:untrusted-preview-frontend-error]',
          expect.any(String),
        );
      } finally {
        consoleError.mockRestore();
      }
    } finally {
      restoreEnvironment('TTOWN_ENV', previous.TTOWN_ENV);
      restoreEnvironment('VERCEL_ENV', previous.VERCEL_ENV);
      restoreEnvironment('TTOWN_CLIENT_ERROR_INGESTION_ENABLED', previous.enabled);
    }

    expect(source).toContain("process.env.TTOWN_ENV !== 'preview'");
    expect(source).toContain("process.env.VERCEL_ENV === 'production'");
    expect(source).toContain("TTOWN_CLIENT_ERROR_INGESTION_ENABLED !== 'true'");
    expect(source).toContain('[T-Town:untrusted-preview-frontend-error]');
  });

  test('requires same-origin browser metadata when Preview diagnostics are enabled', () => {
    expect(source).toContain("fetchSite !== 'same-origin'");
    expect(source).toContain("parsedOrigin.protocol !== 'https:'");
    expect(source).toContain('contentLength <= 0');
  });
});

function restoreEnvironment(name: string, value: string | undefined) {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}
