import type { CampusEntryState } from '../../../convex/campus/entryState';

export type AccountEntryIntent = 'register' | 'login' | 'resume';
export type AccountEntryIdentity = { tokenIdentifier: string; verifiedEmail: string };
export type VerifiedRegistrationInput = AccountEntryIdentity & {
  homeUniversityId?: string;
  intent: 'create' | 'resume';
};

/** Do not clear the current account until its authentication session has ended. */
export async function signOutEntryAccount(
  onSignedOut: () => void,
  signOut?: () => Promise<unknown>,
): Promise<void> {
  if (signOut) await signOut();
  onSignedOut();
}

/** Prepare cleanup before deleting the identity; cancel only a failed deletion. */
export async function deleteEntryAccount<JobId>({
  prepare, cancel, deleteAccount, signOut,
}: {
  prepare: () => Promise<JobId>;
  cancel: (jobId: JobId) => Promise<unknown>;
  deleteAccount: () => Promise<void>;
  signOut?: () => Promise<void>;
}): Promise<void> {
  const jobId = await prepare();
  try {
    await deleteAccount();
  } catch (error) {
    await cancel(jobId).catch(() => undefined);
    throw error;
  }
  await signOut?.();
}

export function shouldResumeAccountSetup(state: CampusEntryState | undefined): boolean {
  if (!state) return false;
  if (!state.isAuthenticated) return true;
  return !(
    (state.recommendedNextScreen === 'game' &&
      state.accessMode === 'full' &&
      Boolean(state.profile)) ||
    (state.recommendedNextScreen === 'visitor' && state.accessMode === 'visitor')
  );
}

/** Only a server-resolved account state may choose the next onboarding step. */
export async function resolveAccountEntry({
  identity,
  intent,
  clerkConfigured,
  homeUniversityId,
  register,
  resolve,
  onRegistered,
}: {
  identity: AccountEntryIdentity;
  intent: AccountEntryIntent;
  clerkConfigured: boolean;
  homeUniversityId?: string;
  register?: (input: VerifiedRegistrationInput) => Promise<unknown>;
  resolve: (input: AccountEntryIdentity) => Promise<CampusEntryState> | CampusEntryState;
  onRegistered?: () => void;
}): Promise<CampusEntryState> {
  if (intent === 'register') {
    if (!register) throw new Error('Account registration is unavailable.');
    await register({
      ...identity,
      homeUniversityId,
      intent: clerkConfigured ? 'resume' : 'create',
    });
    onRegistered?.();
  }
  let state = await resolve(identity);
  if (state.betaStatus === 'registration_required') {
    if (!clerkConfigured || !register) {
      throw Object.assign(new Error('Account registration required.'), {
        code: 'ACCOUNT_NOT_REGISTERED',
      });
    }
    // A verified Clerk session may outlive the in-memory signup attempt (e.g.
    // a refresh immediately after verification). Recover the registration,
    // The server registers and, when codes are not required, atomically activates
    // an eligible account within the lifetime limit. Never guess a code locally.
    await register({ ...identity, intent: 'resume' });
    onRegistered?.();
    state = await resolve(identity);
    if (state.betaStatus === 'registration_required') {
      throw new Error('Account registration could not be confirmed.');
    }
  } else if (intent !== 'register' && state.betaStatus === 'waiting' &&
      state.invitationCodeRequired === false && register) {
    // Existing waiting accounts must use the same server-side activation path.
    // Try once per entry attempt; a full-capacity response remains a waiting state.
    await register({ ...identity, intent: 'resume' });
    state = await resolve(identity);
  }
  // Clerk's user ID and Convex's canonical issuer|subject identifier can differ.
  if (
    !state.isAuthenticated ||
    !state.tokenIdentifier ||
    (!clerkConfigured && state.tokenIdentifier !== identity.tokenIdentifier) ||
    state.verifiedEmail !== identity.verifiedEmail
  ) {
    throw new Error('The resolved account does not match the verified session.');
  }
  return state;
}

/** Deduplicate session callbacks and discard results after back/switch/sign-out. */
export class AccountEntryRequests {
  private version = 0;
  private active: { key: string; promise: Promise<void> } | null = null;

  invalidate() {
    this.version += 1;
    this.active = null;
  }

  checkpoint() {
    const version = this.version;
    return () => this.version === version;
  }

  run<T>(
    key: string,
    operation: (isCurrent: () => boolean) => Promise<T>,
    onResult: (result: T) => void | Promise<void>,
    onError: (error: unknown) => void,
  ): Promise<void> {
    if (this.active?.key === key) return this.active.promise;
    const version = this.version;
    const request = { key, promise: Promise.resolve() };
    const current = () => this.version === version && this.active === request;
    request.promise = Promise.resolve().then(async () => {
      if (!current()) return;
      try {
        const result = await operation(current);
        if (current()) await onResult(result);
      } catch (error) {
        if (current()) onError(error);
      } finally {
        if (current()) this.active = null;
      }
    });
    this.active = request;
    return request.promise;
  }
}
