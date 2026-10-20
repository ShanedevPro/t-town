import { jest } from '@jest/globals';
import { convexTest } from 'convex-test';
import { makeFunctionReference } from 'convex/server';
import schema from '../schema';
import { api, internal } from '../_generated/api';
import type { Doc, Id } from '../_generated/dataModel';
import { claimStage } from './townDailyPipeline';
import { townDailyContentSignature } from './townDailyAttemptLedger';
import { classifyTownDailyFailure } from './townDailyFailures';
import { assertTownAgency } from './townDailyAgency';
import { buildTownPrompt } from './townDailyPrompts';
import {
  buildTownDailyFactualLedger,
  loadTownDailyFactualLedger,
  type TownDailyFactualLedger,
} from './townDailyFactualChecks';
import { getPublishedTownContext } from './townDailyContext';
import { invalidateTownSource, deleteTownDailyAccountBatch } from './townDailyPrivacy';
import { assertTownChatDisclosure } from './townDailyAccess';
import { sourcesValid, materialFor, nightChatEvidence } from './townDailySources';
import {
  cutoffForDate,
  dateKey,
  unsafeText,
  parseStory,
  parseTranslation,
  parseEnglishTranslation,
  parsePaperZh,
  parseChapterTitle,
} from './townDailyValidation';
import {
  TOWN_DAILY_DISCLOSURE_VERSION as version,
  type TownDailyEditionResult,
  type TownDailyChatDisclosure,
} from '../../shared/townDaily';
const modules = {
  '../_generated/server.js': () => import('../_generated/server.js'),
  '../townDaily.ts': () => import('../townDaily'),
  '../campusForum.ts': () => import('../campusForum'),
  '../campusNpcChats.ts': () => import('../campusNpcChats'),
  '../campusAccountDeletion.ts': () => import('../campusAccountDeletion'),
};
const generate = makeFunctionReference<
  'mutation',
  { universityId: string; dateKey: string },
  Id<'townDailyEditions'> | null
>('townDaily:generate');
const claim = makeFunctionReference<
  'mutation',
  { editionId: Id<'townDailyEditions'> },
  Awaited<ReturnType<typeof claimStage>>
>('townDaily:claim');
const checkpoint = makeFunctionReference<
  'mutation',
  { editionId: Id<'townDailyEditions'>; fence: number; raw: string },
  boolean
>('townDaily:checkpoint');
const fail = makeFunctionReference<
  'mutation',
  { editionId: Id<'townDailyEditions'>; fence: number },
  null
>('townDaily:fail');
const advance = makeFunctionReference<'action', { editionId: Id<'townDailyEditions'> }, null>(
  'townDaily:advance',
);
const recover = makeFunctionReference<'mutation', Record<string, never>, null>('townDaily:recover');
const trigger = makeFunctionReference<'mutation', Record<string, never>, null>(
  'townDaily:dailyTrigger',
);
const hide = makeFunctionReference<'mutation', { editionId: Id<'townDailyEditions'> }, null>(
  'townDaily:hide',
);
const resume = makeFunctionReference<'mutation', { editionId: Id<'townDailyEditions'> }, boolean>(
  'townDaily:resume',
);
const getEdition = makeFunctionReference<
  'query',
  { editionId?: Id<'townDailyEditions'>; tokenIdentifier?: string; simulatedEmail?: string },
  TownDailyEditionResult
>('townDaily:getEdition');
const list = makeFunctionReference<
  'query',
  { paginationOpts: { numItems: number; cursor: string | null } },
  { page: { id: string; dateKey: string }[]; isDone: boolean; continueCursor: string }
>('townDaily:listEditions');
const disclosure = makeFunctionReference<'query', Record<string, never>, TownDailyChatDisclosure>(
  'townDaily:getChatDisclosure',
);
const acknowledge = makeFunctionReference<'mutation', { version: string }, TownDailyChatDisclosure>(
  'townDaily:acknowledgeChatDisclosure',
);
const adminGenerate = makeFunctionReference<
  'mutation',
  { dateKey: string },
  Id<'townDailyEditions'> | null
