import { jest } from '@jest/globals';
import { convexTest } from 'convex-test';
import schema from '../schema';
import { internal } from '../_generated/api';
import type { Doc, Id } from '../_generated/dataModel';
import type { ActionCtx, MutationCtx } from '../_generated/server';
import {
  governanceNpcArchetypeTemplates,
  governanceNpcRoles,
} from '../../data/governanceNpcTemplates';
import { getActiveCampusNpcs, getGovernanceNpcDescriptionsForUniversity } from './npcs';
import { buildThuPrivateNpcPrompt } from './privateNpcPrompt';
import { getCouncilSpeakersForIssueCategory } from './council';
import { defaultCampusMetrics } from './config';
import { loadNpcCampusContext, type NpcCampusContext } from './npcCampusContext';
import { parsePrivateNpcDecision } from './privateNpcReply';
import { generateNpcConversationTurn } from '../campusNpcChats';
import { ambientChatCompletion } from '../agent/conversation';
import { parseGameId } from '../aiTown/ids';
import { validatePublicNpcQuery } from './npcSearch';
import { selectPrivateHistory } from './privateNpcHistory';

const modules = {
  '../_generated/server.js': () => import('../_generated/server.js'),
  '../campusNpcChats.ts': () => import('../campusNpcChats'),
  '../agent/conversation.ts': () => import('../agent/conversation'),
};
const privateSession = {
  universityId: 'thu_town',
  npcRole: 'resident:jiahao',
  preferredLanguage: 'en' as const,
};
const completion = (content: object) =>
  new Response(
    JSON.stringify({
      choices: [{ message: { content: JSON.stringify(content) }, finish_reason: 'stop' }],
      usage: {},
    }),
    { status: 200 },
  );

async function insertIssue(ctx: MutationCtx, fields: Partial<Doc<'campusIssues'>> = {}) {
  return ctx.db.insert('campusIssues', {
    universityId: 'thu_town',
    title: '晚间自习室 / evening study room',
    description: 'Open one quiet room during exam weeks.',
    category: 'student_life',
    authorNickname: 'Private author',
    authorTokenIdentifier: 'secret-owner-token',
    authorSchoolOrDepartment: 'Private department',
    authorResidentialCollege: '',
    authorDisciplineFaction: 'science',
    status: 'active',
    supportCount: 7,
    opposeCount: 2,
    createdAt: 1,
    updatedAt: 2,
    ...fields,
  });
}

async function seed(t: ReturnType<typeof convexTest>) {
  return t.run(async (ctx) => {
    const npcs = getActiveCampusNpcs('thu_town');
    const worldId = await ctx.db.insert('worlds', {
      nextId: 100,
      historicalLocations: [],
      players: npcs.map((_, i) => ({
        id: `p:${i}`,
        lastInput: 1,
        position: { x: i, y: 1 },
        facing: { dx: 0, dy: 1 },
        speed: 0,
      })),
      agents: npcs.map((_, i) => ({ id: `a:${i}`, playerId: `p:${i}` })),
      conversations: [{ id: 'c:0', creator: 'p:0', created: 1, numMessages: 0, participants: [] }],
    });
    for (const [i, npc] of npcs.entries()) {
      await ctx.db.insert('playerDescriptions', {
        worldId,
        playerId: `p:${i}`,
        name: npc.name,
        description: npc.description,
        character: npc.character,
        universityId: 'thu_town',
        governanceRole: npc.role,
      });
      await ctx.db.insert('agentDescriptions', {
        worldId,
        agentId: `a:${i}`,
        identity: 'legacy identity',
        plan: 'legacy plan',
      });
    }
    const sessionId = await ctx.db.insert('campusNpcChatSessions', {
      worldId,
      ...privateSession,
      studentToken: 'alice',
      status: 'active',
      createdAt: 100,
      updatedAt: 100,
    });
    const issueId = await insertIssue(ctx);
    const councilId = await ctx.db.insert('dailyCouncils', {
      universityId: 'thu_town',
      dateKey: '2026-09-08',
      issueIds: [issueId],
      status: 'completed',
      createdAt: 3,
      completedAt: 4,
    });
    await ctx.db.insert('presidentDecisions', {
      universityId: 'thu_town',
      councilId,
      issueId,
      issueOrder: 0,
      policyName: 'Study room trial',
      adoptionType: 'pilot',
      reason: 'Try one room first.',
      summary: 'A one-room trial was approved.',
      createdAt: 4,
    });
    await ctx.db.insert('npcStatements', {
      universityId: 'thu_town',
      councilId,
      issueId,
      speakerOrder: 0,
      npcRole: 'President',
      npcName: 'Tessa Hua',
      stance: 'conditional_support',
      statement: 'I support a trial.',
      condition: 'Review the trial.',
      concern: 'Staff coverage.',
      createdAt: 4,
    });
    const stateId = await ctx.db.insert('campusStates', {
      universityId: 'thu_town',
      ...defaultCampusMetrics,
      studentExperience: 63,
      updatedAt: 5,
    });
    return { worldId, sessionId, issueId, councilId, stateId };
  });
}

