import { ConvexError } from 'convex/values';
import type { DatabaseReader } from '../_generated/server';
/** Compatibility reader: a legacy university field never chooses a new map. */
export function belongsToTtown(row: { townId?: string; universityId?: string }) {
  return (
    row.townId === 'ttown' ||
    (!row.townId && ['thu_town', 'pku_town'].includes(row.universityId ?? ''))
  );
}
export async function townProfile(db: DatabaseReader, tokenIdentifier: string) {
  const profiles = await db
    .query('studentProfiles')
    .withIndex('byTokenIdentifier', (q) => q.eq('tokenIdentifier', tokenIdentifier))
    .collect();
  return profiles.find((p) => belongsToTtown(p) && p.stage !== 'visitor') ?? null;
}

/** School affiliation cannot authorize a different map simulation. */
export function assertTownWorldAccess(
  actor: { townId: string },
  world: { townId?: string; universityId?: string },
) {
  if (
    actor.townId !== 'ttown' ||
    world.universityId !== 'thu_town' ||
    (world.townId && world.townId !== 'ttown')
  )
    throw new ConvexError('T-Town runtime access required.');
}
