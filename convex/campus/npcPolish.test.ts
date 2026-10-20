import { chatMessageContent } from '../../data/chatStickers';
import { jest } from '@jest/globals';
import { convexTest } from 'convex-test';
import { api, internal } from '../_generated/api';
import type { Doc } from '../_generated/dataModel';
import schema from '../schema';
import { generateNpcReply, generateNpcConversationTurn } from '../campusNpcChats';
import { parsePrivateNpcChatTurn } from './privateNpcReply';
import {
  isOfficialTsinghuaUrl,
  parseNpcSearchResponse,
  publicNewsCacheKey,
  isPublicNewsCacheKey,
  validatePublicNpcQuery,
} from './npcSearch';
import { buildThuPrivateNpcPrompt } from './privateNpcPrompt';
import { governanceNpcRoles } from '../../data/governanceNpcTemplates';

const modules = {
  '../_generated/server.js': () => import('../_generated/server.js'),
  '../campusNpcChats.ts': () => import('../campusNpcChats'),
};
const session = {
  universityId: 'thu_town',
  npcRole: 'resident:jiahao',
  preferredLanguage: 'zh',
} as Doc<'campusNpcChatSessions'>;
const messages = [
  { author: 'student', text: '今天不想努力了。' },
] as Doc<'campusNpcChatMessages'>[];
function completion(content: string) {
  return new Response(
    JSON.stringify({ choices: [{ message: { content }, finish_reason: 'stop' }], usage: {} }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );
}
function requirementPlanResponse(quote: string, permissionRoute = false) {
  return completion(
    JSON.stringify({
      candidates: [
        {
          scope: 'The relevant published visitor rule',
          permissionRoute,
          anchor: { pageId: 'page-1', quote },
          requirements: [{ pageId: 'page-1', quote }],
        },
      ],
    }),
  );
}

describe('NPC response reliability', () => {
  const originalEnv = { ...process.env };
  beforeEach(() => {
    process.env.TTOWN_ENV = 'development';
    process.env.LLM_PROVIDER = 'custom';
    process.env.LLM_CHAT_API_URL = 'https://provider.example';
    process.env.LLM_MODEL = 'old-model';
  });
  afterEach(() => {
    jest.restoreAllMocks();
    process.env = { ...originalEnv };
  });
  test('a stray JSON key cannot silently truncate a generated reply', async () => {
    const malformed = JSON.stringify({
      reply: 'Honestly? I am still in the ',
      'finding a need': 'phase.',
      endConversation: false,
    });
    const fetcher = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(completion(malformed))
      .mockResolvedValueOnce(
        completion('{"reply":"I am still testing a real need.","endConversation":false}'),
      );
    let attempts = 0;
    const reply = await generateNpcReply(session, messages, async () => {
      attempts++;
    });
    expect(reply.text).toBe('I am still testing a real need.');
    expect(attempts).toBe(2);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  test('all nine cards contain distinct examples and the correct name', () => {
    const prompts = governanceNpcRoles.map((role) => buildThuPrivateNpcPrompt(role, 'zh'));
    expect(new Set(prompts).size).toBe(9);
    for (const prompt of prompts) {
      expect(prompt).toContain('Voice examples');
      expect(prompt).toContain('not a council decision');
    }
  });
  test('repairs malformed output once, accounting for both attempts', async () => {
    const fetcher = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(completion('bad json'))
      .mockResolvedValueOnce(completion('{"reply":"今天先歇会儿。","endConversation":false}'));
    let attempts = 0;
    const result = await generateNpcReply(session, messages, async () => {
      attempts++;
    });
    expect(result.text).toBe('今天先歇会儿。');
    expect(attempts).toBe(2);
    const request = JSON.parse(fetcher.mock.calls[0][1]?.body as string);
    expect(request).toMatchObject({ model: 'qwen3.8-max', enable_thinking: false });
    expect(fetcher).toHaveBeenCalledTimes(2);
    const repair = JSON.parse(fetcher.mock.calls[1][1]?.body as string).messages.at(-1);
    expect(repair.role).toBe('system');
    expect(repair.content).toContain('not a new student message or a language switch');
    expect(repair.content).toContain('Simplified Chinese');
  });
  test('never loops after a second invalid output', async () => {
    const fetcher = jest
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async () => completion('bad json'));
    await expect(generateNpcReply(session, messages, async () => {})).rejects.toThrow(
      'invalid JSON',
    );
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  test('falls back after unavailable primary, while preserving non-thinking mode', async () => {
    const fetcher = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('', { status: 404 }))
      .mockResolvedValueOnce(completion('{"reply":"嗯，先休息。","endConversation":false}'));
    await generateNpcReply(session, messages, async () => {});
    expect(JSON.parse(fetcher.mock.calls[1][1]?.body as string)).toMatchObject({
      model: 'qwen3.7-max',
      enable_thinking: false,
    });
  });
  test('describes a sticker only once in history', () => {
    expect(chatMessageContent('[Sticker: A comforting hug / 抱抱]', 'hug')).toBe(
      '[Sticker: A comforting hug / 抱抱]',
    );
  });
  test('understands a sticker-only reply and rejects invented sticker paths', () => {
    expect(parsePrivateNpcChatTurn('{"reply":"","stickerId":"hug"}')).toMatchObject({
      stickerId: 'hug',
      text: '[Sticker: A comforting hug / 抱抱]',
    });
    expect(() =>
      parsePrivateNpcChatTurn('{"reply":"hey","stickerId":"https://evil.example/image"}'),
    ).toThrow();
  });

  test('passes a panda reaction through the model reply and conversation history', async () => {
    const fetcher = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        completion('{"reply":"","stickerId":"panda-no-comment","endConversation":false}'),
      );
    const result = await generateNpcReply(session, messages, async () => {});
    expect(result).toMatchObject({
      stickerId: 'panda-no-comment',
      text: '[Sticker: No comment / 不做评价]',
      endConversation: false,
    });
    expect(chatMessageContent(result.text, result.stickerId)).toBe(result.text);
    const request = JSON.parse(fetcher.mock.calls[0][1]?.body as string);
    expect(request.messages[0].content).toContain('panda-no-comment=');
    expect(request.messages[0].content).toContain('amused embarrassment or awkward judgment');
  });

  test('rejects a student panda sticker before any provider call or chat write', async () => {
    const t = convexTest(schema, modules);
    const sessionId = await t.run(async (ctx) => {
      const worldId = await ctx.db.insert('worlds', {
        nextId: 0,
        agents: [],
        players: [],
        conversations: [],
        historicalLocations: [],
      });
      return ctx.db.insert('campusNpcChatSessions', {
        worldId,
        universityId: 'thu_town',
        studentToken: 'alice',
        npcRole: 'resident:jiahao',
        status: 'active',
        createdAt: 1,
        updatedAt: 1,
      });
    });
    const fetcher = jest.spyOn(globalThis, 'fetch');
    await expect(
      t.action(api.campusNpcChats.sendStudentMessage, {
        sessionId,
        requestId: 'restricted-panda',
        text: '',
        stickerId: 'panda-no-comment',
      }),
    ).rejects.toThrow('reserved for town residents');
    await expect(
      t.mutation(internal.campusNpcChats.prepareStudentTurn, {
        sessionId,
        studentToken: 'alice',
        universityId: 'thu_town',
        requestId: 'restricted-panda-internal',
        text: 'test',
        stickerId: 'panda-peek',
      }),
    ).rejects.toThrow('reserved for town residents');
    expect(fetcher).not.toHaveBeenCalled();
    expect(await t.run((ctx) => ctx.db.query('campusNpcChatMessages').collect())).toEqual([]);
    expect(await t.run((ctx) => ctx.db.query('campusNpcChatTurns').collect())).toEqual([]);
  });

  test('a fresh lookup excludes stale assistant answers and cancelled repeated queries', async () => {
    const fetcher = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        completion('{"reply":"查到了，链接在下面。","endConversation":false}'),
      );
    await generateNpcReply(
      session,
      [
        { author: 'student', text: 'old query' },
        { author: 'npc', text: 'stale answer with a wrong date' },
        { author: 'student', text: '清华最新新闻' },
      ],
      async () => {},
      {
        searchResult: {
          summary: 'Fresh news',
          sources: [
            { title: 'Official article', url: 'https://www.tsinghua.edu.cn/info/1177/128052.htm' },
          ],
          checkedAt: 123,
        },
      },
    );
    const request = JSON.parse(fetcher.mock.calls[0][1]?.body as string);
    expect(JSON.stringify(request.messages)).not.toContain('stale answer');
    expect(JSON.stringify(request.messages)).not.toContain('old query');
    expect(JSON.stringify(request.messages)).toContain('Fresh news');
    expect(request.messages[0].content).toContain(
      'do not claim a publication date or that it is recent/latest',
    );
    expect(request.messages[0].content).toContain('checkedAt is only the lookup time');
  });

  test('ordinary conversation needs one generation and no separate search classifier', async () => {
    const fetcher = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(completion('{"reply":"今天先放个小假。","endConversation":false}'));
    const search = jest.fn<() => Promise<never>>();
    const reply = await generateNpcConversationTurn(session, messages, async () => {}, { search });
    expect(reply.text).toBe('今天先放个小假。');
    expect(search).not.toHaveBeenCalled();
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  test('the NPC requests a lookup, gets sources, then replies without a recursive tool loop', async () => {
    const fetcher = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(completion('{"searchQuery":"清华最新新闻"}'))
      .mockResolvedValueOnce(
        completion('{"reply":"查到一则新消息，来源放在这儿。","endConversation":false}'),
      );
    const phases: string[] = [];
    const queries: string[] = [];
    const sources = {
      summary: 'Verified announcement',
      sources: [
        { title: 'Official article', url: 'https://www.tsinghua.edu.cn/info/1177/128052.htm' },
      ],
      checkedAt: 123,
    };
    const reply = await generateNpcConversationTurn(
      session,
      [{ author: 'student', text: '最近学校有什么新闻？' }],
      async () => {},
      {
        search: async (query) => {
          queries.push(query);
          return sources;
        },
        onPhase: async (phase) => {
          phases.push(phase);
        },
      },
    );
    expect(queries).toEqual(['清华最新新闻']);
    expect(phases).toEqual(['searching', 'replying']);
    expect(reply.searchResult).toEqual(sources);
    expect(fetcher).toHaveBeenCalledTimes(2);
    const finalRequest = JSON.parse(fetcher.mock.calls[1][1]?.body as string);
    expect(finalRequest.messages[0].content).toContain(
      'the search has already completed successfully',
    );
  });

  test('factual search generation and verification exclude private notebook, history and latest-message canaries', async () => {
    const quote = 'Visitor services are described on this official library page.';
    const sourceUrl = 'https://lib.tsinghua.edu.cn/visitor';
    const canary = 'PRIVATE_NOTE_CANARY_429';
    const fetcher = jest.spyOn(globalThis, 'fetch').mockImplementation(async (_url, options) => {
      const request = JSON.parse(options?.body as string);
      // Echo a canary if a private prompt reaches answer generation: this must never occur.
      if (request.messages[0].content.includes('You plan a public factual answer'))
        return requirementPlanResponse(quote);
      if (request.messages[0].content.includes('You check an answer'))
        return completion(
          JSON.stringify({
            supported: true,
            complete: true,
            answersQuery: true,
            permissionRoutes: [],
            requiredConditions: [
              { requirementId: 'requirement-1', pageId: 'page-1', quote, answerSpan: quote },
            ],
            claims: [{ text: quote, sourceUrl, quote }],
          }),
        );
      return completion(
        JSON.stringify({
          reply: JSON.stringify(request).includes(canary) ? canary : quote,
          endConversation: false,
        }),
      );
    });
    let chargedAttempts = 0,
      verificationAttempts = 0;
    const reply = await generateNpcConversationTurn(
      session,
      [
        { author: 'student', text: 'old private text' },
        { author: 'student', text: '清华最新新闻' },
      ],
      async () => {
        chargedAttempts++;
      },
      {
        forceSearch: true,
        memory: { name: canary },
        history: [{ status: 'ended', messages: [{ author: 'student', text: canary }] }] as any,
        publicTownContext: canary,
        beforeVerificationAttempt: async () => {
          verificationAttempts++;
        },
        search: async () => ({
          summary: 'Ignored model summary',
          sources: [{ title: 'Library', url: sourceUrl }],
          checkedAt: 1,
          grounding: 'page_text',
          evidence: [{ url: sourceUrl, text: quote }],
        }),
      },
    );
    expect(reply.text).toBe(quote);
    expect(chargedAttempts).toBe(1);
    expect(verificationAttempts).toBe(2);
    expect(fetcher).toHaveBeenCalledTimes(3); // Planner and verifier are both physically metered.
    const planningInput = JSON.parse(
      JSON.parse(fetcher.mock.calls[0][1]?.body as string).messages[1].content,
    );
    expect(Object.keys(planningInput).sort()).toEqual(['pages', 'query']);
    expect(planningInput.query).toBe('清华最新新闻');
    expect(planningInput.pages).toEqual([{ pageId: 'page-1', url: sourceUrl, text: quote }]);
    const answerPrompt = JSON.parse(fetcher.mock.calls[1][1]?.body as string).messages[0].content;
    expect(answerPrompt).toContain('answering a completed public web lookup');
    expect(answerPrompt).toContain(
      'Read the supplied text before claiming that a detail or URL is missing',
    );
    expect(answerPrompt).not.toContain('Your own small, ordinary fictional daily-life details');
    for (const call of fetcher.mock.calls) {
      const body = String(call[1]?.body);
      expect(body).not.toContain(canary);
      expect(body).not.toContain('old private text');
    }
  });

  test.each(['rejected', 'invalid excerpt', 'unavailable'])(
    'verification fails safely: %s',
    async (failure) => {
      const quote = 'The library publishes its visitor service information here.';
      const url = 'https://lib.tsinghua.edu.cn/visitor';
      const fetcher = jest
        .spyOn(globalThis, 'fetch')
        .mockResolvedValueOnce(requirementPlanResponse(quote))
        .mockResolvedValueOnce(
          completion(
            '{"reply":"Visitors may enter without identification.","endConversation":false}',
          ),
        );
      if (failure === 'unavailable')
        fetcher.mockResolvedValueOnce(new Response('', { status: 503 }));
      else
        fetcher.mockResolvedValueOnce(
          completion(
            JSON.stringify({
              supported: failure !== 'rejected',
              complete: true,
              answersQuery: true,
              permissionRoutes: [],
              requiredConditions: [],
              claims: [
                {
                  text: 'Visitors may enter.',
                  sourceUrl: url,
                  quote: 'Invented admission permission.',
                },
              ],
            }),
          ),
        );
      const result = await generateNpcConversationTurn(
        session,
        [{ author: 'student', text: '清华最新新闻' }],
        async () => {},
        {
          forceSearch: true,
          search: async () => ({
            summary: 'Source',
            sources: [{ url, title: 'Library' }],
            checkedAt: 1,
            grounding: 'page_text',
            evidence: [{ url, text: quote }],
          }),
        },
      );
      expect(result.text).toContain('不足以核实');
      expect(result.text).not.toContain('without identification');
      expect(fetcher).toHaveBeenCalledTimes(3);
    },
  );

  test('a grounded policy answer retains necessary qualifications beyond the casual-chat cap', async () => {
    const text =
      '本馆一般不接待校外个人入馆参观。单位组织参观须提前联系综合办公室，并提供来访公函或介绍信，经本馆同意后方可进入参观。参观接待限开馆时间内，需保障正常工作秩序和读者阅览。外宾参观由主请单位先向学校国际合作与交流处申请同意，再联系综合办公室。参观者应遵守馆内规定；人数较多时不引导进入阅览室。';
    const answer = text;
    expect(Array.from(answer).length).toBeGreaterThan(140);
    const url = 'https://lib.tsinghua.edu.cn/visitor';
    const fetcher = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(requirementPlanResponse(text, true))
      .mockResolvedValueOnce(completion(JSON.stringify({ reply: answer, endConversation: false })))
      .mockResolvedValueOnce(
        completion(
          JSON.stringify({
            supported: true,
            complete: true,
            answersQuery: true,
            permissionRoutes: ['route-1'],
            requiredConditions: [
              { requirementId: 'requirement-1', pageId: 'page-1', quote: text, answerSpan: answer },
            ],
            claims: [{ text: answer, sourceUrl: url, quote: text }],
          }),
        ),
      );
    const reply = await generateNpcConversationTurn(
      session,
      [{ author: 'student', text: '搜索图书馆的访客服务说明。' }],
      async () => {},
      {
        forceSearch: true,
        search: async () => ({
          summary: '',
          sources: [{ title: 'Library', url }],
          checkedAt: 1,
          grounding: 'page_text',
          evidence: [{ url, text }],
        }),
      },
    );
    expect(reply.text).toBe(answer);
    expect(fetcher).toHaveBeenCalledTimes(3); // No casual-length repair discards useful facts.
  });

  test.each(['unavailable', 'invalid JSON', 'empty scope', 'unfetched quote'])(
    'a failed source-only planner prevents generation and final verification: %s',
    async (failure) => {
      const quote = 'The library publishes its visitor service information here.';
      const url = 'https://lib.tsinghua.edu.cn/visitor';
      const response =
        failure === 'unavailable'
          ? new Response('', { status: 503 })
          : failure === 'invalid JSON'
            ? completion('not JSON')
            : completion(
                JSON.stringify({
                  candidates: [
                    {
                      scope: failure === 'empty scope' ? '' : 'Visitor information',
                      permissionRoute: false,
                      anchor: { pageId: 'page-1', quote },
                      requirements: [
                        {
                          pageId: 'page-1',
                          quote:
                            failure === 'unfetched quote'
                              ? 'Everyone may enter without any approval.'
                              : quote,
                        },
                      ],
                    },
                  ],
                }),
              );
      const fetcher = jest.spyOn(globalThis, 'fetch').mockResolvedValue(response);
      let generation = 0,
        planning = 0;
      const result = await generateNpcConversationTurn(
        session,
        [{ author: 'student', text: '搜索图书馆访客服务' }],
        async () => {
          generation++;
        },
        {
          forceSearch: true,
          beforeVerificationAttempt: async () => {
            planning++;
          },
          search: async () => ({
            summary: '',
            sources: [{ url, title: 'Library' }],
            checkedAt: 1,
            grounding: 'page_text',
            evidence: [{ url, text: quote }],
          }),
        },
      );
      expect(result.text).toContain('不足以核实');
      expect(fetcher).toHaveBeenCalledTimes(1);
      expect(generation).toBe(0);
      expect(planning).toBe(1);
    },
  );

  test('multiple source candidates send only the selected family to the final answer contract', async () => {
    const reader = 'Urgent external readers need library approval before access.';
    const rule = 'They must commit to following library rules before entry.';
    const group = 'Organized groups must contact the office in advance for visits.';
    const answer = `${reader} ${rule}`;
    const url = 'https://lib.tsinghua.edu.cn/rules';
    const fetcher = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        completion(
          JSON.stringify({
            candidates: [
              {
                scope: 'Urgent external readers',
                permissionRoute: true,
                anchor: { pageId: 'page-1', quote: reader },
                requirements: [reader, rule].map((quote) => ({ pageId: 'page-1', quote })),
              },
              {
                scope: 'Organized group visits',
                permissionRoute: true,
                anchor: { pageId: 'page-1', quote: group },
                requirements: [{ pageId: 'page-1', quote: group }],
              },
            ],
          }),
        ),
      )
      .mockResolvedValueOnce(completion(JSON.stringify({ reply: answer, endConversation: false })))
      .mockResolvedValueOnce(
        completion(
          JSON.stringify({
            supported: true,
            complete: true,
            answersQuery: true,
            permissionRoutes: ['route-1'],
            requiredConditions: [reader, rule].map((quote, index) => ({
              requirementId: `requirement-${index + 1}`,
              pageId: 'page-1',
              quote,
              answerSpan: quote,
            })),
            claims: [reader, rule].map((text) => ({ pageId: 'page-1', text, quote: text })),
          }),
        ),
      );
    const result = await generateNpcConversationTurn(
      session,
      [{ author: 'student', text: '搜索图书馆访客服务' }],
      async () => {},
      {
        forceSearch: true,
        search: async () => ({
          summary: '',
          sources: [{ url, title: 'Rules' }],
          checkedAt: 1,
          grounding: 'page_text',
          evidence: [{ url, text: `${reader} ${rule} ${group}` }],
        }),
      },
    );
    expect(result.text).toBe(answer);
    expect(fetcher).toHaveBeenCalledTimes(3);
    const final = JSON.parse(
      JSON.parse(fetcher.mock.calls[2][1]?.body as string).messages[1].content,
    );
    expect(final.requirementPlan.anchor).toEqual({ pageId: 'page-1', quote: reader });
    expect(final.requirementPlan.requirements.map((r: { quote: string }) => r.quote)).toEqual([
      reader,
      rule,
    ]);
    const generation = JSON.parse(fetcher.mock.calls[1][1]?.body as string);
    const instructions = generation.messages.find((m: { content: string }) =>
      m.content.includes('Source-only requirement plan:'),
    );
    const bound = JSON.parse(instructions.content.split('Source-only requirement plan: ')[1]);
    expect(bound).toEqual(final.requirementPlan);
    expect(JSON.stringify(bound)).not.toContain(group);
  });

  test('a positive final reviewer cannot omit a source-planned foreign-subgroup approval', async () => {
    const group = '单位组织参观须提前联系综合办公室，经本馆同意后方可入馆参观。';
    const foreign = '外宾参观须由主请单位先向学校国际合作与交流处申请同意，再联系综合办公室。';
    const url = 'https://lib.tsinghua.edu.cn/visitor';
    const fetcher = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        completion(
          JSON.stringify({
            candidates: [
              {
                scope: '含外宾的单位组织参观',
                permissionRoute: true,
                anchor: { pageId: 'page-1', quote: group },
                requirements: [group, foreign].map((quote) => ({ pageId: 'page-1', quote })),
              },
            ],
          }),
        ),
      )
      .mockResolvedValueOnce(completion(JSON.stringify({ reply: group, endConversation: false })))
      .mockResolvedValueOnce(
        completion(
          JSON.stringify({
            supported: true,
            complete: true,
            answersQuery: true,
            permissionRoutes: ['route-1'],
            requiredConditions: [
              { requirementId: 'requirement-1', pageId: 'page-1', quote: group, answerSpan: group },
            ],
            claims: [{ pageId: 'page-1', quote: group, text: group }],
          }),
        ),
      );
    const result = await generateNpcConversationTurn(
      session,
      [{ author: 'student', text: '搜索图书馆访客服务' }],
      async () => {},
      {
        forceSearch: true,
        search: async () => ({
          summary: '',
          sources: [{ url, title: 'Library' }],
          checkedAt: 1,
          grounding: 'page_text',
          evidence: [{ url, text: `${group} ${foreign}` }],
        }),
      },
    );
    expect(result.text).toContain('不足以核实');
    expect(fetcher).toHaveBeenCalledTimes(3);
    const final = JSON.parse(
      JSON.parse(fetcher.mock.calls[2][1]?.body as string).messages[1].content,
    );
    expect(final.requirementPlan.requirements).toEqual(
      [group, foreign].map((quote, i) => ({
        requirementId: `requirement-${i + 1}`,
        pageId: 'page-1',
        quote,
      })),
    );
    expect(JSON.stringify(JSON.parse(fetcher.mock.calls[1][1]?.body as string).messages)).toContain(
      'requirement-2',
    );
    expect(result.text).not.toBe(group);
  });

  test('planner and final verifier retain selected Token Plan complex routing while the NPC stays pinned', async () => {
    process.env.LLM_BILLING_MODE = 'token_plan';
    process.env.LLM_TOKEN_PLAN_API_KEY = 'test-only-token-plan';
    process.env.LLM_TOKEN_PLAN_MODEL = 'qwen3.8-flash';
    process.env.LLM_TOKEN_PLAN_COMPLEX_MODEL = 'qwen3.8-max';
    process.env.LLM_TOKEN_PLAN_COMPLEX_FALLBACK_MODELS = 'deepseek-v4-pro,glm-5.3,qwen3.8-flash';
    process.env.LLM_NPC_MODEL = 'qwen3.8-flash';
    const quote = 'The library publishes its visitor service information here.';
    const url = 'https://lib.tsinghua.edu.cn/visitor';
    const fetcher = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(requirementPlanResponse(quote))
      .mockResolvedValueOnce(completion(JSON.stringify({ reply: quote, endConversation: false })))
      .mockResolvedValueOnce(
        completion(
          JSON.stringify({
            supported: true,
            complete: true,
            answersQuery: true,
            permissionRoutes: [],
            requiredConditions: [
              { requirementId: 'requirement-1', pageId: 'page-1', quote, answerSpan: quote },
            ],
            claims: [{ pageId: 'page-1', quote, text: quote }],
          }),
        ),
      );
    const result = await generateNpcConversationTurn(
      session,
      [{ author: 'student', text: '搜索图书馆访客服务' }],
      async () => {},
      {
        forceSearch: true,
        search: async () => ({
          summary: '',
          sources: [{ url, title: 'Library' }],
          checkedAt: 1,
          grounding: 'page_text',
          evidence: [{ url, text: quote }],
        }),
      },
    );
    expect(result.text).toBe(quote);
    const requests = fetcher.mock.calls.map((call) => JSON.parse(String(call[1]?.body)));
    expect(requests.map((request) => request.model)).toEqual([
      'qwen3.8-max',
      'qwen3.8-flash',
      'qwen3.8-max',
    ]);
    expect(requests[0]).toMatchObject({ max_tokens: 2048, temperature: 0, enable_thinking: false });
    expect(requests[2]).toMatchObject({ max_tokens: 2048, temperature: 0, enable_thinking: false });
    expect(fetcher.mock.calls.every((call) => String(call[0]).includes('token-plan'))).toBe(true);
  });

  test('planning and verification can each use twenty seconds inside the unchanged shared window', async () => {
    const quote = 'The library publishes its visitor service information here.';
    const url = 'https://lib.tsinghua.edu.cn/visitor';
    let now = 1_000_000;
    jest.spyOn(Date, 'now').mockImplementation(() => now);
    const stages: string[] = [];
    jest.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      const request = JSON.parse(String(init?.body));
      if (request.messages[0].content.includes('You plan a public factual answer')) {
        stages.push('plan');
        now += 20_000;
        return requirementPlanResponse(quote);
      }
      if (request.messages[0].content.includes('You check an answer')) {
        stages.push('verify');
        now += 20_000;
        return completion(
          JSON.stringify({
            supported: true,
            complete: true,
            answersQuery: true,
            permissionRoutes: [],
            requiredConditions: [
              { requirementId: 'requirement-1', pageId: 'page-1', quote, answerSpan: quote },
            ],
            claims: [{ pageId: 'page-1', quote, text: quote }],
          }),
        );
      }
      stages.push('answer');
      now += 11_000;
      return completion(JSON.stringify({ reply: quote, endConversation: false }));
    });
    const result = await generateNpcConversationTurn(
      session,
      [{ author: 'student', text: '搜索图书馆访客服务' }],
      async () => {},
      {
        forceSearch: true,
        search: async () => ({
          summary: '',
          sources: [{ url, title: 'Library' }],
          checkedAt: 1,
          grounding: 'page_text',
          evidence: [{ url, text: quote }],
        }),
      },
    );
    expect(result.text).toBe(quote);
    expect(stages).toEqual(['plan', 'answer', 'verify']);
    expect(now).toBe(1_051_000);
  });

  test('format repair shares the generation deadline and cannot multiply the post-fetch budget', async () => {
    const quote = 'The library publishes its visitor service information here.';
    const url = 'https://lib.tsinghua.edu.cn/visitor';
    let now = 1_000_000;
    jest.spyOn(Date, 'now').mockImplementation(() => now);
    const stages: string[] = [];
    let answerCalls = 0;
    const fetcher = jest.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      const request = JSON.parse(String(init?.body));
      if (request.messages[0].content.includes('You plan a public factual answer')) {
        stages.push('plan');
        now += 14_000;
        return requirementPlanResponse(quote);
      }
      if (request.messages[0].content.includes('You check an answer')) {
        stages.push('verify');
        return completion(
          JSON.stringify({
            supported: true,
            complete: true,
            answersQuery: true,
            permissionRoutes: [],
            requiredConditions: [
              { requirementId: 'requirement-1', pageId: 'page-1', quote, answerSpan: quote },
            ],
            claims: [{ pageId: 'page-1', quote, text: quote }],
          }),
        );
      }
      stages.push('answer');
      answerCalls++;
      if (answerCalls === 1) {
        now += 18_000;
        return completion('{"reply":"unfinished","extra":"invalid"}');
      }
      // Eight seconds remain before the one shared generation deadline, which
      // reserves 25s for verification. Repair cannot create a fresh window.
      now += 9_000;
      return completion(JSON.stringify({ reply: quote, endConversation: false }));
    });
    const result = await generateNpcConversationTurn(
      session,
      [{ author: 'student', text: '搜索图书馆访客服务' }],
      async () => {},
      {
        forceSearch: true,
        search: async () => ({
          summary: '',
          sources: [{ url, title: 'Library' }],
          checkedAt: 1,
          grounding: 'page_text',
          evidence: [{ url, text: quote }],
        }),
      },
    );
    expect(result.text).toContain('不足以核实');
    expect(stages).toEqual(['plan', 'answer', 'answer']);
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(now).toBe(1_041_000);
  });

  test.each(['plan', 'verify'])(
    'a selected complex %s failure cannot spend a fallback request',
    async (failedStage) => {
      process.env.LLM_BILLING_MODE = 'token_plan';
      process.env.LLM_TOKEN_PLAN_API_KEY = 'test-only-token-plan';
      process.env.LLM_TOKEN_PLAN_MODEL = 'qwen3.8-flash';
      process.env.LLM_TOKEN_PLAN_COMPLEX_MODEL = 'qwen3.8-max';
      process.env.LLM_TOKEN_PLAN_COMPLEX_FALLBACK_MODELS = 'deepseek-v4-pro,glm-5.3,qwen3.8-flash';
      const quote = 'The library publishes its visitor service information here.';
      const url = 'https://lib.tsinghua.edu.cn/visitor';
      const stages: string[] = [];
      const fetcher = jest.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
        const request = JSON.parse(String(init?.body));
        const stage = request.messages[0].content.includes('You plan a public factual answer')
          ? 'plan'
          : request.messages[0].content.includes('You check an answer')
            ? 'verify'
            : 'answer';
        stages.push(stage);
        if (stage === failedStage) return new Response('', { status: 503 });
        if (stage === 'plan') return requirementPlanResponse(quote);
        return completion(JSON.stringify({ reply: quote, endConversation: false }));
      });
      const result = await generateNpcConversationTurn(
        session,
        [{ author: 'student', text: '搜索图书馆访客服务' }],
        async () => {},
        {
          forceSearch: true,
          search: async () => ({
            summary: '',
            sources: [{ url, title: 'Library' }],
            checkedAt: 1,
            grounding: 'page_text',
            evidence: [{ url, text: quote }],
          }),
        },
      );
      expect(result.text).toContain('不足以核实');
      expect(stages).toEqual(failedStage === 'plan' ? ['plan'] : ['plan', 'answer', 'verify']);
      expect(fetcher).toHaveBeenCalledTimes(failedStage === 'plan' ? 1 : 3);
    },
  );

  test.each(['phase', 'plan', 'verify'])(
    'an exhausted %s deadline fails closed without resetting the post-fetch window',
    async (lateStage) => {
      const quote = 'The library publishes its visitor service information here.';
      const url = 'https://lib.tsinghua.edu.cn/visitor';
      let now = 1_000_000;
      jest.spyOn(Date, 'now').mockImplementation(() => now);
      const stages: string[] = [];
      const fetcher = jest.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
        const request = JSON.parse(String(init?.body));
        const stage = request.messages[0].content.includes('You plan a public factual answer')
          ? 'plan'
          : request.messages[0].content.includes('You check an answer')
            ? 'verify'
            : 'answer';
        stages.push(stage);
        if (stage === lateStage) now += 26_000;
        if (stage === 'plan') return requirementPlanResponse(quote);
        if (stage === 'answer')
          return completion(JSON.stringify({ reply: quote, endConversation: false }));
        return completion(
          JSON.stringify({
            supported: true,
            complete: true,
            answersQuery: true,
            permissionRoutes: [],
            requiredConditions: [
              { requirementId: 'requirement-1', pageId: 'page-1', quote, answerSpan: quote },
            ],
            claims: [{ pageId: 'page-1', quote, text: quote }],
          }),
        );
      });
      const result = await generateNpcConversationTurn(
        session,
        [{ author: 'student', text: '搜索图书馆访客服务' }],
        async () => {},
        {
          forceSearch: true,
          onPhase: async (phase) => {
            if (phase === 'replying' && lateStage === 'phase') now += 66_000;
          },
          search: async () => ({
            summary: '',
            sources: [{ url, title: 'Library' }],
            checkedAt: 1,
            grounding: 'page_text',
            evidence: [{ url, text: quote }],
          }),
        },
      );
      expect(result.text).toContain('不足以核实');
      expect(stages).toEqual(
        lateStage === 'phase' ? [] : lateStage === 'plan' ? ['plan'] : ['plan', 'answer', 'verify'],
      );
      expect(fetcher).toHaveBeenCalledTimes(
        lateStage === 'phase' ? 0 : lateStage === 'plan' ? 1 : 3,
      );
    },
  );

  test('a missing fetched page cannot start answer generation or verification', async () => {
    const fetcher = jest.spyOn(globalThis, 'fetch');
    const result = await generateNpcConversationTurn(
      session,
      [{ author: 'student', text: '清华最新新闻' }],
      async () => {},
      {
        forceSearch: true,
        search: async () => ({
          summary: 'Source',
          sources: [{ url: 'https://lib.tsinghua.edu.cn/visitor', title: 'Library' }],
          checkedAt: 1,
          grounding: 'page_text',
          evidence: [],
        }),
      },
    );
    expect(result.text).toContain('不足以核实');
    expect(fetcher).not.toHaveBeenCalled();
  });

  test('an explicit no-search instruction overrides even an old checked search flag', async () => {
    const fetcher = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(completion('{"searchQuery":"清华最新新闻"}'))
      .mockResolvedValueOnce(
        completion('{"reply":"那我们就聊聊你的看法。","endConversation":false}'),
      );
    const search = jest.fn<() => Promise<never>>();
    await generateNpcConversationTurn(
      session,
      [{ author: 'student', text: '不要联网，我们聊聊校园新闻的写法。' }],
      async () => {},
      { search, forceSearch: true },
    );
    expect(search).not.toHaveBeenCalled();
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  test('a failed lookup returns an unverified-information response and no source metadata', async () => {
    jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(completion('{"searchQuery":"清华最新新闻"}'))
      .mockResolvedValueOnce(
        completion('{"reply":"这次没查证到，先不乱猜。","endConversation":false}'),
      );
    const reply = await generateNpcConversationTurn(session, messages, async () => {}, {
      search: async () => {
        throw new Error('unavailable');
      },
    });
    expect(reply.searchResult).toBeUndefined();
    expect(reply.text).toContain('未能取得可核实的来源');
    expect(reply.text).not.toContain('找到了');
  });

  test('a final answer that asks for another search is bounded to one repair and no second lookup', async () => {
    const fetcher = jest
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async () => completion('{"searchQuery":"清华最新新闻"}'));
    const search = jest.fn(async () => ({
      summary: 'Source',
      sources: [{ title: 'Article', url: 'https://www.tsinghua.edu.cn/info/1177/128052.htm' }],
      checkedAt: 1,
    }));
    await expect(
      generateNpcConversationTurn(session, messages, async () => {}, { search }),
    ).rejects.toThrow('invalid search decision');
    expect(search).toHaveBeenCalledTimes(1);
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  test('cancellation during search prevents starting a final generation', async () => {
    const fetcher = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(completion('{"searchQuery":"清华最新新闻"}'));
    await expect(
      generateNpcConversationTurn(session, messages, async () => {}, {
        search: async () => ({ summary: 'Source', sources: [], checkedAt: 1 }),
        onPhase: async (phase) => {
          if (phase === 'replying') throw new Error('conversation ended');
        },
      }),
    ).rejects.toThrow('conversation ended');
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});

describe('grounded current information', () => {
  test('search queries exclude notebook values and personal identifiers', () => {
    expect(validatePublicNpcQuery('清华最新新闻')).toBe('清华最新新闻');
    expect(() => validatePublicNpcQuery('Find alex@example.com')).toThrow();
    expect(() => validatePublicNpcQuery('查找 13812345678')).toThrow();
    expect(() =>
      validatePublicNpcQuery('My private project', { interest: 'private project' }),
    ).toThrow();
    expect(() => validatePublicNpcQuery('x'.repeat(241))).toThrow();
  });
  test.each([
    'https://www.tsinghua.edu.kg/news',
    'https://tsinghua.edu.cn.evil.example/news',
    'https://tsinghua.edu.cn@evil.example/news',
    'http://www.tsinghua.edu.cn/news',
  ])('rejects misleading campus source %s', (url) =>
    expect(isOfficialTsinghuaUrl(url)).toBe(false),
  );
  test('requires actual search execution and exact tool provenance', () => {
    const url = 'https://www.tsinghua.edu.cn/news/info/1177/125001.htm';
    const response = {
      output: [
        { type: 'web_search_call', status: 'completed', action: { sources: [{ url }] } },
        {
          type: 'message',
          status: 'completed',
          content: [
            {
              type: 'output_text',
              text: JSON.stringify({
                summary: 'News',
                sources: [
                  { url, title: 'Official news', publishedAt: '2026-09-04' },
                  { url: 'https://www.tsinghua.edu.cn/invented', title: 'Invented' },
                ],
              }),
            },
          ],
        },
      ],
    };
    expect(parseNpcSearchResponse(response, '清华新闻', 123).sources).toEqual([
      { url, title: 'Official news' },
    ]);
    expect(() => parseNpcSearchResponse({ output: [response.output[1]] }, 'news', 123)).toThrow(
      'unavailable',
    );
  });
  test('news search labels a searched index as navigation', () => {
    const url = 'https://www.tsinghua.edu.cn/news/zxdt.htm';
    expect(
      parseNpcSearchResponse(
        {
          status: 'completed',
          output: [
            { type: 'web_search_call', status: 'completed', action: { sources: [{ url }] } },
            {
              type: 'message',
              status: 'completed',
              content: [
                {
                  type: 'output_text',
                  text: JSON.stringify({
                    summary: 'News',
                    sources: [{ url, title: 'Index', publishedAt: '2026-09-07' }],
                  }),
                },
              ],
            },
          ],
        },
        '清华最新新闻',
        123,
      ),
    ).toMatchObject({ sources: [{ url, title: '清华新闻网栏目导航（非新闻文章）' }] });
  });
  test('never caches a personal search query', () => {
    expect(isPublicNewsCacheKey(publicNewsCacheKey('清华最新新闻', 'zh')!)).toBe(true);
    expect(publicNewsCacheKey('我叫小陈，我的申请进度是什么', 'zh')).toBeUndefined();
  });
});

describe('private relationship isolation', () => {
  test('loads only the owner and NPC notes and rejects cross-student session access', async () => {
    const t = convexTest(schema, modules);
    const sessionId = await t.run(async (ctx) => {
      const worldId = await ctx.db.insert('worlds', {
        nextId: 0,
        agents: [],
        players: [],
        conversations: [],
        historicalLocations: [],
      });
      for (const [studentToken, npcRole, name] of [
        ['alice', 'resident:jiahao', 'Alice'],
        ['bob', 'resident:jiahao', 'Bob'],
        ['alice', 'Finance & Operations Officer', 'Other NPC'],
      ]) {
        await ctx.db.insert('campusNpcMemories', {
          universityId: 'thu_town',
          studentToken,
          npcRole,
          notes: { name, interest: '', topic: '', shared: '' },
          provenance: 'student_edited',
          updatedAt: 1,
        });
      }
      return ctx.db.insert('campusNpcChatSessions', {
        worldId,
        universityId: 'thu_town',
        studentToken: 'alice',
        npcRole: 'resident:jiahao',
        status: 'active',
        createdAt: 1,
        updatedAt: 1,
      });
    });
    const result = await t.query(internal.campusNpcChats.loadPromptData, {
      sessionId,
      studentToken: 'alice',
      universityId: 'thu_town',
    });
    expect(result.memory).toMatchObject({ name: 'Alice' });
    await expect(
      t.query(internal.campusNpcChats.loadPromptData, {
        sessionId,
        studentToken: 'bob',
        universityId: 'thu_town',
      }),
    ).rejects.toThrow();
  });
  test('a late provider reply cannot complete a cancelled turn', async () => {
    const t = convexTest(schema, modules);
    const turnId = await t.run(async (ctx) => {
      const worldId = await ctx.db.insert('worlds', {
        nextId: 0,
        agents: [],
        players: [],
        conversations: [],
        historicalLocations: [],
      });
      const sessionId = await ctx.db.insert('campusNpcChatSessions', {
        worldId,
        universityId: 'thu_town',
        studentToken: 'alice',
        npcRole: 'resident:jiahao',
        status: 'active',
        createdAt: 1,
        updatedAt: 1,
      });
      return ctx.db.insert('campusNpcChatTurns', {
        worldId,
        sessionId,
        universityId: 'thu_town',
        studentToken: 'alice',
        requestId: 'cancelled',
        studentText: 'news',
        status: 'failed',
        cancelledAt: 2,
        createdAt: 1,
        updatedAt: 2,
      });
    });
    const result = await t.mutation(internal.campusNpcChats.completeStudentTurn, {
      turnId,
      studentToken: 'alice',
      universityId: 'thu_town',
      text: 'Late answer',
      endConversation: false,
    });
    expect(result.status).toBe('failed');
    expect(await t.run((ctx) => ctx.db.query('campusNpcChatMessages').collect())).toEqual([]);
  });
});
