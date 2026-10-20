import { convexTest } from 'convex-test';
import { jest } from '@jest/globals';
import schema from './schema';
import { api, internal } from './_generated/api';
import type { FunctionReturnType } from 'convex/server';

const modules = {
  './_generated/server.js': () => import('./_generated/server.js'),
  './campusDiscovery.ts': () => import('./campusDiscovery'),
  './campusSocial.ts': () => import('./campusSocial'),
};
const environment = {
  TTOWN_ENV: 'preview',
  TTOWN_ADMIN_EMAILS: 'test-admin@mails.tsinghua.edu.cn',
  CLERK_JWT_ISSUER_DOMAIN: 'https://social-test.invalid',
  CLERK_WEBHOOK_SIGNING_SECRET: 'test-only-webhook',
  TTOWN_BETA_APPLICATION_ORIGINS: 'https://moderation-test.invalid',
  TTOWN_BETA_RATE_LIMIT_SALT: 'test-only-salt-not-a-secret-123456789',
  LLM_API_URL: 'https://provider.invalid',
  LLM_API_KEY: 'test-only-provider',
  LLM_MODEL: 'test',
  LLM_FAST_MODEL: 'test',
  LLM_COMPLEX_MODEL: 'test',
  LLM_EMBEDDING_MODEL: 'test',
  TTOWN_EMAIL_MODE: 'shadow',
  TTOWN_EMAIL_DAILY_LIMIT: '200',
  TTOWN_EMAIL_RECIPIENT_DAILY_LIMIT: '5',
  TTOWN_ALLOW_SIMULATED_IDENTITY: 'false',
  TTOWN_ALLOW_ANONYMOUS_IDENTITY: 'false',
  TTOWN_DISCOVERY_DAILY_SKIP_LIMIT: '10',
  TTOWN_DISCOVERY_DAILY_INTEREST_LIMIT: '3',
};
const environmentKeys = [
  ...Object.keys(environment),
  'TTOWN_SIMULATED_USER_TOKEN_IDENTIFIER',
  'TTOWN_SIMULATED_ADMIN_TOKEN_IDENTIFIER',
];
const previous = Object.fromEntries(environmentKeys.map((key) => [key, process.env[key]]));
beforeEach(() => {
  Object.assign(process.env, environment);
  delete process.env.TTOWN_SIMULATED_USER_TOKEN_IDENTIFIER;
  delete process.env.TTOWN_SIMULATED_ADMIN_TOKEN_IDENTIFIER;
});
afterAll(() => {
  for (const [key, value] of Object.entries(previous)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

const makeTest = () => convexTest(schema, modules);
async function student(t: ReturnType<typeof makeTest>, id: string) {
  const actor = {
    subject: id,
    tokenIdentifier: `https://social-test.invalid|${id}`,
    email: `${id}@mails.tsinghua.edu.cn`,
    emailVerified: true,
  };
  await t.run(async (ctx) => {
    const now = Date.now();
    await ctx.db.insert('studentProfiles', {
      tokenIdentifier: actor.tokenIdentifier,
      universityId: 'thu_town',
      townId: 'ttown',
      homeUniversityId: 'thu_town',
      verifiedEmail: actor.email,
      verifiedEmailDomain: 'mails.tsinghua.edu.cn',
      campusId: 'thu_town',
      stage: 'undergraduate',
      nickname: id,
      avatar: 'yellow-hoodie',
      entryYear: 2026,
      studentStage: 'undergraduate',
      schoolOrDepartment: 'test',
      residentialCollege: 'test',
      disciplineFaction: 'test',
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.insert('campusBetaInvites', {
      email: actor.email,
      universityId: 'thu_town',
      status: 'used',
      tokenIdentifier: actor.tokenIdentifier,
      invitedBy: 'test-admin',
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.insert('accountAdmissions', {
      tokenIdentifier: actor.tokenIdentifier, townId: 'ttown', verifiedEmail: actor.email,
      verifiedEmailDomain: 'mails.tsinghua.edu.cn', homeUniversityId: 'thu_town',
      approvedDomainRevision: 1, admittedAt: now, status: 'active', source: 'registration', updatedAt: now,
    });
  });
  return t.withIdentity(actor);
}

const card = (introduction = '一起散步、聊天。', interestsText = '') => ({
  introduction,
  interestsText,
});
const firstPage = { paginationOpts: { cursor: null, numItems: 40 }, universityIds: [] };
test('conditional card refresh preserves concurrent edits and paused cards', async () => {
  const t = makeTest();
  const a = await student(t, 'refresh');
  const initial = await a.mutation(api.campusDiscovery.saveCard, card('original'));
  const updated = await a.mutation(api.campusDiscovery.saveCard, {
    ...card('invitation'), expectedUpdatedAt: initial.updatedAt,
  });
  expect(updated.signalId).toBe(initial.signalId);
  await t.run(ctx => ctx.db.patch(initial.signalId, { body: 'manual edit', tags: ['上课'], updatedAt: initial.updatedAt + 10 }));
  await expect(a.mutation(api.campusDiscovery.saveCard, {
    ...card('overwrite'), expectedUpdatedAt: initial.updatedAt,
  })).rejects.toThrow('CARD_CHANGED');
  expect((await a.query(api.campusDiscovery.getMyCard, {}))?.introduction).toBe('manual edit');
  expect((await a.query(api.campusDiscovery.getMyCard, {}))?.interests).toEqual(['上课']);
  await a.mutation(api.campusDiscovery.setCardPaused, { paused: true });
  const paused = (await a.query(api.campusDiscovery.getMyCard, {}))!;
  await expect(a.mutation(api.campusDiscovery.saveCard, {
    ...card('revive'), expectedUpdatedAt: paused.updatedAt,
  })).rejects.toThrow('CARD_CHANGED');
  expect((await a.query(api.campusDiscovery.getMyCard, {}))?.status).toBe('paused');
});
async function pair() {
  const t = makeTest();
  const a = await student(t, 'alice');
  const b = await student(t, 'bob');
  const ac = await a.mutation(api.campusDiscovery.saveCard, card('Alice card', 'Coffee, 散步'));
  const bc = await b.mutation(api.campusDiscovery.saveCard, card('Bob card', 'coffee，摄影'));
  return { t, a, b, ac, bc };
}
test('custom-only interests are optional, deduplicated, and the card never auto-expires', async () => {
  const { t, a, b, ac } = await pair();
  const saved = await a.mutation(
    api.campusDiscovery.saveCard,
    card('Edited', ' Coffee，coffee, 摄影,电影,散步,读书 '),
  );
  expect(saved.signalId).toBe(ac.signalId);
  expect(saved.interests).toEqual(['Coffee', '摄影', '电影', '散步', '读书']);
  await t.run((ctx) =>
    ctx.db.patch(ac.signalId, { publishedAt: Date.now() - 30 * 86400000, expiresAt: 0 }),
  );
  expect((await b.query(api.campusDiscovery.discover, firstPage)).page).toHaveLength(1);
  await a.mutation(api.campusDiscovery.setCardPaused, { paused: true });
  expect((await b.query(api.campusDiscovery.discover, firstPage)).page).toHaveLength(0);
  await a.mutation(api.campusDiscovery.setCardPaused, { paused: false });
  expect((await a.mutation(api.campusDiscovery.saveCard, card())).interests).toEqual([]);
});
test('requires a published visible card, validates school scope, and restricts hidden cards', async () => {
  const { t, a, bc, ac } = await pair();
  const c = await student(t, 'carol');
  await expect(
    c.mutation(api.campusDiscovery.sendInterest, { signalId: bc.signalId, requestId: 'c' }),
  ).rejects.toThrow('CARD_REQUIRED');
  expect((await a.query(api.campusDiscovery.discover, { ...firstPage, universityIds: ['pku_town'] })).page).toEqual([]);
  await expect(a.query(api.campusDiscovery.discover, { ...firstPage, universityIds: ['unknown-school'] })).rejects.toThrow('UNIVERSITY_CLOSED');
  await t.run((ctx) => ctx.db.patch(ac.signalId, { visibility: 'hidden' }));
  await expect(a.mutation(api.campusDiscovery.saveCard, card())).rejects.toThrow('CARD_HIDDEN');
  await expect(a.mutation(api.campusDiscovery.setCardPaused, { paused: false })).rejects.toThrow(
    'CARD_HIDDEN',
  );
});
test('skip persists, latest undo restores, and skip expires after 24 hours', async () => {
  const { t, a, bc } = await pair();
  await a.mutation(api.campusDiscovery.skipCard, { signalId: bc.signalId });
  expect((await a.query(api.campusDiscovery.discover, firstPage)).page).toHaveLength(0);
  expect((await a.mutation(api.campusDiscovery.undoSkip, {}))?.signalId).toBe(bc.signalId);
  expect((await a.query(api.campusDiscovery.discover, firstPage)).page).toHaveLength(1);
  await a.mutation(api.campusDiscovery.skipCard, { signalId: bc.signalId });
  await t.run(async (ctx) => {
    const s = await ctx.db.query('campusSocialSkips').first();
    await ctx.db.patch(s!._id, { expiresAt: Date.now() - 1 });
  });
  expect((await a.query(api.campusDiscovery.discover, firstPage)).page).toHaveLength(1);
});
test('left-swipe limit is enforced per account; retry and undo cannot refund or double-charge it', async () => {
  const {t,a,b,bc}=await pair();
  await t.run(async ctx=>{
    const row=await ctx.db.query('campusSocialDailyLimits').withIndex('byTokenIdentifier',q=>q.eq('tokenIdentifier','https://social-test.invalid|alice')).unique();
    await ctx.db.patch(row!._id,{discoverySkipAttempts:9});
  });
  await Promise.all([a.mutation(api.campusDiscovery.skipCard,{signalId:bc.signalId}),a.mutation(api.campusDiscovery.skipCard,{signalId:bc.signalId})]);
  expect((await a.query(api.campusDiscovery.dailyAllowance,{})).skips).toEqual({used:10,limit:10,remaining:0});
  expect((await b.query(api.campusDiscovery.dailyAllowance,{})).skips.remaining).toBe(10);
  await a.mutation(api.campusDiscovery.undoSkip,{});
  await expect(a.mutation(api.campusDiscovery.skipCard,{signalId:bc.signalId})).rejects.toThrow('DAILY_SKIP_LIMIT');
  expect((await a.query(api.campusDiscovery.discover,firstPage)).page).toHaveLength(1);
  expect((await a.query(api.campusDiscovery.dailyAllowance,{})).interests.remaining).toBe(3);
});
test('new-interest limit preserves retries and incoming acceptance, and failed actions spend nothing', async()=>{
  const {t,a,b,ac,bc}=await pair();
  await t.run(async ctx=>{
    const row=await ctx.db.query('campusSocialDailyLimits').withIndex('byTokenIdentifier',q=>q.eq('tokenIdentifier','https://social-test.invalid|alice')).unique();
    await ctx.db.patch(row!._id,{responseAttempts:2});
  });
  await expect(a.mutation(api.campusDiscovery.sendInterest,{signalId:ac.signalId,requestId:'invalid'})).rejects.toThrow('CARD_UNAVAILABLE');
  expect((await a.query(api.campusDiscovery.dailyAllowance,{})).interests.remaining).toBe(1);
  const request={signalId:bc.signalId,requestId:'last-interest'};
  const sent=await a.mutation(api.campusDiscovery.sendInterest,request);
  expect(await a.mutation(api.campusDiscovery.sendInterest,request)).toEqual(sent);
  const c=await student(t,'carol');const cc=await c.mutation(api.campusDiscovery.saveCard,card());
  await expect(a.mutation(api.campusDiscovery.sendInterest,{signalId:cc.signalId,requestId:'over-limit'})).rejects.toThrow('DAILY_INTEREST_LIMIT');
  const incoming=await c.mutation(api.campusDiscovery.sendInterest,{signalId:ac.signalId,requestId:'incoming'});
  await a.mutation(api.campusDiscovery.resolveRequest,{threadId:incoming.threadId,action:'accept'});
  await a.mutation(api.campusDiscovery.sendMessage,{threadId:incoming.threadId,requestId:'chat-still-works',body:'你好'});
  expect((await a.query(api.campusDiscovery.dailyAllowance,{})).interests).toEqual({used:3,limit:3,remaining:0});
  expect((await a.query(api.campusDiscovery.dailyAllowance,{})).skips.remaining).toBe(10);
  expect((await b.query(api.campusDiscovery.dailyAllowance,{})).interests.remaining).toBe(3);
});
test('allowances reset at Beijing midnight and use configurable limits on legacy rows',async()=>{
  jest.useFakeTimers().setSystemTime(new Date('2026-09-29T15:59:59Z'));
  try {
    const {t,a,bc}=await pair();
    process.env.TTOWN_DISCOVERY_DAILY_SKIP_LIMIT='1';process.env.TTOWN_DISCOVERY_DAILY_INTEREST_LIMIT='2';
    await a.mutation(api.campusDiscovery.skipCard,{signalId:bc.signalId});
    expect(await a.query(api.campusDiscovery.dailyAllowance,{})).toMatchObject({dateKey:'2026-09-29',resetsAt:Date.parse('2026-09-29T16:00:00Z'),skips:{used:1,remaining:0},interests:{limit:2}});
    jest.setSystemTime(new Date('2026-09-29T16:00:00Z'));
    expect(await a.query(api.campusDiscovery.dailyAllowance,{})).toMatchObject({dateKey:'2026-09-30',skips:{used:0,remaining:1},interests:{used:0,remaining:2}});
    await a.mutation(api.campusDiscovery.undoSkip,{});
    await a.mutation(api.campusDiscovery.skipCard,{signalId:bc.signalId});
    expect(await t.run(ctx=>ctx.db.query('campusSocialDailyLimits').withIndex('byTokenIdentifier',q=>q.eq('tokenIdentifier','https://social-test.invalid|alice')).collect())).toHaveLength(2);
  } finally {jest.useRealTimers();}
});
test('interest sends no empty message, retries deduplicate, and reciprocal interest accepts the same thread', async () => {
  const { t, a, b, ac, bc } = await pair();
  const request = { signalId: bc.signalId, requestId: 'stable-send' };
  const sent = await a.mutation(api.campusDiscovery.sendInterest, request);
  expect(await a.mutation(api.campusDiscovery.sendInterest, request)).toEqual(sent);
  expect(await t.run((ctx) => ctx.db.query('campusSocialMessages').collect())).toHaveLength(0);
  expect(
    await b.mutation(api.campusDiscovery.sendInterest, {
      signalId: ac.signalId,
      requestId: 'reverse',
    }),
  ).toEqual({ threadId: sent.threadId, status: 'active' });
  expect(await t.run((ctx) => ctx.db.query('campusSocialThreads').collect())).toHaveLength(1);
  expect(await a.query(api.campusDiscovery.contacts, {})).toHaveLength(1);
});
test('greeting is optional and at most once; acceptance while composing preserves text for chat', async () => {
  const { t, a, b, bc } = await pair();
  const { threadId } = await a.mutation(api.campusDiscovery.sendInterest, {
    signalId: bc.signalId,
    requestId: 'greet',
  });
  await a.mutation(api.campusDiscovery.addGreeting, { threadId, body: '你好' });
  await a.mutation(api.campusDiscovery.addGreeting, { threadId, body: '重复' });
  expect(await t.run((ctx) => ctx.db.query('campusSocialMessages').collect())).toHaveLength(1);
  expect((await b.query(api.campusDiscovery.responses, {}))[0].greeting).toBe('你好');
  await b.mutation(api.campusDiscovery.resolveRequest, { threadId, action: 'accept' });
  expect(await a.mutation(api.campusDiscovery.addGreeting, { threadId, body: '草稿' })).toEqual({
    status: 'active',
  });
  expect(await t.run((ctx) => ctx.db.query('campusSocialMessages').collect())).toHaveLength(1);
});
test('request resolution is authorized, idempotent, and cooldown prevents immediate resends', async () => {
  const { a, b, bc } = await pair();
  const { threadId } = await a.mutation(api.campusDiscovery.sendInterest, {
    signalId: bc.signalId,
    requestId: 'decline',
  });
  await expect(
    a.mutation(api.campusDiscovery.resolveRequest, { threadId, action: 'accept' }),
  ).rejects.toThrow('REQUEST_FORBIDDEN');
  await b.mutation(api.campusDiscovery.resolveRequest, { threadId, action: 'decline' });
  expect(
    (await b.mutation(api.campusDiscovery.resolveRequest, { threadId, action: 'accept' })).status,
  ).toBe('declined');
  await expect(
    a.mutation(api.campusDiscovery.sendInterest, { signalId: bc.signalId, requestId: 'new' }),
  ).rejects.toThrow('REQUEST_COOLDOWN');
});
test('request badges and message unread markers are independent; first chat is not a greeting', async () => {
  const { t, a, b, bc } = await pair();
  const { threadId } = await a.mutation(api.campusDiscovery.sendInterest, {
    signalId: bc.signalId,
    requestId: 'read',
  });
  expect((await b.query(api.campusDiscovery.stationState, {})).responseActivityCount).toBe(1);
  await b.mutation(api.campusDiscovery.resolveRequest, { threadId, action: 'accept' });
  await a.mutation(api.campusDiscovery.sendMessage, {
    threadId,
    body: 'First chat',
    requestId: 'msg',
  });
  await t.run((ctx) => ctx.db.patch(threadId, { ownerLastReadAt: 0 }));
  await b.mutation(api.campusDiscovery.markResponsesSeen, { incoming: true, through: Date.now() });
  expect(await b.query(api.campusDiscovery.stationState, {})).toMatchObject({
    responseActivityCount: 0,
    unreadMessageCount: 1,
  });
  expect((await b.query(api.campusDiscovery.responses, {}))[0].greeting).toBeNull();
  await b.mutation(api.campusDiscovery.markRead, { threadId, through: Date.now() });
  expect((await b.query(api.campusDiscovery.stationState, {})).unreadMessageCount).toBe(0);
});
test('chat survives card deletion and paginates past 100 messages with idempotent sends', async () => {
  const { t, a, b, bc } = await pair();
  const { threadId } = await a.mutation(api.campusDiscovery.sendInterest, {
    signalId: bc.signalId,
    requestId: 'long',
  });
  await b.mutation(api.campusDiscovery.resolveRequest, { threadId, action: 'accept' });
  await t.run(async (ctx) => {
    for (let i = 0; i < 121; i++)
      await ctx.db.insert('campusSocialMessages', {
        allianceId: 'thu_pku_alliance',
        threadId,
        senderTokenIdentifier: 'https://social-test.invalid|alice',
        body: 'history ' + i,
        visibility: 'visible',
        createdAt: Date.now() - 10000 + i,
      });
  });
  await a.mutation(api.campusDiscovery.deleteCard, {});
  const payload = { threadId, body: 'Still connected', requestId: 'last' };
  const last = await a.mutation(api.campusDiscovery.sendMessage, payload);
  expect(await a.mutation(api.campusDiscovery.sendMessage, payload)).toEqual(last);
  let cursor: string | null = null,
    count = 0,
    done = false;
  while (!done) {
    const p: FunctionReturnType<typeof api.campusDiscovery.messages> = await b.query(
      api.campusDiscovery.messages,
      { threadId, paginationOpts: { cursor, numItems: 30 } },
    );
    count += p.page.length;
    cursor = p.continueCursor;
    done = p.isDone;
  }
  expect(count).toBe(122);
  expect((await b.query(api.campusDiscovery.responses, {}))[0].introduction).toBe('');
});
test('snapshots survive edits but hidden content and blocks cannot leak through responses or Contacts', async () => {
  const { t, a, b, ac, bc } = await pair();
  const { threadId } = await a.mutation(api.campusDiscovery.sendInterest, {
    signalId: bc.signalId,
    requestId: 'snapshot',
  });
  await a.mutation(api.campusDiscovery.saveCard, card('Changed'));
  expect((await b.query(api.campusDiscovery.responses, {}))[0].introduction).toBe('Alice card');
  await t.run((ctx) => ctx.db.patch(ac.signalId, { visibility: 'hidden' }));
  expect((await b.query(api.campusDiscovery.responses, {}))[0].introduction).toBe('');
  await b.mutation(api.campusDiscovery.resolveRequest, { threadId, action: 'accept' });
  await b.mutation(api.campusSocial.blockSocialUser, { threadId });
  expect(await b.query(api.campusDiscovery.contacts, {})).toEqual([]);
  await expect(
    a.mutation(api.campusDiscovery.sendMessage, {
      threadId,
      body: 'Blocked',
      requestId: 'blocked',
    }),
  ).rejects.toThrow();
});
test('migration inventories first, preserves IDs/history, and reruns without republishing', async () => {
  const { t, a, b, ac, bc } = await pair();
  const { threadId } = await a.mutation(api.campusDiscovery.sendInterest, {
    signalId: bc.signalId,
    requestId: 'legacy',
  });
  await a.mutation(api.campusDiscovery.addGreeting, { threadId, body: 'Old greeting' });
  await t.run(async (ctx) => {
    await ctx.db.patch(ac.signalId, {
      schemaVersion: 2,
      tags: ['study', 'custom:摄影'],
      publishedAt: undefined,
    });
    await ctx.db.patch(threadId, {
      pairKey: undefined,
      requestId: undefined,
      greetingMessageId: undefined,
    });
  });
  const args = { dryRun: true, paginationOpts: { cursor: null, numItems: 50 } };
  expect((await t.mutation(internal.campusDiscovery.migrateCards, args)).candidates).toBe(1);
  await t.mutation(internal.campusDiscovery.migrateCards, { ...args, dryRun: false });
  expect(
    (await t.mutation(internal.campusDiscovery.migrateCards, { ...args, dryRun: false })).migrated,
  ).toBe(0);
  expect(await a.query(api.campusDiscovery.getMyCard, {})).toMatchObject({
    signalId: ac.signalId,
    published: false,
    status: 'draft',
  });
  expect((await t.mutation(internal.campusDiscovery.migrateThreads, args)).candidates).toBe(1);
  await t.mutation(internal.campusDiscovery.migrateThreads, { ...args, dryRun: false });
  expect(
    (await t.mutation(internal.campusDiscovery.migrateThreads, { ...args, dryRun: false }))
      .migrated,
  ).toBe(0);
  expect((await b.query(api.campusDiscovery.responses, {}))[0]).toMatchObject({
    threadId,
    greeting: 'Old greeting',
    status: 'pending',
  });
});
test('discovery continues through filtered batches beyond the previous 150-card cutoff', async () => {
  const { t, a, bc } = await pair();
  await t.run(async (ctx) => {
    const base = (await ctx.db.get(bc.signalId))!;
    const { _id, _creationTime, ...fields } = base;
    for (let i = 0; i < 165; i++)
      await ctx.db.insert('campusSocialSignals', {
        ...fields,
        visibility: 'hidden',
        updatedAt: Date.now() + i,
      });
  });
  let cursor: string | null = null,
    found = false,
    pages = 0,
    done = false;
  while (!done) {
    const p: FunctionReturnType<typeof api.campusDiscovery.discover> = await a.query(
      api.campusDiscovery.discover,
      { ...firstPage, paginationOpts: { cursor, numItems: 40 } },
    );
    found ||= p.page.some((c) => c.signalId === bc.signalId);
    pages++;
    cursor = p.continueCursor;
    done = p.isDone;
  }
  expect(found).toBe(true);
  expect(pages).toBeGreaterThan(4);
});
test('expired requests respect the cooldown, and deleted cards cancel pending connections', async () => {
  const { t, a, b, bc } = await pair();
  const { threadId } = await a.mutation(api.campusDiscovery.sendInterest, {
    signalId: bc.signalId,
    requestId: 'expired',
  });
  await t.run((ctx) => ctx.db.patch(threadId, { expiresAt: Date.now() - 1 }));
  expect((await b.query(api.campusDiscovery.responses, {}))[0].status).toBe('expired');
  await expect(
    a.mutation(api.campusDiscovery.sendInterest, { signalId: bc.signalId, requestId: 'too-soon' }),
  ).rejects.toThrow('REQUEST_COOLDOWN');
  await t.run((ctx) => ctx.db.patch(threadId, { expiresAt: Date.now() - 8 * 86400000 }));
  const retry = await a.mutation(api.campusDiscovery.sendInterest, {
    signalId: bc.signalId,
    requestId: 'later',
  });
  expect(retry.threadId).not.toBe(threadId);
  await a.mutation(api.campusDiscovery.deleteCard, {});
  expect(
    (await b.query(api.campusDiscovery.responses, {})).find((r) => r.threadId === retry.threadId)
      ?.status,
  ).toBe('withdrawn');
});
test('an unrelated account cannot read history or resolve another pair, and deletion cannot bypass moderation', async () => {
  const { t, a, b, ac, bc } = await pair();
  const c = await student(t, 'charlie');
  const { threadId } = await a.mutation(api.campusDiscovery.sendInterest, {
    signalId: bc.signalId,
    requestId: 'private',
  });
  await b.mutation(api.campusDiscovery.resolveRequest, { threadId, action: 'accept' });
  await expect(
    c.query(api.campusDiscovery.messages, {
      threadId,
      paginationOpts: { cursor: null, numItems: 30 },
    }),
  ).rejects.toThrow('THREAD_UNAVAILABLE');
  await expect(
    c.mutation(api.campusDiscovery.resolveRequest, { threadId, action: 'accept' }),
  ).rejects.toThrow('THREAD_UNAVAILABLE');
  await t.run((ctx) =>
    ctx.db.patch(ac.signalId, { visibility: 'hidden', moderationReason: 'admin_restricted' }),
  );
  await a.mutation(api.campusDiscovery.deleteCard, {});
  await expect(a.mutation(api.campusDiscovery.saveCard, card('Try again'))).rejects.toThrow(
    'CARD_HIDDEN',
  );
});
test('pause allows sending with the published identity, and review restrictions survive edits', async () => {
  const { a, b, bc } = await pair();
  await a.mutation(api.campusDiscovery.setCardPaused, { paused: true });
  expect(
    (
      await a.mutation(api.campusDiscovery.sendInterest, {
        signalId: bc.signalId,
        requestId: 'paused',
      })
    ).status,
  ).toBe('pending');
  const reviewed = await b.mutation(api.campusDiscovery.saveCard, card('wechat hello'));
  expect(reviewed.visibility).toBe('pending_review');
  expect((await b.mutation(api.campusDiscovery.saveCard, card('Edited again'))).visibility).toBe(
    'pending_review',
  );
});

test('viewing requests clears activity without resolving them or consuming the other side updates', async () => {
  const { t, a, b, bc } = await pair();
  const { threadId } = await a.mutation(api.campusDiscovery.sendInterest, {
    signalId: bc.signalId,
    requestId: 'activity-visibility',
  });
  expect((await b.query(api.campusDiscovery.responses, {}))[0].responseUnread).toBe(true);
  await b.mutation(api.campusDiscovery.markResponsesSeen, { incoming: true, through: Date.now() });
  expect(await b.query(api.campusDiscovery.stationState, {})).toMatchObject({
    pendingThreadCount: 1,
    responseActivityCount: 0,
    unreadMessageCount: 0,
  });
  expect((await b.query(api.campusDiscovery.responses, {}))[0]).toMatchObject({
    status: 'pending',
    responseUnread: false,
  });
  await t.run((ctx) => ctx.db.patch(threadId, { requesterResponseReadAt: 0 }));
  await b.mutation(api.campusDiscovery.resolveRequest, { threadId, action: 'accept' });
  expect((await a.query(api.campusDiscovery.responses, {}))[0].responseUnread).toBe(true);
  await a.mutation(api.campusDiscovery.markResponsesSeen, { incoming: true, through: Date.now() });
  expect((await a.query(api.campusDiscovery.stationState, {})).responseActivityCount).toBe(1);
  await a.mutation(api.campusDiscovery.markResponsesSeen, { incoming: false, through: Date.now() });
  expect((await a.query(api.campusDiscovery.stationState, {})).responseActivityCount).toBe(0);
});

test('publishing earns a single quest fact, while a card held for review does not', async () => {
  const t = makeTest();
  const a = await student(t, 'quest-card');
  await a.mutation(api.campusDiscovery.saveCard, card('Hello campus', 'Books'));
  await a.mutation(api.campusDiscovery.saveCard, card('Hello again', 'Books'));
  const state = await t.run((ctx) =>
    ctx.db
      .query('goldieQuestProgress')
      .withIndex('byOwner', (q) =>
        q.eq('ownerTokenIdentifier', 'https://social-test.invalid|quest-card'),
      )
      .unique(),
  );
  expect(state?.facts.filter((f) => f.key === 'card_published')).toHaveLength(1);
  const b = await student(t, 'quest-moderated');
  const reviewed = await b.mutation(api.campusDiscovery.saveCard, card('wechat hello'));
  expect(
    await t.run((ctx) =>
      ctx.db
        .query('goldieQuestProgress')
        .withIndex('byOwner', (q) =>
          q.eq('ownerTokenIdentifier', 'https://social-test.invalid|quest-moderated'),
        )
        .unique(),
    ),
  ).toBeNull();
  const admin = await student(t, 'test-admin');
  await admin.mutation(api.campusSocial.restoreSocialSignal, { signalId: reviewed.signalId });
  expect(
    (
      await t.run((ctx) =>
        ctx.db
          .query('goldieQuestProgress')
          .withIndex('byOwner', (q) =>
            q.eq('ownerTokenIdentifier', 'https://social-test.invalid|quest-moderated'),
          )
          .unique(),
      )
    )?.facts.map((f) => f.key),
  ).toContain('card_published');
});
