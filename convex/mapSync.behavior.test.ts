import { convexTest } from 'convex-test';
import { makeFunctionReference } from 'convex/server';
import schema from './schema';
import { resolveCampusWorldMap, toSerializedCampusWorldMap } from './campus/worldMaps';

const modules = {
  './_generated/server.js': () => import('./_generated/server.js'),
  './init.ts': () => import('./init'),
};
const sync = makeFunctionReference<
  'mutation',
  { universityId: 'thu_town'; dryRun?: boolean },
  { changedTiles: { x: number; y: number }[]; relocatedPlayers: number; dryRun: boolean }
>('init:syncCampusMap');

test('map sync previews safely, updates only the map and stranded positions, and is idempotent', async () => {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const engineId = await ctx.db.insert('engines', { running: true, generationNumber: 0 });
    const worldId = await ctx.db.insert('worlds', {
      nextId: 2,
      agents: [],
      conversations: [],
      players: [
        { id: 'p:0', lastInput: 0, position: { x: 20, y: 21 }, facing: { dx: 1, dy: 0 }, speed: 0 },
        { id: 'p:1', lastInput: 0, position: { x: 20, y: 22 }, facing: { dx: 1, dy: 0 }, speed: 0 },
      ],
    });
    await ctx.db.insert('worldStatus', {
      worldId,
      engineId,
      isDefault: true,
      universityId: 'thu_town',
      lastViewed: 0,
      status: 'running',
      mapVersion: 'tsinghua_core_map_v1',
    });
    const mapId = await ctx.db.insert('maps', {
      worldId,
      ...toSerializedCampusWorldMap('thu_town'),
      objectTiles: resolveCampusWorldMap('thu_town').objmap,
    });
    return { worldId, mapId, engineId };
  });
  const before = await t.run(async (ctx) => ({
    world: await ctx.db.get(ids.worldId),
    map: await ctx.db.get(ids.mapId),
    engine: await ctx.db.get(ids.engineId),
  }));
  const plan = await t.mutation(sync, { universityId: 'thu_town', dryRun: true });
  const expectedChanges = [];
  const updated = toSerializedCampusWorldMap('thu_town');
  for (let x = 0; x < updated.width; x++)
    for (let y = 0; y < updated.height; y++)
      if (before.map!.objectTiles[0][x][y] !== updated.objectTiles[0][x][y])
        expectedChanges.push({ x, y });
  expect(plan.changedTiles).toEqual(expectedChanges);
  expect(plan.changedTiles).toEqual(
    expect.arrayContaining([
      { x: 20, y: 21 },
      { x: 33, y: 10 },
      { x: 34, y: 10 },
      { x: 38, y: 4 },
      { x: 10, y: 10 },
      { x: 4, y: 14 },
    ]),
  );
  expect(plan.relocatedPlayers).toBe(1);
  expect(await t.run((ctx) => ctx.db.get(ids.mapId))).toEqual(before.map);
  expect(await t.run((ctx) => ctx.db.get(ids.worldId))).toEqual(before.world);
  const result = await t.mutation(sync, { universityId: 'thu_town' });
  expect(result.dryRun).toBe(false);
  expect(result.changedTiles).toEqual(plan.changedTiles);
  const after = await t.run(async (ctx) => ({
    world: await ctx.db.get(ids.worldId),
    map: await ctx.db.get(ids.mapId),
    engine: await ctx.db.get(ids.engineId),
    inputs: await ctx.db.query('inputs').collect(),
  }));
  expect(after.map?.objectTiles).toEqual(toSerializedCampusWorldMap('thu_town').objectTiles);
  expect(after.world?.players[0].position).not.toEqual({ x: 20, y: 21 });
  expect(after.world?.players[1]).toEqual(before.world?.players[1]);
  expect(after.world?.agents).toEqual(before.world?.agents);
  expect(after.world?.conversations).toEqual(before.world?.conversations);
  expect(after.engine).toEqual(before.engine);
  expect(after.inputs).toEqual([]);
  expect((await t.mutation(sync, { universityId: 'thu_town' })).changedTiles).toEqual([]);
});
