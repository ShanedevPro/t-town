import { query } from './_generated/server';
import { campusIdentityArgValidators, requireInvitedCampusActor } from './campus/identity';

export const getBackgroundMusic = query({
  args: campusIdentityArgValidators,
  handler: async (ctx, args) => {
    await requireInvitedCampusActor(ctx, args);
    const music = await ctx.db
      .query('music')
      .filter((entry) => entry.eq(entry.field('type'), 'background'))
      .order('desc')
      .first();
    if (!music) {
      return null; // No bundled track: add only audio you may redistribute.
    }
    const url = await ctx.storage.getUrl(music.storageId);
    if (!url) {
      throw new Error(`Invalid storage ID: ${music.storageId}`);
    }
    return url;
  },
});
