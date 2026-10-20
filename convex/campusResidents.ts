import { v } from 'convex/values';
import { internalMutation } from './_generated/server';
import { insertInput } from './aiTown/insertInput';
import { planResidentRoster } from './campus/residentRoster';

/** Internal/operator-only: inspect first, then queue an atomic engine input. */
export const sync = internalMutation({
  args: { worldId: v.id('worlds'), dryRun: v.optional(v.boolean()) },
  handler: async (ctx, args) => {
    const status = await ctx.db
      .query('worldStatus')
      .withIndex('worldId', (q) => q.eq('worldId', args.worldId))
      .unique();
    if (status?.universityId !== 'thu_town') throw new Error('Resident sync requires a THU world.');
    const world = await ctx.db.get(args.worldId);
    if (!world) throw new Error('World not found.');
    const descriptions = await ctx.db
      .query('playerDescriptions')
      .withIndex('worldId', (q) => q.eq('worldId', args.worldId))
      .collect();
    const plan = planResidentRoster(
      world.agents,
      descriptions,
      new Set(world.players.filter((p) => p.human).map((p) => p.id)),
    );
    if (args.dryRun !== false) return { ...plan, queued: false };
    if (status.status !== 'running')
      throw new Error('Resume the test world before applying resident sync.');
    await insertInput(ctx, args.worldId, 'syncResidentAgents', { universityId: 'thu_town' });
    return { ...plan, queued: true };
  },
});
