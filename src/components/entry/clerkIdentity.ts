type ClerkEmailAddress = {
  emailAddress?: string;
  verification?: {
    status?: string | null;
  } | null;
};

export type ClerkUserLike = {
  id?: string;
  primaryEmailAddress?: ClerkEmailAddress | null;
  emailAddresses?: ClerkEmailAddress[] | null;
};

export function getVerifiedClerkEmail(user: ClerkUserLike | null | undefined): string | null {
  const verifiedEmail =
    user?.emailAddresses?.find((email) => email.verification?.status === 'verified')
      ?.emailAddress ??
    (user?.primaryEmailAddress?.verification?.status === 'verified'
      ? user.primaryEmailAddress.emailAddress
      : null);

  return verifiedEmail?.trim().toLowerCase() ?? null;
}
