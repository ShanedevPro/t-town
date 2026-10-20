import { convexTest } from 'convex-test';
import { makeFunctionReference } from 'convex/server';
import { jest } from '@jest/globals';
import type { Id } from './_generated/dataModel';
import schema from './schema';
import { characters } from '../data/characters';
import { assertNpcInteractionGate } from './campusNpcChats';
import { isPersonalCampusEnabled } from './campus/personalMode';

const modules = {
  './_generated/server.js': () => import('./_generated/server.js'),
  './world.ts': () => import('./world'),
  './campusNpcChats.ts': () => import('./campusNpcChats'),
};
const worldState = makeFunctionReference<'query', { worldId: Id<'worlds'> }, any>(
  'world:worldState',
);
const heartbeat = makeFunctionReference<'mutation', { worldId: Id<'worlds'> }, any>(
  'world:touchPlayerPresence',
);
const stopInactiveWorlds = makeFunctionReference<'mutation', Record<string, never>, null>(
  'world:stopInactiveWorlds',
);
const cleanupStaleWorldPresence = makeFunctionReference<'mutation', Record<string, never>, number>(
  'world:cleanupStaleWorldPresence',
);
const join = makeFunctionReference<'mutation', { worldId: Id<'worlds'> }, any>('world:joinWorld');
const sendInput = makeFunctionReference<'mutation', any, any>('world:sendWorldInput');
const startSession = makeFunctionReference<'mutation', any, Id<'campusNpcChatSessions'>>(
  'campusNpcChats:startSession',
);
const messages = makeFunctionReference<'query', any, any>('campusNpcChats:listMessages');

