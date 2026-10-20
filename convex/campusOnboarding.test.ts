import { seedAdmission } from '../tests/helpers/admission';
import { makeFunctionReference } from 'convex/server';
import { convexTest } from 'convex-test';
import schema from './schema';
import {
  GOLDIE_NPC_ROLE,
  GOLDIE_STEPS,
  type GoldieCommand,
  type GoldieEvent,
  type GoldieProgress,
} from '../shared/goldie';
const modules = {
  './_generated/server.js': () => import('./_generated/server.js'),
  './campusOnboarding.ts': () => import('./campusOnboarding'),
  './campusNpcChats.ts': () => import('./campusNpcChats'),
};
const apply = makeFunctionReference<
  'mutation',
  { expectedRevision: number; requestId: string; command: GoldieCommand; tokenIdentifier?: string },
  GoldieProgress
>('campusOnboarding:applyCommand');
const get = makeFunctionReference<'query', { tokenIdentifier?: string }, GoldieProgress | null>(
  'campusOnboarding:getProgress',
);
const priorEnv = process.env.TTOWN_ENV;
beforeEach(() => {
  process.env.TTOWN_ENV = 'development';
});
afterAll(() => {
  if (priorEnv === undefined) delete process.env.TTOWN_ENV;
  else process.env.TTOWN_ENV = priorEnv;
});
async function setup() {
  const t = convexTest(schema, modules);
  const token = 'https://clerk.test|goldie_student';
  const student = t.withIdentity({
    tokenIdentifier: token,
    subject: 'goldie_student',
    email: 'goldie@mails.tsinghua.edu.cn',
    emailVerified: true,
  });
  const { sessionId } = await t.run(async (ctx) => {
    await seedAdmission(ctx.db, token, 'goldie@mails.tsinghua.edu.cn');
    await ctx.db.insert('studentProfiles', {
      tokenIdentifier: token,
      universityId: 'thu_town',
      nickname: 'Goldie Tester',
      avatar: 'f1',
      entryYear: 2026,
      studentStage: 'undergraduate',
      schoolOrDepartment: 'Science',
      residentialCollege: '',
      disciplineFaction: 'science',
      verifiedEmail: 'goldie@mails.tsinghua.edu.cn',
      verifiedEmailDomain: 'mails.tsinghua.edu.cn',
      homeUniversityId: 'thu_town',
      campusId: 'thu_town',
      affiliationType: 'student',
      createdAt: 1,
      updatedAt: 1,
    });
    const worldId = await ctx.db.insert('worlds', {
      nextId: 0,
      agents: [],
      players: [],
      conversations: [],
    });
    const sessionId = await ctx.db.insert('campusNpcChatSessions', {
      worldId,
      universityId: 'thu_town',
      studentToken: token,
      npcRole: GOLDIE_NPC_ROLE,
      status: 'active',
      createdAt: 1,
      updatedAt: 1,
    });
    return { sessionId };
  });
  let state = await student.mutation(apply, {
    command: { kind: 'start' },
    expectedRevision: -1,
    requestId: 'start',
  });
  const send = async (command: GoldieCommand, id: string = crypto.randomUUID()) =>
    (state = await student.mutation(apply, {
      command,
      expectedRevision: state.revision,
      requestId: id,
    }));
  const progressTo = async (id: string) => {
    for (const step of GOLDIE_STEPS) {
      if (step.id === id) break;
      const event = (
        step.event === 'acknowledge'
          ? { type: 'acknowledge', step: step.id }
          : ['npc_replied', 'chat_ended', 'proposal_generated', 'proposal_saved'].includes(
                step.event,
              )
            ? { type: step.event, sessionId }
            : { type: step.event }
      ) as GoldieEvent;
      await send({ kind: 'event', event });
    }
  };
  return { t, student, token, sessionId, send, progressTo, state: () => state };
}
test('anonymous calls fail and supplied tokens cannot read another account', async () => {
  const { t, student, token } = await setup();
  await expect(t.query(get, {})).rejects.toThrow();
  const other = t.withIdentity({
    tokenIdentifier: 'https://clerk.test|other',
    subject: 'other',
    email: 'other@mails.tsinghua.edu.cn',
    emailVerified: true,
  });
  await expect(other.query(get, { tokenIdentifier: token })).rejects.toThrow('Complete beta access');
  await expect(
    other.mutation(apply, { command: { kind: 'start' }, expectedRevision: -1, requestId: 'other' }),
  ).rejects.toThrow('profile');
  expect((await student.query(get, {}))?.stepId).toBe('welcome');
});

