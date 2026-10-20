import { ConvexError } from 'convex/values';

/** Retired product surface. Compatibility handlers remain for cached clients and jobs. */
export function isGovernanceRetired(): boolean {
  return true;
}
export function assertGovernanceActive(): void {
  if (isGovernanceRetired()) throw new ConvexError({ code: 'FEATURE_RETIRED' });
}
export const RETIRED_GOVERNANCE_CHAT_RULES =
  'Campus governance features have been retired. Keep ordinary character conversation. Do not offer or promise proposal drafts, publication, votes, council meetings, policy changes, or campus score changes. Do not suggest a retired page, even if older conversation history mentions it.';