>('townDaily:adminGenerate');
const issuer = 'https://town-daily-test.invalid';
const environment = {
  TOWN_DAILY_ENABLED: 'true',
  TTOWN_ENV: 'preview',
  TTOWN_ADMIN_EMAILS: 'admin@mails.tsinghua.edu.cn',
  CLERK_JWT_ISSUER_DOMAIN: issuer,
  CLERK_WEBHOOK_SIGNING_SECRET: 'test-only-secret',
  TTOWN_BETA_APPLICATION_ORIGINS: issuer,
  TTOWN_BETA_RATE_LIMIT_SALT: 'test-only-salt-not-a-secret-123456789',
  LLM_API_URL: 'https://provider.invalid',
  LLM_API_KEY: 'test-only-provider',
  LLM_PROVIDER: 'custom',
  LLM_BILLING_MODE: 'pay_as_you_go',
  LLM_COMPLEX_FALLBACK_MODELS: '',
  LLM_TOKEN_PLAN_API_KEY: 'test-only-token-plan',
  LLM_TOKEN_PLAN_MODEL: 'qwen3.8-flash',
  LLM_TOKEN_PLAN_COMPLEX_MODEL: 'qwen3.8-max',
  LLM_TOKEN_PLAN_COMPLEX_FALLBACK_MODELS: 'deepseek-v4-pro,glm-5.3,qwen3.8-flash',
  LLM_TOWN_STORY_MODEL: '',
  LLM_TOWN_EDITOR_MODEL: '',
  LLM_TOWN_TRANSLATE_MODEL: '',
  LLM_MODEL: 'test',
  LLM_FAST_MODEL: 'fast-test',
  LLM_COMPLEX_MODEL: 'complex-test',
  LLM_EMBEDDING_MODEL: 'test',
  TTOWN_EMAIL_MODE: 'shadow',
  TTOWN_EMAIL_DAILY_LIMIT: '200',
  TTOWN_EMAIL_RECIPIENT_DAILY_LIMIT: '5',
  TTOWN_ALLOW_SIMULATED_IDENTITY: 'false',
  TTOWN_ALLOW_ANONYMOUS_IDENTITY: 'false',
};
const previous = Object.fromEntries(Object.keys(environment).map((k) => [k, process.env[k]]));
beforeEach(() => {
  Object.assign(process.env, environment);
  jest.useFakeTimers().setSystemTime(new Date('2026-09-28T13:00:00Z'));
});
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});
afterAll(() => {
  for (const [k, v] of Object.entries(previous)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});
const makeTest = () => convexTest(schema, modules);
type Test = ReturnType<typeof makeTest>;
const identity = (id: string, email = `${id}@mails.tsinghua.edu.cn`) => ({
  subject: id,
  tokenIdentifier: `${issuer}|${id}`,
  email,
  emailVerified: true,
});
async function user(t: Test, id = 'reader') {
  const actor = identity(id);
  await t.run(async (ctx) => {
    await ctx.db.insert('accountAdmissions', {
      tokenIdentifier: actor.tokenIdentifier,
      townId: 'ttown',
      verifiedEmail: actor.email,
      verifiedEmailDomain: actor.email.split('@')[1],
      homeUniversityId: 'thu_town',
      approvedDomainRevision: 1,
      admittedAt: Date.now(),
      status: 'active',
      source: 'registration',
      updatedAt: Date.now(),
    });
    await ctx.db.insert('studentProfiles', {
      tokenIdentifier: actor.tokenIdentifier,
      universityId: 'thu_town',
      nickname: id,
      avatar: 'f1',
      entryYear: 2026,
      studentStage: 'undergraduate',
      schoolOrDepartment: 'test',
      residentialCollege: 'test',
      disciplineFaction: 'test',
      createdAt: 1,
      updatedAt: 1,
    });
    await ctx.db.insert('campusBetaInvites', {
      email: actor.email,
      universityId: 'thu_town',
      status: 'used',
      tokenIdentifier: actor.tokenIdentifier,
      invitedBy: 'test',
      createdAt: 1,
      updatedAt: 1,
    });
  });
  return t.withIdentity(actor);
}
const begin = (t: Test, date = '2026-09-28') =>
  t.mutation(generate, { universityId: 'thu_town', dateKey: date });
const row = async (t: Test, id: Id<'townDailyEditions'>) => (await t.run((ctx) => ctx.db.get(id)))!;
// Explicit bindings for the controlled saved facts used below. This is a mock
// verdict builder, never a semantic classifier or a substitute for live review.
function factualRows(ledger: TownDailyFactualLedger) {
  return ledger.checks.map((check) => {
    let evidenceId = 'story-1',
      state = check.allowsUnperformed ? 'uncertain' : 'completed';
    let quote: string | undefined;
    if (check.kind === 'source_channel') {
      const evidence = ledger.evidence.find(
        (item) =>
          item.nickname === check.nickname &&
          (check.claimedChannel === 'forum'
            ? ['forumPost', 'forumReply'].includes(item.channel)
            : item.channel === 'privateMessage'),
      )!;
      evidenceId = evidence.evidenceId;
      state = check.claimedChannel!;
    } else if (check.kind === 'completed_action') {
      evidenceId = 'chat-5';
      quote = '我已经把草图收好再出门';
    } else if (check.text === '嘉豪桌边寻饭卡') {
      quote = '嘉豪找过宿舍桌边';
    } else if (check.text === '小许暂留诸想法') {
      evidenceId = 'chat-6';
      quote = ledger.evidence
        .find((item) => item.evidenceId === evidenceId)!
        .text.includes('我留着这个想法')
        ? '我留着这个想法'
        : '我留着第6个想法';
      state = 'ongoing';
    } else if (check.text.startsWith('唐蜜')) {
      evidenceId = check.allowsUnperformed ? 'chat-10' : 'story-2';
      state = check.allowsUnperformed ? 'planned' : 'completed';
    } else if (check.text === '众人未决待明朝') {
      quote = ledger.evidence.find((item) => item.evidenceId === evidenceId)!.text;
    }
    const evidence = ledger.evidence.find((item) => item.evidenceId === evidenceId)!;
    return { checkId: check.checkId, evidenceId, quote: quote ?? evidence.text, state };
  });
}
function factualVerdict(
  run: Doc<'townDailyEditions'>,
  ledger = buildTownDailyFactualLedger(run, []),
) {
  return { supported: true, issues: [], checks: factualRows(ledger) };
}
function output(run: Doc<'townDailyEditions'>): unknown {
  if (run.stage === 'verify') return factualVerdict(run);
  if (run.stage === 'story')
    return {
      main: {
        title: '散步计划',
        text: '居民围坐讨论一次散步，还没有选定路线。',
        residents: run.participants.slice(0, 2),
      },
      minor: [],
      commitments: ['明天再讨论散步路线。'],
    };
  if (run.stage === 'chat')
    return {
      text: `我觉得还可以再想想，第${run.messages.length + 1}个建议暂时留着。`,
      nextSpeaker: run.participants[(run.messages.length + 1) % run.participants.length],
      end: run.messages.length >= 9,
    };
  if (run.stage === 'editor')
    return {
      title: '居民围坐商新路　众人未决待明朝',
      headline: {
        title: '居民围坐商新路　众人未决待明朝',
        subtitle: '讨论还在继续',
        paragraphs: ['居民围坐讨论散步的路线。', '大家尚未决定走哪里，明天继续。'],
      },
      briefs: [],
    };
  const zh = run.paperZh!;
  const b = (text: string) => ({ zh: text, en: 'The route remains undecided.' });
  const report = (r: typeof zh.headline) => ({
    title: b(r.title),
    ...(r.kicker ? { kicker: b(r.kicker) } : {}),
    ...(r.subtitle ? { subtitle: b(r.subtitle) } : {}),
    paragraphs: {
      zh: r.paragraphs,
      en: r.paragraphs.map(() => 'Residents will discuss the route tomorrow.'),
    },
  });
  return {
    title: b(zh.title),
    headline: report(zh.headline),
    briefs: zh.briefs.map(report),
    messages: run.messages.map((m) => ({ residentKey: m.residentKey, text: b(m.text) })),
  };
}
async function finish(t: Test, id: Id<'townDailyEditions'>) {
  for (let i = 0; i < 22; i++) {
    const run = await row(t, id);
    if (run.status === 'published') return run;
    const lease = await t.mutation(claim, { editionId: id });
    if (lease)
      await t.mutation(checkpoint, {
        editionId: id,
        fence: lease.fence,
        raw: JSON.stringify(output(run)),
      });
  }
  throw new Error('pipeline did not publish');
}
async function reachFactualReview(
  t: Test,
  id: Id<'townDailyEditions'>,
  options: { reserveRequests?: boolean; reserveTitleRepair?: boolean } = {},
) {
  for (let i = 0; i < 22; i++) {
    const run = await row(t, id);
    if (run.stage === 'verify') return run;
    const lease = (await t.mutation(claim, { editionId: id }))!;
    if (options.reserveRequests)
      expect(
        await t.mutation(internal.townDaily.reserveRequest, {
          editionId: id,
          fence: lease.fence,
          kind: 'primary',
        }),
      ).toBe(true);
    if (options.reserveTitleRepair && run.stage === 'editor')
      expect(
        await t.mutation(internal.townDaily.reserveRequest, {
          editionId: id,
          fence: lease.fence,
          kind: 'title',
        }),
      ).toBe(true);
    await t.mutation(checkpoint, {
      editionId: id,
      fence: lease.fence,
      raw: JSON.stringify(output(run)),
    });
  }
  throw new Error('pipeline did not reach factual review');
}
async function privatePair(
  t: Test,
  id: string,
  opts: {
    at?: number;
    role?: string;
    text?: string;
    status?: 'pending' | 'completed';
    disclosedAt?: number;
    oldVersion?: boolean;
  } = {},
) {
  await user(t, id);
  return t.run(async (ctx) => {
    const at = opts.at ?? Date.parse('2026-09-28T11:00:00Z'),
      token = identity(id).tokenIdentifier;
    await ctx.db.insert('townDailyDisclosures', {
      universityId: 'thu_town',
      studentToken: token,
      version: opts.oldVersion ? 'old' : version,
      acceptedAt: opts.disclosedAt ?? at - 1000,
    });
    const worldId = await ctx.db.insert('worlds', {
      nextId: 0,
      agents: [],
      players: [],
      conversations: [],
      historicalLocations: [],
    });
    // Session predates disclosure: eligibility is based on messages, not session start.
    const sessionId = await ctx.db.insert('campusNpcChatSessions', {
      worldId,
      universityId: 'thu_town',
      studentToken: token,
      npcRole: opts.role ?? 'resident:jiahao',
      status: 'ended',
      createdAt: at - 86400000,
      updatedAt: at + 100,
    });
    const text = opts.text ?? '我想邀请居民一起散步，先看看他们愿不愿意。';
    const turnId = await ctx.db.insert('campusNpcChatTurns', {
      worldId,
      universityId: 'thu_town',
      studentToken: token,
      sessionId,
      requestId: id,
      studentText: text,
      status: opts.status ?? 'completed',
      reply: '可以先问问大家对散步路线有什么想法。',
      createdAt: at,
      updatedAt: at + 100,
      completedAt: at + 100,
    });
    const student = await ctx.db.insert('campusNpcChatMessages', {
      worldId,
      universityId: 'thu_town',
      sessionId,
      turnId,
      requestId: id,
      author: 'student',
      authorName: id,
      text,
      createdAt: at,
    });
    const npc = await ctx.db.insert('campusNpcChatMessages', {
      worldId,
      universityId: 'thu_town',
      sessionId,
      turnId,
      requestId: id,
      author: 'npc',
      authorName: '嘉豪',
      text: '可以先问问大家对散步路线有什么想法。',
      createdAt: at + 100,
    });
    await ctx.db.patch(turnId, { studentMessageId: student, npcMessageId: npc });
    await ctx.db.insert('campusNpcMemories', {
      universityId: 'thu_town',
      studentToken: token,
      npcRole: 'resident:jiahao',
      notes: { name: 'NEVER_READ_NOTE', interest: 'PRIVATE_NOTE', topic: '', shared: '' },
      provenance: 'student_edited',
      updatedAt: at,
    });
    return { student, npc, turnId, sessionId, token };
  });
}
async function forumPost(t: Test, id = 'author') {
  await user(t, id);
  return t.run((ctx) =>
    ctx.db.insert('forumPosts', {
      universityId: 'thu_town',
      authorToken: identity(id).tokenIdentifier,
      nickname: id,
      avatar: 'f1',
      title: '嘉豪的散步提议',
      text: '我们今晚一起讨论散步路线吧。',
      replyCount: 0,
      requestId: id,
      visibility: 'visible',
      edited: false,
      createdAt: cutoffForDate('2026-09-28') - 1000,
      updatedAt: cutoffForDate('2026-09-28') - 1000,
    }),
  );
}

test('atomic dedup, durable fixed cast including guests, one active campus run, closed campus protection', async () => {
  const t = makeTest();
  const ids = await Promise.all([begin(t), begin(t)]);
  expect(ids[0]).toBe(ids[1]);
  const run = await row(t, ids[0]!);
  expect(run.participants).toHaveLength(4);
  expect(new Set(run.participants).size).toBe(4);
  expect(run.participants.some((k) => /elon|sherlock|daiyu|wukong/.test(k))).toBe(true);
  const leases = await Promise.all([
    t.mutation(claim, { editionId: run._id }),
    t.mutation(claim, { editionId: run._id }),
  ]);
  expect(leases.filter(Boolean)).toHaveLength(1);
  jest.setSystemTime(new Date('2026-09-29T13:00:00Z'));
  expect(await begin(t, '2026-09-29')).toBeNull();
  await expect(
    t.mutation(generate, { universityId: 'pku_town', dateKey: '2026-09-29' }),
  ).rejects.toThrow();
});
test('two dates publish events and continuity atomically, bilingual public projection, pagination and safe chat context', async () => {
  const t = makeTest(),
    u = await user(t),
    first = (await begin(t))!;
  expect(await t.run((ctx) => ctx.db.query('townDailyEvents').collect())).toEqual([]);
  await finish(t, first);
  jest.setSystemTime(new Date('2026-09-29T13:00:00Z'));
  const second = (await begin(t, '2026-09-29'))!;
  expect((await row(t, second)).baseEditionId).toBe(first);
  const lease = (await t.mutation(claim, { editionId: second }))!;
  expect(lease.prompt.user).toContain('明天再讨论散步路线');
  await t.mutation(checkpoint, {
    editionId: second,
    fence: lease.fence,
    raw: JSON.stringify(output(await row(t, second))),
  });
  await finish(t, second);
  const result = await u.query(getEdition, {});
  expect(result.status).toBe('ready');
  expect(result.edition?.id).toBe(second);
  expect(result.edition?.messages).toHaveLength(10);
  expect(result.edition?.headline.title).toEqual({
    zh: '居民围坐商新路　众人未决待明朝',
    en: 'The route remains undecided.',
  });
  expect(Object.keys(result.edition!).sort()).toEqual(
    [
      'id',
      'dateKey',
      'title',
      'participants',
      'headline',
      'briefs',
      'messages',
      'publishedAt',
    ].sort(),
  );
  expect(JSON.stringify(result)).not.toMatch(/sourceIds|studentToken|leaseFence|baseEditionId/);
  const page = await u.query(list, { paginationOpts: { numItems: 1, cursor: null } });
  expect(page.page).toEqual([{ id: second, dateKey: '2026-09-29' }]);
  expect(page.isDone).toBe(false);
  const next = await u.query(list, {
    paginationOpts: { numItems: 1, cursor: page.continueCursor },
  });
  expect(next.page).toEqual([{ id: first, dateKey: '2026-09-28' }]);
  const context = await t.run((ctx) =>
    getPublishedTownContext(ctx.db, 'thu_town', 'resident:jiahao', '路线'),
  );
  expect(context).toContain('居民围坐商新路　众人未决待明朝');
  expect(context.length).toBeLessThanOrEqual(6000);
  const chat = await privatePair(t, 'reader');
  const promptData = await t.query(internal.campusNpcChats.loadPromptData, {
    sessionId: chat.sessionId,
    studentToken: chat.token,
    universityId: 'thu_town',
  });
  expect(promptData.publicTownContext).toContain('居民围坐商新路　众人未决待明朝');
  expect(await t.run((ctx) => getPublishedTownContext(ctx.db, 'pku_town', 'resident:jiahao'))).toBe(
    '',
  );
  expect(await t.run((ctx) => ctx.db.query('townDailyEvents').collect())).toHaveLength(2);
});
test('reads require forum-equivalent completed campus actor and admin generation cannot be forged', async () => {
  const t = makeTest(),
    u = await user(t);
  await expect(t.query(getEdition, {})).rejects.toThrow();
  await expect(
    t.withIdentity(identity('waiting', 'waiting@pku.edu.cn')).query(getEdition, {}),
  ).rejects.toThrow();
  await expect(t.withIdentity(identity('new')).query(disclosure, {})).rejects.toThrow();
  await expect(u.mutation(adminGenerate, { dateKey: '2026-09-28' })).rejects.toThrow();
  expect(
    await u.query(getEdition, {
      tokenIdentifier: 'forged',
      simulatedEmail: 'admin@mails.tsinghua.edu.cn',
    }),
  ).toMatchObject({ status: 'empty' });
  const admin = t.withIdentity(identity('admin'));
  const edition = await admin.mutation(adminGenerate, { dateKey: '2026-09-28' });
  expect(edition).toBeTruthy();
  expect(await t.run((ctx) => ctx.db.query('townDailyAudit').collect())).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        action: 'generate',
        actorToken: identity('admin').tokenIdentifier,
      }),
    ]),
  );
});
test('disclosure is versioned, idempotent, authenticated and enforced only while enabled', async () => {
  const t = makeTest(),
    u = await user(t);
  expect(await u.query(disclosure, {})).toEqual({ enabled: true, accepted: false, version });
  await expect(
    t.run((ctx) => assertTownChatDisclosure(ctx, identity('reader').tokenIdentifier, 'thu_town')),
  ).rejects.toThrow('TOWN_CHAT_DISCLOSURE_REQUIRED');
  await expect(u.mutation(acknowledge, { version: 'wrong' })).rejects.toThrow();
  await u.mutation(acknowledge, { version });
  const first = await t.run((ctx) => ctx.db.query('townDailyDisclosures').first());
  jest.setSystemTime(Date.now() + 1000);
  await u.mutation(acknowledge, { version });
  expect(await t.run((ctx) => ctx.db.query('townDailyDisclosures').first())).toEqual(first);
  await t.run((ctx) =>
    assertTownChatDisclosure(ctx, identity('reader').tokenIdentifier, 'thu_town'),
  );
  delete process.env.TOWN_DAILY_ENABLED;
  await t.run((ctx) => assertTownChatDisclosure(ctx, 'no-disclosure', 'thu_town'));
  expect(await begin(t)).toBeNull();
});
test('only new disclosed completed pairs qualify; notes, old messages, unsafe sources and other residents private material are excluded', async () => {
  const t = makeTest();
  const eligible = await privatePair(t, 'eligible');
  await privatePair(t, 'old', { disclosedAt: Date.parse('2026-09-28T11:00:01Z') });
  await privatePair(t, 'version', { oldVersion: true });
  await privatePair(t, 'pending', { status: 'pending' });
  await privatePair(t, 'unsafe', { text: '我的手机号是13800138000，请保密。' });
  await privatePair(t, 'retired', { role: 'President' });
  const id = (await begin(t))!,
    run = await row(t, id);
  const sources = await t.run((ctx) => ctx.db.query('townDailySources').collect());
  expect(sources.filter((s) => s.type === 'privateMessage').map((s) => s.sourceId)).toEqual([
    eligible.student,
  ]);
  expect(run.participants).toContain('resident:jiahao');
  const story = (await t.mutation(claim, { editionId: id }))!;
  expect(story.prompt.user).not.toContain('eligible');
  expect(story.prompt.user).not.toContain('NEVER_READ_NOTE');
  const own = await t.run((ctx) => materialFor(ctx.db, run, 'resident:jiahao'));
  const other = await t.run((ctx) => materialFor(ctx.db, run, 'resident:xuyan'));
  expect(own.join('')).toContain('eligible');
  expect(other.join('')).not.toContain('eligible');
  expect(own.join('')).not.toContain('PRIVATE_NOTE');
  const evidence = await t.run((ctx) => nightChatEvidence(ctx.db, run, 'resident:jiahao'));
  expect(evidence.ownDisclosedConversations).toHaveLength(1);
  expect(evidence.ownDisclosedConversations[0].nickname).toBe('eligible');
  const foreign = await t.run((ctx) => nightChatEvidence(ctx.db, run, 'resident:xuyan'));
  expect(foreign.ownDisclosedConversations).toEqual([]);
  const chatPrompt = await t.run((ctx) =>
    buildTownPrompt(ctx.db, { ...run, stage: 'chat', nextSpeaker: 'resident:jiahao' }),
  );
  expect(JSON.parse(chatPrompt.user).ownDisclosedConversations).toEqual(
    evidence.ownDisclosedConversations,
  );
  expect(chatPrompt.system).toContain('YOUR PRIVATE-CONVERSATION AUTHORS');
});
test('message-pair tampering and post-cutoff completion fail source rechecks', async () => {
  const t = makeTest(),
    pair = await privatePair(t, 'person'),
    id = (await begin(t))!;
  const run = await row(t, id);
  expect(await t.run((ctx) => sourcesValid(ctx.db, run.sourceIds, 'thu_town'))).toBe(true);
  await t.run((ctx) => ctx.db.patch(pair.npc, { text: 'changed' }));
  expect(await t.run((ctx) => sourcesValid(ctx.db, run.sourceIds, 'thu_town'))).toBe(false);
  expect(await t.mutation(claim, { editionId: id })).toBeNull();
  expect((await row(t, id)).status).toBe('hidden');
});
test('leases fence stale workers, checkpoint idempotence avoids repeating successful stages, retries stop at two', async () => {
  const t = makeTest(),
    id = (await begin(t))!,
    first = (await t.mutation(claim, { editionId: id }))!;
  await t.mutation(checkpoint, {
    editionId: id,
    fence: first.fence,
    raw: JSON.stringify(output(await row(t, id))),
  });
  expect(await t.mutation(checkpoint, { editionId: id, fence: first.fence, raw: '{}' })).toBe(
    false,
  );
  for (let n = 0; n < 3; n++) {
    const lease = (await t.mutation(claim, { editionId: id }))!;
    expect((await row(t, id)).stage).toBe('chat');
    await t.mutation(fail, { editionId: id, fence: lease.fence });
    jest.setSystemTime(Date.now() + 30001);
  }
  const failed = await row(t, id);
  expect(failed.status).toBe('failed');
  expect(failed.retries).toBe(2);
  expect(failed.story).toBeDefined();
  await t.mutation(recover, {});
  expect((await row(t, id)).status).toBe('failed');
  expect(await t.mutation(resume, { editionId: id })).toBe(true);
  expect((await row(t, id)).stage).toBe('chat');
});
test('expired claimed work consumes a retry and cannot commit with an old fence', async () => {
  const t = makeTest(),
    id = (await begin(t))!,
    lease = (await t.mutation(claim, { editionId: id }))!;
  jest.setSystemTime(Date.now() + 120001);
  expect(await t.mutation(claim, { editionId: id })).toBeNull();
  expect((await row(t, id)).retries).toBe(1);
  expect((await row(t, id)).lastError).toBe('timeout');
  expect(
    await t.mutation(checkpoint, {
      editionId: id,
      fence: lease.fence,
      raw: JSON.stringify(output(await row(t, id))),
    }),
  ).toBe(false);
  jest.setSystemTime(Date.now() + 30001);
  expect((await t.mutation(claim, { editionId: id }))?.fence).toBeGreaterThan(lease.fence);
});
test('newer successful story cannot be overwritten by a failed earlier edition', async () => {
  const t = makeTest(),
    old = (await begin(t))!;
  for (let i = 0; i < 3; i++) {
    const lease = (await t.mutation(claim, { editionId: old }))!;
    await t.mutation(fail, { editionId: old, fence: lease.fence });
    jest.setSystemTime(Date.now() + 30001);
  }
  jest.setSystemTime(new Date('2026-09-29T13:00:00Z'));
  const newer = (await begin(t, '2026-09-29'))!;
  await finish(t, newer);
  await expect(t.mutation(resume, { editionId: old })).rejects.toThrow('TOWN_DAILY_STALE_DATE');
  expect(
    (await t.run((ctx) => ctx.db.query('townDailyStoryStates').first()))?.latestEditionId,
  ).toBe(newer);
});
test('source changes before publication withdraw draft without committing story or events', async () => {
  const t = makeTest(),
    post = await forumPost(t),
    id = (await begin(t))!;
  await t.run((ctx) => ctx.db.patch(post, { text: 'Meaning has changed' }));
  expect(await t.mutation(claim, { editionId: id })).toBeNull();
  expect((await row(t, id)).status).toBe('hidden');
  expect(await t.run((ctx) => ctx.db.query('townDailyEvents').collect())).toEqual([]);
  expect(
    (await t.run((ctx) => ctx.db.query('townDailyStoryStates').first()))?.latestEditionId,
  ).toBeUndefined();
});
test('withdrawal immediately blocks descendant history and chat context, and new lineage cannot inherit withdrawn content', async () => {
  const t = makeTest(),
    u = await user(t),
    post = await forumPost(t),
    first = (await begin(t))!;
  await finish(t, first);
  jest.setSystemTime(new Date('2026-09-29T13:00:00Z'));
  const second = (await begin(t, '2026-09-29'))!;
  await finish(t, second);
  expect((await row(t, second)).sourceIds).toEqual([]);
  expect((await row(t, second)).lineageId).toEqual((await row(t, first)).lineageId);
  await t.run(async (ctx) => {
    await invalidateTownSource(ctx, 'forumPost', post);
    await ctx.db.patch(post, { visibility: 'hidden' });
  });
  expect((await u.query(getEdition, { editionId: second })).edition).toBeNull();
  expect(await t.run((ctx) => getPublishedTownContext(ctx.db, 'thu_town', 'resident:jiahao'))).toBe(
    '',
  );
  expect((await t.run((ctx) => ctx.db.query('townDailyStoryStates').first()))?.commitments).toEqual(
    [],
  );
  jest.setSystemTime(new Date('2026-09-30T13:00:00Z'));
  const third = (await begin(t, '2026-09-30'))!;
  expect((await row(t, third)).baseEditionId).toBeUndefined();
  expect((await row(t, third)).sourceIds).toEqual([]);
});
test('admin hiding a source-free edition also blocks all descendant stories', async () => {
  const t = makeTest(),
    u = await user(t),
    first = (await begin(t))!;
  await finish(t, first);
  jest.setSystemTime(new Date('2026-09-29T13:00:00Z'));
  const second = (await begin(t, '2026-09-29'))!;
  await finish(t, second);
  await t.mutation(hide, { editionId: first });
  expect((await u.query(getEdition, { editionId: second })).edition).toBeNull();
  expect(await t.run((ctx) => getPublishedTownContext(ctx.db, 'thu_town', 'resident:jiahao'))).toBe(
    '',
  );
});
test('account deletion purges private-derived history, disclosures and account links in bounded batches', async () => {
  const t = makeTest(),
    pair = await privatePair(t, 'delete'),
    first = (await begin(t))!;
  await finish(t, first);
  jest.setSystemTime(new Date('2026-09-29T13:00:00Z'));
  const second = (await begin(t, '2026-09-29'))!;
  await finish(t, second);
  let finished = false;
  for (let n = 0; n < 20; n++) {
    if (!(await t.run((ctx) => deleteTownDailyAccountBatch(ctx, pair.token)))) {
      finished = true;
      break;
    }
  }
  expect(finished).toBe(true);
  for (const id of [first, second]) {
    const run = await row(t, id);
    expect(run.status).toBe('hidden');
    expect(run.content).toBeUndefined();
    expect(run.messages).toEqual([]);
    expect(run.story).toBeUndefined();
  }
  expect(await t.run((ctx) => ctx.db.query('townDailyDisclosures').collect())).toEqual([]);
  expect(await t.run((ctx) => ctx.db.query('townDailySources').collect())).toEqual([]);
  expect(await t.run((ctx) => ctx.db.query('townDailyEvents').collect())).toEqual([]);
  expect((await t.run((ctx) => ctx.db.query('townDailyStoryStates').first()))?.commitments).toEqual(
    [],
  );
});
test('disabled generation preserves historical reads and stops in-flight model work', async () => {
  const t = makeTest(),
    u = await user(t),
    id = (await begin(t))!;
  await finish(t, id);
  delete process.env.TOWN_DAILY_ENABLED;
  expect(await u.query(getEdition, {})).toMatchObject({ enabled: false, status: 'ready' });
  jest.setSystemTime(new Date('2026-09-29T13:00:00Z'));
  expect(await begin(t, '2026-09-29')).toBeNull();
  const fetch = jest.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('unexpected network'));
  await t.action(advance, { editionId: id });
  expect(fetch).not.toHaveBeenCalled();
});
test('manual local evaluation prevents automatic editions while keeping explicit generation available', async () => {
  const names = ['TTOWN_ENV', 'TTOWN_LOCAL_PET_QA', 'TTOWN_LOCAL_MANUAL_DAILY'];
  const previous = names.map((name) => process.env[name]);
  try {
    Object.assign(process.env, {
      TTOWN_ENV: 'development',
      TTOWN_LOCAL_PET_QA: 'true',
      TTOWN_LOCAL_MANUAL_DAILY: 'true',
    });
    const t = makeTest();
    await t.mutation(trigger, {});
    await t.mutation(recover, {});
    expect(await t.run((ctx) => ctx.db.query('townDailyEditions').collect())).toEqual([]);
    expect(
      await t.mutation(generate, { universityId: 'thu_town', dateKey: '2026-09-28' }),
    ).toBeTruthy();
  } finally {
    names.forEach((name, index) => {
      if (previous[index] === undefined) delete process.env[name];
      else process.env[name] = previous[index];
    });
  }
});

test('local manual flag cannot suppress the deployed daily trigger', async () => {
  const previous = process.env.TTOWN_LOCAL_MANUAL_DAILY;
  try {
    process.env.TTOWN_LOCAL_MANUAL_DAILY = 'true';
    const t = makeTest();
    await t.mutation(trigger, {});
    expect(await t.run((ctx) => ctx.db.query('townDailyEditions').collect())).toHaveLength(1);
  } finally {
    if (previous === undefined) delete process.env.TTOWN_LOCAL_MANUAL_DAILY;
    else process.env.TTOWN_LOCAL_MANUAL_DAILY = previous;
  }
});

