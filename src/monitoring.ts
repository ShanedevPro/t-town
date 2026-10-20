type FrontendErrorPayload = {
  scope: string;
  name: string;
  code: string;
  release: string;
  path: string;
  occurredAt: number;
};

const REPORTABLE_ERROR_CODES = new Set([
  'UNEXPECTED_ERROR',
  'PROFILE_REQUIRED',
  'WORLD_MAINTENANCE',
  'WORLD_FULL',
  'WORLD_NO_SPAWN',
  'NPC_APPROACH_UNREACHABLE',
  'ALREADY_JOINED',
  'QUERY_WAIT_TIMEOUT',
  'INPUT_DELAYED',
  'ai_timeout',
  'ai_unavailable',
  'ai_invalid_response',
  'ai_failed',
  'conversation_ended',
  'AUTH_REQUIRED',
  'CAMPUS_FORBIDDEN',
  'ISSUE_LIMIT',
  'DRAFT_LIMIT',
  'CHAT_LIMIT',
  'MESSAGE_TOO_LONG',
  'REPLY_PENDING',
  'CONVERSATION_ENDED',
  'MOVE_CLOSER',
  'ISSUE_SOURCE_REQUIRED',
  'ISSUE_UNAVAILABLE',
  'ALREADY_VOTED',
  'ADMIN_REQUIRED',
  'REASON_REQUIRED',
]);
const REPORTABLE_ERROR_NAMES = new Set(['Error', 'TypeError', 'RangeError', 'DOMException']);

export function reportFrontendError(scope: string, error: unknown) {
  if (
    typeof window === 'undefined' ||
    import.meta.env.DEV ||
    import.meta.env.VITE_TTOWN_CLIENT_ERROR_REPORTING !== 'true'
  ) return;
  const payload = buildFrontendErrorPayload(scope, error);
  void fetch('/api/client-error', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    keepalive: true,
    credentials: 'omit',
  }).catch(() => undefined);
}

export function installGlobalErrorMonitoring() {
  if (typeof window === 'undefined') return () => undefined;
  const onError = (event: ErrorEvent) => reportFrontendError('window-error', event.error ?? event.message);
  const onUnhandledRejection = (event: PromiseRejectionEvent) =>
    reportFrontendError('unhandled-rejection', event.reason);
  window.addEventListener('error', onError);
  window.addEventListener('unhandledrejection', onUnhandledRejection);
  return () => {
    window.removeEventListener('error', onError);
    window.removeEventListener('unhandledrejection', onUnhandledRejection);
  };
}

export function buildFrontendErrorPayload(
  scope: string,
  error: unknown,
  pathname = typeof window === 'undefined' ? '/' : window.location.pathname,
): FrontendErrorPayload {
  const rawName = error instanceof Error ? error.name : 'Error';
  return {
    scope: normalizeScope(scope),
    name: REPORTABLE_ERROR_NAMES.has(rawName) ? rawName : 'Error',
    code: readReportableCode(error),
    release: normalizeRelease(import.meta.env?.VITE_TTOWN_RELEASE_SHA),
    path: pathname.startsWith('/ai-town') ? '/ai-town' : '/',
    occurredAt: Date.now(),
  };
}

function readReportableCode(error: unknown) {
  if (!error || typeof error !== 'object') return 'UNEXPECTED_ERROR';
  const direct = 'code' in error ? error.code : undefined;
  const nested =
    'data' in error && error.data && typeof error.data === 'object' && 'code' in error.data
      ? error.data.code
      : undefined;
  const candidate = typeof direct === 'string' ? direct : nested;
  return typeof candidate === 'string' && REPORTABLE_ERROR_CODES.has(candidate)
    ? candidate
    : 'UNEXPECTED_ERROR';
}

function normalizeScope(scope: string) {
  return /^[a-z0-9:-]{1,80}$/.test(scope) ? scope : 'unknown';
}

function normalizeRelease(release: string | undefined) {
  return release && /^[A-Za-z0-9._-]{1,80}$/.test(release) ? release : 'unknown';
}