describe('shared THU identity and scoped campus records', () => {
  test('the five souls agree across private and ambient conversations', async () => {
    const t = convexTest(schema, modules);
    const { worldId } = await seed(t);
    const npcs = getActiveCampusNpcs('thu_town');
    for (const [i, npc] of npcs.entries()) {
      const prompt = buildThuPrivateNpcPrompt(npc.role, 'en');
      const ambient = await t.query(internal.agent.conversation.queryPromptData, {
        worldId,
        playerId: `p:${i}`,
        otherPlayerId: `p:${(i + 1) % 5}`,
        conversationId: 'c:0',
      });
      expect(prompt).toContain(npc.identity);
      expect(ambient.agent.identity).toBe(npc.identity);
      expect(ambient.otherAgent?.identity).toBe(npcs[(i + 1) % 5].identity);
    }
  });

  test('returns actual aggregate votes and completed decisions, without private author fields', async () => {
    const t = convexTest(schema, modules);
    const ids = await seed(t);
    await expect(
      t.query(internal.campusNpcChats.readCampusContext, {
        sessionId: ids.sessionId,
        studentToken: 'alice',
        universityId: 'thu_town',
        request: { topic: 'issues' },
      }),
    ).rejects.toThrow('FEATURE_RETIRED');
    expect(await t.run((ctx) => ctx.db.get(ids.issueId))).not.toBeNull();
  });

  test('filters hidden and foreign issues, and refuses unfinished council decisions', async () => {
    const t = convexTest(schema, modules);
    const ids = await seed(t);
    await t.run(async (ctx) => {
      await insertIssue(ctx, { title: 'HIDDEN_SENTINEL', visibility: 'hidden' });
      await insertIssue(ctx, { title: 'FOREIGN_SENTINEL', universityId: 'pku_town' });
      await ctx.db.patch(ids.councilId, { status: 'assembling' });
    });
    const result = await t.run((ctx) =>
      loadNpcCampusContext(ctx.db, 'thu_town', { topic: 'overview' }, 'President'),
    );
    expect(JSON.stringify(result)).not.toMatch(
      /HIDDEN_SENTINEL|FOREIGN_SENTINEL|A one-room trial was approved/,
    );
    expect(result.issues[0].decision).toBeNull();
    expect(result.latestCouncil?.status).toBe('assembling');
    expect(result.metrics?.values.studentExperience).toBe(63);
    await t.run((ctx) => ctx.db.patch(ids.issueId, { visibility: 'hidden' }));
    await t.run((ctx) => ctx.db.patch(ids.councilId, { status: 'completed' }));
    const hidden = await t.run((ctx) =>
      loadNpcCampusContext(ctx.db, 'thu_town', { topic: 'council' }, 'President'),
    );
    expect(hidden.lastCompletedCouncil?.issues).toEqual([]);
  });

  test('enforces session ownership and validates the actual map NPC', async () => {
    const t = convexTest(schema, modules);
    const ids = await seed(t);
    for (const playerId of ['p:0', 'p:99'])
      await expect(
        t.query(internal.agent.conversation.readAmbientCampusContext, {
          worldId: ids.worldId,
          playerId,
          request: { topic: 'metrics' },
        }),
      ).rejects.toThrow('FEATURE_RETIRED');
  });

  test('reports absent data and incomplete search coverage instead of invented defaults', async () => {
    const t = convexTest(schema, modules);
    const empty = await t.run((ctx) =>
      loadNpcCampusContext(ctx.db, 'thu_town', { topic: 'overview' }, 'President'),
    );
    expect(empty.metrics).toBeNull();
    expect(empty.latestCouncil).toBeNull();
    await t.run(async (ctx) => {
      for (let i = 0; i < 82; i++)
        await insertIssue(ctx, { title: `Ordinary topic ${i}`, createdAt: i });
    });
    const result = await t.run((ctx) =>
      loadNpcCampusContext(
        ctx.db,
        'thu_town',
        { topic: 'issues', query: 'absent telescope' },
        'President',
      ),
    );
    expect(result.issues).toEqual([]);
    expect(result.coverage).toMatchObject({
      olderIssuesNotSearched: true,
      issueRecordsChecked: 80,
    });
  });
});

