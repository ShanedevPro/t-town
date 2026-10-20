export const ACCOUNT_DELETION_BATCH_SIZE = 24;
export const ACCOUNT_DELETION_MAX_AUTO_RETRIES = 5;

const ACCOUNT_DELETION_RETRY_DELAYS_MS = [1_000, 5_000, 30_000, 120_000, 600_000] as const;

export function accountDeletionRetryDelayMs(retryCount: number) {
  const index = Math.max(0, Math.min(ACCOUNT_DELETION_RETRY_DELAYS_MS.length - 1, retryCount - 1));
  return ACCOUNT_DELETION_RETRY_DELAYS_MS[index];
}

export const accountDeletionPhases = [
  'coreIdentity',
  'worlds',
  'archivedPlayers',
  'inputs',
  'privateChats',
  'social',
  'requests',
  'quotas',
  'votes',
  'issues',
  'adminRecords',
  'profiles',
  'invite',
] as const;

export type AccountDeletionPhase = (typeof accountDeletionPhases)[number];

export function nextAccountDeletionPhase(phase: AccountDeletionPhase): AccountDeletionPhase | null {
  const index = accountDeletionPhases.indexOf(phase);
  return index < 0 || index === accountDeletionPhases.length - 1
    ? null
    : accountDeletionPhases[index + 1];
}

export function normalizeClerkUserId(subject: string | undefined) {
  const value = subject?.trim();
  if (!value || value.length > 200 || !/^user_[A-Za-z0-9]+$/.test(value)) {
    throw new Error('A valid Clerk user identity is required for account deletion.');
  }
  return value;
}

export function tokenIdentifierForClerkUserId(
  clerkUserId: string,
  issuerDomain: string | undefined = process.env.CLERK_JWT_ISSUER_DOMAIN,
) {
  const normalizedUserId = normalizeClerkUserId(clerkUserId);
  const issuer = issuerDomain?.trim();
  if (!issuer || issuer.length > 500 || issuer.includes('|')) {
    throw new Error('A valid Clerk issuer is required for account deletion reconciliation.');
  }
  let parsed: URL;
  try {
    parsed = new URL(issuer);
  } catch {
    throw new Error('A valid Clerk issuer is required for account deletion reconciliation.');
  }
  if (
    parsed.protocol !== 'https:' ||
    parsed.username ||
    parsed.password ||
    parsed.search ||
    parsed.hash
  ) {
    throw new Error('A valid Clerk issuer is required for account deletion reconciliation.');
  }
  return `${issuer}|${normalizedUserId}`;
}

export function safeDeletionFailureCode(error: unknown) {
  const name = error instanceof Error ? error.name : 'Error';
  return /^[A-Za-z][A-Za-z0-9_]{0,79}$/.test(name) ? name : 'Error';
}
