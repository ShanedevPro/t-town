import { jest } from '@jest/globals';
import { buildPublicNpcSearchQuery } from './npcSearchQuery';
import { validatePublicNpcQuery } from './npcSearch';
import { npcWebSearch, NPC_NEWS_SEARCH_TIMEOUT_MS, NPC_SEARCH_TIMEOUT_MS } from '../util/llm';

describe('bounded public visitor retrieval query', () => {
  test.each(['museum visitor policy', 'museum admission policy'])(
    'adds fixed bilingual policy vocabulary without inventing a URL: %s',
    (query) => {
      const result = buildPublicNpcSearchQuery(query);
      expect(result.startsWith(query)).toBe(true);
      expect(result).toContain('visitor admission regulations 访客 参观 入馆');
      expect(result.includes('校外读者')).toBe(/图书馆|library/.test(query));
      expect(result).not.toMatch(/https?:|site:/);
      expect(result.length).toBeLessThanOrEqual(240);
      expect(validatePublicNpcQuery(result)).toBe(result);
      expect(buildPublicNpcSearchQuery(result)).toBe(result);
    },
  );

  test.each([
    'Search official Tsinghua University library pages for visitor service information.',
    'Tsinghua library admission rules',
    '搜索清华大学图书馆官方网站上的访客服务说明。',
    '清华大学图书馆参观管理办法',
  ])(
    'retrieves the fully recognized generic topic without an overconstrained bilingual query: %s',
    (query) => {
      const result = buildPublicNpcSearchQuery(query);
      expect(result).toBe('清华大学图书馆 参观接待');
      expect(buildPublicNpcSearchQuery(result)).toBe(result);
    },
  );

  test.each([
    '清华大学图书馆访客轮椅通道说明',
    'Tsinghua library visitor rules 2026',
    'Tsinghua library visitor wheelchair access',
    'Tsinghua library visitor passport requirements',
    'Peking University library visitor rules',
  ])('retains unknown qualifiers and a different institution: %s', (query) => {
    expect(buildPublicNpcSearchQuery(query).startsWith(query)).toBe(true);
  });

  test.each([
    'latest tsinghua news',
    '清华最新新闻',
    'Tsinghua University admission requirements',
    'University undergraduate admissions',
    '清华大学本科招生',
    'Library services for visiting scholars',
    'Tsinghua library reference desk hours',
    'Find campus architecture',
  ])('leaves news, enrollment and unrelated services unchanged: %s', (query) => {
    expect(buildPublicNpcSearchQuery(`  ${query}  `)).toBe(query);
  });

  test('uses the original 240-character bound without truncating meaningful topic data', () => {
    const prefix = 'museum visitor policy ';
    const suffix = buildPublicNpcSearchQuery(prefix.trim()).slice(prefix.trim().length);
    const fits = prefix + 'x'.repeat(240 - prefix.length - suffix.length);
    expect(buildPublicNpcSearchQuery(fits)).toBe(fits + suffix);
    expect(buildPublicNpcSearchQuery(fits)).toHaveLength(240);
    const doesNotFit = fits + 'y';
    expect(buildPublicNpcSearchQuery(doesNotFit)).toBe(doesNotFit);
    const maximum = prefix + '中'.repeat(240 - prefix.length);
    expect(buildPublicNpcSearchQuery(maximum)).toBe(maximum);
    expect(() => buildPublicNpcSearchQuery(maximum + 'z')).toThrow('bounded public topic');
  });

  test.each([
    '',
    'visitor alex@example.com',
    'visitor 13812345678',
    'visitor sk-abcdefgh1234',
    'visitor Bearer abcdefgh1234',
    'visitor\npolicy',
    'visitor\u0000policy',
  ])('rejects sensitive or malformed original data before expansion: %p', (query) => {
    expect(() => buildPublicNpcSearchQuery(query)).toThrow('bounded public topic');
  });

  test('preserves the private-context check before expansion and consumes only the public string', () => {
    const memory = { notes: { interest: 'PRIVATE_NOTEBOOK_CANARY' } };
    const history = { history: [{ text: 'PRIVATE_HISTORY_CANARY' }] };
    for (const privateContext of [memory, history]) {
      const canary =
        privateContext === memory ? 'PRIVATE_NOTEBOOK_CANARY' : 'PRIVATE_HISTORY_CANARY';
      expect(() =>
        buildPublicNpcSearchQuery(
          validatePublicNpcQuery(`Find library visitor rules for ${canary}`, privateContext),
        ),
      ).toThrow('Private notebook');
    }
    const safe = validatePublicNpcQuery('Tsinghua library visitor rules', {
      ...memory,
      ...history,
    });
    expect(buildPublicNpcSearchQuery(safe)).not.toContain('PRIVATE_');
    expect(memory.notes.interest).toBe('PRIVATE_NOTEBOOK_CANARY');
  });
});

describe('existing single search request uses only the bounded public query', () => {
  const envKeys = [
    'TTOWN_ENV',
    'TTOWN_LOCAL_LLM_PROXY_URL',
    'LLM_PROVIDER',
    'LLM_API_URL',
    'LLM_CHAT_API_URL',
    'LLM_API_KEY',
    'LLM_CHAT_API_KEY',
    'LLM_MODEL',
    'LLM_FAST_MODEL',
    'LLM_NPC_SEARCH_MODEL',
  ];
  let savedEnv: Record<string, string | undefined>;
  let fetchMock: jest.MockedFunction<typeof fetch>;
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    savedEnv = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));
    for (const key of envKeys) delete process.env[key];
    process.env.TTOWN_ENV = 'development';
    process.env.LLM_PROVIDER = 'custom';
    process.env.LLM_API_URL = 'http://synthetic-search.invalid';
    process.env.LLM_MODEL = 'synthetic-default';
    process.env.LLM_FAST_MODEL = 'synthetic-fast';
    fetchMock = jest.fn<typeof fetch>().mockResolvedValue(new Response('{}'));
    globalThis.fetch = fetchMock;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    for (const key of envKeys) {
      if (savedEnv[key] === undefined) delete process.env[key];
      else process.env[key] = savedEnv[key];
    }
  });

  test('one authorization and one mocked physical request retain model and request limits', async () => {
    const query =
      'Search official Tsinghua University library pages for visitor service information.';
    const authorize = jest.fn(async () => undefined);
    await npcWebSearch(query, 'en', authorize);
    expect(authorize).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://synthetic-search.invalid/v1/responses');
    const body = JSON.parse(init!.body as string);
    expect(body.input.split('Query (data): ').pop()).toBe(
      JSON.stringify(buildPublicNpcSearchQuery(query)),
    );
    expect(body.input).toContain('policy articles first, rules/regulations indexes second');
    expect(body.input).toContain('never guess a policy path');
    expect(body.input).not.toContain('PRIVATE_');
    expect(body.model).toBe('synthetic-fast');
    expect(body.tools).toEqual([{ type: 'web_search' }]);
    expect(body.tool_choice).toBe('required');
    expect(body.reasoning).toEqual({ effort: 'none' });
    expect(body.max_output_tokens).toBe(900);
    expect(body.store).toBe(false);
    expect(NPC_SEARCH_TIMEOUT_MS).toBe(45_000);
    expect(NPC_NEWS_SEARCH_TIMEOUT_MS).toBe(30_000);
  });

  test('private original identifiers fail before authorization or the mocked transport', async () => {
    const authorize = jest.fn(async () => undefined);
    await expect(npcWebSearch('Library visitor alex@example.com', 'en', authorize)).rejects.toThrow(
      'bounded public topic',
    );
    expect(authorize).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