test('Shanghai boundary, offline trigger and strict bilingual/event validation', async () => {
  expect(dateKey(Date.parse('2026-09-28T16:00:00Z'))).toBe('2026-09-29');
  expect(cutoffForDate('2026-09-28')).toBe(Date.parse('2026-09-28T12:00:00Z'));
  expect(() => cutoffForDate('2026-02-30')).toThrow();
  const t = makeTest();
  jest.setSystemTime(new Date('2026-09-28T11:59:59Z'));
  await t.mutation(trigger, {});
  expect(await t.run((ctx) => ctx.db.query('townDailyEditions').collect())).toEqual([]);
  jest.setSystemTime(new Date('2026-09-28T12:00:00Z'));
  await t.mutation(trigger, {});
  const run = (await t.run((ctx) => ctx.db.query('townDailyEditions').first()))!;
  expect(run).toBeTruthy();
  const event = { title: '路', text: '路未定', residents: run.participants.slice(0, 1) };
  expect(() =>
    parseStory({ main: event, minor: [event, event, event], commitments: [] }, run.participants),
  ).toThrow();
  expect(() =>
    parsePaperZh(
      {
        title: '日报',
        headline: { title: '标题', paragraphs: ['正文'] },
        briefs: [{ title: '无来源', paragraphs: ['正文'] }],
      },
      0,
    ),
  ).toThrow();
  const ready = await finish(t, run._id),
    changed = structuredClone(ready.content!);
  changed.title.zh = 'changed';
  expect(() => parseTranslation(changed, ready)).toThrow('TOWN_DAILY_TRANSLATION_CHANGED_ZH');
  expect(unsafeText('wechat: private_user')).toBe(true);
  expect(unsafeText('我的身份证号码')).toBe(true);
});
test('model routing executes one call per checkpoint and never repeats published work', async () => {
  const t = makeTest(),
    id = (await begin(t))!;
  const calls: { model: string; enable_thinking: boolean; messages: { content: string }[] }[] = [];
  const fetch = jest.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
    const body = JSON.parse(init!.body as string);
    calls.push(body);
    const current = await row(t, id);
    return new Response(
      JSON.stringify({ choices: [{ message: { content: JSON.stringify(output(current)) } }] }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  });
  for (let n = 0; n < 16; n++) await t.action(advance, { editionId: id });
  expect((await row(t, id)).status).toBe('published');
  expect(calls.filter((c) => c.model === 'complex-test')).toHaveLength(4);
  expect(calls.filter((c) => c.model === 'fast-test')).toHaveLength(10);
  expect(fetch).toHaveBeenCalledTimes(14);
  expect(calls.every((call) => call.enable_thinking === false)).toBe(true);
});

test('post-cutoff pairs, cross-campus and corrupted turn/session links never enter source material', async () => {
  const t = makeTest();
  await privatePair(t, 'late', { at: cutoffForDate('2026-09-28') - 50 });
  const foreign = await privatePair(t, 'foreign');
  await t.run((ctx) => ctx.db.patch(foreign.sessionId, { universityId: 'pku_town' }));
  const corrupt = await privatePair(t, 'corrupt');
  await t.run((ctx) => ctx.db.patch(corrupt.npc, { turnId: foreign.turnId }));
  await begin(t);
  expect(await t.run((ctx) => ctx.db.query('townDailySources').collect())).toEqual([]);
});
test('public reads fail closed on deletion without an integration hook and reply-parent withdrawal cascades', async () => {
  const t = makeTest(),
    u = await user(t),
    post = await forumPost(t);
  const reply = await t.run((ctx) =>
    ctx.db.insert('forumReplies', {
      universityId: 'thu_town',
      authorToken: identity('author').tokenIdentifier,
      nickname: 'author',
      avatar: 'f1',
      requestId: 'reply',
      createdAt: cutoffForDate('2026-09-28') - 500,
      updatedAt: cutoffForDate('2026-09-28') - 500,
      edited: false,
      visibility: 'visible',
      postId: post,
      text: '散步路线等明天再聊。',
    }),
  );
  const id = (await begin(t))!;
  await finish(t, id);
  expect((await row(t, id)).sourceIds).toHaveLength(2);
  await t.run((ctx) => ctx.db.delete(reply));
  expect((await u.query(getEdition, { editionId: id })).edition).toBeNull();
  await t.run(async (ctx) => {
    await invalidateTownSource(ctx, 'forumPost', post);
    await ctx.db.patch(post, { visibility: 'hidden' });
  });
  expect((await row(t, id)).status).toBe('hidden');
  expect(
    (await t.run((ctx) => ctx.db.query('townDailySources').collect())).every((s) => !s.valid),
  ).toBe(true);
});
test('private NPC-message deletion and raw private quotations are blocked', async () => {
  const t = makeTest(),
    pair = await privatePair(t, 'privacy'),
    id = (await begin(t))!;
  let lease = (await t.mutation(claim, { editionId: id }))!;
  await t.mutation(checkpoint, {
    editionId: id,
    fence: lease.fence,
    raw: JSON.stringify(output(await row(t, id))),
  });
  lease = (await t.mutation(claim, { editionId: id }))!;
  const run = await row(t, id);
  await expect(
    t.mutation(checkpoint, {
      editionId: id,
      fence: lease.fence,
      raw: JSON.stringify({
        text: '我想邀请居民一起散步，先看看他们愿不愿意。',
        nextSpeaker: run.participants[0],
        end: false,
      }),
    }),
  ).rejects.toThrow('TOWN_DAILY_PRIVATE_QUOTATION');
  await t.run(async (ctx) => {
    await invalidateTownSource(ctx, 'privateMessage', pair.npc);
    await ctx.db.delete(pair.npc);
  });
  expect((await row(t, id)).status).toBe('hidden');
  expect(
    await t.mutation(checkpoint, {
      editionId: id,
      fence: lease.fence,
      raw: JSON.stringify(output(run)),
    }),
  ).toBe(false);
});
test('hard contribution limit and bounded direct-source validation', async () => {
  const t = makeTest(),
    id = (await begin(t))!;
  for (let n = 0; n < 16; n++) {
    const run = await row(t, id),
      lease = (await t.mutation(claim, { editionId: id }))!;
    const out =
      run.stage === 'chat'
        ? { text: '我还没有想好，暂时先听听大家。', nextSpeaker: run.participants[0], end: false }
        : output(run);
    await t.mutation(checkpoint, { editionId: id, fence: lease.fence, raw: JSON.stringify(out) });
  }
  expect((await row(t, id)).messages).toHaveLength(15);
  expect((await row(t, id)).stage).toBe('editor');
  await finish(t, id);
  // A malformed internal draft can never cause an unbounded source verification scan.
  const ids = Array(49).fill('not-an-id') as Id<'townDailySources'>[];
  expect(await t.run((ctx) => sourcesValid(ctx.db, ids, 'thu_town'))).toBe(false);
});
test('disable during an in-flight stage prevents checkpoint publication and future-date interface is rejected', async () => {
  const t = makeTest(),
    id = (await begin(t))!,
    lease = (await t.mutation(claim, { editionId: id }))!;
  delete process.env.TOWN_DAILY_ENABLED;
  expect(
    await t.mutation(checkpoint, {
      editionId: id,
      fence: lease.fence,
      raw: JSON.stringify(output(await row(t, id))),
    }),
  ).toBe(false);
  expect((await row(t, id)).stage).toBe('story');
  process.env.TOWN_DAILY_ENABLED = 'true';
  await expect(begin(t, '2026-09-29')).rejects.toThrow('TOWN_DAILY_FUTURE_DATE');
});

test('fresh sources keep entering after more than 48 lifetime dependencies; old roots still revoke descendants', async () => {
  const t = makeTest(),
    u = await user(t, 'longtime');
  const editions: Id<'townDailyEditions'>[] = [];
  let oldest: Id<'forumPosts'> | undefined;
  let previousSources: Id<'townDailySources'>[] = [];
  const start = cutoffForDate('2026-09-01');
  for (let day = 0; day < 10; day++) {
    const cutoff = start + day * 86400000,
      date = dateKey(cutoff);
    jest.setSystemTime(cutoff + 3600000);
    await t.run(async (ctx) => {
      for (let i = 0; i < 6; i++) {
        const id = await ctx.db.insert('forumPosts', {
          universityId: 'thu_town',
          authorToken: identity('longtime').tokenIdentifier,
          nickname: 'longtime',
          avatar: 'f1',
          title: '今晚散步',
          text: '今天又有人提出了一条散步路线。',
          replyCount: 0,
          requestId: `day-${day}-${i}`,
          visibility: 'visible',
          edited: false,
          createdAt: cutoff - 1000 + i,
          updatedAt: cutoff - 1000 + i,
        });
        oldest ??= id;
      }
    });
    const id = (await begin(t, date))!;
    const run = await row(t, id);
    expect(run.sourceIds).toHaveLength(6);
    expect(run.sourceIds.some((source) => previousSources.includes(source))).toBe(false);
    previousSources = run.sourceIds;
    await finish(t, id);
    editions.push(id);
  }
  expect(await t.run((ctx) => ctx.db.query('townDailySources').collect())).toHaveLength(60);
  const last = await row(t, editions[9]);
  expect(last.sourceIds).toHaveLength(6);
  expect((await u.query(getEdition, {})).edition?.id).toBe(last._id);
  await t.run(async (ctx) => {
    await invalidateTownSource(ctx, 'forumPost', oldest!);
    await ctx.db.patch(oldest!, { text: 'Edited root' });
  });
  expect((await u.query(getEdition, { editionId: last._id })).edition).toBeNull();
  expect(await t.run((ctx) => getPublishedTownContext(ctx.db, 'thu_town', 'resident:jiahao'))).toBe(
    '',
  );
});
test('account cleanup completes multiple descendant pages even after origin source withdrawal removed its use row', async () => {
  const t = makeTest(),
    pair = await privatePair(t, 'cascade'),
    first = (await begin(t))!;
  await finish(t, first);
  const editions = [first];
  for (let day = 1; day < 8; day++) {
    const cutoff = cutoffForDate('2026-09-28') + day * 86400000;
    jest.setSystemTime(cutoff + 3600000);
    const id = (await begin(t, dateKey(cutoff)))!;
    await finish(t, id);
    editions.push(id);
  }
  await t.run((ctx) => invalidateTownSource(ctx, 'privateMessage', pair.student));
  expect((await row(t, first)).status).toBe('hidden');
  expect((await row(t, editions[7])).content).toBeDefined(); // cleanup has not run yet
  let done = false;
  for (let n = 0; n < 30; n++)
    if (!(await t.run((ctx) => deleteTownDailyAccountBatch(ctx, pair.token)))) {
      done = true;
      break;
    }
  expect(done).toBe(true);
  for (const id of editions) expect((await row(t, id)).content).toBeUndefined();
  expect(await t.run((ctx) => ctx.db.query('townDailySources').collect())).toEqual([]);
});

test.each(['edit', 'delete', 'moderate'] as const)(
  'actual forum %s mutation withdraws same-transaction roots and descendants',
  async (operation) => {
    const t = makeTest(),
      reader = await user(t, 'reader'),
      post = await forumPost(t, 'author'),
      author = t.withIdentity(identity('author'));
    const first = (await begin(t))!;
    await finish(t, first);
    jest.setSystemTime(new Date('2026-09-29T13:00:00Z'));
    const second = (await begin(t, '2026-09-29'))!;
    await finish(t, second);
    if (operation === 'edit')
      await author.mutation(api.campusForum.editContent, {
        postId: post,
        title: '改过的散步提议',
        text: '今天换个方向讨论。',
      });
    else if (operation === 'delete')
      await author.mutation(api.campusForum.deleteContent, { postId: post });
    else {
      const reportId = await reader.mutation(api.campusForum.reportContent, {
        postId: post,
        reason: 'privacy',
      });
      await t
        .withIdentity(identity('admin'))
        .mutation(api.campusForum.resolveReport, { reportId, hide: true });
    }
    // No timer/scheduled cleanup was run: the source mutation itself must make all descendants unreadable.
    expect((await row(t, first)).status).toBe('hidden');
    expect((await row(t, second)).status).toBe('published');
    expect((await reader.query(getEdition, { editionId: second })).edition).toBeNull();
    expect(
      (await reader.query(list, { paginationOpts: { numItems: 20, cursor: null } })).page,
    ).toEqual([]);
    expect(
      (await t.run((ctx) => ctx.db.query('townDailyStoryStates').first()))?.commitments,
    ).toEqual([]);
  },
);
test('actual reply edit withdraws an edition and unchanged/rejected edits do not invalidate it', async () => {
  const t = makeTest(),
    post = await forumPost(t, 'author'),
    author = t.withIdentity(identity('author')),
    other = await user(t, 'other');
  jest.setSystemTime(cutoffForDate('2026-09-28') - 500);
  const reply = await author.mutation(api.campusForum.addReply, {
    postId: post,
    text: '路线还要再想想。',
    requestId: 'reply',
  });
  jest.setSystemTime(cutoffForDate('2026-09-28') + 3600000);
  const id = (await begin(t))!;
  await finish(t, id);
  await expect(
    other.mutation(api.campusForum.editContent, { postId: post, replyId: reply, text: '恶意修改' }),
  ).rejects.toThrow();
  await author.mutation(api.campusForum.editContent, {
    postId: post,
    replyId: reply,
    text: '路线还要再想想。',
  });
  expect((await row(t, id)).status).toBe('published');
  await author.mutation(api.campusForum.editContent, {
    postId: post,
    replyId: reply,
    text: '先取消这次散步。',
  });
  expect((await row(t, id)).status).toBe('hidden');
});
test('actual prepareStudentTurn gates first send, keeps historical reads/idempotent completed turns, and reserves no quota before acknowledgement', async () => {
  const t = makeTest(),
    pair = await privatePair(t, 'sender'),
    u = t.withIdentity(identity('sender'));
  const worldId = await t.run(async (ctx) => {
    const session = (await ctx.db.get(pair.sessionId))!;
    const disclosure = await ctx.db.query('townDailyDisclosures').first();
    await ctx.db.delete(disclosure!._id);
    await ctx.db.patch(pair.sessionId, { status: 'active', targetPlayerId: 'p:0' });
    await ctx.db.patch(session.worldId, {
      nextId: 2,
      players: [
        { id: 'p:0', lastInput: 1, position: { x: 1, y: 1 }, facing: { dx: 0, dy: 1 }, speed: 0 },
        {
          id: 'p:1',
          human: pair.token,
          lastInput: 1,
          position: { x: 1, y: 2 },
          facing: { dx: 0, dy: 1 },
          speed: 0,
        },
      ],
      agents: [{ id: 'a:0', playerId: 'p:0' }],
    });
    const engineId = await ctx.db.insert('engines', { running: true, generationNumber: 1 });
    await ctx.db.insert('worldStatus', {
      worldId: session.worldId,
      engineId,
      universityId: 'thu_town',
      isDefault: true,
      status: 'running',
      lastViewed: Date.now(),
    });
    await ctx.db.insert('playerDescriptions', {
      worldId: session.worldId,
      playerId: 'p:0',
      name: '嘉豪',
      character: 'resident-jiahao-v1',
      description: 'Resident',
      governanceRole: 'resident:jiahao',
      universityId: 'thu_town',
    });
    return session.worldId;
  });
  expect(
    await u.query(api.campusNpcChats.listMessages, { sessionId: pair.sessionId }),
  ).toHaveLength(2);
  await expect(
    u.mutation(api.campusNpcChats.startSession, {
      worldId,
      npcRole: 'resident:jiahao',
      targetPlayerId: 'p:0',
    }),
  ).resolves.toBeTruthy();
  const existing = (await t.run((ctx) => ctx.db.get(pair.turnId)))!;
  expect(
    await t.mutation(internal.campusNpcChats.prepareStudentTurn, {
      sessionId: pair.sessionId,
      studentToken: pair.token,
      universityId: 'thu_town',
      requestId: existing.requestId,
      text: existing.studentText,
    }),
  ).toMatchObject({ status: 'completed', shouldGenerate: false });
  const args = {
    sessionId: pair.sessionId,
    studentToken: pair.token,
    universityId: 'thu_town',
    requestId: 'new-send',
    text: '今天想聊聊小镇的散步计划。',
  };
  await expect(t.mutation(internal.campusNpcChats.prepareStudentTurn, args)).rejects.toThrow(
    'TOWN_CHAT_DISCLOSURE_REQUIRED',
  );
  expect(await t.run((ctx) => ctx.db.query('campusUserDailyQuotas').collect())).toEqual([]);
  expect(await t.run((ctx) => ctx.db.query('campusNpcChatMessages').collect())).toHaveLength(2);
  await u.mutation(acknowledge, { version });
  jest.setSystemTime(Date.now() + 1);
  const prepared = await t.mutation(internal.campusNpcChats.prepareStudentTurn, args);
  expect(prepared).toMatchObject({ status: 'pending', shouldGenerate: true });
  expect(await t.run((ctx) => ctx.db.query('campusNpcChatMessages').collect())).toHaveLength(3);
  expect(await t.run((ctx) => ctx.db.query('campusUserDailyQuotas').collect())).toHaveLength(1);
  // Neither the earlier pair nor user-written notes become eligible after acknowledgement.
  const edition = (await begin(t))!;
  expect((await row(t, edition)).sourceIds).toEqual([]);
});
test('actual account-deletion job purges descendant content before removing the profile and later removes private notes/history', async () => {
  const t = makeTest(),
    pair = await privatePair(t, 'actual-delete'),
    first = (await begin(t))!;
  await finish(t, first);
  jest.setSystemTime(new Date('2026-09-29T13:00:00Z'));
  const second = (await begin(t, '2026-09-29'))!;
  await finish(t, second);
  const jobId = await t.run((ctx) =>
    ctx.db.insert('campusAccountDeletionJobs', {
      clerkUserId: 'actual-delete',
      tokenIdentifier: pair.token,
      email: identity('actual-delete').email,
      universityId: 'thu_town',
      nicknameSnapshot: 'actual-delete',
      status: 'processing',
      phase: 'coreIdentity',
      playerIds: [],
      playerRefs: [],
      retryCount: 0,
      requestedAt: Date.now(),
      clerkDeletedAt: Date.now(),
      updatedAt: Date.now(),
    }),
  );
  let completed = false;
  for (let i = 0; i < 100; i++) {
    await t.mutation(internal.campusAccountDeletion.runAccountDeletionBatch, { jobId });
    const state = await t.run(async (ctx) => ({
      job: await ctx.db.get(jobId),
      profile: await ctx.db
        .query('studentProfiles')
        .withIndex('byTokenIdentifier', (q) => q.eq('tokenIdentifier', pair.token))
        .first(),
      last: await ctx.db.get(second),
    }));
    expect(state.job?.status).not.toBe('failed');
    if (!state.profile) expect(state.last?.content).toBeUndefined();
    if (!state.job) {
      completed = true;
      break;
    }
  }
  expect(completed).toBe(true);
  for (const id of [first, second]) expect((await row(t, id)).content).toBeUndefined();
  const leftovers = await t.run(async (ctx) => ({
    sources: await ctx.db.query('townDailySources').collect(),
    disclosures: await ctx.db.query('townDailyDisclosures').collect(),
    notes: await ctx.db.query('campusNpcMemories').collect(),
    messages: await ctx.db.query('campusNpcChatMessages').collect(),
    events: await ctx.db.query('townDailyEvents').collect(),
  }));
  expect(leftovers).toEqual({ sources: [], disclosures: [], notes: [], messages: [], events: [] });
});

