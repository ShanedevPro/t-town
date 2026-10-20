import { ConvexError, v } from 'convex/values';
import { query } from './_generated/server';
import { campusIdentityArgValidators, requireInvitedCampusActor } from './campus/identity';
import { buildCampusNpcViews } from './campus/npcViews';
export { buildCampusNpcViews } from './campus/npcViews';

export const listCampusNpcViews = query({
  args: {
    worldId: v.id('worlds'),
    universityId: v.string(),
    ...campusIdentityArgValidators,
  },
  handler: async (ctx, args) => {
    const actor = await requireInvitedCampusActor(ctx, args);
    if (actor.universityId !== args.universityId) {
      throw new ConvexError('This NPC roster belongs to another university.');
    }

    const worldStatus = await ctx.db
      .query('worldStatus')
      .withIndex('worldId', (q) => q.eq('worldId', args.worldId))
      .unique();
    if (!worldStatus) {
      return [];
    }
    if (worldStatus.universityId !== actor.universityId) {
      throw new ConvexError('This world belongs to another university.');
    }

    const world = await ctx.db.get(args.worldId);
    if (!world) {
      return [];
    }
    const currentPlayerIds = new Set(world.players.map((player) => player.id));
    const playerDescriptions = await ctx.db
      .query('playerDescriptions')
      .withIndex('worldId', (q) => q.eq('worldId', args.worldId))
      .collect();

    return buildCampusNpcViews({
      universityId: actor.universityId,
      currentPlayerIds,
      playerDescriptions,
    });
  },
});