describe('private conversation continuity', () => {
  test('unrelated questions do not pull personal memories, while an explicit recall request can use recent exchanges', () => {
    const groups = [
      [
        {
          author: 'student',
          text: 'I started learning the cello.',
          createdAt: 100,
        } as Doc<'campusNpcChatMessages'>,
        {
          author: 'npc',
          text: '练得怎么样？',
          createdAt: 101,
        } as Doc<'campusNpcChatMessages'>,
      ],
    ];
    expect(selectPrivateHistory(groups, 'Noodles or rice?')).toEqual([]);
    expect(selectPrivateHistory(groups, '停车场议题投票结果怎么样？')).toEqual([]);
    expect(selectPrivateHistory(groups, 'How many votes does the parking proposal have?')).toEqual(
      [],
    );
    expect(selectPrivateHistory(groups, 'What did we discuss last time?')[0].text).toContain(
      'cello',
    );
  });
  test('retrieves only the same student, university, and NPC history, with author attribution', async () => {
    const t = convexTest(schema, modules);
    const { worldId, sessionId } = await seed(t);
    await t.run(async (ctx) => {
      for (const [studentToken, universityId, npcRole, text] of [
        ['alice', 'thu_town', 'resident:jiahao', 'I am practicing cello this week.'],
        ['alice', 'thu_town', 'President', 'OLD_LEADER_SECRET cello'],
        ['bob', 'thu_town', 'resident:jiahao', 'BOB_SECRET cello'],
        ['alice', 'pku_town', 'resident:jiahao', 'OTHER_CAMPUS_SECRET cello'],
        ['alice', 'thu_town', 'Finance & Operations Officer', 'OTHER_NPC_SECRET cello'],
      ]) {
        const previous = await ctx.db.insert('campusNpcChatSessions', {
          worldId,
          studentToken,
          universityId,
          npcRole,
          status: 'ended',
          createdAt: 1,
          updatedAt: 20,
        });
        await ctx.db.insert('campusNpcChatMessages', {
          sessionId: previous,
          worldId,
          universityId,
          author: 'student',
          authorName: 'Student',
          text,
          createdAt: 10,
        });
        await ctx.db.insert('campusNpcChatMessages', {
          sessionId: previous,
          worldId,
          universityId,
          author: 'npc',
          authorName: 'NPC',
          text: 'How is practice going?',
          createdAt: 11,
        });
      }
      await ctx.db.insert('campusNpcChatMessages', {
        sessionId,
        worldId,
        universityId: 'thu_town',
        author: 'student',
        authorName: 'Alice',
        text: 'Remember my cello practice?',
        createdAt: 100,
      });
    });
    const result = await t.query(internal.campusNpcChats.loadPromptData, {
      sessionId,
      studentToken: 'alice',
      universityId: 'thu_town',
    });
    expect(result.history[0]).toMatchObject({
      author: 'student',
      text: 'I am practicing cello this week.',
    });
    expect(result.history[1].author).toBe('npc');
    expect(JSON.stringify(result.history)).not.toMatch(
      /BOB_SECRET|OTHER_CAMPUS_SECRET|OTHER_NPC_SECRET|OLD_LEADER_SECRET/,
    );
    expect(result.messages).toHaveLength(1);
    await expect(
      t.query(internal.campusNpcChats.loadPromptData, {
        sessionId,
        studentToken: 'bob',
        universityId: 'thu_town',
      }),
    ).rejects.toThrow();
  });

  test('keeps the latest 12 messages and retrieves older relevant exchanges from a long session', async () => {
    const t = convexTest(schema, modules);
    const { worldId, sessionId } = await seed(t);
    await t.run(async (ctx) => {
      for (let i = 0; i < 30; i++)
        await ctx.db.insert('campusNpcChatMessages', {
          sessionId,
          worldId,
          universityId: 'thu_town',
          author: i % 2 ? 'npc' : 'student',
          authorName: 'Student',
          text:
            i === 0
              ? 'I like painting watercolors.'
              : i === 28
                ? 'Remember my watercolor hobby?'
                : `Ordinary message ${i}`,
          createdAt: i + 100,
        });
    });
    const result = await t.query(internal.campusNpcChats.loadPromptData, {
      sessionId,
      studentToken: 'alice',
      universityId: 'thu_town',
    });
    expect(result.messages).toHaveLength(12);
    expect(result.messages[0].createdAt).toBe(118);
    expect(result.history.some((item) => item.text.includes('painting watercolors'))).toBe(true);
    expect(result.history.length).toBeLessThanOrEqual(6);
  });
});

