const allowedScopes = /^[a-z0-9:-]{1,80}$/;
const allowedNames = new Set(['Error', 'TypeError', 'RangeError', 'DOMException']);
const allowedCodes = new Set([
  'UNEXPECTED_ERROR', 'PROFILE_REQUIRED', 'WORLD_MAINTENANCE', 'WORLD_FULL',
  'WORLD_NO_SPAWN', 'NPC_APPROACH_UNREACHABLE', 'ALREADY_JOINED',
  'QUERY_WAIT_TIMEOUT', 'INPUT_DELAYED', 'ai_timeout', 'ai_unavailable',
  'ai_invalid_response', 'ai_failed', 'conversation_ended', 'AUTH_REQUIRED',
  'CAMPUS_FORBIDDEN', 'ISSUE_LIMIT', 'DRAFT_LIMIT', 'CHAT_LIMIT',
  'MESSAGE_TOO_LONG', 'REPLY_PENDING', 'CONVERSATION_ENDED', 'MOVE_CLOSER',
  'ISSUE_SOURCE_REQUIRED', 'ISSUE_UNAVAILABLE', 'ALREADY_VOTED',
  'ADMIN_REQUIRED', 'REASON_REQUIRED',
]);
const allowedRelease = /^[A-Za-z0-9._-]{1,80}$/;

export default async function handler(request, response) {
  response.setHeader('Cache-Control', 'no-store');
  if (
    process.env.TTOWN_ENV !== 'preview' ||
    process.env.VERCEL_ENV === 'production' ||
    process.env.TTOWN_CLIENT_ERROR_INGESTION_ENABLED !== 'true'
  ) {
    return response.status(404).end();
  }
  if (request.method !== 'POST') {
    response.setHeader('Allow', 'POST');
    return response.status(405).end();
  }
  if (!String(request.headers['content-type'] ?? '').toLowerCase().startsWith('application/json')) {
    return response.status(415).end();
  }
  const contentLength = Number(request.headers['content-length']);
  if (!Number.isFinite(contentLength) || contentLength <= 0 || contentLength > 8_192) {
    return response.status(413).end();
  }
  const host = request.headers['x-forwarded-host'] ?? request.headers.host;
  const origin = request.headers.origin;
  const fetchSite = request.headers['sec-fetch-site'];
  if (!origin || !host || fetchSite !== 'same-origin') {
    return response.status(403).end();
  }
  try {
    const parsedOrigin = new URL(origin);
    if (parsedOrigin.protocol !== 'https:' || parsedOrigin.host !== host) {
      return response.status(403).end();
    }
  } catch {
    return response.status(403).end();
  }
  const input = request.body && typeof request.body === 'object' ? request.body : {};
  const event = {
    scope: typeof input.scope === 'string' && allowedScopes.test(input.scope) ? input.scope : 'unknown',
    name: allowedNames.has(input.name) ? input.name : 'Error',
    code: allowedCodes.has(input.code) ? input.code : 'UNEXPECTED_ERROR',
    release:
      typeof input.release === 'string' && allowedRelease.test(input.release)
        ? input.release
        : 'unknown',
    path: input.path === '/ai-town' ? '/ai-town' : '/',
    occurredAt: Number.isFinite(input.occurredAt) ? input.occurredAt : Date.now(),
  };
  console.error('[T-Town:untrusted-preview-frontend-error]', JSON.stringify(event));
  return response.status(204).end();
}
