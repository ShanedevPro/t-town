import { internal } from './_generated/api';
import { httpAction } from './_generated/server';
import { isProtectedDeploymentEnv } from './campus/env';
import { parseAllowedApplicationOrigins, readSourceAddress } from './betaApplicationHttp';
import { normalizeEmailIssueInput } from '../shared/emailIssueReports';

export function emailIssueOrigin(
  request: Request,
  env: Record<string, string | undefined> = process.env,
) {
  const origin = request.headers.get('origin');
  if (!origin) return null;
  const allowed = parseAllowedApplicationOrigins(env.TTOWN_BETA_APPLICATION_ORIGINS);
  if (allowed.includes(origin) && (!isProtectedDeploymentEnv(env) || origin.startsWith('https://')))
    return origin;
  if (env.TTOWN_ENV === 'development') {
    try {
      const url = new URL(origin);
      if (
        url.origin === origin &&
        ['http:', 'https:'].includes(url.protocol) &&
        ['127.0.0.1', 'localhost'].includes(url.hostname)
      )
        return origin;
    } catch {
      /* Reject invalid origins. */
    }
  }
  return null;
}

function response(origin: string | null, payload: unknown, status: number) {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
    Vary: 'Origin',
  };
  if (origin)
    Object.assign(headers, {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    });
  return new Response(status === 204 ? null : JSON.stringify(payload), { status, headers });
}

export async function emailIssueSourceHash(
  request: Request,
  env: Record<string, string | undefined> = process.env,
) {
  const salt = env.TTOWN_BETA_RATE_LIMIT_SALT;
  if (isProtectedDeploymentEnv(env) && (!salt || salt.length < 32)) throw new Error('unavailable');
  const bytes = new TextEncoder().encode(
    `email-issues:${salt ?? 'local-only'}:${readSourceAddress(request, env)}`,
  );
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export const options = httpAction((_ctx, request) => {
  const origin = emailIssueOrigin(request);
  return Promise.resolve(response(origin, { error: 'forbidden' }, origin ? 204 : 403));
});

export const submit = httpAction(async (ctx, request) => {
  const origin = emailIssueOrigin(request);
  if (!origin) return response(null, { error: 'forbidden' }, 403);
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) {
    return response(origin, { error: 'invalid_report' }, 415);
  }
  if (Number(request.headers.get('content-length')) > 8192)
    return response(origin, { error: 'invalid_report' }, 413);
  let input;
  try {
    const text = await request.text();
    if (new TextEncoder().encode(text).byteLength > 8192)
      return response(origin, { error: 'invalid_report' }, 413);
    input = normalizeEmailIssueInput(JSON.parse(text));
  } catch {
    return response(origin, { error: 'invalid_report' }, 400);
  }
  try {
    const sourceHash = await emailIssueSourceHash(request);
    const result = await ctx.runMutation(internal.registrationEmailIssues.submitInternal, {
      input,
      sourceHash,
    });
    return response(origin, result, 202);
  } catch (error) {
    const limited = error instanceof Error && error.message.includes('rate_limited');
    return response(
      origin,
      { error: limited ? 'rate_limited' : 'unavailable' },
      limited ? 429 : 503,
    );
  }
});
