const BROWSER_QA_TOKEN_PREFIXES = ['demo:core-', 'demo:rc-', 'demo:release-'] as const;
const RELEASE_QA_TOKEN_PATTERN = /^qa:release:v1:[0-9a-f]{64}$/;
const MIN_ADMIN_TOKEN_LENGTH = 32;

export function isReleaseQaTokenIdentifier(
  tokenIdentifier: string | undefined,
): tokenIdentifier is string {
  return typeof tokenIdentifier === 'string' && RELEASE_QA_TOKEN_PATTERN.test(tokenIdentifier);
}

export function isBrowserQaTokenIdentifier(
  tokenIdentifier: string | undefined,
  env: Record<string, string | undefined> = process.env,
): tokenIdentifier is string {
  if (typeof tokenIdentifier !== 'string') return false;
  if (BROWSER_QA_TOKEN_PREFIXES.some((prefix) => tokenIdentifier.startsWith(prefix))) {
    return true;
  }

  const adminToken = env.TTOWN_SIMULATED_ADMIN_TOKEN_IDENTIFIER?.trim();
  return Boolean(
    adminToken && adminToken.length >= MIN_ADMIN_TOKEN_LENGTH && tokenIdentifier === adminToken,
  );
}
