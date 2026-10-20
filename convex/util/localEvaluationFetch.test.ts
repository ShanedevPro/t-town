import { localEvaluationRequest } from './localEvaluationFetch';
const init = {method: 'POST', headers: {Authorization: 'Bearer test-key'}, body: 'test body'};
const valid = {TTOWN_ENV: 'development', TTOWN_LOCAL_LLM_EVALUATION: 'true', TTOWN_LOCAL_LLM_PROXY_URL: 'http://127.0.0.1:3302/fetch'};
test('ordinary provider requests are unchanged without local instrumentation', () => {
  expect(localEvaluationRequest('https://provider.test/v1/chat/completions', init, {})).toEqual(['https://provider.test/v1/chat/completions', init]);
});
test.each(['production', 'preview', 'prodution', undefined])('rejects evaluation routing in %s', mode => {
  expect(() => localEvaluationRequest('https://provider.test', init, {...valid, TTOWN_ENV: mode})).toThrow('local development');
});
test.each(['https://127.0.0.1:3302/fetch','http://example.test:3302/fetch','http://127.0.0.1:80/fetch','http://secret@127.0.0.1:3302/fetch','http://127.0.0.1:3302/other'])('rejects unsafe local transport %s', url => {
  expect(() => localEvaluationRequest('https://provider.test', init, {...valid,TTOWN_LOCAL_LLM_PROXY_URL:url})).toThrow('loopback');
});
test('explicit local instrumentation preserves credentials, body and cancellation', () => {
  const signal = new AbortController().signal;
  const [url, result] = localEvaluationRequest('https://provider.test/v1/chat/completions', {...init,signal}, valid);
  expect(url).toBe(valid.TTOWN_LOCAL_LLM_PROXY_URL);
  expect(result.body).toBe(init.body); expect(result.signal).toBe(signal);
  expect(new Headers(result.headers).get('authorization')).toBe('Bearer test-key');
  expect(new Headers(result.headers).get('x-ttown-upstream')).toBe('https://provider.test/v1/chat/completions');
});

const privatePreview = {
  ...valid,
  TTOWN_ENV: 'preview',
  TTOWN_PRIVATE_PREVIEW_LLM_METERING: 'true',
};

test.each([undefined, 'false', '1', 'TRUE'])('preview requires the exact private opt-in (%s)', flag => {
  expect(() => localEvaluationRequest('https://provider.test', init, {
    ...privatePreview, TTOWN_PRIVATE_PREVIEW_LLM_METERING: flag,
  })).toThrow('private preview');
});

test.each([undefined, 'false'])('private preview still requires explicit evaluation (%s)', flag => {
  expect(() => localEvaluationRequest('https://provider.test', init, {
    ...privatePreview, TTOWN_LOCAL_LLM_EVALUATION: flag,
  })).toThrow('private preview');
});

test.each(['production', 'prodution', '', undefined])('rejects %s even with both opt-ins', mode => {
  expect(() => localEvaluationRequest('https://provider.test', init, {
    ...privatePreview, TTOWN_ENV: mode,
  })).toThrow('private preview');
});

test.each(['development', 'preview'])('safe explicit ports remain valid in %s', mode => {
  for (const port of [1024, 3302, 65535]) {
    const proxy = `http://127.0.0.1:${port}/fetch`;
    expect(localEvaluationRequest('https://provider.test', init, {
      ...privatePreview, TTOWN_ENV: mode, TTOWN_LOCAL_LLM_PROXY_URL: proxy,
    })[0]).toBe(proxy);
  }
});

test.each([
  'not a URL',
  'https://127.0.0.1:3302/fetch',
  'http://example.test:3302/fetch',
  'http://localhost:3302/fetch',
  'http://[::1]:3302/fetch',
  'http://127.0.0.2:3302/fetch',
  'http://127.0.0.1/fetch',
  'http://127.0.0.1:1023/fetch',
  'http://127.0.0.1:65536/fetch',
  'http://user:secret@127.0.0.1:3302/fetch',
  'http://127.0.0.1:3302/other',
  'http://127.0.0.1:3302/fetch/',
  'http://127.0.0.1:3302/fetch?target=elsewhere',
  'http://127.0.0.1:3302/fetch#fragment',
])('private preview rejects unsafe or malformed transport %s', proxy => {
  expect(() => localEvaluationRequest('https://provider.test', init, {
    ...privatePreview, TTOWN_LOCAL_LLM_PROXY_URL: proxy,
  })).toThrow();
});

test.each(['development', 'preview'])('metering preserves the complete streaming request in %s', mode => {
  const signal = new AbortController().signal;
  const headers = new Headers({ Authorization: 'Bearer test-key', 'Content-Type': 'application/json' });
  const body = JSON.stringify({ model: 'task-model', stream: true, messages: [{ role: 'user', content: 'test' }] });
  const request: RequestInit = {
    method: 'POST', headers, body, signal, redirect: 'error', cache: 'no-store',
    credentials: 'omit', keepalive: false,
  };
  const upstream = 'https://provider.test/v1/chat/completions';
  const [url, result] = localEvaluationRequest(upstream, request, { ...privatePreview, TTOWN_ENV: mode });
  expect(url).toBe(valid.TTOWN_LOCAL_LLM_PROXY_URL);
  expect({ ...result, headers: undefined }).toEqual({ ...request, headers: undefined });
  expect(result.body).toBe(body);
  expect(result.signal).toBe(signal);
  expect(new Headers(result.headers).get('authorization')).toBe(headers.get('authorization'));
  expect(new Headers(result.headers).get('content-type')).toBe(headers.get('content-type'));
  expect(new Headers(result.headers).get('x-ttown-upstream')).toBe(upstream);
  expect(headers.has('x-ttown-upstream')).toBe(false);
});

test('private preview preserves a streaming body by reference without consuming it', () => {
  const body = new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array([1, 2])); controller.close(); } });
  const [, result] = localEvaluationRequest('https://provider.test', { ...init, body }, privatePreview);
  expect(result.body).toBe(body);
  expect(body.locked).toBe(false);
});

test('without a meter URL the original init is returned by reference', () => {
  const [url, result] = localEvaluationRequest('https://provider.test', init, {
    TTOWN_ENV: 'preview', TTOWN_PRIVATE_PREVIEW_LLM_METERING: 'true',
  });
  expect(url).toBe('https://provider.test');
  expect(result).toBe(init);
});
