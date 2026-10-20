import { townProfile } from '../schoolRegistry/town';
import { ConvexError } from 'convex/values';
import type { DatabaseReader } from '../_generated/server';

/** Temporary deployment switch. Never derive this permission from a browser argument. */
export function isPersonalCampusEnabled(env: Record<string, string | undefined> = process.env) {
  return env.TTOWN_PERSONAL_CAMPUS === 'true';
}

export function assertLegacyPlayerInputAllowed() {
  if (isPersonalCampusEnabled()) {
    throw new ConvexError({
      code: 'CAMPUS_CLIENT_REFRESH_REQUIRED',
      message: 'Campus exploration has been updated. Refresh this page to continue.',
    });
  }
}

export async function requirePersonalCampusProfile(
  db: DatabaseReader,
  tokenIdentifier: string,
  universityId: string,
) {
  const profile = await townProfile(db, tokenIdentifier);
  if (!profile) {
    throw new ConvexError({
      code: 'PROFILE_REQUIRED',
      message: 'Create your student profile before entering campus.',
    });
  }
  return profile;
}
