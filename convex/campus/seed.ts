import { MutationCtx } from '../_generated/server';
import {
  listConfiguredUniversityTownConfigs,
  toUniversityTownSeedDocument,
} from './universityRegistry';

export async function seedDefaultCampusTown(ctx: MutationCtx) {
  const now = Date.now();
  for (const config of listConfiguredUniversityTownConfigs()) {
    const seedDocument = toUniversityTownSeedDocument(config, now);
    const existingTown = await ctx.db
      .query('universityTowns')
      .withIndex('byUniversityId', (q) => q.eq('universityId', config.universityId))
      .unique();

    if (!existingTown) {
      await ctx.db.insert('universityTowns', seedDocument);
    } else {
      const { createdAt: _createdAt, ...patch } = seedDocument;
      await ctx.db.patch(existingTown._id, patch);
    }

    const existingCampusState = await ctx.db
      .query('campusStates')
      .withIndex('byUniversityId', (q) => q.eq('universityId', config.universityId))
      .unique();

    if (!existingCampusState) {
      await ctx.db.insert('campusStates', {
        universityId: config.universityId,
        ...config.initialMetrics,
        updatedAt: now,
      });
    }
  }
}