test('publication transaction failures consume at most two retries without re-running successful model stages', async () => {
  const t = makeTest(),
    id = (await begin(t))!;
  for (let i = 0; i < 20; i++) {
    const run = await row(t, id);
    if (run.stage === 'publish') break;
    const lease = (await t.mutation(claim, { editionId: id }))!;
    await t.mutation(checkpoint, {
      editionId: id,
      fence: lease.fence,
      raw: JSON.stringify(output(run)),
    });
  }
  expect(await row(t, id)).toMatchObject({ stage: 'publish', factualReviewPassed: true });
  await t.run((ctx) => ctx.db.patch(id, { content: undefined })); // simulate a broken publication precondition
  const fetch = jest
    .spyOn(globalThis, 'fetch')
    .mockRejectedValue(new Error('must not repeat model stages'));
  for (let i = 0; i < 3; i++) {
    await t.action(advance, { editionId: id });
    jest.setSystemTime(Date.now() + 30001);
  }
  expect(await row(t, id)).toMatchObject({ stage: 'publish', status: 'failed', retries: 2 });
  expect((await row(t, id)).paperZh).toBeDefined();
  expect(await t.run((ctx) => ctx.db.query('townDailyEvents').collect())).toEqual([]);
  expect(
    (await t.run((ctx) => ctx.db.query('townDailyStoryStates').first()))?.latestEditionId,
  ).toBeUndefined();
  expect(fetch).not.toHaveBeenCalled();
});

test.each([
  ['Chat completion timed out after 75000ms. private details', 'timeout'],
  ['AbortError: secret body', 'timeout'],
  ['Chat completion failed with code 401. secret body', 'provider'],
  ['LLM returned invalid JSON. private text', 'invalid_output'],
  ['Uncaught Error: TOWN_DAILY_TRANSLATION_CHANGED_ZH', 'invalid_output'],
  ['Uncaught Error: TOWN_DAILY_PRIVATE_QUOTATION private text', 'private_quotation'],
  ['Uncaught Error: TOWN_DAILY_FACTUAL_REVIEW_REJECTED private text', 'factual_mismatch'],
  ['Uncaught Error: TOWN_DAILY_FACTUAL_REVIEW_INVALID private text', 'invalid_output'],
  ['unknown provider response with personal data', 'provider'],
])('sanitizes failure %s to only %s', (message, code) => {
  expect(classifyTownDailyFailure(new Error(message))).toBe(code);
});
test.each(['provider', 'invalid_output', 'private_quotation'] as const)(
  'action persists only sanitized %s failure code',
  async (code) => {
    const t = makeTest();
    if (code === 'private_quotation') await privatePair(t, 'quotation-source');
    const id = (await begin(t))!;
    if (code === 'private_quotation') {
      const lease = (await t.mutation(claim, { editionId: id }))!;
      await t.mutation(checkpoint, {
        editionId: id,
        fence: lease.fence,
        raw: JSON.stringify(output(await row(t, id))),
      });
    }
    jest.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      if (code === 'provider') return new Response('secret-provider-body', { status: 401 });
      const run = await row(t, id);
      const content =
        code === 'invalid_output'
          ? 'secret malformed json'
          : JSON.stringify({
              text: '我想邀请居民一起散步，先看看他们愿不愿意。',
              nextSpeaker: run.participants[0],
              end: false,
            });
      return new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 });
    });
    await t.action(advance, { editionId: id });
    const failed = await row(t, id);
    expect(failed.lastError).toBe(code);
    expect(failed.retries).toBe(code === 'provider' ? 0 : 1);
    if (code === 'provider') expect(failed.status).toBe('failed');
    const audits = await t.run((ctx) => ctx.db.query('townDailyAudit').collect());
    expect(JSON.stringify(audits)).not.toMatch(
      /secret-provider-body|secret malformed json|我想邀请居民/,
    );
  },
);
test('actual request deadline stores timeout without retaining provider error text', async () => {
  const t = makeTest(),
    id = (await begin(t))!;
  let reached!: () => void;
  const requested = new Promise<void>((resolve) => {
    reached = resolve;
  });
  jest.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
    reached();
    return new Promise<Response>((_resolve, reject) =>
      init!.signal!.addEventListener('abort', () => reject(new Error('secret provider text')), {
        once: true,
      }),
    );
  });
  const pending = t.action(advance, { editionId: id });
  await requested;
  await jest.advanceTimersByTimeAsync(75001);
  await pending;
  expect(await row(t, id)).toMatchObject({
    lastError: 'timeout',
    retries: 1,
    status: 'generating',
  });
});

test('forum material preserves student game authorship and requests without transferring goals to NPCs', async () => {
  const t = makeTest(),
    post = await forumPost(t, '灯匠');
  await t.run((ctx) =>
    ctx.db.patch(post, { title: '我的台灯请求', text: '我想找一盏台灯，想问问摆摆有没有建议。' }),
  );
  const id = (await begin(t))!,
    run = await row(t, id);
  const source = (await t.run((ctx) => ctx.db.get(run.sourceIds[0])))!;
  expect(JSON.parse(source.material)).toMatchObject({
    authorType: 'student',
    nickname: '灯匠',
    sourceKind: 'forumPost',
    text: '我想找一盏台灯，想问问摆摆有没有建议。',
  });
  for (const stage of ['story', 'chat', 'editor'] as const) {
    const prompt = await t.run((ctx) => buildTownPrompt(ctx.db, { ...run, stage }));
    expect(prompt.system).toContain('PRESERVE PLAYER AGENCY');
    expect(prompt.system).toContain("never transfer a student's goal or possessions to a resident");
    expect(prompt.system).toContain('Residents do not automatically post or reply');
  }
  const lease = (await t.mutation(claim, { editionId: id }))!;
  const event = {
    title: '台灯讨论',
    text: '摆摆离开后在公开帖补一句，说明自己的方案。',
    residents: [run.participants[0]],
  };
  await expect(
    t.mutation(checkpoint, {
      editionId: id,
      fence: lease.fence,
      raw: JSON.stringify({ main: event, minor: [], commitments: [] }),
    }),
  ).rejects.toThrow('TOWN_DAILY_INVENTED_FORUM_ACTION');
  expect((await row(t, id)).story).toBeUndefined();
});
test.each([
  ['摆摆离开后在公开帖补一句，大家继续讨论。', 'TOWN_DAILY_INVENTED_FORUM_ACTION'],
  ['我在论坛回复了这条提议。', 'TOWN_DAILY_INVENTED_FORUM_ACTION'],
  ['Baibai later replied to the forum thread.', 'TOWN_DAILY_INVENTED_FORUM_ACTION'],
  ['灯匠已经答应了明天参加。', 'TOWN_DAILY_PLAYER_AGENCY'],
  ['The student agreed to bring the lamp.', 'TOWN_DAILY_PLAYER_AGENCY'],
  ['系统已经发送了方案文件。', 'TOWN_DAILY_PLAYER_AGENCY'],
])('rejects invented authored action: %s', (text, code) => {
  expect(() => assertTownAgency({ text }, ['灯匠'])).toThrow(code);
  expect(classifyTownDailyFailure(new Error(code))).toBe('invalid_output');
});
test('discussion of a student request remains valid and translation explicitly allows English', async () => {
  expect(() =>
    assertTownAgency(
      { text: '灯匠在公开帖里提出想找台灯。摆摆觉得先问清楚用途更合适，尚未得到回应。' },
      ['灯匠'],
    ),
  ).not.toThrow();
  const t = makeTest(),
    id = (await begin(t))!;
  const run = await row(t, id);
  const prompt = await t.run((ctx) => buildTownPrompt(ctx.db, { ...run, stage: 'translate' }));
  expect(prompt.system).toContain('Return English prose');
  expect(prompt.system).not.toContain('All zh text must be Chinese');
});

test.each([
  ['他在论坛里要求的数据和承重报告都没出现。', 'TOWN_DAILY_INVENTED_FORUM_ACTION'],
  [
    'The reports Sherlock Holmes requested on the forum never appeared.',
    'TOWN_DAILY_INVENTED_FORUM_ACTION',
  ],
  ['马斯克已经把报告上传到服务器。', 'TOWN_DAILY_PLAYER_AGENCY'],
])(
  'an unsupported channel/software action never becomes saved fictional evidence: %s',
  async (text, code) => {
    const t = makeTest(),
      id = (await begin(t))!;
    const run = await row(t, id),
      lease = (await t.mutation(claim, { editionId: id }))!;
    expect(run.sourceIds).toEqual([]);
    await expect(
      t.mutation(checkpoint, {
        editionId: id,
        fence: lease.fence,
        raw: JSON.stringify({
          main: { title: '承重报告', text, residents: [run.participants[0]] },
          minor: [],
          commitments: [],
        }),
      }),
    ).rejects.toThrow(code);
    expect((await row(t, id)).story).toBeUndefined();
    expect(await t.run((ctx) => ctx.db.query('townDailyEvents').collect())).toEqual([]);
  },
);

const daily29Title = '福尔摩斯查桌腿　唐蜜举板议排练';
async function recordDaily29Fixture(t: Test, id: Id<'townDailyEditions'>) {
  const participants = [
    'resident:elon-musk',
    'resident:sherlock-holmes',
    'resident:linxing',
    'resident:tangmi',
  ];
  await t.run((ctx) => ctx.db.patch(id, { participants, nextSpeaker: participants[0] }));
  const lease = (await t.mutation(claim, { editionId: id }))!;
  await t.mutation(checkpoint, {
    editionId: id,
    fence: lease.fence,
    raw: JSON.stringify({
      main: {
        title: '承诺未兑现',
        text: '福尔摩斯检查了桌腿。马斯克承诺两日未兑现，桌腿仍为普通钢管。',
        residents: participants.slice(0, 2),
      },
      minor: [
        {
          title: '排练道具',
          text: '唐蜜在仓库举起一块板向社员比划，还没决定是否带去排练。',
          residents: ['resident:tangmi'],
        },
      ],
      commitments: ['排练的测试尚未进行。'],
    }),
  });
  for (let i = 0; i < 10; i++) {
    const run = await row(t, id),
      chat = (await t.mutation(claim, { editionId: id }))!;
    if (i === 9) expect(run.nextSpeaker).toBe('resident:tangmi');
    await t.mutation(checkpoint, {
      editionId: id,
      fence: chat.fence,
      raw: JSON.stringify({
        text:
          i === 9
            ? '明天排练我就带它去试试，今天只是举起来比划了一下。'
            : `我留着第${i + 1}个想法，先听其他居民的看法。`,
        nextSpeaker: i === 8 ? 'resident:tangmi' : participants[(i + 1) % participants.length],
        end: i === 9,
      }),
    });
  }
  return row(t, id);
}
function daily29Paper(briefTitle: string, briefText: string) {
  return {
    title: daily29Title,
    headline: {
      title: daily29Title,
      subtitle: '马斯克承诺两日未兑现，桌腿仍为普通钢管',
      paragraphs: ['福尔摩斯检查了桌腿。', '夜聊中唐蜜决定明天带板去排练试试。'],
    },
    briefs: [{ title: briefTitle, paragraphs: [briefText] }],
  };
}
function daily29English(run: Doc<'townDailyEditions'>) {
  const title = 'Sherlock Holmes checks the table legs; Tangmi discusses rehearsal';
  return {
    title,
    headline: {
      title,
      subtitle:
        "Elon Musk's promise has remained unfulfilled for two days; the legs are still ordinary steel pipes.",
      paragraphs: [
        'Sherlock Holmes checked the table legs.',
        'During Night Chat, Tangmi decided to take the board to rehearsal to try tomorrow.',
      ],
    },
    briefs: [
      {
        title: 'Tangmi plans to try the board at rehearsal',
        paragraphs: [
          'Earlier, Tangmi held up the board in the warehouse and had not decided whether to take it. In Night Chat, she decided to try it at rehearsal tomorrow; the test has not happened.',
        ],
      },
    ],
    messages: run.messages.map((m, i) => ({
      residentKey: m.residentKey,
      text:
        i === 9
          ? 'I will take it to try at rehearsal tomorrow. Today I only held it up and gestured with it.'
          : `I will keep idea number ${i + 1} and hear the other residents first.`,
    })),
  };
}

test('NPC elapsed-time wording remains advisory and retains the translation request count', async () => {
  const t = makeTest(),
    id = (await begin(t))!;
  await recordDaily29Fixture(t, id);
  const editor = (await t.mutation(claim, { editionId: id }))!;
  await t.mutation(checkpoint, {
    editionId: id,
    fence: editor.fence,
    raw: JSON.stringify(daily29Paper('唐蜜计划明日试板', '唐蜜计划明天去排练试试。')),
  });
  const wrong = daily29English(await row(t, id));
  wrong.headline.subtitle =
    "Elon Musk's two-day promise unfulfilled, table legs remain ordinary steel pipes";
  const fetch = jest
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async () => modelResponse(wrong));
  await t.action(advance, { editionId: id });
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(await row(t, id)).toMatchObject({
    stage: 'verify',
    complexStageAttempts: { translate: 1 },
  });
  expect((await row(t, id)).content).toBeDefined();
  expect((await row(t, id)).factualReviewPassed).toBeUndefined();
});

