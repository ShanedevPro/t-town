import { jest } from '@jest/globals';
import {
  CHAT_RESPONSE_MAX_BYTES,
  COMPLEX_CHAT_TIMEOUT_MS,
  EMBEDDING_DIMENSION,
  EMBEDDING_RESPONSE_MAX_BYTES,
  EMBEDDING_TIMEOUT_MS,
  FAST_CHAT_TIMEOUT_MS,
  MODERATION_RESPONSE_MAX_BYTES,
  PROVIDER_ERROR_RESPONSE_MAX_BYTES,
  STREAMING_CHAT_RESPONSE_MAX_BYTES,
  chatCompletion,
  getLLMConfig,
  getChatModel,
  npcWebSearch,
  NPC_SEARCH_TIMEOUT_MS,
  NPC_NEWS_SEARCH_TIMEOUT_MS,
  fetchEmbeddingBatch,
  fetchModeration,
  validateEmbeddingBatch,
} from './llm';
import { parseNpcSearchResponse } from '../campus/npcSearch';

const envKeys = [
  'LLM_BILLING_MODE',
  'LLM_TOKEN_PLAN_API_KEY',
  'LLM_TOKEN_PLAN_MODEL',
  'LLM_TOKEN_PLAN_FAST_MODEL',
  'LLM_TOKEN_PLAN_COMPLEX_MODEL',
  'LLM_TOKEN_PLAN_COMPLEX_FALLBACK_MODELS',
  'LLM_COMPLEX_FALLBACK_MODELS',
  'TTOWN_ENV',
  'LLM_PROVIDER',
  'LLM_API_URL',
  'LLM_CHAT_API_URL',
  'LLM_CHAT_API_KEY',
  'LLM_MODEL',
  'LLM_FAST_MODEL',
  'LLM_COMPLEX_MODEL',
  'LLM_NPC_SEARCH_MODEL',
  'LLM_API_KEY',
  'LLM_EMBEDDING_MODEL',
  'LLM_EMBEDDING_API_URL',
  'LLM_EMBEDDING_API_KEY',
  'OPENAI_API_KEY',
  'TOGETHER_API_KEY',
] as const;

const originalEnv: Partial<Record<(typeof envKeys)[number], string | undefined>> = {};
const originalFetch = globalThis.fetch;
const originalSetTimeout = globalThis.setTimeout;

function setTestEnv() {
  for (const key of envKeys) {
    originalEnv[key] = process.env[key];
  }
  process.env.TTOWN_ENV = 'development';
  delete process.env.LLM_COMPLEX_FALLBACK_MODELS;
  for (const key of envKeys.filter(
    (key) => key.startsWith('LLM_TOKEN_PLAN_') || key === 'LLM_BILLING_MODE',
  )) {
    delete process.env[key];
  }
  process.env.LLM_PROVIDER = 'custom';
  process.env.LLM_API_URL = 'http://test-llm.local';
  process.env.LLM_MODEL = 'test-model';
  process.env.LLM_FAST_MODEL = 'test-fast-model';
  process.env.LLM_COMPLEX_MODEL = 'test-complex-model';
  delete process.env.LLM_API_KEY;
  delete process.env.LLM_NPC_SEARCH_MODEL;
  delete process.env.LLM_EMBEDDING_MODEL;
  delete process.env.LLM_CHAT_API_URL;
  delete process.env.LLM_CHAT_API_KEY;
  delete process.env.LLM_EMBEDDING_API_URL;
  delete process.env.LLM_EMBEDDING_API_KEY;
  delete process.env.OPENAI_API_KEY;
  delete process.env.TOGETHER_API_KEY;
}

