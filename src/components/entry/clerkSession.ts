import type { PublicSchoolRegistry } from '../../../shared/schoolRegistry';
import { classifyVerifiedEmail } from '../../../convex/campus/entry';
import { getVerifiedClerkEmail, type ClerkUserLike } from './clerkIdentity';

export type ClerkEntrySessionResolution =
  | { status: 'waiting' }
  | { status: 'ready'; email: string; tokenIdentifier: string }
  | { status: 'rejected'; email: string };

export function resolveClerkEntrySession(
  user: ClerkUserLike | null | undefined,
  _allowWaitlist = false,
  registry?: PublicSchoolRegistry | null,
): ClerkEntrySessionResolution {
  const verifiedEmail = getVerifiedClerkEmail(user);
  if (!verifiedEmail) {
    return { status: 'waiting' };
  }

  const classification = classifyVerifiedEmail(verifiedEmail, registry);

  return {
    status: 'ready',
    email: classification.email,
    tokenIdentifier: user?.id ?? `clerk:${classification.email}`,
  };
}
