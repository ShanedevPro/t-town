import { jest } from '@jest/globals';
import { llmTaskSettings, petTaskFromContext } from './llmTaskSettings';
import { npcChatModelSettings } from '../campus/npcModel';
import { chatCompletion } from './llm';
const saved = { ...process.env };
const originalFetch = globalThis.fetch;
afterEach(() => {
  process.env = { ...saved };
  globalThis.fetch = originalFetch;
});
test('private and ambient chat use separate tested profiles, including fallback', () => {
  process.env.LLM_NPC_MODEL = 'qwen3.8-flash';
  process.env.LLM_NPC_FALLBACK_MODEL = 'qwen3.8-flash';
  expect(npcChatModelSettings()).toMatchObject({ enable_thinking: true, reasoning_effort: 'low' });
  expect(npcChatModelSettings()).not.toHaveProperty('temperature');
  expect(npcChatModelSettings(true, 'ambientChat')).toMatchObject({
    enable_thinking: false,
    temperature: 0.8,
  });
  expect(npcChatModelSettings(true, 'ambientChat')).not.toHaveProperty('reasoning_effort');
});
test('legal pet decisions and memory scoring use deterministic sampling; pet prose retains accepted style', () => {
  expect(petTaskFromContext('{"task":"decision"}')).toBe('petDecision');
  expect(petTaskFromContext('{"task":"chat"}')).toBe('petChat');
  expect(petTaskFromContext('{"task":"report"}')).toBe('petReport');
  expect(llmTaskSettings('petDecision', 'qwen3.8-flash')).toEqual({
    enable_thinking: false,
    temperature: 0,
  });
  expect(llmTaskSettings('memoryImportance', 'qwen3.8-flash')).toEqual({
    enable_thinking: false,
    temperature: 0,
  });
  expect(llmTaskSettings('petChat', 'qwen3.8-flash')).toEqual({
    enable_thinking: false,
    temperature: 0.65,
  });
});
test('profiles do not leak into replacement models or mutate their stored defaults', () => {
  expect(llmTaskSettings('privateChat', 'other-provider')).toEqual({});
  expect(llmTaskSettings('dailyEditor', 'qwen3.8-flash')).toEqual({});
  const p = llmTaskSettings('dailyEditor', 'qwen3.8-max');
  p.temperature = 2;
  expect(llmTaskSettings('dailyEditor', 'qwen3.8-max').temperature).toBe(0.2);
});
test('provider receives reasoning and sampling separately without incompatible budget fields', async () => {
  process.env.TTOWN_ENV = 'development';
  delete process.env.OPENAI_API_KEY;
  delete process.env.TOGETHER_API_KEY;
  process.env.LLM_MODEL = 'qwen3.8-flash';
  process.env.LLM_PROVIDER = 'custom';
  process.env.LLM_API_URL = 'https://fixture.invalid';
  process.env.LLM_CHAT_API_URL = 'https://fixture.invalid';
  process.env.LLM_API_KEY = 'fixture';
  const bodies: any[] = [];
  globalThis.fetch = jest.fn(async (_url: any, init: any) => {
    bodies.push(JSON.parse(init.body));
    return new Response(
      JSON.stringify({
        choices: [{ message: { content: '{"reply":"hi"}' }, finish_reason: 'stop' }],
      }),
    );
  }) as any;
  for (const task of ['privateChat', 'dailyEditor', 'memoryReflection'] as const) {
    const model = task === 'dailyEditor' ? 'qwen3.8-max' : 'qwen3.8-flash';
    await chatCompletion({
      model,
      ...llmTaskSettings(task, model),
      messages: [{ role: 'user', content: 'fixture' }],
      max_tokens: 300,
    });
  }
  expect(bodies[0]).toMatchObject({ enable_thinking: true, reasoning_effort: 'low' });
  expect(bodies[1]).toMatchObject({ enable_thinking: false, temperature: 0.2 });
  expect(bodies[2]).toMatchObject({ enable_thinking: false, temperature: 0 });
  for (const body of bodies) expect(body).not.toHaveProperty('thinking_budget');
});
