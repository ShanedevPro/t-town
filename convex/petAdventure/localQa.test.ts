import { convexTest } from 'convex-test';
import { makeFunctionReference as ref } from 'convex/server';
import schema from '../schema';

test('real memory probe refuses a normal backend before writing or calling a provider', async () => {
  const original = process.env.TTOWN_PET_TIMING_PROFILE;
  delete process.env.TTOWN_PET_TIMING_PROFILE;
  try {
    const t = convexTest(schema, {
      '../_generated/server.js': () => import('../_generated/server.js'),
      '../petAdventure/localQa.ts': () => import('./localQa'),
    });
    await expect(
      t.action(ref<'action'>('petAdventure/localQa:verifyMemoryRoundTrip'), {}),
    ).rejects.toThrow('Only isolated local QA');
    expect(await t.run((ctx) => ctx.db.query('memories').collect())).toEqual([]);
    await expect(t.mutation(ref<'mutation'>('petAdventure/localQa:preparationKeepsake'), {})).rejects.toThrow('Only isolated local QA');
    await expect(t.query(ref<'query'>('petAdventure/localQa:preparationEvidence'), {})).rejects.toThrow('Only isolated local QA');
    await expect(t.mutation(ref<'mutation'>('petAdventure/localQa:preparationFailureFixture'), { restore: false })).rejects.toThrow('Only isolated local QA');
    expect(await t.run((ctx) => ctx.db.query('petItemAcquisitions').collect())).toEqual([]);
  } finally {
    if (original === undefined) delete process.env.TTOWN_PET_TIMING_PROFILE;
    else process.env.TTOWN_PET_TIMING_PROFILE = original;
  }
});
