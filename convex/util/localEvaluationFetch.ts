// Optional transport instrumentation for isolated development/private-preview acceptance.
// Provider selection, credentials, payloads, deadlines, and streaming stay intact.
export function localEvaluationRequest(
  input: string,
  init: RequestInit,
  env: Record<string, string | undefined> = process.env,
): [string, RequestInit] {
  const proxy = env.TTOWN_LOCAL_LLM_PROXY_URL;
  if (!proxy) return [input, init];
  const allowedEnvironment = env.TTOWN_ENV === 'development' ||
    (env.TTOWN_ENV === 'preview' && env.TTOWN_PRIVATE_PREVIEW_LLM_METERING === 'true');
  if (!allowedEnvironment || env.TTOWN_LOCAL_LLM_EVALUATION !== 'true') {
    throw new Error('LLM evaluation transport is allowed only in an explicit local development evaluation or opted-in private preview evaluation.');
  }
  const target = new URL(proxy);
  if (target.protocol !== 'http:' || target.hostname !== '127.0.0.1' ||
      target.username || target.password || target.pathname !== '/fetch' ||
      target.search || target.hash || Number(target.port) < 1024) {
    throw new Error('LLM evaluation transport must use a loopback /fetch endpoint.');
  }
  const headers = new Headers(init.headers);
  headers.set('x-ttown-upstream', input);
  return [target.href, { ...init, headers }];
}
