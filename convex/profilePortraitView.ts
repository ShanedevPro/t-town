import { query } from './_generated/server';
import { v } from 'convex/values';
import type { Id } from './_generated/dataModel';
import { campusIdentityArgValidators, requireInvitedCampusActor } from './campus/identity';
export const resolve = query({
  args: { ...campusIdentityArgValidators, storageId: v.string() },
  handler: async (ctx, args) => {
    await requireInvitedCampusActor(ctx, args);
    const row = await ctx.db
      .query('profilePortraitUploads')
      .withIndex('byStorage', (q) => q.eq('storageId', args.storageId as Id<'_storage'>))
      .unique();
    if (!row || row.status !== 'active') return null;
    const profile = await ctx.db
      .query('studentProfiles')
      .withIndex('byTokenIdentifier', (q) => q.eq('tokenIdentifier', row.tokenIdentifier))
      .unique();
    if (!profile || profile.portraitStorageId !== args.storageId) return null;
    return ctx.storage.getUrl(row.storageId);
  },
});