test.each([
  {
    caseId: 'stale-undecided-brief',
    title: '唐蜜尚未决定带板',
    text: '唐蜜还没有决定是否把板带去排练。',
    enTitle: 'Tangmi has not decided on the board',
    enText: 'She has not decided whether to bring the board into rehearsal.',
    issue:
      'The brief treats an earlier undecided plan as current despite Tangmi later deciding to try the board tomorrow.',
  },
  {
    caseId: 'planned-test-as-completed-heading',
    title: '唐蜜举板试透明',
    text: '唐蜜在仓库举起一块板向社员比划。',
    enTitle: 'Tangmi holds up a board to test transparency',
    enText: 'Tangmi held up a board and gestured with it in the warehouse.',
    issue:
      'The brief heading claims a transparency test was performed; only holding up the board happened and the test is planned for tomorrow.',
  },
])(
  'a factual rejection for $caseId stays private and a revised chronology can publish',
  async ({ title, text, enTitle, enText, issue }) => {
    // The verdict is a controlled semantic-review response, not a claim that a mock
    // can evaluate prose. This exercises the actual saved-record/revision boundary.
    const t = makeTest(),
      reader = await user(t),
      id = (await begin(t))!;
    const recorded = await recordDaily29Fixture(t, id);
    const editor = (await t.mutation(claim, { editionId: id }))!;
    await t.mutation(checkpoint, {
      editionId: id,
      fence: editor.fence,
      raw: JSON.stringify(daily29Paper(title, text)),
    });
    const translating = await row(t, id),
      translated = daily29English(translating);
    translated.briefs[0] = { title: enTitle, paragraphs: [enText] };
    const translate = (await t.mutation(claim, { editionId: id }))!;
    await t.mutation(checkpoint, {
      editionId: id,
      fence: translate.fence,
      raw: JSON.stringify(translated),
    });
    const fetch = jest
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async () => modelResponse({ supported: false, issues: [issue] }));
    await t.action(advance, { editionId: id });
    const request = JSON.parse(String(fetch.mock.calls[0][1]!.body));
    const evidence = JSON.parse(request.messages[1].content);
    expect(evidence.events).toEqual(recorded.story);
    expect(evidence.recordedNightChat.messages).toEqual(recorded.messages);
    expect(evidence.sourceMaterial).toEqual([]);
    expect(evidence.edition.briefs[0].title.zh).toBe(title);
    expect(await row(t, id)).toMatchObject({
      stage: 'editor',
      factualRevisions: 1,
      complexStageAttempts: { verify: 1 },
    });
    expect(await reader.query(getEdition, { editionId: id })).toMatchObject({ edition: null });
    expect(await t.run((ctx) => ctx.db.query('townDailyEvents').collect())).toEqual([]);
    fetch.mockImplementation(async () => {
      const run = await row(t, id);
      return modelResponse(
        run.stage === 'editor'
          ? daily29Paper(
              '唐蜜计划明日试板',
              '唐蜜先前还没决定是否带板。夜聊时她决定明天带去排练试试，测试尚未进行。',
            )
          : run.stage === 'translate'
            ? daily29English(run)
            : factualVerdict(run),
      );
    });
    await t.action(advance, { editionId: id });
    await t.action(advance, { editionId: id });
    await t.action(advance, { editionId: id });
    expect(await row(t, id)).toMatchObject({
      stage: 'publish',
      factualReviewPassed: true,
      complexStageAttempts: { editor: 1, translate: 1, verify: 2 },
    });
    expect((await row(t, id)).story).toEqual(recorded.story);
    expect((await row(t, id)).messages).toEqual(recorded.messages);
    await t.action(advance, { editionId: id });
    expect(await reader.query(getEdition, { editionId: id })).toMatchObject({ status: 'ready' });
    expect(fetch).toHaveBeenCalledTimes(4);
  },
);

test('blank or null optional editorial fields normalize to absent, while required or unsafe text still fails', () => {
  const paper = {
    title: '居民围坐商新路　众人未决待明朝',
    headline: {
      title: '居民围坐商新路　众人未决待明朝',
      kicker: '',
      subtitle: null,
      paragraphs: ['居民讨论了明天的计划。'],
    },
    briefs: [],
  };
  expect(parsePaperZh(paper, 0).headline).toEqual({
    title: '居民围坐商新路　众人未决待明朝',
    paragraphs: ['居民讨论了明天的计划。'],
  });
  expect(() => parsePaperZh({ ...paper, title: '' }, 0)).toThrow();
  expect(() =>
    parsePaperZh({ ...paper, headline: { ...paper.headline, kicker: '微信号是123456789' } }, 0),
  ).toThrow();
});

test('English-only model output preserves Chinese by construction and validates speaker order and paragraph counts', async () => {
  const t = makeTest(),
    id = (await begin(t))!;
  const run = await row(t, id);
  run.paperZh = {
    title: '谁来试试？',
    headline: { title: '先试十分钟', paragraphs: ['“十分钟。”他这样说。'] },
    briefs: [],
  };
  run.messages = [{ residentKey: run.participants[0], text: '先看看吧。' }];
  const translated = {
    title: 'Who will try?',
    headline: { title: 'A ten-minute trial', paragraphs: ['He asked for ten minutes.'] },
    briefs: [],
    messages: [{ residentKey: run.participants[0], text: 'Let us see.' }],
  };
  const parsed = parseEnglishTranslation(translated, run);
  expect(parsed.headline.paragraphs.zh).toEqual(run.paperZh.headline.paragraphs);
  expect(parsed.messages[0].text.zh).toBe(run.messages[0].text);
  expect(() =>
    parseEnglishTranslation(
      { ...translated, messages: [{ residentKey: run.participants[1], text: 'Let us see.' }] },
      run,
    ),
  ).toThrow();
  expect(() =>
    parseEnglishTranslation(
      { ...translated, headline: { ...translated.headline, paragraphs: [] } },
      run,
    ),
  ).toThrow();
});

// These are ordinary dialogue, not address data or requests to keep a secret.
test('privacy filtering distinguishes everyday English verbs from contact details and confidentiality', () => {
  for (const text of [
    'Try to address this need.',
    'I am not scrolling my phone.',
    'My sketch is on my phone: solar sensor arrays, eliminating wiring costs.',
    'I saved the drawing on my mobile: it is still a draft.',
    "We should address Xiaohé's problem.",
    "Don't tell me to stop blinking.",
    '别告诉我又要改需求。',
  ])
    expect(unsafeText(text)).toBe(false);
  for (const text of [
    'Her address is 12 Example Road',
    'Address: 12 Example Road',
    'Phone: 12345678',
    'Phone: +86 138 0013 8000',
    'My phone number is private',
    'My home address: 12 Example Road',
    "Don't tell anyone what I said",
    '不要告诉别人',
    'This is confidential',
    'student@example.com',
    '13800138000',
  ])
    expect(unsafeText(text)).toBe(true);
});

test.each([
  '刚才扒了一圈小禾的历史帖，全是情绪宣泄。',
  '我把这个帖子发给小禾确认。',
  "I scraped Xiaohe's historical posts to find preferences.",
  'Jiahao sent the results to Xiaohe.',
])('rejects invented player-history access or outbound contact: %s', (text) => {
  expect(() => assertTownAgency({ text }, ['小禾'])).toThrow('TOWN_DAILY_PLAYER_AGENCY');
});

test('all selected residents get an opening turn even when the model repeatedly chooses itself', async () => {
  const t = makeTest(),
    id = (await begin(t))!;
  let run = await row(t, id);
  let lease = (await t.mutation(claim, { editionId: id }))!;
  await t.mutation(checkpoint, {
    editionId: id,
    fence: lease.fence,
    raw: JSON.stringify(output(run)),
  });
  for (let i = 0; i < run.participants.length; i++) {
    run = await row(t, id);
    lease = (await t.mutation(claim, { editionId: id }))!;
    await t.mutation(checkpoint, {
      editionId: id,
      fence: lease.fence,
      raw: JSON.stringify({
        text: '我想先听听其他人的看法。',
        nextSpeaker: run.participants[0],
        end: false,
      }),
    });
  }
  run = await row(t, id);
  expect(new Set(run.messages.map((m) => m.residentKey))).toEqual(new Set(run.participants));
});

test('readable chapter titles normalize whitespace and share one canonical headline', () => {
  for (const title of [
    '嘉豪今天找台灯',
    '嘉豪研究AI灯，醒姐问根由',
    '第一回 嘉豪改码寻台灯 醒姐挑错问根由',
  ])
    expect(parseChapterTitle(title)).toBe(title.replace(/\s+/gu, '　'));
  for (const title of ['', '中'.repeat(101), '微信号是123456789'])
    expect(() => parseChapterTitle(title)).toThrow('TOWN_DAILY_CHAPTER_TITLE');
  const paper = parsePaperZh(
    {
      title: '今天的讨论',
      headline: { title: '另一个可读标题', paragraphs: ['讨论尚无结论。'] },
      briefs: [],
    },
    0,
  );
  expect(paper.headline.title).toBe(paper.title);
  expect(paper.headline.paragraphs).toEqual(['讨论尚无结论。']);
  expect(classifyTownDailyFailure(new Error('TOWN_DAILY_CHAPTER_TITLE'))).toBe('invalid_output');
});

test('local title normalization preserves the article and publishes without another AI request', async () => {
  const t = makeTest(),
    id = (await begin(t))!;
  const speaker = (await row(t, id)).participants[0];
  await t.run((ctx) =>
    ctx.db.patch(id, {
      stage: 'editor',
      story: {
        main: { title: '散步', text: '居民围坐讨论散步路线，尚未选定。', residents: [speaker] },
        minor: [],
        commitments: [],
      },
      messages: Array.from({ length: 10 }, () => ({
        residentKey: speaker,
        text: '明天再聊。',
      })),
    }),
  );
  let attempts = 0;
  jest.spyOn(globalThis, 'fetch').mockImplementation(async () => {
    const run = await row(t, id);
    const response =
      run.stage === 'editor' && attempts++ === 0
        ? { ...(output(run) as object), title: '这不是章回标题' }
        : output(run);
    return new Response(
      JSON.stringify({ choices: [{ message: { content: JSON.stringify(response) } }] }),
      { status: 200 },
    );
  });
  await t.action(advance, { editionId: id });
  expect(await row(t, id)).toMatchObject({ stage: 'translate', retries: 0 });
  expect(attempts).toBe(1); // One editor request, no AI formatting repair.
  expect((await row(t, id)).complexStageAttempts?.titleRepair ?? 0).toBe(0);
  expect((await row(t, id)).paperZh?.headline.paragraphs).toEqual([
    '居民围坐讨论散步的路线。',
    '大家尚未决定走哪里，明天继续。',
  ]);
  jest.setSystemTime(Date.now() + 31_000);
  for (let i = 0; i < 3; i++) await t.action(advance, { editionId: id });
  const published = await row(t, id);
  expect({ status: published.status, stage: published.stage, error: published.lastError }).toEqual({
    status: 'published',
    stage: 'publish',
    error: undefined,
  });
  expect(published.content!.headline.title).toEqual(published.content!.title);
  expect(parseChapterTitle(published.content!.title.zh)).toBe(published.content!.title.zh);
});

test.each(['translate', 'publish'] as const)(
  'unpublished %s format rewinds retain known editor and title budgets without rerunning the story',
  async (stage) => {
    const t = makeTest(),
      id = (await begin(t))!;
    await t.run((ctx) =>
      ctx.db.patch(id, {
        stage,
        complexStageAttempts: { story: 1, editor: 2, translate: 2, verify: 0, titleRepair: 1 },
        providerAttempts: 2,
        titleRepairAttempts: 1,
        paperZh: {
          title: '',
          headline: { title: '旧标题', paragraphs: ['旧正文'] },
          briefs: [],
        },
      }),
    );
    const lease = await t.mutation(claim, { editionId: id });
    expect(lease!.prompt.system).toContain('short readable Chinese heading');
    expect(await row(t, id)).toMatchObject({ stage: 'editor', requestStarted: true });
    expect((await row(t, id)).paperZh).toBeUndefined();
    expect((await row(t, id)).complexStageAttempts).toEqual({
      story: 1,
      editor: 2,
      translate: 2,
      verify: 0,
      titleRepair: 1,
    });
    expect((await row(t, id)).providerAttempts).toBe(2);
    expect(
      await t.mutation(internal.townDaily.reserveRequest, {
        editionId: id,
        fence: lease!.fence,
        kind: 'title',
      }),
    ).toBe(false);
    expect(
      await t.mutation(internal.townDaily.reserveRequest, {
        editionId: id,
        fence: lease!.fence,
        kind: 'primary',
      }),
    ).toBe(true);
    expect((await row(t, id)).complexStageAttempts!.editor).toBe(3);
  },
);

const modelResponse = (content: unknown) =>
  new Response(
    JSON.stringify({
      choices: [{ message: { content: JSON.stringify(content) } }],
    }),
    { status: 200 },
  );

test('real Daily action uses all four same-plan candidates and reserves every physical attempt', async () => {
  process.env.LLM_BILLING_MODE = 'token_plan';
  const t = makeTest(),
    id = (await begin(t))!;
  const models: string[] = [];
  const fetch = jest.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    expect(String(url)).toContain('token-plan.cn-beijing.maas.aliyuncs.com');
    const body = JSON.parse(String(init!.body));
    models.push(body.model);
    expect((await row(t, id)).providerAttempts).toBe(models.length);
    if (body.model === 'glm-5.3') {
      expect(body.enable_thinking).toBe(true);
      expect(body.reasoning_effort).toBe('low');
    }
    if (models.length < 4) return new Response('temporary unavailable', { status: 503 });
    return modelResponse(output(await row(t, id)));
  });
  await t.action(advance, { editionId: id });
  expect(models).toEqual(['qwen3.8-max', 'deepseek-v4-pro', 'glm-5.3', 'qwen3.8-flash']);
  expect(fetch).toHaveBeenCalledTimes(4);
  expect(await row(t, id)).toMatchObject({ stage: 'chat', retries: 0, providerAttempts: 0 });
});

test('four failed physical requests exhaust the stage; durable and manual retries cannot multiply the budget', async () => {
  process.env.LLM_BILLING_MODE = 'token_plan';
  const t = makeTest(),
    id = (await begin(t))!;
  const fetch = jest
    .spyOn(globalThis, 'fetch')
    .mockResolvedValue(new Response('temporary', { status: 503 }));
  await t.action(advance, { editionId: id });
  expect(await row(t, id)).toMatchObject({ stage: 'story', status: 'failed', providerAttempts: 4 });
  jest.setSystemTime(Date.now() + 180_000);
  await t.action(advance, { editionId: id });
  await expect(t.mutation(resume, { editionId: id })).rejects.toThrow('TOWN_DAILY_REQUEST_LIMIT');
  expect(fetch).toHaveBeenCalledTimes(4);
});

test('lease loss retains reservations and resumes at the remaining fallback candidates', async () => {
  process.env.LLM_BILLING_MODE = 'token_plan';
  const t = makeTest(),
    id = (await begin(t))!;
  const lease = (await t.mutation(claim, { editionId: id }))!;
  for (let i = 0; i < 2; i++)
    expect(
      await t.mutation(internal.townDaily.reserveRequest, {
        editionId: id,
        fence: lease.fence,
        kind: 'primary',
      }),
    ).toBe(true);
  jest.setSystemTime(Date.now() + 120_001);
  expect(await t.mutation(claim, { editionId: id })).toBeNull();
  expect(
    await t.mutation(internal.townDaily.reserveRequest, {
      editionId: id,
      fence: lease.fence,
      kind: 'primary',
    }),
  ).toBe(false);
  jest.setSystemTime(Date.now() + 30_001);
  const models: string[] = [];
  jest.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
    models.push(JSON.parse(String(init!.body)).model);
    return models.length === 1
      ? new Response('temporary', { status: 503 })
      : modelResponse(output(await row(t, id)));
  });
  await t.action(advance, { editionId: id });
  expect(models).toEqual(['glm-5.3', 'qwen3.8-flash']);
  expect((await row(t, id)).stage).toBe('chat');
});

test('legacy records conservatively count earlier durable retries toward the new limit', async () => {
  process.env.LLM_BILLING_MODE = 'token_plan';
  const t = makeTest(),
    id = (await begin(t))!;
  await t.run((ctx) =>
    ctx.db.patch(id, {
      complexStageAttempts: undefined,
      providerAttempts: undefined,
      titleRepairAttempts: undefined,
      retries: 2,
    }),
  );
  const models: string[] = [];
  jest.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
    models.push(JSON.parse(String(init!.body)).model);
    return new Response('temporary', { status: 503 });
  });
  await t.action(advance, { editionId: id });
  expect(models).toEqual(['glm-5.3', 'qwen3.8-flash']);
  expect(await row(t, id)).toMatchObject({ status: 'failed', providerAttempts: 4 });
});

test.each(['hide', 'replace-lease'] as const)(
  'source withdrawal or stale lease stops fallback before another request: %s',
  async (mode) => {
    process.env.LLM_BILLING_MODE = 'token_plan';
    const t = makeTest(),
      id = (await begin(t))!;
    const fetch = jest.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      const run = await row(t, id);
      if (mode === 'hide') await t.mutation(hide, { editionId: id });
      else await t.mutation(fail, { editionId: id, fence: run.leaseFence });
      return new Response('temporary', { status: 503 });
    });
    await t.action(advance, { editionId: id });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect((await row(t, id)).content).toBeUndefined();
    expect((await row(t, id)).providerAttempts).toBe(1);
  },
);

test('title repair is reserved once per logical editor stage, including after durable retry', async () => {
  const t = makeTest(),
    id = (await begin(t))!;
  const story = output(await row(t, id)) as NonNullable<Doc<'townDailyEditions'>['story']>;
  await t.run((ctx) => ctx.db.patch(id, { stage: 'editor', story }));
  const lease = (await t.mutation(claim, { editionId: id }))!;
  const args = { editionId: id, fence: lease.fence, kind: 'title' as const };
  expect(await t.mutation(internal.townDaily.reserveRequest, args)).toBe(true);
  expect(await t.mutation(internal.townDaily.reserveRequest, args)).toBe(false);
  await t.mutation(fail, { editionId: id, fence: lease.fence });
  jest.setSystemTime(Date.now() + 30_001);
  const retry = (await t.mutation(claim, { editionId: id }))!;
  expect(await t.mutation(internal.townDaily.reserveRequest, { ...args, fence: retry.fence })).toBe(
    false,
  );
  expect((await row(t, id)).titleRepairAttempts).toBe(1);
});

test('explicit task overrides stay pinned and authentication failures stop immediately', async () => {
  process.env.LLM_BILLING_MODE = 'token_plan';
  process.env.LLM_TOWN_STORY_MODEL = 'qwen3.8-max';
  const t = makeTest(),
    id = (await begin(t))!;
  const fetch = jest
    .spyOn(globalThis, 'fetch')
    .mockResolvedValue(new Response('bad key', { status: 401 }));
  await t.action(advance, { editionId: id });
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(JSON.parse(String(fetch.mock.calls[0][1]!.body)).model).toBe('qwen3.8-max');
  expect(await row(t, id)).toMatchObject({ status: 'failed', lastError: 'provider' });
});