function restoreTestEnv() {
  for (const key of envKeys) {
    const value = originalEnv[key];
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
}

function mockImmediateTimers() {
  globalThis.setTimeout = ((handler: TimerHandler, _timeout?: number, ..._args: any[]) => {
    if (typeof handler === 'function') {
      handler();
    }
    return 0 as any;
  }) as typeof setTimeout;
}

function restoreGlobals() {
  globalThis.fetch = originalFetch;
  globalThis.setTimeout = originalSetTimeout;
}

function makeChatResponse(content: unknown, options?: { omitMessage?: boolean }) {
  return new Response(
    JSON.stringify({
      choices: [
        options?.omitMessage
          ? {}
          : {
              message: {
                content,
              },
            },
      ],
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );
}

function makeProviderError(status: number, message: string) {
  return new Response(message, { status });
}

function makeEmbeddingResponse(embeddings: number[][]) {
  return new Response(
    JSON.stringify({
      data: embeddings.map((embedding, index) => ({
        index,
        object: 'embedding',
        embedding,
      })),
      model: 'test-embedding-model',
      object: 'list',
      usage: {
        prompt_tokens: 1,
        total_tokens: 1,
      },
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );
}

function validEmbedding(fill = 0) {
  return Array.from({ length: EMBEDDING_DIMENSION }, () => fill);
}

describe('Token Plan routing', () => {
  function enablePlan() {
    process.env.LLM_BILLING_MODE = 'token_plan';
    process.env.LLM_TOKEN_PLAN_API_KEY = 'token-plan-test-key';
    process.env.LLM_API_KEY = 'paid-test-key';
    process.env.LLM_EMBEDDING_MODEL = 'text-embedding-v4';
  }

  test('routes fast and complex chat to plan credentials and preserves one-variable rollback', async () => {
    enablePlan();
    const fetchMock = mockFetchResponseSequence([
      makeChatResponse('ok'),
      makeChatResponse('ok'),
      makeChatResponse('ok'),
    ]);
    for (const modelPurpose of ['fast', 'complex'] as const) {
      await chatCompletion({ messages: [{ role: 'user', content: 'test' }], modelPurpose });
    }
    for (const [index, model] of ['qwen3.8-flash', 'qwen3.8-max'].entries()) {
      const [url, init] = fetchMock.mock.calls[index];
      expect(url).toBe(
        'https://token-plan.cn-beijing.maas.aliyuncs.com/compatible-mode/v1/chat/completions',
      );
      expect((init?.headers as Record<string, string>).Authorization).toBe(
        'Bearer token-plan-test-key',
      );
      expect(JSON.parse(init?.body as string).model).toBe(model);
    }
    process.env.LLM_BILLING_MODE = 'pay_as_you_go';
    await chatCompletion({
      messages: [{ role: 'user', content: 'test' }],
      modelPurpose: 'complex',
    });
    expect(fetchMock.mock.calls[2][0]).toBe('http://test-llm.local/v1/chat/completions');
    expect(JSON.parse(fetchMock.mock.calls[2][1]?.body as string).model).toBe('test-complex-model');
    expect((fetchMock.mock.calls[2][1]?.headers as Record<string, string>).Authorization).toBe(
      'Bearer paid-test-key',
    );
  });

  test('preserves embeddings, search and moderation endpoints and credentials', async () => {
    enablePlan();
    const fetchMock = mockFetchResponseSequence([
      makeEmbeddingResponse([validEmbedding(0.25)]),
      new Response('{}'),
      new Response(JSON.stringify({ results: [{ flagged: false }] })),
    ]);
    await fetchEmbeddingBatch(['test']);
    await npcWebSearch('campus architecture', 'en', async () => undefined);
    await fetchModeration('test');
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      'http://test-llm.local/v1/embeddings',
      'http://test-llm.local/v1/responses',
      'http://test-llm.local/v1/moderations',
    ]);
    for (const [, init] of fetchMock.mock.calls) {
      expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer paid-test-key');
    }
    expect(JSON.parse(fetchMock.mock.calls[1][1]?.body as string).model).toBe('test-fast-model');
  });

  test('fails closed for a missing plan key or unknown mode', async () => {
    enablePlan();
    delete process.env.LLM_TOKEN_PLAN_API_KEY;
    const fetchMock = mockFetchResponseSequence([]);
    await expect(chatCompletion({ messages: [{ role: 'user', content: 'test' }] })).rejects.toThrow(
      'LLM_TOKEN_PLAN_API_KEY',
    );
    process.env.LLM_BILLING_MODE = 'typo';
    expect(() => getLLMConfig()).toThrow('LLM_BILLING_MODE');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test('honors plan-specific model settings', () => {
    enablePlan();
    process.env.LLM_TOKEN_PLAN_MODEL = 'default-plan-model';
    process.env.LLM_TOKEN_PLAN_FAST_MODEL = 'fast-plan-model';
    process.env.LLM_TOKEN_PLAN_COMPLEX_MODEL = 'complex-plan-model';
    expect(getChatModel()).toBe('default-plan-model');
    expect(getChatModel('fast')).toBe('fast-plan-model');
    expect(getChatModel('complex')).toBe('complex-plan-model');
  });

  test('a plan rejection never falls back to paid chat', async () => {
    enablePlan();
    const fetchMock = mockFetchResponseSequence([new Response('quota', { status: 403 })]);
    await expect(
      chatCompletion({ messages: [{ role: 'user', content: 'test' }], maxRequestAttempts: 1 }),
    ).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toContain('token-plan.cn-beijing');
  });
});

function mockFetchResponseSequence(responses: Response[]) {
  const fetchMock = jest.fn() as jest.MockedFunction<typeof fetch>;
  for (const response of responses) {
    fetchMock.mockResolvedValueOnce(response);
  }
  globalThis.fetch = fetchMock as unknown as typeof fetch;
  return fetchMock;
}

describe.each(['token_plan', 'pay_as_you_go'])('complex fallback on %s', (mode) => {
  const chain = ['qwen3.8-max', 'deepseek-v4-pro', 'glm-5.3', 'qwen3.8-flash'];
  function configure() {
    process.env.LLM_BILLING_MODE = mode;
    process.env.LLM_TOKEN_PLAN_API_KEY = 'plan-key';
    process.env.LLM_API_KEY = 'paid-key';
    process.env.LLM_COMPLEX_MODEL = chain[0];
    process.env.LLM_COMPLEX_FALLBACK_MODELS = chain.slice(1).join(',');
    process.env.LLM_TOKEN_PLAN_COMPLEX_FALLBACK_MODELS = chain.slice(1).join(',');
  }
  const request = (extra = {}) =>
    chatCompletion({
      modelPurpose: 'complex',
      messages: [{ role: 'user', content: 'Write a short Town Daily title as JSON.' }],
      response_format: { type: 'json_object' },
      max_tokens: 500,
      ...extra,
    });

  test('exhausts the chain in order without changing provider and applies model parameters', async () => {
    configure();
    const fetchMock = mockFetchResponseSequence([
      new Response('unavailable', { status: 503 }),
      new Response('rate limited', { status: 429 }),
      new Response('not available', { status: 404 }),
      makeChatResponse('{"title":"Campus news"}'),
    ]);
    const reserve = jest.fn(async () => undefined);
    expect((await request({ beforeRequestAttempt: reserve })).content).toContain('Campus news');
    expect(reserve).toHaveBeenCalledTimes(4);
    const bodies = fetchMock.mock.calls.map(([, init]) => JSON.parse(init?.body as string));
    expect(bodies.map((body) => body.model)).toEqual(chain);
    expect(bodies.map((body) => body.enable_thinking)).toEqual([false, false, true, false]);
    expect(bodies.map((body) => body.max_tokens)).toEqual([500, 500, 4096, 500]);
    expect(bodies[2].reasoning_effort).toBe('low');
    for (const [url, init] of fetchMock.mock.calls) {
      expect(url).toBe(
        mode === 'token_plan'
          ? 'https://token-plan.cn-beijing.maas.aliyuncs.com/compatible-mode/v1/chat/completions'
          : 'http://test-llm.local/v1/chat/completions',
      );
      expect((init?.headers as Record<string, string>).Authorization).toBe(
        mode === 'token_plan' ? 'Bearer plan-key' : 'Bearer paid-key',
      );
    }
  });

  test('invalid JSON advances to the next candidate', async () => {
    configure();
    const fetchMock = mockFetchResponseSequence([
      makeChatResponse('not JSON'),
      makeChatResponse('{"ok":true}'),
    ]);
    expect((await request()).content).toBe('{"ok":true}');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  test('normalizes thinking settings again for every fallback model', async () => {
    configure();
    const fetchMock = mockFetchResponseSequence([
      new Response('unavailable', { status: 503 }),
      new Response('unavailable', { status: 503 }),
      new Response('unavailable', { status: 503 }),
      makeChatResponse('{"ok":true}'),
    ]);
    await request({ enable_thinking: true, reasoning_effort: 'high' });
    const bodies = fetchMock.mock.calls.map(([, init]) => JSON.parse(init?.body as string));
    expect(bodies.map((body) => body.model)).toEqual(chain);
    expect(bodies.map((body) => body.enable_thinking)).toEqual([true, false, true, true]);
    expect(bodies.map((body) => body.reasoning_effort)).toEqual(['high', undefined, 'low', 'high']);
  });

  test('authentication and local quota failures stop rather than trying other models', async () => {
    configure();
    const fetchMock = mockFetchResponseSequence([new Response('bad key', { status: 401 })]);
    await expect(request()).rejects.toThrow('401');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    fetchMock.mockClear();
    const reserve = jest.fn(async () => {
      throw new Error('local quota exhausted');
    });
    await expect(request({ beforeRequestAttempt: reserve })).rejects.toThrow(
      'local quota exhausted',
    );
    expect(reserve).toHaveBeenCalledTimes(1);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test('caller attempt cap covers the whole fallback chain', async () => {
    configure();
    const fetchMock = mockFetchResponseSequence([new Response('unavailable', { status: 503 })]);
    await expect(request({ maxRequestAttempts: 1 })).rejects.toThrow('503');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test('a single permitted request uses the whole deadline without reserving an unreachable fallback', async () => {
    configure();
    jest.useFakeTimers();
    try {
      const fetchMock = jest.fn(
        (_url: RequestInfo | URL, init?: RequestInit) =>
          new Promise<Response>((resolve, reject) => {
            const timer = setTimeout(() => resolve(makeChatResponse('{"ok":true}')), 12000);
            init?.signal?.addEventListener('abort', () => {
              clearTimeout(timer);
              reject(new Error('aborted'));
            });
          }),
      );
      globalThis.fetch = fetchMock as unknown as typeof fetch;
      const result = request({ maxRequestAttempts: 1, timeoutMs: 15000 });
      await jest.advanceTimersByTimeAsync(12000);
      expect((await result).content).toBe('{"ok":true}');
      expect(fetchMock).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  test('explicit task model is not replaced by complex routing', async () => {
    configure();
    const fetchMock = mockFetchResponseSequence([makeChatResponse('{"ok":true}')]);
    await request({ model: 'task-specific-model', enable_thinking: false, max_tokens: 700 });
    expect(JSON.parse(fetchMock.mock.calls[0][1]?.body as string)).toMatchObject({
      model: 'task-specific-model',
      max_tokens: 700,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test('preserves caller thinking preference on models that support it', async () => {
    configure();
    const fetchMock = mockFetchResponseSequence([makeChatResponse('{"ok":true}')]);
    await request({ enable_thinking: true, reasoning_effort: 'high' });
    expect(JSON.parse(fetchMock.mock.calls[0][1]?.body as string)).toMatchObject({
      enable_thinking: true,
      reasoning_effort: 'high',
      max_tokens: 500,
    });
  });
});

beforeEach(() => {
  setTestEnv();
  mockImmediateTimers();
});

afterEach(() => {
  restoreGlobals();
  restoreTestEnv();
  jest.restoreAllMocks();
});

describe('chatCompletion', () => {
  test('single-attempt council requests preserve provider failure without waiting or leaking local options', async () => {
    const fetchMock = mockFetchResponseSequence([makeProviderError(429, 'rate limit')]);
    await expect(
      chatCompletion({ messages: [{ role: 'user', content: 'hello' }], maxRequestAttempts: 1 }),
    ).rejects.toThrow('429');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body)).maxRequestAttempts).toBeUndefined();
  });
  test('publishes the release-candidate timeout defaults', () => {
    expect(FAST_CHAT_TIMEOUT_MS).toBe(60_000);
    expect(COMPLEX_CHAT_TIMEOUT_MS).toBe(120_000);
    expect(EMBEDDING_TIMEOUT_MS).toBe(30_000);
  });

  test('retries null assistant content and returns the first real reply', async () => {
    const fetchMock = mockFetchResponseSequence([
      makeChatResponse(null),
      makeChatResponse('A useful campus reply.'),
    ]);

    const result = await chatCompletion({
      messages: [{ role: 'system', content: 'hello' }],
    });

    expect(result.content).toBe('A useful campus reply.');
    expect(result.retries).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  test('retries whitespace assistant content and preserves a valid reply unchanged', async () => {
    const fetchMock = mockFetchResponseSequence([
      makeChatResponse('   '),
      makeChatResponse('  Exact reply text  '),
    ]);

    const result = await chatCompletion({
      messages: [{ role: 'system', content: 'hello' }],
    });

    expect(result.content).toBe('  Exact reply text  ');
    expect(result.retries).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  test('returns a valid assistant reply unchanged on the first try', async () => {
    const fetchMock = mockFetchResponseSequence([makeChatResponse('  Campus answer  ')]);

    const result = await chatCompletion({
      messages: [{ role: 'system', content: 'hello' }],
    });

    expect(result.content).toBe('  Campus answer  ');
    expect(result.retries).toBe(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test.each([
    ['fast', 'test-fast-model'],
    ['complex', 'test-complex-model'],
  ] as const)('routes %s work to the configured model', async (modelPurpose, expectedModel) => {
    const fetchMock = mockFetchResponseSequence([makeChatResponse('Routed reply')]);

    await chatCompletion({
      messages: [{ role: 'system', content: 'hello' }],
      modelPurpose,
    });

    const request = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(request.model).toBe(expectedModel);
    expect(request.modelPurpose).toBeUndefined();
  });

  test('does not send the local timeout option to the chat provider', async () => {
    const fetchMock = mockFetchResponseSequence([makeChatResponse('Routed reply')]);

    await chatCompletion({
      messages: [{ role: 'system', content: 'hello' }],
      timeoutMs: 25,
    });

    const request = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(request.timeoutMs).toBeUndefined();
  });

  test('can route chat through a provider separate from embeddings', async () => {
    process.env.LLM_API_KEY = 'shared-provider-key';
    process.env.LLM_CHAT_API_URL = 'http://test-chat.local';
    process.env.LLM_CHAT_API_KEY = 'chat-provider-key';
    const fetchMock = mockFetchResponseSequence([makeChatResponse('Routed reply')]);

    await chatCompletion({ messages: [{ role: 'system', content: 'hello' }] });

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://test-chat.local/v1/chat/completions');
    expect((fetchMock.mock.calls[0]?.[1]?.headers as Record<string, string>).Authorization).toBe(
      'Bearer chat-provider-key',
    );
  });

  test('charges the attempt hook for every 429, 5xx, and successful provider call', async () => {
    const beforeRequestAttempt = jest.fn(async () => undefined);
    const fetchMock = mockFetchResponseSequence([
      makeProviderError(429, 'rate limited'),
      makeProviderError(503, 'temporarily unavailable'),
      makeChatResponse('Recovered reply'),
    ]);

    await expect(
      chatCompletion({
        messages: [{ role: 'system', content: 'hello' }],
        beforeRequestAttempt,
      }),
    ).resolves.toMatchObject({ content: 'Recovered reply', retries: 2 });
    expect(beforeRequestAttempt).toHaveBeenCalledTimes(3);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  test('does not start a provider request when the attempt hook rejects', async () => {
    const beforeRequestAttempt = jest.fn(async () => {
      throw new Error('Daily chat limit reached.');
    });
    const fetchMock = jest.fn() as jest.MockedFunction<typeof fetch>;
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await expect(
      chatCompletion({
        messages: [{ role: 'system', content: 'hello' }],
        beforeRequestAttempt,
      }),
    ).rejects.toThrow('Daily chat limit reached.');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test('retries a transient transport failure without exposing provider details', async () => {
    globalThis.setTimeout = originalSetTimeout;
    const fetchMock = jest.fn() as jest.MockedFunction<typeof fetch>;
    fetchMock.mockRejectedValueOnce(
      new Error('connection closed at https://provider.example.com/private-route'),
    );
    fetchMock.mockResolvedValueOnce(makeChatResponse('Recovered reply'));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const result = await chatCompletion({ messages: [{ role: 'system', content: 'hello' }] });

    expect(result.content).toBe('Recovered reply');
    expect(result.retries).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  test('aborts a hung chat request and reports an explicit timeout', async () => {
    globalThis.setTimeout = originalSetTimeout;
    const fetchMock = jest.fn((_input: any, init?: RequestInit) => {
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('Aborted', 'AbortError'));
        });
      });
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await expect(
      chatCompletion({
        messages: [{ role: 'system', content: 'hello' }],
        timeoutMs: 5,
      }),
    ).rejects.toThrow('Chat completion timed out after 5ms.');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test('keeps the chat deadline active while reading the response body', async () => {
    globalThis.setTimeout = originalSetTimeout;
    const fetchMock = jest.fn((_input: any, init?: RequestInit) =>
      Promise.resolve({
        ok: true,
        status: 200,
        headers: new Headers(),
        body: new ReadableStream<Uint8Array>({
          start(controller) {
            init?.signal?.addEventListener('abort', () => {
              controller.error(new DOMException('Aborted', 'AbortError'));
            });
          },
        }),
      } as Response),
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await expect(
      chatCompletion({
        messages: [{ role: 'system', content: 'hello' }],
        timeoutMs: 5,
      }),
    ).rejects.toThrow('Chat completion timed out after 5ms.');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test('keeps the chat deadline active until a response stream is consumed', async () => {
    globalThis.setTimeout = originalSetTimeout;
    const fetchMock = jest.fn((_input: any, init?: RequestInit) => {
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          init?.signal?.addEventListener('abort', () => {
            controller.error(new DOMException('Aborted', 'AbortError'));
          });
        },
      });
      return Promise.resolve({
        ok: true,
        status: 200,
        body,
      } as any);
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const result = await chatCompletion({
      messages: [{ role: 'system', content: 'hello' }],
      stream: true,
      timeoutMs: 5,
    });
    await expect(result.content.readAll()).rejects.toThrow('Chat completion timed out after 5ms.');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test('preserves an ordinary streaming SSE response below the byte limit', async () => {
    globalThis.setTimeout = originalSetTimeout;
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          new TextEncoder().encode(
            'data: {"choices":[{"delta":{"content":"Hello"}}]}\n\n' +
              'data: {"choices":[{"delta":{"content":" campus"}}]}\n\n' +
              'data: [DONE]\n\n',
          ),
        );
        controller.close();
      },
    });
    const fetchMock = jest.fn(async () => new Response(body, { status: 200 }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const result = await chatCompletion({
      messages: [{ role: 'system', content: 'hello' }],
      stream: true,
    });
    await expect(result.content.readAll()).resolves.toBe('Hello campus');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test('cancels a streaming response when one raw chunk exceeds the byte limit', async () => {
    globalThis.setTimeout = originalSetTimeout;
    const cancel = jest.fn((_reason?: unknown): void => undefined);
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(STREAMING_CHAT_RESPONSE_MAX_BYTES + 1));
      },
      cancel,
    });
    const fetchMock = jest.fn(async () => new Response(body, { status: 200 }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const result = await chatCompletion({
      messages: [{ role: 'system', content: 'hello' }],
      stream: true,
    });
    await expect(result.content.readAll()).rejects.toThrow(
      `Chat completion stream exceeded the ${STREAMING_CHAT_RESPONSE_MAX_BYTES}-byte response limit.`,
    );
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  test('counts cumulative raw bytes across streaming chunks', async () => {
    globalThis.setTimeout = originalSetTimeout;
    const cancel = jest.fn((_reason?: unknown): void => undefined);
    const firstChunkBytes = Math.floor(STREAMING_CHAT_RESPONSE_MAX_BYTES / 2) + 1;
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(firstChunkBytes));
        controller.enqueue(new Uint8Array(firstChunkBytes));
      },
      cancel,
    });
    const fetchMock = jest.fn(async () => new Response(body, { status: 200 }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const result = await chatCompletion({
      messages: [{ role: 'system', content: 'hello' }],
      stream: true,
    });
    await expect(result.content.readAll()).rejects.toThrow(
      `Chat completion stream exceeded the ${STREAMING_CHAT_RESPONSE_MAX_BYTES}-byte response limit.`,
    );
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  test('does not schedule retries beyond the end-to-end chat deadline', async () => {
    const fetchMock = mockFetchResponseSequence([
      makeProviderError(503, 'temporarily unavailable'),
    ]);

    await expect(
      chatCompletion({
        messages: [{ role: 'system', content: 'hello' }],
        timeoutMs: 500,
      }),
    ).rejects.toThrow('Chat completion timed out after 500ms.');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test('does not log a raw provider error response', async () => {
    const fetchMock = mockFetchResponseSequence([
      makeProviderError(400, 'sensitive provider diagnostic'),
    ]);
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

    let failure: unknown;
    try {
      await chatCompletion({
        messages: [{ role: 'system', content: 'hello' }],
      });
    } catch (error) {
      failure = error;
    }

    expect(failure).toBeInstanceOf(Error);
    expect((failure as Error).message).toBe('Chat completion failed with code 400.');
    expect((failure as Error).message).not.toContain('sensitive provider diagnostic');
    expect(errorSpy).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test('rejects malformed non-streaming chat JSON', async () => {
    globalThis.setTimeout = originalSetTimeout;
    const fetchMock = mockFetchResponseSequence([new Response('{not-json', { status: 200 })]);

    await expect(
      chatCompletion({ messages: [{ role: 'system', content: 'hello' }] }),
    ).rejects.toThrow('Chat completion response returned invalid JSON.');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test('rejects oversized success and error bodies before buffering them', async () => {
    globalThis.setTimeout = originalSetTimeout;
    let fetchMock = mockFetchResponseSequence([
      new Response('x'.repeat(CHAT_RESPONSE_MAX_BYTES + 1), { status: 200 }),
    ]);
    await expect(
      chatCompletion({ messages: [{ role: 'system', content: 'hello' }] }),
    ).rejects.toThrow(
      `Chat completion response exceeded the ${CHAT_RESPONSE_MAX_BYTES}-byte response limit.`,
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fetchMock = mockFetchResponseSequence([
      makeProviderError(503, 'x'.repeat(PROVIDER_ERROR_RESPONSE_MAX_BYTES + 1)),
    ]);
    await expect(
      chatCompletion({ messages: [{ role: 'system', content: 'hello' }] }),
    ).rejects.toThrow(
      `Chat provider error response exceeded the ${PROVIDER_ERROR_RESPONSE_MAX_BYTES}-byte response limit.`,
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])(
    'rejects an invalid chat timeout %s',
    async (timeoutMs) => {
      await expect(
        chatCompletion({
          messages: [{ role: 'system', content: 'hello' }],
          timeoutMs,
        }),
      ).rejects.toThrow('Chat completion timeout must be a positive finite number.');
    },
  );

  test('does not log prompt or assistant content by default', async () => {
    const fetchMock = mockFetchResponseSequence([makeChatResponse('Sensitive assistant reply')]);
    const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});

    await chatCompletion({
      messages: [{ role: 'system', content: 'Sensitive system prompt' }],
    });

    const loggedText = logSpy.mock.calls.map((call) => call.join(' ')).join('\n');
    expect(loggedText).not.toContain('Sensitive system prompt');
    expect(loggedText).not.toContain('Sensitive assistant reply');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test('throws a clear error after repeated empty assistant replies', async () => {
    const fetchMock = mockFetchResponseSequence([
      makeChatResponse(null),
      makeChatResponse('   '),
      makeChatResponse(undefined, { omitMessage: true }),
      makeChatResponse(null),
    ]);

    await expect(
      chatCompletion({
        messages: [{ role: 'system', content: 'hello' }],
      }),
    ).rejects.toThrow(/empty assistant content/i);

    expect(fetchMock).toHaveBeenCalledTimes(4);
  });
});

describe('fetchEmbeddingBatch', () => {
  test('accepts exactly one finite 1024-dimensional vector per input', async () => {
    process.env.LLM_EMBEDDING_MODEL = 'test-embedding-model';
    const fetchMock = mockFetchResponseSequence([
      makeEmbeddingResponse([validEmbedding(0.25), validEmbedding(-0.5)]),
    ]);

    const result = await fetchEmbeddingBatch(['first', 'second']);

    expect(result.embeddings).toHaveLength(2);
    expect(result.embeddings[0]).toHaveLength(EMBEDDING_DIMENSION);
    expect(result.embeddings[1]).toHaveLength(EMBEDDING_DIMENSION);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test('rejects malformed and oversized embedding JSON responses', async () => {
    process.env.LLM_EMBEDDING_MODEL = 'test-embedding-model';
    globalThis.setTimeout = originalSetTimeout;
    let fetchMock = mockFetchResponseSequence([new Response('{bad-json', { status: 200 })]);
    await expect(fetchEmbeddingBatch(['hello'])).rejects.toThrow(
      'Embedding response returned invalid JSON.',
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fetchMock = mockFetchResponseSequence([
      new Response('x'.repeat(EMBEDDING_RESPONSE_MAX_BYTES + 1), { status: 200 }),
    ]);
    await expect(fetchEmbeddingBatch(['hello'])).rejects.toThrow(
      `Embedding response exceeded the ${EMBEDDING_RESPONSE_MAX_BYTES}-byte response limit.`,
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test('keeps embeddings on their separately configured provider', async () => {
    process.env.LLM_API_KEY = 'shared-provider-key';
    process.env.LLM_EMBEDDING_MODEL = 'test-embedding-model';
    process.env.LLM_EMBEDDING_API_URL = 'http://test-embedding.local';
    process.env.LLM_EMBEDDING_API_KEY = 'embedding-provider-key';
    const fetchMock = mockFetchResponseSequence([makeEmbeddingResponse([validEmbedding(0.25)])]);

    await fetchEmbeddingBatch(['first']);

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://test-embedding.local/v1/embeddings');
    expect((fetchMock.mock.calls[0]?.[1]?.headers as Record<string, string>).Authorization).toBe(
      'Bearer embedding-provider-key',
    );
  });

  test('keeps embeddings on the base provider when only chat is overridden', async () => {
    process.env.LLM_API_URL = 'http://test-embedding-base.local';
    process.env.LLM_API_KEY = 'embedding-base-key';
    process.env.LLM_CHAT_API_URL = 'http://test-chat.local';
    process.env.LLM_CHAT_API_KEY = 'chat-provider-key';
    process.env.LLM_EMBEDDING_MODEL = 'test-embedding-model';
    const fetchMock = mockFetchResponseSequence([makeEmbeddingResponse([validEmbedding(0.25)])]);

    await fetchEmbeddingBatch(['first']);

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://test-embedding-base.local/v1/embeddings');
    expect((fetchMock.mock.calls[0]?.[1]?.headers as Record<string, string>).Authorization).toBe(
      'Bearer embedding-base-key',
    );
  });

  test('reuses the chat key for embeddings when split-only config shares one endpoint', async () => {
    delete process.env.LLM_API_URL;
    delete process.env.LLM_API_KEY;
    process.env.LLM_CHAT_API_URL = 'http://shared-provider.local';
    process.env.LLM_CHAT_API_KEY = 'shared-provider-key';
    process.env.LLM_EMBEDDING_MODEL = 'text-embedding-v4';
    const fetchMock = mockFetchResponseSequence([makeEmbeddingResponse([validEmbedding(0.25)])]);

    await expect(fetchEmbeddingBatch(['shared provider'])).resolves.toMatchObject({
      ollama: false,
    });
    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://shared-provider.local/v1/embeddings');
    expect((fetchMock.mock.calls[0]?.[1]?.headers as Record<string, string>).Authorization).toBe(
      'Bearer shared-provider-key',
    );
  });

  test('rejects an embedding response with the wrong count', () => {
    expect(() => validateEmbeddingBatch([validEmbedding()], 2)).toThrow(
      'Embedding response count mismatch: expected 2, received 1.',
    );
  });

  test('rejects embedding vectors with the wrong dimension', () => {
    expect(() => validateEmbeddingBatch([[0, 1]], 1)).toThrow(
      `Embedding 1 must contain exactly ${EMBEDDING_DIMENSION} values; received 2.`,
    );
  });

  test.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    'rejects a non-finite embedding value %s',
    (invalidValue) => {
      const embedding = validEmbedding();
      embedding[17] = invalidValue;

      expect(() => validateEmbeddingBatch([embedding], 1)).toThrow(
        'Embedding 1 contains a non-finite value at index 17.',
      );
    },
  );

  test('validates embeddings returned through the Ollama compatibility branch', async () => {
    const fetchMock = mockFetchResponseSequence([
      new Response(JSON.stringify({ embedding: [0, 1] }), { status: 200 }),
    ]);

    await expect(fetchEmbeddingBatch(['hello'])).rejects.toThrow(
      `Embedding 1 must contain exactly ${EMBEDDING_DIMENSION} values; received 2.`,
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test('aborts a hung embedding request and reports an explicit timeout', async () => {
    process.env.LLM_EMBEDDING_MODEL = 'test-embedding-model';
    globalThis.setTimeout = originalSetTimeout;
    const fetchMock = jest.fn((_input: any, init?: RequestInit) => {
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('Aborted', 'AbortError'));
        });
      });
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await expect(fetchEmbeddingBatch(['hello'], { timeoutMs: 5 })).rejects.toThrow(
      'Embedding request timed out after 5ms.',
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test('keeps the embedding deadline active while reading the response body', async () => {
    process.env.LLM_EMBEDDING_MODEL = 'test-embedding-model';
    globalThis.setTimeout = originalSetTimeout;
    const fetchMock = jest.fn((_input: any, init?: RequestInit) =>
      Promise.resolve({
        ok: true,
        status: 200,
        headers: new Headers(),
        body: new ReadableStream<Uint8Array>({
          start(controller) {
            init?.signal?.addEventListener('abort', () => {
              controller.error(new DOMException('Aborted', 'AbortError'));
            });
          },
        }),
      } as Response),
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await expect(fetchEmbeddingBatch(['hello'], { timeoutMs: 5 })).rejects.toThrow(
      'Embedding request timed out after 5ms.',
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test('applies the same total deadline to the Ollama embedding branch', async () => {
    globalThis.setTimeout = originalSetTimeout;
    const fetchMock = jest.fn((_input: any, init?: RequestInit) => {
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('Aborted', 'AbortError'));
        });
      });
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await expect(fetchEmbeddingBatch(['hello'], { timeoutMs: 5 })).rejects.toThrow(
      'Embedding request timed out after 5ms.',
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test('keeps a dynamic Ollama model pull inside the embedding deadline', async () => {
    globalThis.setTimeout = originalSetTimeout;
    const timeoutMs = 50;
    const fetchMock = jest.fn((input: any, init?: RequestInit) => {
      if (String(input).endsWith('/api/embeddings')) {
        return Promise.resolve(new Response('model missing; try pulling it', { status: 404 }));
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        headers: new Headers(),
        body: new ReadableStream<Uint8Array>({
          start(controller) {
            init?.signal?.addEventListener('abort', () => {
              controller.error(new DOMException('Aborted', 'AbortError'));
            });
          },
        }),
      } as Response);
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await expect(fetchEmbeddingBatch(['hello'], { timeoutMs })).rejects.toThrow(
      `Embedding request timed out after ${timeoutMs}ms.`,
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  test.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])(
    'rejects an invalid embedding timeout %s',
    async (timeoutMs) => {
      await expect(fetchEmbeddingBatch(['hello'], { timeoutMs })).rejects.toThrow(
        'Embedding request timeout must be a positive finite number.',
      );
    },
  );
});

describe('fetchModeration', () => {
  test('uses bounded JSON parsing for other non-streaming provider responses', async () => {
    let fetchMock = mockFetchResponseSequence([
      new Response(JSON.stringify({ results: [{ flagged: false }] }), { status: 200 }),
    ]);
    await expect(fetchModeration('ordinary campus text')).resolves.toEqual({
      results: [{ flagged: false }],
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fetchMock = mockFetchResponseSequence([
      new Response('x'.repeat(MODERATION_RESPONSE_MAX_BYTES + 1), { status: 200 }),
    ]);
    await expect(fetchModeration('ordinary campus text')).rejects.toThrow(
      `Moderation response exceeded the ${MODERATION_RESPONSE_MAX_BYTES}-byte response limit.`,
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('bounded NPC web search', () => {
  const articleUrl = 'https://www.tsinghua.edu.cn/info/1660/128219.htm';
  const providerValue = () => ({
    status: 'completed',
    output: [
      { type: 'web_search_call', status: 'completed', action: { sources: [{ url: articleUrl }] } },
      {
        type: 'message',
        status: 'completed',
        content: [
          {
            type: 'output_text',
            text: JSON.stringify({
              sources: [{ title: 'Search headline', url: articleUrl }],
            }),
          },
        ],
      },
    ],
  });
  beforeEach(() => {
    globalThis.setTimeout = originalSetTimeout;
  });

  test('one metered required search-only request, no thinking or host crawl', async () => {
    process.env.LLM_API_KEY = 'synthetic-test-key';
    const fetchMock = mockFetchResponseSequence([new Response(JSON.stringify(providerValue()))]);
    const authorize = jest.fn(async () => undefined);
    const raw = await npcWebSearch('清华最新新闻', 'zh', authorize);
    expect(authorize).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/\/v1\/responses$/);
    const body = JSON.parse(init!.body as string);
    expect(body.model).toBe('test-fast-model');
    expect(body.tools).toEqual([{ type: 'web_search' }]);
    expect(body.tool_choice).toBe('required');
    expect(body.reasoning).toEqual({ effort: 'none' });
    expect(body.enable_thinking).toBeUndefined();
    expect(body.max_output_tokens).toBe(900);
    expect(body.store).toBe(false);
    expect(body.input).toContain('仅搜索一次');
    expect(body.input).not.toContain('web_extractor');
    expect(NPC_NEWS_SEARCH_TIMEOUT_MS).toBe(30_000);
    const today = new Date().toISOString().slice(0, 10);
    expect(body.input).toContain(
      `清华大学 新闻 ${today.slice(0, 4)}年${Number(today.slice(5, 7))}月 site:www.tsinghua.edu.cn/info/`,
    );
    expect(body.input).not.toContain('2026年09月04日');
    expect(
      parseNpcSearchResponse(raw, '清华最新新闻', Date.parse('2026-09-15T03:00Z')).sources[0].title,
    ).toBe('Search headline');
  });

  test('generic queries require one metered search-only request within a bounded deadline', async () => {
    const fetchMock = mockFetchResponseSequence([new Response(JSON.stringify(providerValue()))]);
    await npcWebSearch('清华课程', 'zh', async () => undefined);
    const body = JSON.parse(fetchMock.mock.calls[0][1]!.body as string);
    expect(body.tools).toEqual([{ type: 'web_search' }]);
    expect(body.reasoning).toEqual({ effort: 'none' });
    expect(body.enable_thinking).toBeUndefined();
    expect(body.max_output_tokens).toBe(900);
    expect(body.tool_choice).toBe('required');
    expect(body.input).toContain('Search once for the public query');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(NPC_SEARCH_TIMEOUT_MS).toBe(45_000);
  });

  test('quota rejection occurs before any network request', async () => {
    const fetchMock = mockFetchResponseSequence([]);
    await expect(
      npcWebSearch('清华最新新闻', 'zh', async () => {
        throw new Error('quota');
      }),
    ).rejects.toThrow('quota');
    expect(fetchMock).not.toHaveBeenCalled();
  });
  test('rejects private identifiers before authorization or network', async () => {
    const fetchMock = mockFetchResponseSequence([]);
    const authorize = jest.fn(async () => undefined);
    await expect(npcWebSearch('Find alex@example.com', 'en', authorize)).rejects.toThrow(
      'public topic',
    );
    expect(authorize).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });
  test('honors explicit search model and never follows returned URLs', async () => {
    process.env.LLM_NPC_SEARCH_MODEL = 'search-model';
    const value = providerValue();
    value.output[0].action!.sources = [{ url: 'https://evil.example/info/1/2.htm' }];
    const fetchMock = mockFetchResponseSequence([new Response(JSON.stringify(value))]);
    const raw = await npcWebSearch('清华最新新闻', 'zh', async () => undefined);
    expect(JSON.parse(fetchMock.mock.calls[0][1]!.body as string).model).toBe('search-model');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(() => parseNpcSearchResponse(raw, '清华最新新闻', Date.now())).toThrow();
  });
  test.each([400, 401, 429, 500])(
    'does not retry HTTP %s or expose provider error body',
    async (status) => {
      const fetchMock = mockFetchResponseSequence([
        new Response('secret provider diagnostic', { status }),
      ]);
      await expect(npcWebSearch('清华最新新闻', 'zh', async () => undefined)).rejects.toThrow(
        `Web search failed with code ${status}.`,
      );
      expect(fetchMock).toHaveBeenCalledTimes(1);
    },
  );
  test.each([
    new Response('not JSON'),
    new Response('x'.repeat(CHAT_RESPONSE_MAX_BYTES + 1)),
    new Response(JSON.stringify({ status: 'incomplete', output: [] })),
    new Response(JSON.stringify({ status: 'completed', error: { message: 'failed' }, output: [] })),
  ])(
    'rejects malformed, oversized or incomplete provider response without retry',
    async (response) => {
      const fetchMock = mockFetchResponseSequence([response]);
      await expect(npcWebSearch('清华最新新闻', 'zh', async () => undefined)).rejects.toThrow();
      expect(fetchMock).toHaveBeenCalledTimes(1);
    },
  );
  test.each([
    ['清华最新新闻', NPC_NEWS_SEARCH_TIMEOUT_MS],
    ['清华课程', NPC_SEARCH_TIMEOUT_MS],
  ] as const)('deadline for %s includes a hung response body', async (query, timeout) => {
    jest.useFakeTimers();
    try {
      const fetchMock = jest.fn(
        async (_input: any, init?: RequestInit) =>
          new Response(
            new ReadableStream<Uint8Array>({
              start(controller) {
                init?.signal?.addEventListener('abort', () =>
                  controller.error(new DOMException('Aborted', 'AbortError')),
                );
              },
            }),
          ),
      );
      globalThis.fetch = fetchMock as typeof fetch;
      const result = npcWebSearch(query, 'zh', async () => undefined);
      const assertion = expect(result).rejects.toThrow(`Web search timed out after ${timeout}ms`);
      await jest.advanceTimersByTimeAsync(timeout);
      await assertion;
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(jest.getTimerCount()).toBe(0);
    } finally {
      jest.useRealTimers();
    }
  });
});
