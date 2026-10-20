import { buildTownPrompt } from './townDailyPrompts';
import { chatCompletion } from '../util/llm';
import { jest } from '@jest/globals';
const keys = [
  'TTOWN_ENV',
  'LLM_TOWN_STORY_MODEL',
  'LLM_TOWN_EDITOR_MODEL',
  'LLM_TOWN_TRANSLATE_MODEL',
  'LLM_API_URL',
  'LLM_MODEL',
  'LLM_FAST_MODEL',
  'LLM_COMPLEX_MODEL',
  'OPENAI_API_KEY',
  'TOGETHER_API_KEY',
];
const before = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
const fetchBefore = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = fetchBefore;
  for (const k of keys) {
    if (before[k] === undefined) delete process.env[k];
    else process.env[k] = before[k];
  }
});
test('stage-specific models reach provider requests and chat retains its fast baseline', async () => {
  process.env.TTOWN_ENV = 'development';
  delete process.env.OPENAI_API_KEY;
  delete process.env.TOGETHER_API_KEY;
  process.env.LLM_API_URL = 'https://fixture.invalid';
  process.env.LLM_MODEL = 'base';
  process.env.LLM_FAST_MODEL = 'accepted-chat';
  process.env.LLM_COMPLEX_MODEL = 'complex-baseline';
  process.env.LLM_TOWN_STORY_MODEL = 'kimi-k3';
  process.env.LLM_TOWN_EDITOR_MODEL = 'qwen3.8-max';
  process.env.LLM_TOWN_TRANSLATE_MODEL = 'qwen3.8-flash';
  const bodies: any[] = [];
  globalThis.fetch = jest.fn(async (_url: any, init: any) => {
    bodies.push(JSON.parse(init.body));
    return new Response(
      JSON.stringify({ choices: [{ message: { content: '{}' }, finish_reason: 'stop' }] }),
      { status: 200 },
    );
  }) as any;
  for (const stage of ['story', 'editor', 'translate', 'verify', 'chat']) {
    const prompt = await buildTownPrompt(
      { get: async () => null } as any,
      {
        stage,
        participants: ['resident:jiahao', 'resident:linxing', 'resident:baiyizhou'],
        sourceIds: [],
        messages: [],
        story: {
          main: { title: '散步', text: '居民讨论一次散步。', residents: ['resident:jiahao'] },
          minor: [],
          commitments: [],
        },
      } as any,
    );
    await chatCompletion({
      modelPurpose: prompt.purpose,
      ...(prompt.model ? { model: prompt.model } : {}),
      messages: [
        { role: 'system', content: prompt.system },
        { role: 'user', content: prompt.user },
      ],
    });
  }
  expect(bodies.map((b) => b.model)).toEqual([
    'kimi-k3',
    'qwen3.8-max',
    'qwen3.8-flash',
    'qwen3.8-flash',
    'accepted-chat',
  ]);
});
test('unset task overrides preserve complex configuration for generation and factual review', async () => {
  for (const k of keys.slice(1, 4)) delete process.env[k];
  for (const stage of ['story', 'editor', 'translate', 'verify']) {
    const p = await buildTownPrompt(
      { get: async () => null } as any,
      {
        stage,
        participants: ['resident:jiahao', 'resident:linxing', 'resident:baiyizhou'],
        sourceIds: [],
        messages: [],
        story: {
          main: { title: '散步', text: '居民讨论一次散步。', residents: ['resident:jiahao'] },
          minor: [],
          commitments: [],
        },
      } as any,
    );
    expect(p.model).toBeUndefined();
    expect(p.purpose).toBe('complex');
  }
});
