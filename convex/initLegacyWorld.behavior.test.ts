import { jest } from '@jest/globals';
import { convexTest } from 'convex-test';
import schema from './schema';
import { getOrCreateCampusWorld } from './init';
import { getCampusWorldMapVersion, toSerializedCampusWorldMap } from './campus/worldMaps';
import { getLargestWalkableComponent } from './aiTown/spawn';

const makeTest = () => convexTest(schema, { './_generated/server.js': () => import('./_generated/server.js') });
type Test = ReturnType<typeof makeTest>;
beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());
async function fixture(t: Test, universityId?: string, isDefault = true) {
  return t.run(async (ctx) => {
    const now = Date.now();
    const positions = getLargestWalkableComponent(toSerializedCampusWorldMap('thu_town'));
    const worldId = await ctx.db.insert('worlds', {
      nextId: 100,
      players: [
        { id: 'p:0', human: 'existing-user', lastInput: now, position: positions[0], facing: { dx: 0, dy: 1 }, speed: 0 },
        { id: 'p:1', lastInput: now, position: positions[1], facing: { dx: 1, dy: 0 }, speed: 0 },
      ],
      agents: [{ id: 'a:0', playerId: 'p:1', lastConversation: now }],
      conversations: [{ id: 'c:0', creator: 'p:0', created: now, numMessages: 4, participants: [
        { playerId: 'p:0', invited: now, status: { kind: 'participating', started: now } },
        { playerId: 'p:1', invited: now, status: { kind: 'participating', started: now } },
      ] }],
    });
    const engineId = await ctx.db.insert('engines', { currentTime: now, generationNumber: 3, nextInputNumber: 8, running: true });
    const statusId = await ctx.db.insert('worldStatus', { worldId, engineId, isDefault, universityId, lastViewed: now, status: 'running' });
    return { worldId, engineId, statusId, world: await ctx.db.get(worldId), engine: await ctx.db.get(engineId) };
  });
}

test('adopts the untagged legacy default and preserves identities, live conversation and engine on repeated init', async () => {
  const t = makeTest(), old = await fixture(t);
  for (let i = 0; i < 2; i++) {
    const result = await t.run((ctx) => getOrCreateCampusWorld(ctx, 'thu_town'));
    expect(result.worldStatus).toMatchObject({ _id: old.statusId, worldId: old.worldId, engineId: old.engineId, universityId: 'thu_town', townId: 'ttown', mapVersion: getCampusWorldMapVersion('thu_town') });
    expect(result.engine).toEqual(old.engine);
  }
  expect(await t.run((ctx) => ctx.db.get(old.worldId))).toEqual(old.world);
  expect(await t.run((ctx) => ctx.db.query('worlds').collect())).toHaveLength(1);
  expect(await t.run((ctx) => ctx.db.query('maps').collect())).toHaveLength(1);
});

test('an existing tagged active world wins without adopting an unrelated legacy default', async () => {
  const t = makeTest(), legacy = await fixture(t), current = await fixture(t, 'thu_town');
  const before = await t.run((ctx) => ctx.db.get(legacy.statusId));
  expect((await t.run((ctx) => getOrCreateCampusWorld(ctx, 'thu_town'))).worldStatus._id).toBe(current.statusId);
  expect(await t.run((ctx) => ctx.db.get(legacy.statusId))).toEqual(before);
});

test('does not adopt another campus or an untagged non-default world', async () => {
  const t = makeTest(), other = await fixture(t, 'pku_town'), nonDefault = await fixture(t, undefined, false);
  const result = await t.run((ctx) => getOrCreateCampusWorld(ctx, 'thu_town'));
  expect(result.worldStatus.worldId).not.toBe(other.worldId);
  expect(result.worldStatus.worldId).not.toBe(nonDefault.worldId);
  expect((await t.run((ctx) => ctx.db.get(other.statusId)))?.universityId).toBe('pku_town');
  expect((await t.run((ctx) => ctx.db.get(nonDefault.statusId)))?.universityId).toBeUndefined();
});

test('ambiguous legacy defaults stop before creating or reassigning any world', async () => {
  const t = makeTest();
  await fixture(t); await fixture(t);
  const before = await t.run((ctx) => ctx.db.query('worldStatus').collect());
  await expect(t.run((ctx) => getOrCreateCampusWorld(ctx, 'thu_town'))).rejects.toThrow(/operator reconciliation/);
  expect(await t.run((ctx) => ctx.db.query('worldStatus').collect())).toEqual(before);
  expect(await t.run((ctx) => ctx.db.query('worlds').collect())).toHaveLength(2);
});