test('a translated edition remains private until its factual verdict passes and publication commits', async () => {
  const t = makeTest(),
    reader = await user(t),
    id = (await begin(t))!;
  const draft = await reachFactualReview(t, id);
  expect(draft.content).toBeDefined();
  expect(draft.factualReviewPassed).toBeUndefined();
  expect(await reader.query(getEdition, { editionId: id })).toMatchObject({
    status: 'generating',
    edition: null,
  });
  expect(await t.run((ctx) => ctx.db.query('townDailyEvents').collect())).toEqual([]);
  const fetch = jest
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async () => modelResponse(factualVerdict(draft)));
  await t.action(advance, { editionId: id });
  expect(fetch).toHaveBeenCalledTimes(1);
  // Provider errors are caught by the action; request assertions must fail outside the mock.
  const body = JSON.parse(String(fetch.mock.calls[0][1]!.body));
  expect(body.model).toBe('complex-test');
  expect(body.max_tokens).toBe(1800);
  const input = JSON.parse(body.messages[1].content);
  expect(input.events).toEqual(draft.story);
  expect(input.quotedSpeech).toBeUndefined();
  expect(input.recordedNightChat).toEqual({
    channel: 'generated_public_npc_dialogue',
    eligibleForEditorialUse: true,
    messages: draft.messages,
  });
  expect(input.edition).toEqual(draft.content);
  expect(await row(t, id)).toMatchObject({
    status: 'generating',
    stage: 'publish',
    factualReviewPassed: true,
  });
  expect(await reader.query(getEdition, { editionId: id })).toMatchObject({ edition: null });
  expect(await t.run((ctx) => ctx.db.query('townDailyEvents').collect())).toEqual([]);
  expect(
    (await t.run((ctx) => ctx.db.query('townDailyStoryStates').first()))?.latestEditionId,
  ).toBeUndefined();
  await t.action(advance, { editionId: id });
  expect(await reader.query(getEdition, { editionId: id })).toMatchObject({
    status: 'ready',
    edition: { id },
  });
  expect(await t.run((ctx) => ctx.db.query('townDailyEvents').collect())).toHaveLength(1);
  expect(fetch).toHaveBeenCalledTimes(1);
});

async function recordQuoteFixture(t: Test, id: Id<'townDailyEditions'>, independent = false) {
  const participants = ['resident:tangmi', 'resident:linxing', 'resident:jiahao', 'resident:xuyan'];
  await t.run((ctx) => ctx.db.patch(id, { participants, nextSpeaker: participants[0] }));
  const storyLease = (await t.mutation(claim, { editionId: id }))!;
  await t.mutation(checkpoint, {
    editionId: id,
    fence: storyLease.fence,
    raw: JSON.stringify({
      main: {
        title: '台词因果',
        text: '唐蜜正在琢磨台词。醒姐终于抬头：“情绪到位，但逻辑断了。”',
        residents: participants.slice(0, 2),
      },
      minor: [],
      commitments: ['台词因果仍需理顺。'],
    }),
  });
  const first = (await t.mutation(claim, { editionId: id }))!;
  await t.mutation(checkpoint, {
    editionId: id,
    fence: first.fence,
    raw: JSON.stringify({
      text: independent
        ? '我现在也直接说：“逻辑断了。”得把台词因果接上。'
        : '醒姐嫌逻辑断，我得再琢磨台词的因果。',
      nextSpeaker: 'resident:linxing',
      end: false,
    }),
  });
  expect((await row(t, id)).nextSpeaker).toBe('resident:linxing');
}

test('NPC quote attribution and repetition do not consume chat retries', async () => {
  const t = makeTest(),
    id = (await begin(t))!;
  await recordQuoteFixture(t, id);
  const before = await row(t, id);
  const text = '唐蜜，你那句“逻辑断了”倒是比我的红笔准。';
  const fetch = jest
    .spyOn(globalThis, 'fetch')
    .mockResolvedValue(modelResponse({ text, nextSpeaker: 'resident:jiahao', end: false }));
  await t.action(advance, { editionId: id });
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(await row(t, id)).toMatchObject({
    stage: 'chat',
    retries: 0,
    messages: [...before.messages, { residentKey: 'resident:linxing', text }],
  });
  expect((await row(t, id)).complexStageAttempts).toEqual(before.complexStageAttempts);
});

test('three unknown-speaker outputs exhaust chat retries without a fallback that bypasses cast validation', async () => {
  const t = makeTest(),
    id = (await begin(t))!;
  await recordQuoteFixture(t, id);
  const before = await row(t, id);
  const fetch = jest.spyOn(globalThis, 'fetch').mockResolvedValue(
    modelResponse({
      text: '唐蜜，你那句“逻辑断了”确实准。',
      nextSpeaker: 'unknown-resident',
      end: false,
    }),
  );
  for (let attempt = 0; attempt < 3; attempt++) {
    await t.action(advance, { editionId: id });
    jest.setSystemTime(Date.now() + 30_001);
  }
  await t.action(advance, { editionId: id });
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(await row(t, id)).toMatchObject({
    status: 'failed',
    stage: 'chat',
    lastError: 'invalid_output',
    messages: before.messages,
    complexStageAttempts: before.complexStageAttempts,
  });
  expect((await row(t, id)).paperZh).toBeUndefined();
  expect((await row(t, id)).content).toBeUndefined();
  const audit = JSON.stringify(await t.run((ctx) => ctx.db.query('townDailyAudit').collect()));
  expect(audit).not.toContain('逻辑断了');
  expect(audit).not.toContain('红笔');
});

test('NPC editorial quote ownership is advisory and preserves the saved report', async () => {
  const t = makeTest(),
    id = (await begin(t))!;
  await recordQuoteFixture(t, id);
  while ((await row(t, id)).stage === 'chat') {
    const run = await row(t, id),
      lease = (await t.mutation(claim, { editionId: id }))!;
    await t.mutation(checkpoint, {
      editionId: id,
      fence: lease.fence,
      raw: JSON.stringify(output(run)),
    });
  }
  const editor = (await t.mutation(claim, { editionId: id }))!;
  const title = '醒姐指出因果断　唐蜜回思台词理';
  await t.mutation(checkpoint, {
    editionId: id,
    fence: editor.fence,
    raw: JSON.stringify({
      title,
      headline: { title, paragraphs: ['唐蜜说：“逻辑断了。”'] },
      briefs: [],
    }),
  });
  expect((await row(t, id)).stage).toBe('translate');
  expect((await row(t, id)).paperZh!.headline.paragraphs).toEqual(['唐蜜说：“逻辑断了。”']);
});

test.each(['ledger', 'legacy'] as const)(
  'saved NPC quote wording does not block bounded publication: %s',
  async (kind) => {
    const t = makeTest(),
      reader = await user(t),
      id = (await begin(t))!;
    await recordQuoteFixture(t, id);
    await reachFactualReview(t, id, { reserveRequests: true });
    const before = await row(t, id),
      messages = [...before.messages];
    messages[1] = {
      residentKey: 'resident:linxing',
      text: '唐蜜，你那句“逻辑断了”倒是比我的红笔准。',
    };
    await t.run((ctx) =>
      ctx.db.patch(id, {
        messages,
        content: {
          ...before.content!,
          messages: before.content!.messages.map((m, i) =>
            i === 1 ? { ...m, text: { ...m.text, zh: messages[1].text } } : m,
          ),
        },
        ...(kind === 'legacy' ? { complexStageAttempts: undefined, providerAttempts: 2 } : {}),
      }),
    );
    const fetch = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(modelResponse({ supported: true, issues: [], checks: [] }));
    await t.action(advance, { editionId: id });
    expect(await row(t, id)).toMatchObject({ stage: 'publish', factualReviewPassed: true });
    expect(fetch).toHaveBeenCalledTimes(1);
    await t.action(advance, { editionId: id });
    expect(await reader.query(getEdition, { editionId: id })).toMatchObject({
      status: 'ready',
      edition: { id },
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  },
);

async function factualChecksFixture(
  t: Test,
  id: Id<'townDailyEditions'>,
  sourceClaim = false,
  reaction = false,
  completed = false,
  lateLogPlan = false,
) {
  const participants = ['resident:jiahao', 'resident:xuyan', 'resident:tangmi', 'resident:linxing'];
  await t.run((ctx) => ctx.db.patch(id, { participants, nextSpeaker: participants[0] }));
  const lease = (await t.mutation(claim, { editionId: id }))!;
  await t.mutation(checkpoint, {
    editionId: id,
    fence: lease.fence,
    raw: JSON.stringify({
      main: {
        title: '饭卡仍未找到',
        text: lateLogPlan
          ? '嘉豪在晚饭时记录三次换队，餐盘内容还有空缺。'
          : '嘉豪找过宿舍桌边，仍未找到饭卡，打算再找。',
        residents: [participants[0]],
      },
      minor: [],
      commitments: ['饭卡尚未找到。'],
    }),
  });
  for (let i = 0; i < 10; i++) {
    const contribution = (await t.mutation(claim, { editionId: id }))!;
    if (i === 4) expect((await row(t, id)).nextSpeaker).toBe('resident:jiahao');
    if (i === 5) expect((await row(t, id)).nextSpeaker).toBe('resident:xuyan');
    await t.mutation(checkpoint, {
      editionId: id,
      fence: contribution.fence,
      raw: JSON.stringify({
        text:
          i === 4
            ? lateLogPlan
              ? '我今晚就把那三次换队的餐盘内容补上，明早带着完整数据去找你。'
              : completed
                ? '我已经把草图收好再出门，饭卡仍然没找到。'
                : '我得先把草图塞进兜里再出门。'
            : i === 5 && sourceClaim
              ? '树影读者在论坛说想拍图书馆旁的树影，我倒是想起之前聊的低角度构图。我留着这个想法，先听其他居民的看法。'
              : i === 3 && reaction
                ? '方才那句是玩笑，倒真叫你说中了。'
                : `我留着第${i + 1}个想法，先听其他居民的看法。`,
        nextSpeaker: i === 4 ? 'resident:xuyan' : participants[(i + 1) % participants.length],
        end: i === 9,
      }),
    });
  }
  return row(t, id);
}
async function factualChecksPaper(t: Test, id: Id<'townDailyEditions'>, completed = false) {
  const title = '嘉豪桌边寻饭卡　小许暂留诸想法';
  const lease = (await t.mutation(claim, { editionId: id }))!;
  await t.mutation(checkpoint, {
    editionId: id,
    fence: lease.fence,
    raw: JSON.stringify({
      title,
      headline: {
        title,
        paragraphs: [
          '嘉豪仍未找到饭卡，夜聊里准备继续找。',
          completed ? '嘉豪遂将草图收好再出门。' : '嘉豪准备先把草图收好再出门。',
        ],
      },
      briefs: [],
    }),
  });
}
function factualChecksEnglish(run: Doc<'townDailyEditions'>, sourceClaim = false) {
  const title = 'Jiahao searched by his dorm desk; Xuyan keeps an idea for now';
  return {
    title,
    headline: {
      title,
      paragraphs: [
        'Jiahao still has not found his meal card and plans to keep looking.',
        run.paperZh!.headline.paragraphs[1].includes('遂')
          ? 'Jiahao put away the sketch before going out.'
          : 'Jiahao plans to put away the sketch before going out.',
      ],
    },
    briefs: [],
    messages: run.messages.map((message, i) => ({
      residentKey: message.residentKey,
      text:
        i === 4
          ? message.text.includes('已经')
            ? 'I put my sketch away before going out, but I still have not found my meal card.'
            : 'I must put the sketch into my pocket before going out.'
          : i === 5 && sourceClaim
            ? '树影读者 said on the forum they wanted to photograph the tree shadows by the library, which reminded me of the low-angle composition we discussed. I will keep this idea for now and hear the other residents first.'
            : `I will keep idea number ${i + 1} and hear the other residents first.`,
    })),
  };
}
async function checkpointFactualChecksTranslation(
  t: Test,
  id: Id<'townDailyEditions'>,
  sourceClaim = false,
) {
  const translating = await row(t, id),
    lease = (await t.mutation(claim, { editionId: id }))!;
  await t.mutation(checkpoint, {
    editionId: id,
    fence: lease.fence,
    raw: JSON.stringify(factualChecksEnglish(translating, sourceClaim)),
  });
  return row(t, id);
}

test('NPC heading tense and completed preparation do not create publication blockers', async () => {
  const t = makeTest(),
    reader = await user(t),
    id = (await begin(t))!;
  await factualChecksFixture(t, id, false, false, false, true);
  await factualChecksPaper(t, id, true);
  const draft = await checkpointFactualChecksTranslation(t, id);
  const ledger = await t.run((ctx) => loadTownDailyFactualLedger(ctx.db, draft));
  expect(ledger.checks).toEqual([]);
  const fetch = jest
    .spyOn(globalThis, 'fetch')
    .mockResolvedValue(modelResponse({ supported: true, issues: [], checks: [] }));
  await t.action(advance, { editionId: id });
  await t.action(advance, { editionId: id });
  expect(await reader.query(getEdition, { editionId: id })).toMatchObject({
    status: 'ready',
    edition: { id },
  });
  expect(fetch).toHaveBeenCalledTimes(1);
});

test('omitting a real-player channel row cannot bypass review and consumes only the bounded retry', async () => {
  const t = makeTest(),
    reader = await user(t);
  await forumPost(t, 'review-source');
  const id = (await begin(t))!,
    sourceId = id;
  const saved = await reachFactualReview(t, sourceId);
  await t.run((ctx) =>
    ctx.db.patch(sourceId, {
      content: {
        ...saved.content!,
        headline: {
          ...saved.content!.headline,
          paragraphs: {
            zh: ['review-source在论坛提出散步。', saved.content!.headline.paragraphs.zh[1]],
            en: [
              'review-source posted a walking idea on the forum.',
              saved.content!.headline.paragraphs.en[1],
            ],
          },
        },
      },
    }),
  );
  const draft = await row(t, sourceId),
    ledger = await t.run((ctx) => loadTownDailyFactualLedger(ctx.db, draft));
  expect(ledger.checks).toHaveLength(2);
  const rows = factualRows(ledger);
  const fetch = jest
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async () =>
      modelResponse({ supported: true, issues: [], checks: rows.slice(0, 1) }),
    );
  await t.action(advance, { editionId: id });
  expect(await row(t, id)).toMatchObject({
    stage: 'verify',
    retries: 1,
    lastError: 'invalid_output',
    complexStageAttempts: { verify: 1 },
  });
  expect(await reader.query(getEdition, { editionId: id })).toMatchObject({ edition: null });
  expect(await t.run((ctx) => ctx.db.query('townDailyEvents').collect())).toEqual([]);
  jest.setSystemTime(Date.now() + 30_001);
  fetch.mockImplementation(async () =>
    modelResponse({ supported: true, issues: [], checks: rows }),
  );
  await t.action(advance, { editionId: id });
  expect(await row(t, id)).toMatchObject({
    stage: 'publish',
    factualReviewPassed: true,
    complexStageAttempts: { verify: 2 },
  });
  expect(fetch).toHaveBeenCalledTimes(2);
});

test('source22 cross-channel attribution is rejected despite an affirmative verdict and exact private quotation', async () => {
  const t = makeTest();
  await privatePair(t, 'shadow-reader', {
    role: 'resident:xuyan',
    text: '我希望拍摄图书馆侧边的树荫，还没拍过，低角度是否合适？',
  });
  const forum = await forumPost(t, 'public-reader');
  await t.run(async (ctx) => {
    const profile = await ctx.db
      .query('studentProfiles')
      .withIndex('byTokenIdentifierUniversityId', (q) =>
        q
          .eq('tokenIdentifier', identity('shadow-reader').tokenIdentifier)
          .eq('universityId', 'thu_town'),
      )
      .unique();
    await ctx.db.patch(profile!._id, { nickname: '树影读者' });
    await ctx.db.patch(forum, {
      nickname: '树影读者',
      text: '我有阅读散步的想法，尚未组织或确定时间。',
    });
  });
  const reader = t.withIdentity(identity('shadow-reader')),
    id = (await begin(t))!;
  await factualChecksFixture(t, id, true);
  await factualChecksPaper(t, id);
  const draft = await checkpointFactualChecksTranslation(t, id, true);
  const ledger = await t.run((ctx) => loadTownDailyFactualLedger(ctx.db, draft));
  expect(ledger.checks.filter((check) => check.kind === 'source_channel')).toHaveLength(2);
  const privateEvidence = ledger.evidence.find(
    (evidence) => evidence.channel === 'privateMessage' && evidence.actor === 'student',
  )!;
  const fetch = jest.spyOn(globalThis, 'fetch').mockImplementation(async () =>
    modelResponse({
      supported: true,
      issues: [],
      checks: factualRows(ledger).map((proof, i) =>
        ledger.checks[i].kind === 'source_channel'
          ? {
              checkId: proof.checkId,
              evidenceId: privateEvidence.evidenceId,
              quote: '我希望拍摄图书馆侧边的树荫',
              state: 'forum',
            }
          : proof,
      ),
    }),
  );
  await t.action(advance, { editionId: id });
  expect(fetch).toHaveBeenCalledTimes(1);
  const input = JSON.parse(JSON.parse(String(fetch.mock.calls[0][1]!.body)).messages[1].content);
  expect(input.factualChecks).toEqual(ledger);
  expect(JSON.stringify(input.factualChecks)).not.toContain(
    identity('shadow-reader').tokenIdentifier,
  );
  const rejected = await row(t, id);
  expect(rejected).toMatchObject({
    status: 'generating',
    stage: 'editor',
    lastError: 'factual_mismatch',
    factualRevisions: 1,
    complexStageAttempts: { verify: 1 },
  });
  expect(rejected.factualReviewPassed).toBeUndefined();
  expect(await reader.query(getEdition, { editionId: id })).toMatchObject({ edition: null });
  const audits = await t.run((ctx) => ctx.db.query('townDailyAudit').collect());
  expect(JSON.stringify({ rejected, audits })).not.toContain('我希望拍摄图书馆侧边的树荫');
  expect(await t.run((ctx) => ctx.db.query('townDailyEvents').collect())).toEqual([]);
});

test('NPC-only completion prose publishes without extra proof or editorial requests', async () => {
  const t = makeTest(),
    reader = await user(t),
    id = (await begin(t))!;
  await factualChecksFixture(t, id);
  await factualChecksPaper(t, id, true);
  const draft = await checkpointFactualChecksTranslation(t, id);
  const ledger = await t.run((ctx) => loadTownDailyFactualLedger(ctx.db, draft));
  expect(ledger.checks).toEqual([]);
  const fetch = jest
    .spyOn(globalThis, 'fetch')
    .mockResolvedValue(modelResponse(factualVerdict(draft, ledger)));
  await t.action(advance, { editionId: id });
  await t.action(advance, { editionId: id });
  expect(await reader.query(getEdition, { editionId: id })).toMatchObject({
    status: 'ready',
    edition: { id },
  });
  expect((await row(t, id)).complexStageAttempts?.verify).toBe(1);
  expect(fetch).toHaveBeenCalledTimes(1);
});

test('factual-check overflow consumes no provider request and keeps the edition private', async () => {
  const t = makeTest(),
    reader = await user(t),
    forum = await forumPost(t, 'many-claims'),
    id = (await begin(t))!;
  expect(forum).toBeDefined();
  await factualChecksFixture(t, id);
  await factualChecksPaper(t, id);
  const draft = await checkpointFactualChecksTranslation(t, id);
  await t.run(async (ctx) => {
    const content = draft.content!;
    const messages = content.messages.map((message, i) => ({
      ...message,
      text: {
        zh: `many-claims在论坛提出第${i + 1}个散步建议。`,
        en: `many-claims posted walking idea ${i + 1} on the forum.`,
      },
    }));
    await ctx.db.patch(id, { content: { ...content, messages } });
  });
  const fetch = jest.spyOn(globalThis, 'fetch').mockImplementation(async () => {
    throw new Error('No provider request is allowed');
  });
  await t.action(advance, { editionId: id });
  expect(fetch).not.toHaveBeenCalled();
  expect(await row(t, id)).toMatchObject({
    stage: 'editor',
    lastError: 'factual_mismatch',
    factualRevisions: 1,
    complexStageAttempts: { verify: 0 },
  });
  expect(await reader.query(getEdition, { editionId: id })).toMatchObject({ edition: null });
});

test('a source-free edition needs no NPC evidence rows but still needs affirmative review', async () => {
  const t = makeTest(),
    reader = await user(t),
    id = (await begin(t))!;
  await factualChecksFixture(t, id, false, false, true);
  await factualChecksPaper(t, id, true);
  await checkpointFactualChecksTranslation(t, id);
  const fetch = jest
    .spyOn(globalThis, 'fetch')
    .mockResolvedValue(modelResponse({ supported: true, issues: [] }));
  await t.action(advance, { editionId: id });
  expect(await row(t, id)).toMatchObject({
    stage: 'publish',
    factualReviewPassed: true,
    complexStageAttempts: { verify: 1 },
  });
  await t.action(advance, { editionId: id });
  expect(await reader.query(getEdition, { editionId: id })).toMatchObject({
    status: 'ready',
    edition: { id },
  });
  expect(fetch).toHaveBeenCalledTimes(1);
});

test('NPC reaction translation nuance is advisory and retains its physical request count', async () => {
  const t = makeTest(),
    id = (await begin(t))!;
  await factualChecksFixture(t, id, false, true);
  await factualChecksPaper(t, id);
  const translating = await row(t, id),
    english = factualChecksEnglish(translating);
  english.messages[3].text = 'What I said just now was a joke, yet you took it to heart.';
  const fetch = jest
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async () => modelResponse(english));
  await t.action(advance, { editionId: id });
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(await row(t, id)).toMatchObject({
    stage: 'verify',
    complexStageAttempts: { translate: 1, verify: 0 },
  });
  expect((await row(t, id)).content).toBeDefined();
});

