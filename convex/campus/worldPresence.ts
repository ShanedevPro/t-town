import type { Id } from '../_generated/dataModel';
import type { MutationCtx } from '../_generated/server';
import { WORLD_HEARTBEAT_INTERVAL } from '../constants';

export const CAMPUS_WORLD_PRESENCE_MIN_WRITE_INTERVAL = WORLD_HEARTBEAT_INTERVAL / 2;
export const CAMPUS_WORLD_PRESENCE_RETENTION_MS = 24 * 60 * 60 * 1000;
export const CAMPUS_WORLD_PRESENCE_CLEANUP_BATCH_SIZE = 64;

type DatabaseCtx = Pick<MutationCtx, 'db'>;

export async function touchCampusWorldPresence(
  ctx: DatabaseCtx,
  args: {
    worldId: Id<'worlds'>;
    universityId: string;
    tokenIdentifier: string;
    now: number;
  },
) {
  const existing = await ctx.db
    .query('campusWorldPresence')
    .withIndex('byWorldActor', (q) =>
      q.eq('worldId', args.worldId).eq('tokenIdentifier', args.tokenIdentifier),
    )
    .unique();
  if (existing && existing.lastSeenAt > args.now - CAMPUS_WORLD_PRESENCE_MIN_WRITE_INTERVAL) {
    return { touched: false, lastSeenAt: existing.lastSeenAt };
  }
  if (existing) {
    await ctx.db.patch(existing._id, {
      universityId: args.universityId,
      lastSeenAt: args.now,
    });
  } else {
    await ctx.db.insert('campusWorldPresence', {
      worldId: args.worldId,
      universityId: args.universityId,
      tokenIdentifier: args.tokenIdentifier,
      lastSeenAt: args.now,
    });
  }
  return { touched: true, lastSeenAt: args.now };
}

export async function latestCampusWorldPresenceAt(ctx: DatabaseCtx, worldId: Id<'worlds'>) {
  const presence = await ctx.db
    .query('campusWorldPresence')
    .withIndex('byWorldLastSeen', (q) => q.eq('worldId', worldId))
    .order('desc')
    .first();
  return presence?.lastSeenAt;
}

export async function cleanupStaleCampusWorldPresence(ctx: DatabaseCtx, now: number) {
  const cutoff = now - CAMPUS_WORLD_PRESENCE_RETENTION_MS;
  const stale = await ctx.db
    .query('campusWorldPresence')
    .withIndex('byLastSeen', (q) => q.lt('lastSeenAt', cutoff))
    .take(CAMPUS_WORLD_PRESENCE_CLEANUP_BATCH_SIZE);
  for (const presence of stale) {
    await ctx.db.delete(presence._id);
  }
  return stale.length;
}
