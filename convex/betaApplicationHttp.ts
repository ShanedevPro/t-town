import { internal } from './_generated/api';
import { httpAction } from './_generated/server';
import { isProtectedDeploymentEnv } from './campus/env';
import type { BetaApplicationInput } from './campus/betaApplications';

const MAX_APPLICATION_BODY_BYTES = 16 * 1024;

export function isPublicBetaApplicationEnabled(
  env: Record<string, string | undefined> = process.env,
) {
  return (
    env.TTOWN_ENV === 'development' &&
    env.TTOWN_ALLOW_PUBLIC_BETA_APPLICATIONS === 'true'
  );
}

export const handleBetaApplicationOptions = httpAction(async (_ctx, request) => {
  const origin = allowedRequestOrigin(request);
  if (!origin) return jsonResponse({ error: 'Origin not allowed.' }, 403);
  return new Response(null, { status: 204, headers: corsHeaders(origin) });
});

export const handleBetaApplication = httpAction(async (ctx, request) => {
  const origin = allowedRequestOrigin(request);
  if (!origin) return jsonResponse({ error: 'Origin not allowed.' }, 403);
  const contentLength = Number(request.headers.get('content-length') ?? 0);
  if (Number.isFinite(contentLength) && contentLength > MAX_APPLICATION_BODY_BYTES) {
    return jsonResponse({ error: 'Application is too large.' }, 413, origin);
  }

  try {
    const bodyText = await request.text();
    if (new TextEncoder().encode(bodyText).byteLength > MAX_APPLICATION_BODY_BYTES) {
      return jsonResponse({ error: 'Application is too large.' }, 413, origin);
    }
    const input = JSON.parse(bodyText) as BetaApplicationInput;
    const rateLimitKeyHash = await hashRateLimitKey(readSourceAddress(request));
    const result = await ctx.runMutation(
      internal.campusBetaApplications.submitApplicationInternal,
      { input, rateLimitKeyHash },
    );
    return jsonResponse(result, 202, origin);
  } catch (error) {
    const safe = safeApplicationError(error);
    return jsonResponse({ error: safe.message }, safe.status, origin);
  }
});

export function parseAllowedApplicationOrigins(value: string | undefined) {
  return (value ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => {
      try {
        const parsed = new URL(origin);
        return parsed.origin === origin && ['http:', 'https:'].includes(parsed.protocol);
      } catch {
        return false;
      }
    });
}

function allowedRequestOrigin(request: Request) {
  const origin = request.headers.get('origin');
  // Exhibition and other protected deployments accept beta applications only
  // after Clerk authentication through the Convex mutation. Keep this legacy
  // HTTP form strictly local-development-only even if the flag is mis-set.
  if (isProtectedDeploymentEnv()) return null;
  if (!isPublicBetaApplicationEnabled()) return null;
  const configured = parseAllowedApplicationOrigins(process.env.TTOWN_BETA_APPLICATION_ORIGINS);
  if (origin && configured.includes(origin)) return origin;
  if (!isProtectedDeploymentEnv() && origin && isLocalDevelopmentOrigin(origin)) return origin;
  if (!isProtectedDeploymentEnv() && !origin) return '*';
  return null;
}

function isLocalDevelopmentOrigin(origin: string) {
  try {
    const parsed = new URL(origin);
    return (
      ['http:', 'https:'].includes(parsed.protocol) &&
      ['127.0.0.1', 'localhost'].includes(parsed.hostname)
    );
  } catch {
    return false;
  }
}

export function readSourceAddress(
  request: Request,
  env: Record<string, string | undefined> = process.env,
) {
  if (isProtectedDeploymentEnv(env)) {
    return (request.headers.get('cf-connecting-ip')?.trim() || 'unknown').slice(0, 128);
  }
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  return (
    forwarded ||
    request.headers.get('x-real-ip')?.trim() ||
    request.headers.get('cf-connecting-ip')?.trim() ||
    'unknown'
  ).slice(0, 128);
}

async function hashRateLimitKey(sourceAddress: string) {
  const salt = process.env.TTOWN_BETA_RATE_LIMIT_SALT;
  if (isProtectedDeploymentEnv() && (!salt || salt.length < 32)) {
    throw new Error('Beta application protection is not configured.');
  }
  const data = new TextEncoder().encode(`${salt ?? 'development-only'}:${sourceAddress}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function corsHeaders(origin: string) {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Cache-Control': 'no-store',
    'Content-Type': 'application/json; charset=utf-8',
    Vary: 'Origin',
  };
}

function jsonResponse(payload: unknown, status: number, origin = '*') {
  return new Response(JSON.stringify(payload), { status, headers: corsHeaders(origin) });
}

export function safeApplicationError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  const knownErrors: Array<{ fragment: string; status: number; message?: string }> = [
    { fragment: 'not open yet', status: 403 },
    { fragment: 'Too many applications', status: 429 },
    { fragment: 'supported Tsinghua', status: 400 },
    { fragment: 'Choose at least one', status: 400 },
    { fragment: 'Choose a valid testing availability', status: 400 },
    { fragment: 'willing to share', status: 400 },
    { fragment: 'privacy notice', status: 400 },
    { fragment: 'characters', status: 400 },
    { fragment: 'Unable to accept', status: 400 },
    {
      fragment: 'protection is not configured',
      status: 503,
      message: 'Applications are temporarily unavailable.',
    },
  ];
  const known = knownErrors
    .map((rule) => ({ ...rule, safeMessage: extractKnownApplicationMessage(message, rule.fragment) }))
    .find((rule) => rule.safeMessage);
  return {
    status: known?.status ?? 400,
    message:
      known?.message ??
      known?.safeMessage ??
      'Unable to submit application.',
  };
}

function extractKnownApplicationMessage(message: string, fragment: string) {
  const matchingLine = message
    .split('\n')
    .map((line) => line.trim())
    .find(
      (line) =>
        line.length > 0 &&
        !/^at\s/.test(line) &&
        line !== 'Called by client' &&
        line.includes(fragment),
    );
  if (!matchingLine) return null;
  return matchingLine.replace(/^.*(?:ConvexError|Error):\s*/, '').trim();
}