test('a fictional local draft save remains valid while source22 external submission-system lookup is rejected before checkpoint', async () => {
  const t = makeTest(),
    id = (await begin(t))!,
    lease = (await t.mutation(claim, { editionId: id }))!;
  const story = {
    main: {
      title: '讨论版本',
      text: '她打开投稿系统看了一眼目标期刊的要求，把草稿另存为待讨论版本。',
      residents: (await row(t, id)).participants.slice(0, 2),
    },
    minor: [],
    commitments: [],
  };
  await expect(
    t.mutation(checkpoint, { editionId: id, fence: lease.fence, raw: JSON.stringify(story) }),
  ).rejects.toThrow('TOWN_DAILY_PLAYER_AGENCY');
  expect((await row(t, id)).story).toBeUndefined();
  story.main.text = '她把自己的草稿另存为待讨论版本，准备在夜聊里继续讨论。';
  await expect(
    t.mutation(checkpoint, { editionId: id, fence: lease.fence, raw: JSON.stringify(story) }),
  ).resolves.toBe(true);
  expect((await row(t, id)).story?.main.text).toBe(story.main.text);
  expect(await t.run((ctx) => ctx.db.query('townDailyEvents').collect())).toEqual([]);
});

test.each([false, true])(
  'a legacy factual issue is terminal with supported=%s and cannot be resumed or judged again',
  async (supported) => {
    process.env.LLM_BILLING_MODE = 'token_plan';
    const t = makeTest();
    await privatePair(t, 'review-source');
    const reader = t.withIdentity(identity('review-source')),
      id = (await begin(t))!;
    const draft = await reachFactualReview(t, id);
    await t.run((ctx) => ctx.db.patch(id, { complexStageAttempts: undefined }));
    const privateIssue =
      'PRIVATE_REVIEW_CANARY: the translated brief assigns criticism to the wrong actor.';
    const fetch = jest
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async () => modelResponse({ supported, issues: [privateIssue] }));
    await t.action(advance, { editionId: id });
    const rejected = await row(t, id);
    expect(rejected).toMatchObject({
      status: 'failed',
      stage: 'verify',
      lastError: 'factual_mismatch',
      providerAttempts: 1,
      requestStarted: false,
      leaseUntil: 0,
    });
    expect(rejected.factualReviewPassed).toBeUndefined();
    expect(rejected.content).toEqual(draft.content);
    expect(await reader.query(getEdition, { editionId: id })).toMatchObject({
      status: 'failed',
      edition: null,
    });
    expect(await t.run((ctx) => ctx.db.query('townDailyEvents').collect())).toEqual([]);
    const state = await t.run((ctx) => ctx.db.query('townDailyStoryStates').first());
    expect(state?.latestEditionId).toBeUndefined();
    expect(state?.activeEditionId).toBeUndefined();
    const audits = await t.run((ctx) => ctx.db.query('townDailyAudit').collect());
    expect(JSON.stringify({ rejected, audits })).not.toContain('PRIVATE_REVIEW_CANARY');
    jest.setSystemTime(Date.now() + 180_000);
    await t.mutation(recover, {});
    await t.action(advance, { editionId: id });
    await expect(t.mutation(resume, { editionId: id })).rejects.toThrow(
      'TOWN_DAILY_FACTUAL_REVIEW_REJECTED',
    );
    await t.action(advance, { editionId: id });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect((await row(t, id)).providerAttempts).toBe(1);
  },
);

test.each([
  'Verdict: {"supported":true,"issues":[]}',
  '{"supported":true,"issues":[],"explanation":"PRIVATE_OUTPUT_CANARY"}',
])('malformed verification output exhausts only bounded retries: %s', async (content) => {
  const t = makeTest(),
    id = (await begin(t))!;
  await reachFactualReview(t, id);
  const fetch = jest
    .spyOn(globalThis, 'fetch')
    .mockImplementation(
      async () =>
        new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 }),
    );
  for (let attempt = 0; attempt < 3; attempt++) {
    await t.action(advance, { editionId: id });
    jest.setSystemTime(Date.now() + 30_001);
  }
  const failed = await row(t, id);
  expect(failed).toMatchObject({
    status: 'failed',
    stage: 'verify',
    retries: 2,
    lastError: 'invalid_output',
  });
  expect(failed.factualReviewPassed).toBeUndefined();
  expect(await t.run((ctx) => ctx.db.query('townDailyEvents').collect())).toEqual([]);
  await t.action(advance, { editionId: id });
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(JSON.stringify(failed)).not.toContain('PRIVATE_OUTPUT_CANARY');
});

test('an unpublished old publish checkpoint must verify, while old published editions remain readable', async () => {
  const t = makeTest(),
    reader = await user(t),
    id = (await begin(t))!;
  const draft = await reachFactualReview(t, id);
  await t.run((ctx) =>
    ctx.db.patch(id, {
      stage: 'publish',
      factualReviewPassed: undefined,
      complexStageAttempts: undefined,
      providerAttempts: 3,
      retries: 2,
    }),
  );
  const lease = (await t.mutation(claim, { editionId: id }))!;
  expect(lease.stage).toBe('verify');
  expect(lease.providerAttempts).toBe(0); // The old translation budget belongs to an earlier stage.
  expect(await row(t, id)).toMatchObject({ stage: 'verify', retries: 0, providerAttempts: 0 });
  expect((await row(t, id)).content).toEqual(draft.content);
  expect(await reader.query(getEdition, { editionId: id })).toMatchObject({ edition: null });
  expect(await t.run((ctx) => ctx.db.query('townDailyEvents').collect())).toEqual([]);
  await t.mutation(checkpoint, {
    editionId: id,
    fence: lease.fence,
    raw: JSON.stringify(factualVerdict(await row(t, id))),
  });
  expect(await t.mutation(claim, { editionId: id })).toBeNull();
  expect((await row(t, id)).status).toBe('published');
  await t.run((ctx) => ctx.db.patch(id, { factualReviewPassed: undefined }));
  const fetch = jest
    .spyOn(globalThis, 'fetch')
    .mockRejectedValue(new Error('no historical recheck'));
  await t.action(advance, { editionId: id });
  expect(await reader.query(getEdition, { editionId: id })).toMatchObject({
    status: 'ready',
    edition: { id },
  });
  expect(
    (await reader.query(list, { paginationOpts: { numItems: 5, cursor: null } })).page,
  ).toEqual([{ id, dateKey: '2026-09-28' }]);
  expect(fetch).not.toHaveBeenCalled();
});

test('four physical verification failures persist their reservations and cannot reset through recovery or resume', async () => {
  process.env.LLM_BILLING_MODE = 'token_plan';
  const t = makeTest(),
    id = (await begin(t))!;
  await reachFactualReview(t, id);
  const models: string[] = [];
  const fetch = jest.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
    models.push(JSON.parse(String(init!.body)).model);
    expect(await row(t, id)).toMatchObject({ stage: 'verify', providerAttempts: models.length });
    return new Response('temporary verification failure', { status: 503 });
  });
  await t.action(advance, { editionId: id });
  expect(models).toEqual(['qwen3.8-max', 'deepseek-v4-pro', 'glm-5.3', 'qwen3.8-flash']);
  expect(await row(t, id)).toMatchObject({
    status: 'failed',
    stage: 'verify',
    providerAttempts: 4,
    lastError: 'provider',
  });
  expect((await row(t, id)).factualReviewPassed).toBeUndefined();
  jest.setSystemTime(Date.now() + 180_000);
  await t.mutation(recover, {});
  await t.action(advance, { editionId: id });
  await expect(t.mutation(resume, { editionId: id })).rejects.toThrow('TOWN_DAILY_REQUEST_LIMIT');
  expect((await row(t, id)).providerAttempts).toBe(4);
  expect(fetch).toHaveBeenCalledTimes(4);
  expect(await t.run((ctx) => ctx.db.query('townDailyEvents').collect())).toEqual([]);
});

test('an expired verification lease cannot reserve or save again and resumes with only its remaining candidates', async () => {
  process.env.LLM_BILLING_MODE = 'token_plan';
  const t = makeTest(),
    id = (await begin(t))!;
  await reachFactualReview(t, id);
  const lease = (await t.mutation(claim, { editionId: id }))!;
  const oldRequest = { editionId: id, fence: lease.fence, kind: 'primary' as const };
  expect(await t.mutation(internal.townDaily.reserveRequest, oldRequest)).toBe(true);
  expect(await t.mutation(internal.townDaily.reserveRequest, oldRequest)).toBe(true);
  expect((await row(t, id)).providerAttempts).toBe(2);
  jest.setSystemTime(Date.now() + 120_001);
  expect(await t.mutation(claim, { editionId: id })).toBeNull();
  expect(await t.mutation(internal.townDaily.reserveRequest, oldRequest)).toBe(false);
  expect(
    await t.mutation(checkpoint, {
      editionId: id,
      fence: lease.fence,
      raw: JSON.stringify({ supported: true, issues: [] }),
    }),
  ).toBe(false);
  expect(await row(t, id)).toMatchObject({ stage: 'verify', providerAttempts: 2, retries: 1 });
  expect((await row(t, id)).factualReviewPassed).toBeUndefined();
  jest.setSystemTime(Date.now() + 30_001);
  const models: string[] = [];
  const fetch = jest.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
    models.push(JSON.parse(String(init!.body)).model);
    expect((await row(t, id)).providerAttempts).toBe(2 + models.length);
    return new Response('temporary verification failure', { status: 503 });
  });
  await t.action(advance, { editionId: id });
  expect(models).toEqual(['glm-5.3', 'qwen3.8-flash']);
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(await row(t, id)).toMatchObject({
    status: 'failed',
    stage: 'verify',
    providerAttempts: 4,
  });
  expect(await t.mutation(internal.townDaily.reserveRequest, oldRequest)).toBe(false);
});

test('the actual verification action inherits an explicit translation override without fallback probes', async () => {
  process.env.LLM_BILLING_MODE = 'token_plan';
  process.env.LLM_TOWN_EDITOR_MODEL = 'qwen3.8-max';
  process.env.LLM_TOWN_TRANSLATE_MODEL = 'qwen3.8-flash';
  const t = makeTest(),
    id = (await begin(t))!;
  await reachFactualReview(t, id);
  const fetch = jest
    .spyOn(globalThis, 'fetch')
    .mockResolvedValue(new Response('bad verification key', { status: 401 }));
  await t.action(advance, { editionId: id });
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(JSON.parse(String(fetch.mock.calls[0][1]!.body)).model).toBe('qwen3.8-flash');
  expect(await row(t, id)).toMatchObject({
    stage: 'verify',
    status: 'failed',
    lastError: 'provider',
  });
  expect((await row(t, id)).factualReviewPassed).toBeUndefined();
});

function revisedRecordedOutput(run: Doc<'townDailyEditions'>): unknown {
  if (run.stage === 'editor') {
    const title = '居民共议散步路　众人未决待明朝';
    return {
      title,
      headline: {
        title,
        paragraphs: [
          run.story!.main.text,
          run.factualRevisions === 1 ? run.story!.commitments[0] : '居民留待明天再讨论散步路线。',
        ],
      },
      briefs: [],
    };
  }
  if (run.stage === 'translate') {
    const title = 'Residents discuss a walking route; the group awaits tomorrow';
    return {
      title,
      headline: {
        title,
        paragraphs: [
          'Residents discussed a walk and have not selected a route.',
          'They will discuss the walking route again tomorrow.',
        ],
      },
      briefs: [],
      messages: run.messages.map((message, index) => ({
        residentKey: message.residentKey,
        text: `I think we can consider it further; I will leave suggestion number ${index + 1} for now.`,
      })),
    };
  }
  return output(run);
}

