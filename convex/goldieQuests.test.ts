import { convexTest } from 'convex-test';
import { jest } from '@jest/globals';
import schema from './schema';
import { api, internal } from './_generated/api';
import { questApi } from '../src/components/goldie/questApi';
import { recordQuestFact } from './campus/goldieQuests';
import { deletePetAdventureBatch } from './petAdventure/deletion';
import { GOLDIE_QUESTS, townDailyVisitLoaded, coreComplete } from '../shared/goldieQuests';
import { getGoldiePosition } from '../data/goldiePosition';

const modules = {
  './_generated/server.js': () => import('./_generated/server.js'),
  './goldieQuests.ts': () => import('./goldieQuests'),
  './petAdventure.ts': () => import('./petAdventure'),
  './campusNpcChats.ts': () => import('./campusNpcChats'),
};
const env = { ...process.env };
beforeEach(() => {
  process.env.TTOWN_ENV = 'development';
  process.env.TTOWN_PERSONAL_CAMPUS = 'true';
  process.env.TTOWN_PET_ADVENTURE_ENABLED = 'true';
  process.env.TTOWN_ALLOW_SIMULATED_IDENTITY = 'false';
});
afterEach(() => {
  for (const key of [
    'TTOWN_ENV',
    'TTOWN_PERSONAL_CAMPUS',
    'TTOWN_PET_ADVENTURE_ENABLED',
    'TTOWN_ALLOW_SIMULATED_IDENTITY',
  ]) {
    if (env[key] === undefined) delete process.env[key];
    else process.env[key] = env[key];
  }
  jest.useRealTimers();
});
async function setup(email = 'student@mails.tsinghua.edu.cn', homeUniversityId = 'thu_town') {
  const t = convexTest(schema, modules);
  const token = 'https://quest.test|student';
  const user = t.withIdentity({
    tokenIdentifier: token,
    subject: 'student',
    email,
    emailVerified: true,
  });
  const map = {
    width: 40,
    height: 40,
    tileSetUrl: 'map.png',
    tileSetDimX: 1280,
    tileSetDimY: 1280,
    tileDim: 32,
    bgTiles: [],
    objectTiles: [Array.from({ length: 40 }, () => Array(40).fill(-1))],
    animatedSprites: [],
  };
  const worldId = await t.run(async (ctx) => {
    await ctx.db.insert('accountAdmissions', {
      tokenIdentifier: token,
      townId: 'ttown',
      verifiedEmail: email,
      verifiedEmailDomain: email.split('@')[1],
      homeUniversityId,
      approvedDomainRevision: 1,
      admittedAt: Date.now(),
      status: 'active',
      source: 'registration',
      updatedAt: Date.now(),
    });
    const engineId = await ctx.db.insert('engines', { running: true, generationNumber: 0 });
    const worldId = await ctx.db.insert('worlds', {
      nextId: 0,
      agents: [],
      players: [],
      conversations: [],
    });
    await ctx.db.insert('worldStatus', {
      worldId,
      engineId,
      universityId: 'thu_town',
      isDefault: true,
      lastViewed: Date.now(),
      status: 'running',
    });
    await ctx.db.insert('maps', { worldId, ...map });
    await ctx.db.insert('studentProfiles', {
      tokenIdentifier: token,
      universityId: 'thu_town',
      nickname: 'Quest tester',
      avatar: 'f1',
      entryYear: 2026,
      studentStage: 'undergraduate',
      schoolOrDepartment: 'Science',
      residentialCollege: '',
      disciplineFaction: 'science',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
    return worldId;
  });
  const arrival = { worldId, reportedPosition: getGoldiePosition(map, 'thu_town')! };
  const walk = async () => {
    await user.mutation(questApi.visit, {
      worldId,
      reportedPosition: { x: 20, y: 22 },
      kind: 'position',
    });
    await user.mutation(questApi.visit, { ...arrival, kind: 'goldie' });
  };
  const adopt = async () => {
    const pet = await user.mutation(api.petAdventure.openEgg, { requestId: 'egg' });
    await user.mutation(api.petAdventure.finishNaming, { requestId: 'name', name: 'Mochi' });
    return pet;
  };
  return { t, token, user, worldId, arrival, walk, adopt };
}
test('the ten quests redistribute exactly 100 coins and four core rewards enable graduation', () => {
  expect(GOLDIE_QUESTS).toHaveLength(10);
  expect(GOLDIE_QUESTS.filter((q) => q.core)).toHaveLength(4);
});
test('first movement and approach earn coins before adoption; supplies still grant once', async () => {
  const { t, user, walk, adopt, arrival } = await setup();
  await walk();
  const receipt = await user.mutation(questApi.claim, {
    ...arrival,
    questIds: ['first_steps'],
    requestId: 'first',
  });
  expect(receipt.coins).toBe(10);
  await adopt();
  await user.mutation(api.petAdventure.openEgg, { requestId: 'another-egg' });
  const home = await user.query(api.petAdventure.getHome, {});
  expect(home.enabled && home.owner?.coins).toBe(10);
  const stock = await t.run((ctx) => ctx.db.query('petInventories').collect());
  expect(stock.map((i) => [i.itemId, i.availableQuantity]).sort()).toEqual([
    ['wdk-hot-coffee', 1],
    ['wdk-rice-ball', 2],
    ['wdk-small-cake', 1],
  ]);
  expect(await t.run((ctx) => ctx.db.query('petCoinLedger').collect())).toHaveLength(1);
});
test('adoption grants supplies but no automatic 100 coins, and already named pet counts', async () => {
  const { user, adopt } = await setup();
  await adopt();
  expect((await user.query(questApi.getState, {})).facts).toContain('pet_named');
  const home = await user.query(api.petAdventure.getHome, {});
  expect(home.enabled && home.owner?.coins).toBe(0);
});
test('claims are durable across duplicate requests, new request IDs and concurrent tabs', async () => {
  const { t, user, arrival, walk } = await setup();
  await walk();
  const args = { ...arrival, questIds: ['first_steps' as const], requestId: 'stable' };
  const [a, b] = await Promise.all([
    user.mutation(questApi.claim, args),
    user.mutation(questApi.claim, args),
  ]);
  expect(a).toEqual(b);
  const c = await user.mutation(questApi.claim, { ...args, requestId: 'other-tab' });
  expect(c.coins).toBe(0);
  expect((await t.run((ctx) => ctx.db.query('petOwners').first()))?.coins).toBe(10);
  expect(await t.run((ctx) => ctx.db.query('petCoinLedger').collect())).toHaveLength(1);
  await expect(user.mutation(questApi.claim, { ...args, questIds: ['companion'] })).rejects.toThrow(
    'different',
  );
});
test('an incomplete quest rolls back the entire batch, including wallet creation', async () => {
  const { t, user, arrival, walk } = await setup();
  await walk();
  await expect(
    user.mutation(questApi.claim, {
      ...arrival,
      requestId: 'invalid-batch',
      questIds: ['first_steps', 'pavilion'],
    }),
  ).rejects.toThrow('Finish');
  expect(await t.run((ctx) => ctx.db.query('petOwners').collect())).toHaveLength(0);
  expect((await user.query(questApi.getState, {})).claimed).toEqual([]);
});
test('batch claims add each item and coin once and preserve reserved coins', async () => {
  const { t, token, user, arrival, walk, adopt, worldId } = await setup();
  await walk();
  await adopt();
  await user.mutation(questApi.visit, {
    worldId,
    reportedPosition: { x: 4, y: 14 },
    kind: 'pavilion_read',
  });
  await t.run(async (ctx) => {
    const owner = (await ctx.db.query('petOwners').first())!;
    await ctx.db.patch(owner._id, { coins: 30, reservedCoins: 20 });
    await recordQuestFact(ctx, token, 'pet_cared', 'test-care-proof');
  });
  const result = await user.mutation(questApi.claim, {
    ...arrival,
    questIds: ['first_steps', 'companion', 'pavilion', 'care'],
    requestId: 'batch',
  });
  expect(result.coins).toBe(40);
  expect(result.items).toHaveLength(2);
  expect(await t.run((ctx) => ctx.db.query('petOwners').first())).toMatchObject({
    coins: 70,
    reservedCoins: 20,
  });
});
test('daytime zero-budget saved plan, four claims, graduation and reopening cannot farm rewards', async () => {
  jest.useFakeTimers().setSystemTime(new Date('2026-09-28T02:00:00Z'));
  const { user, arrival, walk, adopt, worldId, t } = await setup();
  await walk();
  await adopt();
  await user.mutation(questApi.visit, {
    worldId,
    reportedPosition: { x: 4, y: 14 },
    kind: 'pavilion_read',
  });
  const args = {
    worldId,
    reportedPosition: { x: 38, y: 6 },
    instruction: 'Visit the bookshop',
    spendCap: 0,
    publicEncounters: false,
    expectedRevision: 0,
    requestId: 'save',
  };
  const saved = await user.mutation(questApi.savePlan, args);
  expect(await user.mutation(questApi.savePlan, args)).toEqual(saved);
  expect(await user.query(questApi.plan, {})).toMatchObject({
    instruction: 'Visit the bookshop',
    spendCap: 0,
  });
  expect(await t.run((ctx) => ctx.db.query('petTrips').collect())).toHaveLength(0);
  await user.mutation(questApi.claim, {
    ...arrival,
    questIds: ['first_steps', 'companion', 'pavilion', 'preparation'],
    requestId: 'core',
  });
  const at = await user.mutation(questApi.graduate, arrival);
  expect(await user.mutation(questApi.graduate, arrival)).toBe(at);
  const state = await user.query(questApi.getState, {});
  expect(coreComplete(state)).toBe(true);
  expect(state.paused).toBe(true);
  await user.mutation(questApi.preferences, { paused: false });
  expect((await user.query(questApi.getState, {})).graduatedAt).toBe(at);
  expect(
    (
      await user.mutation(questApi.claim, {
        ...arrival,
        questIds: ['preparation'],
        requestId: 'replay',
      })
    ).coins,
  ).toBe(0);
});
test.each([
  { instruction: '' },
  { instruction: 'x'.repeat(301) },
  { spendCap: 7 },
  { reportedPosition: { x: 0, y: 0 } },
])('invalid travel plan does not complete preparation: %j', async (override) => {
  const { user, adopt, worldId } = await setup();
  await adopt();
  await expect(
    user.mutation(questApi.savePlan, {
      worldId,
      reportedPosition: { x: 38, y: 6 },
      instruction: 'Read',
      spendCap: 0,
      publicEncounters: false,
      requestId: 'save',
      expectedRevision: 0,
      ...override,
    }),
  ).rejects.toThrow();
  expect((await user.query(questApi.getState, {})).facts).not.toContain('plan_saved');
});
test('stale tab cannot overwrite a saved travel plan', async () => {
  const { user, adopt, worldId } = await setup();
  await adopt();
  const args = {
    worldId,
    reportedPosition: { x: 38, y: 6 },
    instruction: 'Read',
    spendCap: 0,
    publicEncounters: false,
    requestId: 'save-1',
    expectedRevision: 0,
  };
  await user.mutation(questApi.savePlan, args);
  await expect(
    user.mutation(questApi.savePlan, {
      ...args,
      instruction: 'Different idea',
      requestId: 'save-2',
    }),
  ).rejects.toThrow('another tab');
  expect((await user.query(questApi.plan, {}))?.instruction).toBe('Read');
});
test('anonymous and supplied account identities cannot access rewards', async () => {
  const { t, user, token } = await setup();
  await expect(t.query(questApi.getState, {})).rejects.toThrow();
  await t.run((ctx) => recordQuestFact(ctx, `${token}-other`, 'pet_named', 'other-pet'));
  expect(
    (await user.query(questApi.getState, { tokenIdentifier: `${token}-other` })).facts,
  ).toEqual([]);
});
test.each([
  { x: 0, y: 0 },
  { x: -1, y: 23 },
  { x: Infinity, y: 23 },
  { x: 41, y: 23 },
])('invalid or distant position cannot claim: %j', async (reportedPosition) => {
  const { user, walk, arrival } = await setup();
  await walk();
  await expect(
    user.mutation(questApi.claim, {
      ...arrival,
      reportedPosition,
      questIds: ['first_steps'],
      requestId: 'invalid-position',
    }),
  ).rejects.toThrow();
});
test('shared worlds reject a client position when the actual player is absent', async () => {
  const { user, walk, arrival } = await setup();
  await walk();
  process.env.TTOWN_PERSONAL_CAMPUS = 'false';
  await expect(
    user.mutation(questApi.claim, { ...arrival, questIds: ['first_steps'], requestId: 'spoof' }),
  ).rejects.toThrow('position');
});
test('a closed or wrong-campus world cannot complete a visit', async () => {
  const { t, user, arrival } = await setup();
  await t.run(async (ctx) => {
    const status = (await ctx.db.query('worldStatus').first())!;
    await ctx.db.patch(status._id, { universityId: 'pku_town' });
  });
  await expect(user.mutation(questApi.visit, { ...arrival, kind: 'goldie' })).rejects.toThrow(
    'THU',
  );
});
test('pavilion requires a named companion and actual proximity', async () => {
  const { user, adopt, worldId, arrival } = await setup();
  await expect(
    user.mutation(questApi.visit, {
      worldId,
      reportedPosition: { x: 4, y: 14 },
      kind: 'pavilion_read',
    }),
  ).rejects.toThrow('companion');
  await adopt();
  await expect(
    user.mutation(questApi.visit, { ...arrival, kind: 'pavilion_read' }),
  ).rejects.toThrow('pavilion');
});
test('care advances only after real item use and failed use leaves progress untouched', async () => {
  const { user, adopt } = await setup();
  await adopt();
  await expect(
    user.mutation(api.petAdventure.useSupplyAtHome, {
      requestId: 'no-effect',
      itemId: 'wdk-rice-ball',
    }),
  ).rejects.toThrow('no effect');
  expect((await user.query(questApi.getState, {})).facts).not.toContain('pet_cared');
  await user.mutation(api.petAdventure.useSupplyAtHome, {
    requestId: 'cake',
    itemId: 'wdk-small-cake',
  });
  expect((await user.query(questApi.getState, {})).facts).toContain('pet_cared');
});
test('graduation cannot be confirmed before all four rewards are claimed', async () => {
  const { user, arrival, adopt, walk } = await setup();
  await walk();
  await adopt();
  await expect(user.mutation(questApi.graduate, arrival)).rejects.toThrow('four');
});
test('account deletion removes quest records, plans and receipts', async () => {
  const { t, token, user, arrival, walk, adopt, worldId } = await setup();
  await walk();
  await adopt();
  await user.mutation(questApi.savePlan, {
    worldId,
    reportedPosition: { x: 38, y: 6 },
    instruction: 'Private plan',
    spendCap: 0,
    publicEncounters: false,
    requestId: 'plan',
    expectedRevision: 0,
  });
  expect(await t.run((ctx) => ctx.db.query('goldieTravelPlans').collect())).toHaveLength(1);
  await user.mutation(questApi.claim, {
    ...arrival,
    questIds: ['first_steps'],
    requestId: 'claim',
  });
  for (let i = 0; i < 15; i++)
    if (!(await t.run((ctx) => deletePetAdventureBatch(ctx, token)))) break;
  for (const table of ['goldieQuestProgress', 'goldieQuestReceipts', 'goldieTravelPlans'] as const)
    expect(await t.run((ctx) => ctx.db.query(table).collect())).toHaveLength(0);
});

test('resident greeting counts the persisted student message before any AI response', async () => {
  const { t, user, token, worldId } = await setup();
  const role = 'resident:jiahao';
  const sessionId = await t.run(async (ctx) => {
    await ctx.db.patch(worldId, {
      agents: [{ id: 'a:1', playerId: 'p:1' }],
      players: [
        { id: 'p:1', position: { x: 23, y: 23 }, facing: { dx: 0, dy: 1 }, speed: 0, lastInput: 0 },
      ],
    });
    await ctx.db.insert('playerDescriptions', {
      worldId,
      playerId: 'p:1',
      name: 'Resident',
      character: 'f1',
      description: 'Campus resident',
      governanceRole: role,
      universityId: 'thu_town',
    });
    return ctx.db.insert('campusNpcChatSessions', {
      worldId,
      universityId: 'thu_town',
      studentToken: token,
      npcRole: role,
      targetPlayerId: 'p:1',
      status: 'active',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
  });
  const args = {
    sessionId,
    studentToken: token,
    universityId: 'thu_town',
    requestId: 'hello',
    text: 'Hello!',
  };
  const turn = await t.mutation(internal.campusNpcChats.prepareStudentTurn, args);
  expect(turn.status).toBe('pending');
  expect(turn.generation).toBe(1);
  expect((await user.query(questApi.getState, {})).facts).toContain('resident_greeted');
  await t.mutation(internal.campusNpcChats.prepareStudentTurn, args);
  const messages = await t.run((ctx) => ctx.db.query('campusNpcChatMessages').collect());
  expect(messages).toHaveLength(1);
  expect(messages[0].author).toBe('student');
  await t.run((ctx) => ctx.db.patch(turn.turnId, { updatedAt: 0 }));
  const retry = await t.mutation(internal.campusNpcChats.prepareStudentTurn, args);
  expect(retry).toMatchObject({ turnId: turn.turnId, generation: 2, shouldGenerate: true });
  const worker = { turnId: turn.turnId, studentToken: token, universityId: 'thu_town' };
  const quotasBefore = await t.run((ctx) => ctx.db.query('campusUserDailyQuotas').collect());
  await t.mutation(internal.campusNpcChats.authorizeStudentTurnAttempt, {
    ...worker,
    generation: 2,
    consumeAdditionalQuota: false,
  });
  expect(await t.run((ctx) => ctx.db.query('campusUserDailyQuotas').collect())).toEqual(
    quotasBefore,
  );
  await t.mutation(internal.campusNpcChats.authorizeStudentTurnAttempt, {
    ...worker,
    generation: 2,
    consumeAdditionalQuota: true,
  });
  const quotasAfter = await t.run((ctx) => ctx.db.query('campusUserDailyQuotas').collect());
  expect(quotasAfter[0].chatMessageAttempts).toBe(quotasBefore[0].chatMessageAttempts + 1);

  await expect(
    t.mutation(internal.campusNpcChats.authorizeStudentTurnAttempt, {
      ...worker,
      generation: 1,
      consumeAdditionalQuota: false,
    }),
  ).rejects.toThrow('superseded');
  await t.mutation(internal.campusNpcChats.completeStudentTurn, {
    ...worker,
    generation: 1,
    text: 'Late A',
    endConversation: false,
  });
  await t.mutation(internal.campusNpcChats.failStudentTurn, {
    ...worker,
    generation: 1,
    errorCode: 'ai_failed',
  });
  expect(await t.run((ctx) => ctx.db.get(turn.turnId))).toMatchObject({
    status: 'pending',
    generation: 2,
  });
  expect(await t.run((ctx) => ctx.db.query('campusNpcChatMessages').collect())).toHaveLength(1);
});
test('real trip departure and actual settled report advance the optional travel quests', async () => {
  jest.useFakeTimers().setSystemTime(new Date('2026-09-28T12:00:00Z'));
  const { t, user, worldId, adopt } = await setup();
  await adopt();
  const trip = await user.mutation(api.petAdventure.startTrip, {
    worldId,
    reportedPosition: { x: 38, y: 6 },
    instruction: 'Explore',
    spendCap: 0,
    packedSupplyItemIds: [],
    requestId: 'real-trip',
  });
  expect((await user.query(questApi.getState, {})).facts).toEqual(
    expect.arrayContaining(['plan_saved', 'trip_started']),
  );
  await user.mutation(questApi.visit, {
    worldId,
    reportedPosition: { x: 4, y: 14 },
    kind: 'pavilion_read',
  });
  expect((await user.query(questApi.getState, {})).facts).toContain('pavilion_read');
  await expect(
    user.mutation(api.petAdventure.markReportRead, { tripId: trip._id, requestId: 'too-early' }),
  ).rejects.toThrow('Report');
  jest.setSystemTime(trip.dueAt + 1);
  await t.mutation(internal.petAdventure.finalizeTrip, { tripId: trip._id });
  await user.mutation(api.petAdventure.markReportRead, {
    tripId: trip._id,
    requestId: 'read-report',
  });
  expect((await user.query(questApi.getState, {})).facts).toContain('report_read');
});

test('publication status counts only after a real page response; loading and unavailable feature do not', () => {
  for (const status of ['ready', 'empty', 'generating', 'failed'])
    expect(townDailyVisitLoaded({ enabled: true, status })).toBe(true);
  expect(townDailyVisitLoaded(undefined)).toBe(false);
  expect(townDailyVisitLoaded({ enabled: true, status: 'loading' })).toBe(false);
  expect(townDailyVisitLoaded({ enabled: false, status: 'empty' })).toBe(false);
});
test('an account being deleted cannot recreate progress, wallets or plans', async () => {
  const { t, token, user, walk, arrival } = await setup();
  await walk();
  await t.run((ctx) =>
    ctx.db.insert('campusAccountDeletionJobs', {
      clerkUserId: 'student',
      tokenIdentifier: token,
      email: 'student@mails.tsinghua.edu.cn',
      nicknameSnapshot: 'Quest tester',
      status: 'processing',
      phase: 'worlds',
      playerIds: [],
      playerRefs: [],
      retryCount: 0,
      requestedAt: Date.now(),
      updatedAt: Date.now(),
    }),
  );
  await expect(
    user.mutation(questApi.claim, {
      ...arrival,
      questIds: ['first_steps'],
      requestId: 'delete-race',
    }),
  ).rejects.toThrow('revoked');
  await expect(
    t.run((ctx) => recordQuestFact(ctx, token, 'pet_named', 'late-operation')),
  ).rejects.toThrow('deletion');
  expect(await t.run((ctx) => ctx.db.query('petOwners').collect())).toHaveLength(0);
});
test('all ten lifetime quest rewards total exactly 100 coins, even across overlapping claims', async () => {
  const { t, token, user, arrival } = await setup();
  await t.run(async (ctx) => {
    for (const fact of new Set(GOLDIE_QUESTS.flatMap((q) => q.checks.map((c) => c.fact))))
      await recordQuestFact(ctx, token, fact, 'verified-business-fixture');
  });
  await Promise.all([
    user.mutation(questApi.claim, {
      ...arrival,
      questIds: GOLDIE_QUESTS.map((q) => q.id),
      requestId: 'all-a',
    }),
    user.mutation(questApi.claim, {
      ...arrival,
      questIds: GOLDIE_QUESTS.slice(0, 6).map((q) => q.id),
      requestId: 'overlap-b',
    }),
  ]);
  expect((await t.run((ctx) => ctx.db.query('petOwners').first()))?.coins).toBe(100);
  expect(await t.run((ctx) => ctx.db.query('petCoinLedger').collect())).toHaveLength(10);
  expect((await user.query(questApi.getState, {})).claimed).toHaveLength(10);
});

test('new accounts follow companion then Goldie and advance without claiming rewards', async () => {
  const { user, adopt, walk, worldId } = await setup();
  expect((await user.query(questApi.getState, {})).tracked).toBe('companion');
  await adopt();
  let state = await user.query(questApi.getState, {});
  expect(state.tracked).toBe('first_steps');
  expect(state.companion?.name).toBe('Mochi');
  expect(state.companionWelcomeSeenAt).toBeUndefined();
  await walk();
  state = await user.query(questApi.getState, {});
  expect(state.tracked).toBe('pavilion');
  expect(state.claimed).toEqual([]);
  await user.mutation(questApi.visit, {
    worldId,
    reportedPosition: { x: 4, y: 14 },
    kind: 'pavilion_read',
  });
  expect((await user.query(questApi.getState, {})).tracked).toBe('preparation');
});
test('introduction acknowledgments require real prerequisites and never create reward facts', async () => {
  const { t, user, adopt, arrival } = await setup();
  await expect(user.mutation(questApi.acknowledge, { kind: 'companion' })).rejects.toThrow('Name');
  await expect(user.mutation(questApi.acknowledge, { kind: 'goldie' })).rejects.toThrow('closer');
  await expect(
    user.mutation(questApi.acknowledge, {
      ...arrival,
      reportedPosition: { x: 0, y: 0 },
      kind: 'goldie',
    }),
  ).rejects.toThrow('closer');
  await adopt();
  const before = await user.query(questApi.getState, {});
  const a = await user.mutation(questApi.acknowledge, { kind: 'companion' });
  const b = await user.mutation(questApi.acknowledge, { kind: 'companion' });
  expect(a.companionWelcomeSeenAt).toBe(b.companionWelcomeSeenAt);
  expect(a.companionWelcomeSeenAt).toBeGreaterThan(0);
  const g = await user.mutation(questApi.acknowledge, { ...arrival, kind: 'goldie' });
  expect(g.goldieWelcomeSeenAt).toBeGreaterThan(0);
  expect(g.facts).toEqual(before.facts);
  expect(g.claimed).toEqual(before.claimed);
  expect(g.coins).toBe(before.coins);
  expect(await t.run((ctx) => ctx.db.query('goldieQuestReceipts').collect())).toHaveLength(0);
});
test('an unopened egg never exposes a companion in the quest response', async () => {
  const { user } = await setup();
  expect((await user.query(questApi.getState, {})).companion).toBeUndefined();
  await user.mutation(api.petAdventure.openEgg, { requestId: 'reveal' });
  expect((await user.query(questApi.getState, {})).companion).toBeUndefined();
});
test('legacy progress acknowledges prior introductions without resetting money, receipts or graduation', async () => {
  const { t, user, arrival, walk, adopt } = await setup();
  await walk();
  await adopt();
  await user.mutation(questApi.claim, {
    ...arrival,
    questIds: ['first_steps'],
    requestId: 'legacy-claim',
  });
  await t.run(async (ctx) => {
    const row = (await ctx.db.query('goldieQuestProgress').first())!;
    await ctx.db.patch(row._id, {
      version: 1,
      tracked: 'companion',
      updatedAt: 123,
      graduatedAt: 456,
    });
  });
  const before = await user.query(questApi.getState, {});
  expect(before).toMatchObject({
    version: 2,
    companionWelcomeSeenAt: 123,
    goldieWelcomeSeenAt: 123,
    graduatedAt: 456,
    coins: 10,
    tracked: 'pavilion',
  });
  await user.mutation(questApi.preferences, { paused: true });
  const after = await user.query(questApi.getState, {});
  expect(after.claimed).toEqual(['first_steps']);
  expect(after.graduatedAt).toBe(456);
  expect((await t.run((ctx) => ctx.db.query('goldieQuestProgress').first()))?.version).toBe(2);
  expect(await t.run((ctx) => ctx.db.query('goldieQuestReceipts').collect())).toHaveLength(1);
});
test('a legacy account that never met Goldie still receives his first greeting', async () => {
  const { t, user, adopt } = await setup();
  await adopt();
  await t.run(async (ctx) => {
    const row = (await ctx.db.query('goldieQuestProgress').first())!;
    await ctx.db.patch(row._id, { version: 1, updatedAt: 123 });
  });
  expect(await user.query(questApi.getState, {})).toMatchObject({
    companionWelcomeSeenAt: 123,
    tracked: 'first_steps',
  });
  expect((await user.query(questApi.getState, {})).goldieWelcomeSeenAt).toBeUndefined();
});
test('optional tracking survives core completion and reward collection', async () => {
  const { user, adopt, walk, arrival } = await setup();
  await user.mutation(questApi.preferences, { tracked: 'forum' });
  await adopt();
  await walk();
  await user.mutation(questApi.claim, {
    ...arrival,
    questIds: ['companion', 'first_steps'],
    requestId: 'both',
  });
  expect((await user.query(questApi.getState, {})).tracked).toBe('forum');
});
test('introduction acknowledgment uses shared-world positions and blocks account deletion', async () => {
  const { t, token, user, walk, arrival } = await setup();
  await walk();
  process.env.TTOWN_PERSONAL_CAMPUS = 'false';
  await expect(user.mutation(questApi.acknowledge, { ...arrival, kind: 'goldie' })).rejects.toThrow(
    'position',
  );
  process.env.TTOWN_PERSONAL_CAMPUS = 'true';
  await t.run((ctx) =>
    ctx.db.insert('campusAccountDeletionJobs', {
      clerkUserId: 'student',
      tokenIdentifier: token,
      email: 'student@mails.tsinghua.edu.cn',
      nicknameSnapshot: 'Tester',
      status: 'processing',
      phase: 'coreIdentity',
      playerIds: [],
      retryCount: 0,
      requestedAt: Date.now(),
      updatedAt: Date.now(),
    }),
  );
  await expect(user.mutation(questApi.acknowledge, { ...arrival, kind: 'goldie' })).rejects.toThrow(
    'revoked',
  );
});

test('a legacy account naming its first pet after the update still receives the new welcome', async () => {
  const { t, user, adopt } = await setup();
  await user.mutation(questApi.preferences, { tracked: 'first_steps' });
  await t.run(async (ctx) => {
    const row = (await ctx.db.query('goldieQuestProgress').first())!;
    await ctx.db.patch(row._id, { version: 1 });
  });
  await adopt();
  const state = await user.query(questApi.getState, {});
  expect(state.version).toBe(2);
  expect(state.facts).toContain('pet_named');
  expect(state.companionWelcomeSeenAt).toBeUndefined();
});

test('approved non-THU students use the same THU quests and shared-town wallet', async () => {
  const { t, user, walk, adopt, arrival } = await setup('student@stu.pku.edu.cn', 'pku_town');
  await adopt();
  await walk();
  expect((await user.query(questApi.getState, {})).facts).toContain('pet_named');
  const receipt = await user.mutation(questApi.claim, {
    ...arrival,
    questIds: ['first_steps', 'companion'],
    requestId: 'multi-school-claim',
  });
  expect(receipt.coins).toBe(20);
  expect(await t.run((ctx) => ctx.db.query('petOwners').first())).toMatchObject({
    townId: 'ttown',
    universityId: 'thu_town',
    coins: 20,
  });
});

test('verified but unadmitted accounts cannot create quest progress or wallets', async () => {
  const { t, user } = await setup();
  await t.run(async (ctx) => {
    for (const row of await ctx.db.query('accountAdmissions').collect())
      await ctx.db.delete(row._id);
  });
  await expect(user.mutation(questApi.preferences, { paused: false })).rejects.toThrow(
    'Complete beta access',
  );
  expect(await t.run((ctx) => ctx.db.query('goldieQuestProgress').collect())).toHaveLength(0);
  expect(await t.run((ctx) => ctx.db.query('petOwners').collect())).toHaveLength(0);
});