const protectedTestEnv = {
  TTOWN_ENV: 'production',
  TTOWN_PERSONAL_CAMPUS: 'true',
  CLERK_JWT_ISSUER_DOMAIN: 'https://identity.test',
  CLERK_WEBHOOK_SIGNING_SECRET: 'unit-test-secret',
  TTOWN_ADMIN_EMAILS: 'admin@mails.tsinghua.edu.cn',
  TTOWN_BETA_APPLICATION_ORIGINS: 'https://ttown.test',
  TTOWN_BETA_RATE_LIMIT_SALT: 'unit-test-salt-with-at-least-32-characters',
  LLM_API_URL: 'https://model.test',
  LLM_API_KEY: 'unit-test-key',
  LLM_MODEL: 'unit-test-model',
  LLM_FAST_MODEL: 'unit-test-model',
  LLM_COMPLEX_MODEL: 'unit-test-model',
  LLM_EMBEDDING_MODEL: 'unit-test-embedding',
  TTOWN_EMAIL_MODE: 'shadow',
  TTOWN_EMAIL_DAILY_LIMIT: '200',
  TTOWN_EMAIL_RECIPIENT_DAILY_LIMIT: '5',
  TTOWN_ALLOW_SIMULATED_IDENTITY: undefined,
  TTOWN_ALLOW_ANONYMOUS_IDENTITY: undefined,
  TTOWN_SIMULATED_USER_TOKEN_IDENTIFIER: undefined,
  TTOWN_SIMULATED_ADMIN_TOKEN_IDENTIFIER: undefined,
};
const previous = { ...process.env };
beforeEach(() => {
  for (const [key, value] of Object.entries(protectedTestEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});
afterEach(() => {
  for (const key of Object.keys(protectedTestEnv)) {
    if (previous[key] === undefined) delete process.env[key];
    else process.env[key] = previous[key];
  }
});

async function fixture() {
  const t = convexTest(schema, modules);
  const refs = await t.run(async (ctx) => {
    const engineId = await ctx.db.insert('engines', { running: true, generationNumber: 1 });
    const worldId = await ctx.db.insert('worlds', {
      nextId: 20,
      conversations: [],
      agents: [{ id: 'a:1', playerId: 'p:1' }],
      players: [
        { id: 'p:1', lastInput: 0, position: { x: 2, y: 2 }, facing: { dx: 0, dy: 1 }, speed: 0 },
        ...Array.from({ length: 8 }, (_, i) => ({
          id: `p:${i + 2}`,
          human: `legacy-${i}`,
          lastInput: 0,
          position: { x: i + 10, y: 10 },
          facing: { dx: 0, dy: 1 },
          speed: 0,
        })),
      ],
    });
    const statusId = await ctx.db.insert('worldStatus', {
      worldId,
      engineId,
      universityId: 'thu_town',
      isDefault: true,
      status: 'running',
      lastViewed: Date.now(),
    });
    await ctx.db.insert('playerDescriptions', {
      worldId,
      playerId: 'p:1',
      name: 'resident:jiahao',
      character: characters[0].name,
      description: '',
      governanceRole: 'resident:jiahao',
      universityId: 'thu_town',
    });
    for (let i = 0; i < 9; i++) {
      await ctx.db.insert('accountAdmissions', {
        tokenIdentifier: `student-${i}`, townId: 'ttown',
        verifiedEmail: `student-${i}@mails.tsinghua.edu.cn`,
        verifiedEmailDomain: 'mails.tsinghua.edu.cn', homeUniversityId: 'thu_town',
        approvedDomainRevision: 1, admittedAt: 0, status: 'active',
        source: 'registration', updatedAt: 0,
      });
      await ctx.db.insert('campusBetaInvites', {
        email: `student-${i}@mails.tsinghua.edu.cn`,
        universityId: 'thu_town',
        tokenIdentifier: `student-${i}`,
        status: 'used',
        invitedBy: 'test',
        createdAt: 0,
        updatedAt: 0,
      });
      await ctx.db.insert('studentProfiles', {
        tokenIdentifier: `student-${i}`,
        universityId: 'thu_town',
        nickname: `Student ${i}`,
        avatar: characters[0].name,
        entryYear: 2026,
        studentStage: 'undergraduate',
        schoolOrDepartment: 'Computer Science',
        residentialCollege: '',
        disciplineFaction: 'science',
        createdAt: 0,
        updatedAt: 0,
      });
    }
    return { worldId, engineId, statusId };
  });
  const student = (i: number) =>
    t.withIdentity({
      tokenIdentifier: `student-${i}`,
      subject: `student-${i}`,
      issuer: 'https://identity.test',
      email: `student-${i}@mails.tsinghua.edu.cn`,
      emailVerified: true,
    });
  return { t, student, ...refs };
}

test('nine eligible students receive personal mode and heartbeat without allocating players or inputs', async () => {
  const { t, student, worldId } = await fixture();
  for (let i = 0; i < 9; i++) {
    const state = await student(i).query(worldState, { worldId });
    expect(state).toMatchObject({ personalMode: true, currentPlayerId: null });
    expect(state.world.players.map((p: { id: string }) => p.id)).toEqual(['p:1']);
    expect(await student(i).mutation(heartbeat, { worldId })).toMatchObject({
      currentPlayerId: null,
    });
  }
  expect(await t.run((ctx) => ctx.db.query('inputs').collect())).toEqual([]);
  expect((await t.run((ctx) => ctx.db.get(worldId)))?.players).toHaveLength(9);
  expect(await t.run((ctx) => ctx.db.query('campusWorldPresence').collect())).toHaveLength(9);
});

test('repeated personal heartbeats update one private row without touching shared state', async () => {
  const { t, student, worldId, engineId, statusId } = await fixture();
  const before = await t.run(async (ctx) => ({
    world: await ctx.db.get(worldId),
    engine: await ctx.db.get(engineId),
    status: await ctx.db.get(statusId),
  }));
  await student(0).mutation(heartbeat, { worldId });
  await student(0).mutation(heartbeat, { worldId });
  const after = await t.run(async (ctx) => ({
    world: await ctx.db.get(worldId),
    engine: await ctx.db.get(engineId),
    status: await ctx.db.get(statusId),
    presence: await ctx.db.query('campusWorldPresence').collect(),
  }));
  expect(after.world).toEqual(before.world);
  expect(after.engine).toEqual(before.engine);
  expect(after.status).toEqual(before.status);
  expect(after.presence).toHaveLength(1);
  expect(after.presence[0]).toMatchObject({
    worldId,
    universityId: 'thu_town',
    tokenIdentifier: 'student-0',
  });
});

test('recent personal presence keeps an otherwise stale world running', async () => {
  const { t, student, worldId, statusId } = await fixture();
  await t.run((ctx) => ctx.db.patch(statusId, { lastViewed: 0 }));
  await student(0).mutation(heartbeat, { worldId });
  await t.mutation(stopInactiveWorlds, {});
  expect((await t.run((ctx) => ctx.db.get(statusId)))?.status).toBe('running');
});

test('a valid personal heartbeat wakes an inactive world', async () => {
  jest.useFakeTimers();
  try {
    const { t, student, worldId, engineId, statusId } = await fixture();
    await t.run(async (ctx) => {
      await ctx.db.patch(statusId, { status: 'inactive', lastViewed: 0 });
      await ctx.db.patch(engineId, { running: false });
    });
    await expect(student(0).mutation(heartbeat, { worldId })).resolves.toMatchObject({
      status: 'running',
      currentPlayerId: null,
    });
    expect((await t.run((ctx) => ctx.db.get(statusId)))?.status).toBe('running');
    expect((await t.run((ctx) => ctx.db.get(engineId)))?.running).toBe(true);
  } finally {
    jest.clearAllTimers();
    jest.useRealTimers();
  }
});

test('stale presence cleanup is bounded and preserves active rows', async () => {
  const { t, worldId } = await fixture();
  await t.run(async (ctx) => {
    await ctx.db.insert('campusWorldPresence', {
      worldId,
      universityId: 'thu_town',
      tokenIdentifier: 'stale-student',
      lastSeenAt: 0,
    });
    await ctx.db.insert('campusWorldPresence', {
      worldId,
      universityId: 'thu_town',
      tokenIdentifier: 'active-student',
      lastSeenAt: Date.now(),
    });
  });
  await expect(t.mutation(cleanupStaleWorldPresence, {})).resolves.toBe(1);
  expect(await t.run((ctx) => ctx.db.query('campusWorldPresence').collect())).toEqual([
    expect.objectContaining({ tokenIdentifier: 'active-student' }),
  ]);
});

test('rejects old join and movement APIs even for an eligible account', async () => {
  const { t, student, worldId, engineId } = await fixture();
  await expect(student(0).mutation(join, { worldId })).rejects.toThrow('Refresh');
  await expect(
    student(0).mutation(sendInput, {
      engineId,
      name: 'moveTo',
      args: { playerId: 'p:2', destination: { x: 3, y: 3 } },
    }),
  ).rejects.toThrow('Refresh');
  expect(await t.run((ctx) => ctx.db.query('inputs').collect())).toEqual([]);
});

test('personal heartbeats do not wake deliberate maintenance or allocate inputs', async () => {
  const { t, student, worldId, engineId, statusId } = await fixture();
  await t.run(async (ctx) => {
    await ctx.db.patch(statusId, { status: 'stoppedByDeveloper' });
    await ctx.db.patch(engineId, { running: false });
  });
  await expect(student(0).mutation(heartbeat, { worldId })).resolves.toEqual({
    status: 'stoppedByDeveloper',
    touched: false,
    currentPlayerId: null,
  });
  expect((await t.run((ctx) => ctx.db.get(engineId)))?.running).toBe(false);
  expect(await t.run((ctx) => ctx.db.query('inputs').collect())).toEqual([]);
  expect(await t.run((ctx) => ctx.db.query('campusWorldPresence').collect())).toEqual([]);
});

test('private sessions are independent of slots and remain private to their owner', async () => {
  const { student, worldId } = await fixture();
  const args = { worldId, npcRole: 'resident:jiahao', targetPlayerId: 'p:1' };
  const first = await student(0).mutation(startSession, args);
  const second = await student(1).mutation(startSession, args);
  expect(first).not.toBe(second);
  await expect(student(1).query(messages, { sessionId: first })).rejects.toThrow();
  await expect(student(0).query(messages, { sessionId: first })).resolves.toEqual([]);
});

test('visitor and missing-profile callers cannot obtain personal access or chat', async () => {
  const { t, student, worldId } = await fixture();
  await expect(student(10).mutation(heartbeat, { worldId })).rejects.toThrow('Complete beta access');
  await expect(
    student(10).mutation(startSession, { worldId, npcRole: 'resident:jiahao', targetPlayerId: 'p:1' }),
  ).rejects.toThrow('Complete beta access');
  await t.run(async (ctx) => {
    const profile = await ctx.db
      .query('studentProfiles')
      .withIndex('byTokenIdentifier', (q) => q.eq('tokenIdentifier', 'student-0'))
      .unique();
    await ctx.db.delete(profile!._id);
  });
  await expect(student(0).mutation(heartbeat, { worldId })).rejects.toThrow('profile');
  await expect(
    student(0).mutation(startSession, { worldId, npcRole: 'resident:jiahao', targetPlayerId: 'p:1' }),
  ).rejects.toThrow('profile');
});

test('idle simulation allows personal chat, but maintenance and mismatched NPC roles do not', () => {
  const gate = {
    personalMode: true,
    worldStatus: { universityId: 'thu_town', status: 'inactive' as const },
    world: { players: [{ id: 'p:1', position: { x: 2, y: 2 } }], agents: [{ playerId: 'p:1' }] },
    universityId: 'thu_town',
    studentToken: 'student',
    targetPlayerId: 'p:1',
    targetPlayerRole: 'resident:jiahao',
    targetPlayerUniversityId: 'thu_town',
    expectedNpcRole: 'resident:jiahao',
  };
  expect(assertNpcInteractionGate(gate).presenceMode).toBe('personal');
  expect(() =>
    assertNpcInteractionGate({
      ...gate,
      worldStatus: { ...gate.worldStatus, status: 'stoppedByDeveloper' },
    }),
  ).toThrow('unavailable');
  expect(() => assertNpcInteractionGate({ ...gate, expectedNpcRole: 'Other' })).toThrow('role');
  expect(() => assertNpcInteractionGate({ ...gate, universityId: 'pku_town' })).toThrow(
    'another university',
  );
  expect(isPersonalCampusEnabled({})).toBe(false);
});