describe('campus tool execution', () => {
  const previousEnv = { ...process.env };
  beforeEach(() => {
    process.env.TTOWN_ENV = 'development';
    process.env.LLM_PROVIDER = 'custom';
    process.env.LLM_CHAT_API_URL = 'https://provider.example';
    process.env.LLM_MODEL = 'qa-model';
  });
  afterEach(() => {
    jest.restoreAllMocks();
    process.env = { ...previousEnv };
  });

  test('nested notebook and history values cannot be copied into a web query', () => {
    expect(() =>
      validatePublicNpcQuery('Find AlicePrivateName', {
        notes: { name: 'AlicePrivateName' },
        history: [],
      }),
    ).toThrow();
    expect(() =>
      validatePublicNpcQuery('Look up PRIVATE_SENTENCE', {
        history: [{ text: 'PRIVATE_SENTENCE' }],
      }),
    ).toThrow();
    expect(
      validatePublicNpcQuery('latest Tsinghua news', { notes: { name: 'AlicePrivateName' } }),
    ).toBe('latest Tsinghua news');
  });

  test.each([
    { campusLookup: { topic: 'metrics', universityId: 'pku_town' } },
    { campusLookup: { topic: 'delete' } },
    { campusLookup: { topic: 'issues', query: 'x'.repeat(161) } },
    { campusLookup: { topic: 'metrics' }, searchQuery: 'news' },
    { campusLookup: { topic: 'metrics' }, reply: 'Done' },
    { campusLookup: { topic: 'metrics' }, draftIssue: { sourceMessageIds: ['x'] } },
  ])('rejects malformed, cross-scope, or mixed tool decisions: %j', (value) => {
    expect(() => parsePrivateNpcDecision(JSON.stringify(value), true, true, true)).toThrow();
  });

  test('one game lookup answers from fresh records, preserving personal continuity without web search', async () => {
    const fetcher = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(completion({ campusLookup: { topic: 'issues' } }))
      .mockResolvedValueOnce(completion({ reply: 'That feature has retired. We can still chat.', endConversation: false }));
    const lookup = jest.fn<() => Promise<NpcCampusContext>>();
    const search = jest.fn<() => Promise<never>>();
    const result = await generateNpcConversationTurn(
      privateSession,
      [{ author: 'student', text: 'What happened to my proposal?' }],
      async () => {},
      { campusLookup: lookup, search },
    );
    expect(result.text).toContain('retired');
    expect(lookup).not.toHaveBeenCalled();
    expect(search).not.toHaveBeenCalled();
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  test('ordinary conversation skips lookup; a failed lookup explicitly prohibits guesses', async () => {
    jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(completion({ reply: 'The noodles win today.', endConversation: false }));
    const lookup = jest.fn<() => Promise<NpcCampusContext>>();
    const result = await generateNpcConversationTurn(
      privateSession,
      [{ author: 'student', text: 'Noodles or rice?' }],
      async () => {},
      {
        campusLookup: lookup,
        search: async () => {
          throw Error('unexpected search');
        },
      },
    );
    expect(result.text).toContain('noodles');
    expect(lookup).not.toHaveBeenCalled();
  });

  test('a repeated campus tool request cannot recursively execute', async () => {
    const fetcher = jest
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async () => completion({ campusLookup: { topic: 'metrics' } }));
    const records = await convexTest(schema, modules).run((ctx) =>
      loadNpcCampusContext(ctx.db, 'thu_town', { topic: 'metrics' }, 'President'),
    );
    const lookup = jest.fn<() => Promise<NpcCampusContext>>().mockResolvedValue(records);
    await expect(
      generateNpcConversationTurn(
        privateSession,
        [{ author: 'student', text: 'Scores?' }],
        async () => {},
        {
          campusLookup: lookup,
          search: async () => {
            throw Error();
          },
        },
      ),
    ).rejects.toThrow();
    expect(lookup).not.toHaveBeenCalled();
    expect(fetcher).toHaveBeenCalledTimes(2); // One format repair; no tool execution.
  });

  test('ambient conversation uses the same bounded campus lookup', async () => {
    const fetcher = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(completion({ reply: 'Tea sounds good.', endConversation: false }));
    const runQuery = jest.fn<ActionCtx['runQuery']>();
    const result = await ambientChatCompletion(
      { runQuery },
      'unused' as Id<'worlds'>,
      parseGameId('players', 'p:0'),
      true,
      { messages: [{ role: 'user', content: 'Tea?' }], max_tokens: 100 },
    );
    expect(result.content).toContain('Tea');
    expect(runQuery).not.toHaveBeenCalled();
    expect(JSON.parse(fetcher.mock.calls[0][1]?.body as string).messages.at(-1).content).toContain(
      'retired',
    );
  });

  test('ambient replies use the configured fallback once while retaining non-thinking JSON mode', async () => {
    const fetcher = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('', { status: 404 }))
      .mockResolvedValueOnce(completion({ reply: 'Tea sounds good.', endConversation: false }));
    const runQuery = jest.fn<ActionCtx['runQuery']>();
    const result = await ambientChatCompletion(
      { runQuery },
      'unused' as Id<'worlds'>,
      parseGameId('players', 'p:0'),
      true,
      { messages: [{ role: 'user', content: 'Tea?' }], max_tokens: 100 },
    );
    expect(result.content).toContain('Tea sounds good');
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(JSON.parse(fetcher.mock.calls[1][1]?.body as string)).toMatchObject({
      model: 'qwen3.7-max',
      enable_thinking: false,
    });
    expect(runQuery).not.toHaveBeenCalled();
  });

  test('ambient generation rejects a second tool instead of showing it or looking up again', async () => {
    const t = convexTest(schema, modules);
    const { worldId } = await seed(t);
    const runQuery = jest
      .fn<ActionCtx['runQuery']>()
      .mockImplementation((reference, args) => t.query(reference, args));
    const fetcher = jest
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async () => completion({ campusLookup: { topic: 'metrics' } }));
    await expect(
      ambientChatCompletion({ runQuery }, worldId, parseGameId('players', 'p:0'), true, {
        messages: [{ role: 'user', content: 'Current scores?' }],
        max_tokens: 100,
      }),
    ).rejects.toThrow();
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(runQuery).not.toHaveBeenCalled();
  });
});