test('resuming keeps the original ended NPC session and rejects another account', async () => {
  const { t, student, sessionId } = await setup();
  const old = await t.run(async (ctx) => {
    const session = (await ctx.db.get(sessionId))!;
    await ctx.db.patch(sessionId, { status: 'ended' });
    await ctx.db.insert('campusNpcChatSessions', {
      worldId: session.worldId,
      universityId: 'thu_town',
      studentToken: session.studentToken,
      npcRole: GOLDIE_NPC_ROLE,
      status: 'active',
      createdAt: 3,
      updatedAt: 3,
    });
    return session;
  });
  const latest = makeFunctionReference<'query'>('campusNpcChats:latestSessionForNpc');
  const args = {
    sessionId,
    worldId: old.worldId,
    universityId: 'thu_town',
    npcRole: GOLDIE_NPC_ROLE,
  };
  expect(await student.query(latest, args)).toMatchObject({ _id: sessionId, status: 'ended' });
  const other = t.withIdentity({
    tokenIdentifier: 'https://clerk.test|different',
    subject: 'different',
    email: 'different@mails.tsinghua.edu.cn',
    emailVerified: true,
  });
  await expect(other.query(latest, args)).rejects.toThrow();
  await expect(student.query(latest, { ...args, npcRole: 'President' })).rejects.toThrow(
    'not found',
  );
});
test('retries stay idempotent even after a later request, and stale tabs cannot overwrite progress', async () => {
  const { student, send, state } = await setup();
  await expect(send({ kind: 'event', event: { type: 'graduate' } })).rejects.toThrow();
  const firstRevision = state().revision;
  await send({ kind: 'event', event: { type: 'acknowledge', step: 'welcome' } }, 'welcome');
  await send({ kind: 'event', event: { type: 'located' } }, 'locate');
  expect(
    await student.mutation(apply, {
      command: { kind: 'event', event: { type: 'acknowledge', step: 'welcome' } },
      expectedRevision: firstRevision,
      requestId: 'welcome',
    }),
  ).toEqual(state());
  await expect(
    student.mutation(apply, {
      command: { kind: 'pause' },
      expectedRevision: firstRevision,
      requestId: 'stale',
    }),
  ).rejects.toThrow('another tab');
});
test('NPC progress requires the owner’s real student message, NPC reply, and ended source session', async () => {
  const { t, send, progressTo, sessionId, state } = await setup();
  await progressTo('npcReply');
  await expect(send({ kind: 'event', event: { type: 'npc_replied', sessionId } })).rejects.toThrow(
    'reply',
  );
  await t.run(async (ctx) => {
    const session = (await ctx.db.get(sessionId))!;
    for (const author of ['student', 'npc'] as const)
      await ctx.db.insert('campusNpcChatMessages', {
        sessionId,
        worldId: session.worldId,
        universityId: 'thu_town',
        author,
        authorName: author,
        text: 'A real stored turn',
        createdAt: 2,
      });
  });
  await send({ kind: 'event', event: { type: 'npc_replied', sessionId } });
  await expect(send({ kind: 'event', event: { type: 'chat_ended', sessionId } })).rejects.toThrow(
    'End the conversation',
  );
  await t.run((ctx) => ctx.db.patch(sessionId, { status: 'ended' }));
  for (const type of ['chat_ended', 'proposal_generated', 'proposal_saved'] as const)
    await send({ kind: 'event', event: { type, sessionId } });
  await send({ kind: 'event', event: { type: 'acknowledge', step: 'vote' } });
  await send({ kind: 'event', event: { type: 'council_opened' } });
  for (const step of ['council', 'councilTime', 'metrics', 'announcement'] as const)
    await send({ kind: 'event', event: { type: 'acknowledge', step } });
  await send({ kind: 'event', event: { type: 'goldie_arrived' } });
  await send({ kind: 'event', event: { type: 'graduate' } });
  expect(state().graduatedAt).not.toBeNull();
  await t.run(async (ctx) => {
    for (const table of [
      'campusSocialSignals',
      'campusSocialThreads',
      'campusSocialMessages',
      'campusIssues',
      'campusIssueVotes',
      'dailyCouncils',
      'campusNews',
      'policyEffects',
    ] as const)
      expect(await ctx.db.query(table).collect()).toHaveLength(0);
  });
});

test('manual tour saves only position, is idempotent, and never requires a conversation', async () => {
  const { t, student, send, sessionId, state } = await setup();
  await send({ kind: 'tour', step: 'proposalSave', status: 'active' }, 'tour-position');
  const revision = state().revision;
  const duplicate = await student.mutation(apply, {
    expectedRevision: revision - 1,
    requestId: 'tour-position',
    command: { kind: 'tour', step: 'proposalSave', status: 'active' },
  });
  expect(duplicate.revision).toBe(revision);
  await send({ kind: 'tour', step: 'square', status: 'paused' });
  expect((await student.query(get, {}))?.stepId).toBe('square');
  await send({ kind: 'tour', step: 'graduate', status: 'completed' });
  expect(state().graduatedAt).not.toBeNull();
  expect(await t.run(async (ctx) => (await ctx.db.get(sessionId))?.status)).toBe('active');
  await send({ kind: 'event', event: { type: 'npc_replied', sessionId } });
  expect(state().status).toBe('completed');
});