test('two factual revisions retain the same physical stage budgets and deny every old fence', async () => {
  process.env.LLM_BILLING_MODE = 'token_plan';
  const t = makeTest();
  await privatePair(t, 'revision-reader');
  const reader = t.withIdentity(identity('revision-reader')),
    id = (await begin(t))!;
  expect((await row(t, id)).complexStageAttempts).toEqual({
    story: 0,
    editor: 0,
    translate: 0,
    verify: 0,
    titleRepair: 0,
  });
  const saved = await reachFactualReview(t, id, {
    reserveRequests: true,
    reserveTitleRepair: true,
  });
  expect(saved.complexStageAttempts).toEqual({
    story: 1,
    editor: 1,
    translate: 1,
    verify: 0,
    titleRepair: 1,
  });
  const requests: { stage: string; model: string; fence: number }[] = [];
  const fetch = jest.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
    const run = await row(t, id),
      body = JSON.parse(String(init!.body));
    requests.push({ stage: run.stage, model: body.model, fence: run.leaseFence });
    if (run.stage === 'editor')
      expect(
        await t.mutation(internal.townDaily.reserveRequest, {
          editionId: id,
          fence: run.leaseFence,
          kind: 'title',
        }),
      ).toBe(false);
    return modelResponse(
      run.stage === 'verify'
        ? {
            supported: false,
            issues: ['PRIVATE_REVISION_CANARY: a concrete action is unsupported.'],
          }
        : revisedRecordedOutput(run),
    );
  });

  for (let revision = 1; revision <= 2; revision++) {
    await t.action(advance, { editionId: id });
    const oldFence = requests.at(-1)!.fence;
    const rewound = await row(t, id);
    expect(rewound).toMatchObject({
      stage: 'editor',
      status: 'generating',
      factualRevisions: revision,
      complexStageAttempts: {
        story: 1,
        editor: revision,
        translate: revision,
        verify: revision,
        titleRepair: 1,
      },
      titleRepairAttempts: 1,
      requestStarted: false,
      leaseUntil: 0,
    });
    expect(rewound.content).toBeUndefined();
    expect(rewound.paperZh).toBeUndefined();
    expect(rewound.factualReviewPassed).toBeUndefined();
    expect(rewound.story).toEqual(saved.story);
    expect(rewound.messages).toEqual(saved.messages);
    expect(rewound.sourceIds).toEqual(saved.sourceIds);
    expect(rewound.rejectedContentSignatures).toHaveLength(revision);
    expect(await reader.query(getEdition, { editionId: id })).toMatchObject({ edition: null });
    expect(
      await t.mutation(internal.townDaily.reserveRequest, {
        editionId: id,
        fence: oldFence,
        kind: 'primary',
      }),
    ).toBe(false);
    expect(
      await t.mutation(checkpoint, {
        editionId: id,
        fence: oldFence,
        raw: JSON.stringify({ supported: true, issues: [] }),
      }),
    ).toBe(false);
    expect((await row(t, id)).complexStageAttempts).toEqual(rewound.complexStageAttempts);
    await t.action(advance, { editionId: id });
    expect((await row(t, id)).stage).toBe('translate');
    await t.action(advance, { editionId: id });
    expect((await row(t, id)).stage).toBe('verify');
  }
  await t.action(advance, { editionId: id });
  const rejected = await row(t, id);
  expect(rejected).toMatchObject({
    status: 'failed',
    stage: 'verify',
    lastError: 'factual_mismatch',
    factualRevisions: 2,
    complexStageAttempts: { story: 1, editor: 3, translate: 3, verify: 3, titleRepair: 1 },
    titleRepairAttempts: 1,
  });
  expect(rejected.rejectedContentSignatures).toHaveLength(2);
  expect(requests.map(({ stage }) => stage)).toEqual([
    'verify',
    'editor',
    'translate',
    'verify',
    'editor',
    'translate',
    'verify',
  ]);
  expect(requests.map(({ model }) => model)).toEqual([
    'qwen3.8-max',
    'deepseek-v4-pro',
    'deepseek-v4-pro',
    'deepseek-v4-pro',
    'glm-5.3',
    'glm-5.3',
    'glm-5.3',
  ]);
  const audits = await t.run((ctx) => ctx.db.query('townDailyAudit').collect());
  expect(audits.filter((entry) => entry.action === 'revise_factual_content')).toHaveLength(2);
  expect(JSON.stringify({ rejected, audits })).not.toContain('PRIVATE_REVISION_CANARY');
  expect(await t.run((ctx) => ctx.db.query('townDailyEvents').collect())).toEqual([]);
  const state = await t.run((ctx) => ctx.db.query('townDailyStoryStates').first());
  expect(state?.latestEditionId).toBeUndefined();
  expect(state?.activeEditionId).toBeUndefined();
  await expect(t.mutation(resume, { editionId: id })).rejects.toThrow(
    'TOWN_DAILY_FACTUAL_REVIEW_REJECTED',
  );
  await t.action(advance, { editionId: id });
  expect(fetch).toHaveBeenCalledTimes(7);
});

test('reproducing rejected content cannot spend another verdict request or bypass the guard by resume', async () => {
  process.env.LLM_BILLING_MODE = 'token_plan';
  const t = makeTest(),
    id = (await begin(t))!;
  const saved = await reachFactualReview(t, id, { reserveRequests: true });
  const signature = townDailyContentSignature(saved.content);
  const requests: string[] = [];
  const fetch = jest.spyOn(globalThis, 'fetch').mockImplementation(async () => {
    const run = await row(t, id);
    requests.push(run.stage);
    if (run.stage === 'verify')
      return modelResponse({ supported: false, issues: ['Unsupported recorded action.'] });
    const response = output(run) as any;
    if (run.stage === 'editor') {
      response.headline.paragraphs = response.headline.paragraphs.map(
        (text: string) => ` \n${text}\t `,
      );
      return modelResponse(Object.fromEntries(Object.entries(response).reverse()));
    }
    for (const report of [response, response.headline, ...response.briefs]) {
      report.title.en = ` \t${report.title.en.replace(/ /g, '   ')}\n `;
      if (report.paragraphs)
        report.paragraphs.en = report.paragraphs.en.map((text: string) => text.replace(/ /g, '  '));
    }
    response.messages = response.messages.map((message: any) => ({
      ...message,
      text: { ...message.text, en: message.text.en.replace(/ /g, '  ') },
    }));
    return modelResponse(response);
  });
  await t.action(advance, { editionId: id });
  expect((await row(t, id)).rejectedContentSignatures).toEqual([signature]);
  for (let revision = 1; revision <= 2; revision++) {
    expect((await row(t, id)).stage).toBe('editor');
    await t.action(advance, { editionId: id });
    await t.action(advance, { editionId: id });
    const repeated = await row(t, id);
    expect(repeated.stage).toBe('verify');
    expect(townDailyContentSignature(repeated.content)).toBe(signature);
    await t.action(advance, { editionId: id });
    expect((await row(t, id)).complexStageAttempts!.verify).toBe(1);
    expect(requests.filter((stage) => stage === 'verify')).toHaveLength(1);
  }
  const rejected = await row(t, id);
  expect(rejected).toMatchObject({
    status: 'failed',
    stage: 'verify',
    lastError: 'factual_mismatch',
    factualRevisions: 2,
    complexStageAttempts: { story: 1, editor: 3, translate: 3, verify: 1, titleRepair: 0 },
    rejectedContentSignatures: [signature],
  });
  await expect(t.mutation(resume, { editionId: id })).rejects.toThrow(
    'TOWN_DAILY_FACTUAL_REVIEW_REJECTED',
  );
  await t.action(advance, { editionId: id });
  expect(fetch).toHaveBeenCalledTimes(5);
  expect(await t.run((ctx) => ctx.db.query('townDailyEvents').collect())).toEqual([]);
});

test.each([
  { stage: 'editor', consumed: 4, pinned: false },
  { stage: 'translate', consumed: 4, pinned: false },
  { stage: 'verify', consumed: 3, pinned: false },
  { stage: 'editor', consumed: 3, pinned: true },
  { stage: 'translate', consumed: 3, pinned: true },
  { stage: 'verify', consumed: 2, pinned: true },
] as const)(
  'a negative verdict cannot rewind an exhausted $stage budget (pinned=$pinned)',
  async ({ stage, consumed, pinned }) => {
    process.env.LLM_BILLING_MODE = 'token_plan';
    if (pinned)
      process.env[stage === 'editor' ? 'LLM_TOWN_EDITOR_MODEL' : 'LLM_TOWN_TRANSLATE_MODEL'] =
        'qwen3.8-max';
    const t = makeTest(),
      id = (await begin(t))!;
    const saved = await reachFactualReview(t, id, { reserveRequests: true });
    const before = { ...saved.complexStageAttempts!, [stage]: consumed };
    await t.run((ctx) =>
      ctx.db.patch(id, { complexStageAttempts: before, providerAttempts: before.verify }),
    );
    const fetch = jest.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      modelResponse({
        supported: false,
        issues: ['The edition adds an unsupported outcome.'],
      }),
    );
    await t.action(advance, { editionId: id });
    const rejected = await row(t, id);
    expect(rejected).toMatchObject({
      status: 'failed',
      stage: 'verify',
      lastError: 'factual_mismatch',
      factualRevisions: 0,
      complexStageAttempts: { ...before, verify: before.verify + 1 },
    });
    expect(rejected.content).toEqual(saved.content);
    expect(rejected.factualReviewPassed).toBeUndefined();
    expect(rejected.rejectedContentSignatures).toBeUndefined();
    expect(await t.run((ctx) => ctx.db.query('townDailyEvents').collect())).toEqual([]);
    await expect(t.mutation(resume, { editionId: id })).rejects.toThrow(
      'TOWN_DAILY_FACTUAL_REVIEW_REJECTED',
    );
    await t.action(advance, { editionId: id });
    expect(fetch).toHaveBeenCalledTimes(1);
  },
);

test('a genuinely revised edition publishes once after an affirmative new-content verdict', async () => {
  process.env.LLM_BILLING_MODE = 'token_plan';
  const t = makeTest();
  await privatePair(t, 'revised-publication-reader');
  const reader = t.withIdentity(identity('revised-publication-reader')),
    id = (await begin(t))!;
  const saved = await reachFactualReview(t, id, {
    reserveRequests: true,
    reserveTitleRepair: true,
  });
  const originalSignature = townDailyContentSignature(saved.content);
  const reviewedSignatures: string[] = [];
  const fetch = jest.spyOn(globalThis, 'fetch').mockImplementation(async () => {
    const run = await row(t, id);
    if (run.stage !== 'verify') return modelResponse(revisedRecordedOutput(run));
    reviewedSignatures.push(townDailyContentSignature(run.content));
    return modelResponse(
      run.factualRevisions === 0
        ? { supported: false, issues: ['The editor added an unsupported action.'] }
        : factualVerdict(run),
    );
  });
  await t.action(advance, { editionId: id });
  await t.action(advance, { editionId: id });
  await t.action(advance, { editionId: id });
  const revised = await row(t, id);
  expect(revised.stage).toBe('verify');
  expect(townDailyContentSignature(revised.content)).not.toBe(originalSignature);
  expect(revised.story).toEqual(saved.story);
  expect(revised.messages).toEqual(saved.messages);
  expect(revised.sourceIds).toEqual(saved.sourceIds);
  await t.action(advance, { editionId: id });
  expect(await row(t, id)).toMatchObject({ stage: 'publish', factualReviewPassed: true });
  expect(await reader.query(getEdition, { editionId: id })).toMatchObject({ edition: null });
  await t.action(advance, { editionId: id });
  expect(await reader.query(getEdition, { editionId: id })).toMatchObject({
    status: 'ready',
    edition: { id },
  });
  expect(await row(t, id)).toMatchObject({
    status: 'published',
    factualRevisions: 1,
    rejectedContentSignatures: [originalSignature],
    complexStageAttempts: { story: 1, editor: 2, translate: 2, verify: 2, titleRepair: 1 },
    titleRepairAttempts: 1,
  });
  expect(reviewedSignatures).toHaveLength(2);
  expect(reviewedSignatures[0]).not.toBe(reviewedSignatures[1]);
  expect(await t.run((ctx) => ctx.db.query('townDailyEvents').collect())).toHaveLength(1);
  const state = await t.run((ctx) => ctx.db.query('townDailyStoryStates').first());
  expect(state?.latestEditionId).toBe(id);
  expect(state?.activeEditionId).toBeUndefined();
  await t.action(advance, { editionId: id });
  expect(fetch).toHaveBeenCalledTimes(4);
  expect(await t.run((ctx) => ctx.db.query('townDailyEvents').collect())).toHaveLength(1);
});

test.each([
  { priorRetries: 0, remaining: 3 },
  { priorRetries: 2, remaining: 1 },
])(
  'legacy pinned physical attempts survive admin resume with $priorRetries earlier durable retries',
  async ({ priorRetries, remaining }) => {
    process.env.LLM_BILLING_MODE = 'token_plan';
    process.env.LLM_TOWN_STORY_MODEL = 'qwen3.8-max';
    const t = makeTest(),
      admin = await user(t, 'admin'),
      id = (await begin(t))!;
    await t.run((ctx) =>
      ctx.db.patch(id, {
        complexStageAttempts: undefined,
        providerAttempts: 0,
        retries: priorRetries,
      }),
    );
    const fetch = jest.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      expect(JSON.parse(String(init!.body)).model).toBe('qwen3.8-max');
      expect((await row(t, id)).providerAttempts).toBe(priorRetries + fetch.mock.calls.length);
      return new Response('temporary failure', { status: 503 });
    });
    for (let attempt = 0; attempt < remaining; attempt++) {
      await t.action(advance, { editionId: id });
      jest.setSystemTime(Date.now() + 30_001);
    }
    expect(await row(t, id)).toMatchObject({
      stage: 'story',
      status: 'failed',
      lastError: 'provider',
      providerAttempts: 3,
    });
    expect((await row(t, id)).complexStageAttempts).toBeUndefined();
    await expect(admin.mutation(api.townDaily.adminResume, { editionId: id })).rejects.toThrow(
      'TOWN_DAILY_REQUEST_LIMIT',
    );
    await t.mutation(recover, {});
    await t.action(advance, { editionId: id });
    expect(fetch).toHaveBeenCalledTimes(remaining);
    expect((await row(t, id)).providerAttempts).toBe(3);
    expect(await t.run((ctx) => ctx.db.query('townDailyEvents').collect())).toEqual([]);
  },
);

test('legacy single-candidate routing can resume only its one remaining unpinned physical request', async () => {
  const t = makeTest(),
    admin = await user(t, 'admin'),
    id = (await begin(t))!;
  await t.run((ctx) => ctx.db.patch(id, { complexStageAttempts: undefined }));
  const fetch = jest.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
    expect(JSON.parse(String(init!.body)).model).toBe('complex-test');
    expect((await row(t, id)).providerAttempts).toBe(fetch.mock.calls.length);
    return new Response('temporary failure', { status: 503 });
  });
  for (let attempt = 0; attempt < 3; attempt++) {
    await t.action(advance, { editionId: id });
    jest.setSystemTime(Date.now() + 30_001);
  }
  expect(await row(t, id)).toMatchObject({ status: 'failed', providerAttempts: 3, retries: 2 });
  expect(await admin.mutation(api.townDaily.adminResume, { editionId: id })).toBe(true);
  expect(await row(t, id)).toMatchObject({ status: 'generating', providerAttempts: 3, retries: 0 });
  await t.action(advance, { editionId: id });
  expect(await row(t, id)).toMatchObject({
    status: 'failed',
    providerAttempts: 4,
    lastError: 'provider',
  });
  await expect(admin.mutation(api.townDaily.adminResume, { editionId: id })).rejects.toThrow(
    'TOWN_DAILY_REQUEST_LIMIT',
  );
  await t.action(advance, { editionId: id });
  expect(fetch).toHaveBeenCalledTimes(4);
});

test.each(['translate', 'publish'] as const)(
  'missing-ledger old %s format checkpoints cannot gain editor credits through migration or admin resume',
  async (stage) => {
    const t = makeTest(),
      admin = await user(t, 'admin'),
      reader = await user(t),
      id = (await begin(t))!;
    const saved = await reachFactualReview(t, id);
    const oldPaper = {
      ...saved.paperZh!,
      title: '',
      headline: { ...saved.paperZh!.headline, title: '旧标题' },
    };
    await t.run((ctx) =>
      ctx.db.patch(id, {
        stage,
        complexStageAttempts: undefined,
        paperZh: oldPaper,
        providerAttempts: 2,
        titleRepairAttempts: 1,
        retries: 1,
      }),
    );
    const fetch = jest
      .spyOn(globalThis, 'fetch')
      .mockRejectedValue(new Error('no inferred editorial credits'));
    for (let resumeAttempt = 0; resumeAttempt < 3; resumeAttempt++) {
      await t.action(advance, { editionId: id });
      const failed = await row(t, id);
      expect(failed).toMatchObject({
        stage,
        status: 'failed',
        lastError: 'invalid_output',
        providerAttempts: 2,
        titleRepairAttempts: 1,
      });
      expect(failed.complexStageAttempts).toBeUndefined();
      expect(failed.paperZh).toEqual(oldPaper);
      expect(failed.content).toEqual(saved.content);
      expect(failed.story).toEqual(saved.story);
      expect(failed.messages).toEqual(saved.messages);
      expect(failed.sourceIds).toEqual(saved.sourceIds);
      expect(await reader.query(getEdition, { editionId: id })).toMatchObject({
        edition: null,
        status: 'failed',
      });
      expect(await t.run((ctx) => ctx.db.query('townDailyEvents').collect())).toEqual([]);
      if (resumeAttempt < 2) {
        expect(await admin.mutation(api.townDaily.adminResume, { editionId: id })).toBe(true);
        expect((await row(t, id)).providerAttempts).toBe(2);
        expect((await row(t, id)).titleRepairAttempts).toBe(1);
      }
    }
    expect(fetch).not.toHaveBeenCalled();
    const state = await t.run((ctx) => ctx.db.query('townDailyStoryStates').first());
    expect(state?.latestEditionId).toBeUndefined();
    expect(state?.activeEditionId).toBeUndefined();
  },
);
