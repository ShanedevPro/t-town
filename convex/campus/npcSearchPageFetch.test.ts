import { jest } from '@jest/globals';
import { EventEmitter } from 'node:events';
import type { LookupAddress } from 'node:dns';
import type { ClientRequest, IncomingMessage, RequestOptions } from 'node:http';

const dnsLookup = jest.fn<(hostname: string, options: { all: true }) => Promise<LookupAddress[]>>();
const resolve4 = jest.fn<(hostname: string) => Promise<string[]>>();
const resolve6 = jest.fn<(hostname: string) => Promise<string[]>>();
const setServers = jest.fn<(servers: string[]) => void>();
const cancelResolver = jest.fn<() => void>();
const resolverConstructor = jest.fn<
  (options?: { timeout?: number; tries?: number }) => {
    resolve4: typeof resolve4;
    resolve6: typeof resolve6;
    setServers: typeof setServers;
    cancel: typeof cancelResolver;
  }
>();
const httpsRequest =
  jest.fn<
    (
      url: URL,
      options: RequestOptions,
      callback: (response: IncomingMessage) => void,
    ) => ClientRequest
  >();
jest.unstable_mockModule('node:dns/promises', () => ({
  lookup: dnsLookup,
  Resolver: resolverConstructor,
}));
jest.unstable_mockModule('node:https', () => ({ request: httpsRequest }));
const { fetchSearchPages, isPublicSearchAddress, publicSearchPageUrl } = await import(
  './npcSearchPageFetch'
);

type ResponsePlan = {
  status?: number;
  headers?: Record<string, string>;
  chunks?: Buffer[];
  hang?: boolean;
  delayMs?: number;
};
type MockRequest = EventEmitter & {
  destroyed: boolean;
  end: ReturnType<typeof jest.fn>;
  destroy: ReturnType<typeof jest.fn>;
};
const plans: ResponsePlan[] = [];
const requests: MockRequest[] = [];
const url = 'https://public.example/visitors';
const pageText =
  'Public visitor guidance. Visitors must register in advance. The reference desk is a separate service.';
const defaultBody = Buffer.from(`<main>${pageText}</main>`);
const originalEnvironment = {
  TTOWN_ENV: process.env.TTOWN_ENV,
  TTOWN_LOCAL_SEARCH_PUBLIC_DNS: process.env.TTOWN_LOCAL_SEARCH_PUBLIC_DNS,
};
const proxyAddresses: LookupAddress[] = [
  { address: '198.18.0.30', family: 4 },
  { address: '::ffff:0:c612:1e', family: 6 },
];

beforeEach(() => {
  process.env.TTOWN_ENV = 'development';
  delete process.env.TTOWN_LOCAL_SEARCH_PUBLIC_DNS;
  plans.length = 0;
  requests.length = 0;
  dnsLookup.mockReset().mockResolvedValue([{ address: '93.184.216.34', family: 4 }]);
  resolve4.mockReset().mockResolvedValue(['101.6.15.70']);
  resolve6.mockReset().mockRejectedValue(new Error('No public IPv6 record'));
  setServers.mockReset();
  cancelResolver.mockReset();
  resolverConstructor.mockReset().mockImplementation(() => ({
    resolve4,
    resolve6,
    setServers,
    cancel: cancelResolver,
  }));
  httpsRequest.mockReset().mockImplementation((_url, _options, receive) => {
    const plan = plans.shift() ?? {};
    const request = new EventEmitter() as MockRequest;
    request.destroyed = false;
    request.destroy = jest.fn((error?: Error) => {
      request.destroyed = true;
      if (error) request.emit('error', error);
      request.emit('close');
      return request;
    });
    request.end = jest.fn(() => {
      if (plan.hang) return request;
      const deliver = () => {
        if (request.destroyed) return;
        const response = new EventEmitter() as EventEmitter & {
          statusCode: number;
          headers: Record<string, string>;
          resume: ReturnType<typeof jest.fn>;
        };
        response.statusCode = plan.status ?? 200;
        response.headers = plan.headers ?? { 'content-type': 'text/html; charset=utf-8' };
        response.resume = jest.fn();
        receive(response as unknown as IncomingMessage);
        for (const chunk of plan.chunks ?? [defaultBody]) {
          if (request.destroyed) break;
          response.emit('data', chunk);
        }
        if (!request.destroyed) response.emit('end');
        request.emit('close');
      };
      if (plan.delayMs) setTimeout(deliver, plan.delayMs);
      else void Promise.resolve().then(deliver);
      return request;
    });
    requests.push(request);
    return request as unknown as ClientRequest;
  });
});

afterEach(() => {
  jest.useRealTimers();
  for (const [key, value] of Object.entries(originalEnvironment)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe('public page address and URL boundaries', () => {
  test.each(['8.8.8.8', '93.184.216.34', '101.6.6.2', '2606:4700:4700::1111', '2402:f000::1'])(
    'allows a public unicast address: %s',
    (address) => expect(isPublicSearchAddress(address)).toBe(true),
  );

  test.each([
    '',
    'not-an-address',
    '0.0.0.0',
    '10.1.2.3',
    '127.0.0.1',
    '100.64.0.1',
    '100.127.255.255',
    '169.254.169.254',
    '172.16.0.1',
    '172.31.255.255',
    '192.0.0.1',
    '192.168.1.1',
    '198.18.0.1',
    '198.19.0.1',
    '198.51.100.1',
    '203.0.113.1',
    '224.0.0.1',
    '255.255.255.255',
    '::',
    '::1',
    '::ffff:127.0.0.1',
    'fc00::1',
    'fd00::1',
    'fe80::1',
    'ff02::1',
    '2001:db8::1',
    '2001:0:1234::1',
    '2002:7f00:1::1',
    '3fff::1',
    '64:ff9b::7f00:1',
  ])('rejects private, special-purpose and malformed addresses: %s', (address) => {
    expect(isPublicSearchAddress(address)).toBe(false);
  });

  test.each([
    'http://public.example/page',
    'https://user:password@public.example/page',
    'https://public.example:8443/page',
    'https://127.0.0.1/page',
    'https://[::1]/page',
    'https://localhost/page',
    'https://service.local/page',
    'https://service.internal/page',
    'https://service.test/page',
    'https://service.invalid/page',
    'not a URL',
    `https://public.example/${'x'.repeat(2048)}`,
  ])('rejects unsafe page URLs before transport: %s', async (value) => {
    expect(() => publicSearchPageUrl(value)).toThrow();
    expect(await fetchSearchPages([value])).toEqual([]);
    expect(dnsLookup).not.toHaveBeenCalled();
    expect(httpsRequest).not.toHaveBeenCalled();
  });

  test('removes a page fragment while retaining the public HTTPS URL', () => {
    expect(publicSearchPageUrl(`${url}?lang=en#visitor-hours`).href).toBe(`${url}?lang=en`);
  });
});

describe('bounded page retrieval with completely mocked DNS and HTTPS', () => {
  test.each<{ addresses: LookupAddress[] }>(
    [
      [],
      [{ address: '127.0.0.1', family: 4 }],
      [
        { address: '93.184.216.34', family: 4 },
        { address: '10.0.0.1', family: 4 },
      ],
      [
        { address: '2606:4700:4700::1111', family: 6 },
        { address: '::1', family: 6 },
      ],
    ].map((addresses) => ({ addresses })),
  )('refuses an empty, private or mixed DNS result: %p', async ({ addresses }) => {
    dnsLookup.mockResolvedValue(addresses);
    expect(await fetchSearchPages([url])).toEqual([]);
    expect(httpsRequest).not.toHaveBeenCalled();
  });

  test('a DNS failure produces missing evidence without making an HTTPS request', async () => {
    dnsLookup.mockRejectedValue(new Error('DNS unavailable'));
    expect(await fetchSearchPages([url])).toEqual([]);
    expect(httpsRequest).not.toHaveBeenCalled();
  });

  test('pins one validated address and performs no second resolution or credential forwarding', async () => {
    dnsLookup.mockResolvedValue([
      { address: '2606:4700:4700::1111', family: 6 },
      { address: '93.184.216.34', family: 4 },
    ]);
    expect(await fetchSearchPages([url])).toEqual([{ url, text: pageText }]);
    expect(dnsLookup).toHaveBeenCalledTimes(1);
    expect(dnsLookup).toHaveBeenCalledWith('public.example', { all: true });
    const [requestedUrl, options] = httpsRequest.mock.calls[0];
    expect(requestedUrl.href).toBe(url);
    expect(options).toMatchObject({ method: 'GET', agent: false, family: 4 });
    const headers = Object.keys(options.headers ?? {}).map((key) => key.toLowerCase());
    expect(headers).not.toContain('cookie');
    expect(headers).not.toContain('authorization');
    const pinned = jest.fn();
    (
      options.lookup as unknown as (
        host: string,
        options: object,
        callback: (...args: unknown[]) => void,
      ) => void
    )('a-different-host.example', {}, pinned);
    expect(pinned).toHaveBeenCalledWith(null, '93.184.216.34', 4);
    expect(dnsLookup).toHaveBeenCalledTimes(1);
  });

  test('can pin a public IPv6 address when no IPv4 address is supplied', async () => {
    dnsLookup.mockResolvedValue([{ address: '2606:4700:4700::1111', family: 6 }]);
    expect(await fetchSearchPages([url])).toHaveLength(1);
    expect(httpsRequest.mock.calls[0][1].family).toBe(6);
  });

  test('retrieves at most three distinct pages', async () => {
    const urls = [url, url, `${url}/2`, `${url}/3`, `${url}/4`];
    expect((await fetchSearchPages(urls)).map((page) => page.url)).toEqual([
      url,
      `${url}/2`,
      `${url}/3`,
    ]);
    expect(httpsRequest).toHaveBeenCalledTimes(3);
  });

  test('follows a real rules index and its visitor policy within the three-page total', async () => {
    const home = 'https://lib.tsinghua.edu.cn/';
    const rules = 'https://lib.tsinghua.edu.cn/gk/gzzd.htm';
    const policy = 'https://lib.tsinghua.edu.cn/info/1114/2614.htm';
    plans.push(
      { chunks: [Buffer.from(`<main>${pageText}<a href='/gk/gzzd.htm'>规章制度</a></main>`)] },
      {
        chunks: [
          Buffer.from(
            `<main>${pageText}<a href='/info/1114/2614.htm'>图书馆参观管理办法</a></main>`,
          ),
        ],
      },
      {},
    );
    const pages = await fetchSearchPages([home, `${home}unrelated`], '访客服务说明');
    expect(pages.map((p) => p.url)).toEqual([home, rules, policy]);
    expect(httpsRequest.mock.calls.map(([u]) => u.href)).toEqual([home, rules, policy]);
    expect(dnsLookup).toHaveBeenCalledTimes(3);
  });
  test('does not follow policy links outside the fetched source or beyond the page limit', async () => {
    plans.push(
      {
        chunks: [
          Buffer.from(
            `<main>${pageText}<a href='https://outside.example/'>Visitor rules</a><a href='/v1'>Visitor one</a><a href='/v2'>Visitor two</a><a href='/v3'>Visitor three</a></main>`,
          ),
        ],
      },
      {},
      {},
    );
    expect((await fetchSearchPages([url], 'visitor')).map((p) => p.url)).toEqual([
      url,
      'https://public.example/v1',
      'https://public.example/v2',
    ]);
    expect(httpsRequest).toHaveBeenCalledTimes(3);
  });

  test('retains the final URL after a permitted same-origin redirect', async () => {
    plans.push({ status: 302, headers: { location: '/final' } }, {});
    expect(await fetchSearchPages([url])).toEqual([
      { url: 'https://public.example/final', text: pageText },
    ]);
    expect(httpsRequest.mock.calls.map(([requested]) => requested.href)).toEqual([
      url,
      'https://public.example/final',
    ]);
  });

  test('allows redirects within the official Tsinghua host family and retains final attribution', async () => {
    const initial = 'https://www.tsinghua.edu.cn/visitors.htm';
    const final = 'https://lib.tsinghua.edu.cn/visitors.htm';
    plans.push({ status: 302, headers: { location: final } }, {});
    expect(await fetchSearchPages([initial])).toEqual([{ url: final, text: pageText }]);
  });

  test.each([
    [url, 'https://different.example/page'],
    [url, 'https://sub.public.example/page'],
    ['https://www.tsinghua.edu.cn/visitors.htm', 'https://different.example/page'],
    ['https://www.tsinghua.edu.cn/visitors.htm', 'https://tsinghua.edu.cn.evil.example/page'],
    [url, 'http://public.example/page'],
    [url, 'https://127.0.0.1/page'],
  ])('rejects an unsafe or out-of-scope redirect from %s to %s', async (initial, target) => {
    plans.push({ status: 302, headers: { location: target } }, {});
    expect(await fetchSearchPages([initial])).toEqual([]);
    expect(httpsRequest).toHaveBeenCalledTimes(1);
  });

  test('validates DNS again on redirects and refuses a private address on the next hop', async () => {
    dnsLookup
      .mockResolvedValueOnce([{ address: '93.184.216.34', family: 4 }])
      .mockResolvedValueOnce([{ address: '127.0.0.1', family: 4 }]);
    plans.push({ status: 302, headers: { location: '/next' } });
    expect(await fetchSearchPages([url])).toEqual([]);
    expect(dnsLookup).toHaveBeenCalledTimes(2);
    expect(httpsRequest).toHaveBeenCalledTimes(1);
  });

  test('stops after two redirects and never makes a fourth request', async () => {
    plans.push(
      { status: 302, headers: { location: '/one' } },
      { status: 307, headers: { location: '/two' } },
      { status: 308, headers: { location: '/three' } },
    );
    expect(await fetchSearchPages([url])).toEqual([]);
    expect(httpsRequest).toHaveBeenCalledTimes(3);
  });

  test.each<ResponsePlan>([
    { status: 302, headers: {} },
    { status: 404 },
    { headers: { 'content-type': 'application/json' } },
    { headers: { 'content-type': 'image/png' } },
    { headers: { 'content-type': 'text/html', 'content-encoding': 'gzip' } },
    { headers: { 'content-type': 'text/html; charset=unsupported-encoding' } },
    { chunks: [Buffer.from('<main>Too little evidence.</main>')] },
  ])('treats an unreadable or insufficient response as missing evidence: %p', async (plan) => {
    plans.push(plan);
    expect(await fetchSearchPages([url])).toEqual([]);
  });

  test('accepts readable plain text', async () => {
    plans.push({ headers: { 'content-type': 'text/plain' }, chunks: [Buffer.from(pageText)] });
    expect(await fetchSearchPages([url])).toEqual([{ url, text: pageText }]);
  });

  test('destroys a response once its cumulative bytes exceed the page limit', async () => {
    plans.push({ chunks: [Buffer.alloc(256_000, 'a'), Buffer.alloc(256_001, 'b')] });
    expect(await fetchSearchPages([url])).toEqual([]);
    expect(requests[0].destroy).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'Page byte limit.' }),
    );
  });

  test('accepts the byte boundary while capping retained page text', async () => {
    plans.push({ chunks: [Buffer.alloc(512_000, 'a')] });
    const result = await fetchSearchPages([url]);
    expect(result).toEqual([{ url, text: 'a'.repeat(6000) }]);
    expect(requests[0].destroy).not.toHaveBeenCalled();
  });

  test('a hanging DNS lookup ends at the shared ten-second deadline', async () => {
    jest.useFakeTimers();
    dnsLookup.mockImplementation(() => new Promise(() => undefined));
    const pending = fetchSearchPages([url, `${url}/2`]);
    await jest.advanceTimersByTimeAsync(10_001);
    expect(await pending).toEqual([]);
    expect(dnsLookup).toHaveBeenCalledTimes(1);
    expect(httpsRequest).not.toHaveBeenCalled();
    expect(jest.getTimerCount()).toBe(0);
  });

  test('a hanging HTTPS response is destroyed at the shared deadline without starting another page', async () => {
    jest.useFakeTimers();
    plans.push({ hang: true });
    const pending = fetchSearchPages([url, `${url}/2`]);
    await jest.advanceTimersByTimeAsync(10_001);
    expect(await pending).toEqual([]);
    expect(httpsRequest).toHaveBeenCalledTimes(1);
    expect(requests[0].destroy).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'Page retrieval deadline.' }),
    );
    expect(jest.getTimerCount()).toBe(0);
  });

  test('redirects share the original deadline instead of receiving another ten seconds', async () => {
    jest.useFakeTimers();
    plans.push(
      { status: 302, headers: { location: '/redirected' }, delayMs: 6000 },
      { hang: true },
    );
    const pending = fetchSearchPages([url]);
    await jest.advanceTimersByTimeAsync(6000);
    expect(httpsRequest).toHaveBeenCalledTimes(2);
    expect(requests[1].destroy).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(4001);
    expect(await pending).toEqual([]);
    expect(requests[1].destroy).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'Page retrieval deadline.' }),
    );
    expect(jest.getTimerCount()).toBe(0);
  });
});

describe('development-only explicit public DNS fallback for proxy benchmark addresses', () => {
  const enableFallback = () => {
    process.env.TTOWN_ENV = 'development';
    process.env.TTOWN_LOCAL_SEARCH_PUBLIC_DNS = 'true';
    dnsLookup.mockResolvedValue(proxyAddresses);
  };

  test('resolves proxy-only answers through the opted-in public resolver and pins a public result', async () => {
    enableFallback();
    expect(await fetchSearchPages([url])).toEqual([{ url, text: pageText }]);
    expect(resolverConstructor).toHaveBeenCalledTimes(1);
    expect(resolverConstructor).toHaveBeenCalledWith({ timeout: 2000, tries: 1 });
    expect(setServers).toHaveBeenCalledWith(['1.1.1.1']);
    expect(resolve4).toHaveBeenCalledWith('public.example');
    expect(resolve6).toHaveBeenCalledWith('public.example');
    expect(dnsLookup).toHaveBeenCalledTimes(1);
    const pinned = jest.fn();
    (
      httpsRequest.mock.calls[0][1].lookup as unknown as (
        host: string,
        options: object,
        callback: (...args: unknown[]) => void,
      ) => void
    )('public.example', {}, pinned);
    expect(pinned).toHaveBeenCalledWith(null, '101.6.15.70', 4);
  });

  test.each([
    { addresses: [{ address: '198.18.0.30', family: 4 }] },
    { addresses: [{ address: '198.19.255.254', family: 4 }] },
    { addresses: [{ address: '::ffff:0:c612:1e', family: 6 }] },
  ])(
    'permits fallback only when every initial answer is a proxy benchmark address: %p',
    async ({ addresses }) => {
      enableFallback();
      dnsLookup.mockResolvedValue(addresses);
      expect(await fetchSearchPages([url])).toHaveLength(1);
      expect(resolverConstructor).toHaveBeenCalledTimes(1);
    },
  );

  test('uses a public IPv6 result when public IPv4 resolution fails', async () => {
    enableFallback();
    resolve4.mockRejectedValue(new Error('No public IPv4 record'));
    resolve6.mockResolvedValue(['2606:4700:4700::1111']);
    expect(await fetchSearchPages([url])).toHaveLength(1);
    expect(httpsRequest.mock.calls[0][1].family).toBe(6);
  });

  test('prefers public IPv4 when both public address families are returned', async () => {
    enableFallback();
    resolve6.mockResolvedValue(['2606:4700:4700::1111']);
    expect(await fetchSearchPages([url])).toHaveLength(1);
    expect(httpsRequest.mock.calls[0][1].family).toBe(4);
  });

  test.each([
    { ipv4: ['127.0.0.1'], ipv6: [] },
    { ipv4: ['10.0.0.1'], ipv6: [] },
    { ipv4: ['198.18.0.30'], ipv6: [] },
    { ipv4: [], ipv6: ['::1'] },
    { ipv4: [], ipv6: ['fd00::1'] },
    { ipv4: ['101.6.15.70', '192.168.0.1'], ipv6: [] },
    { ipv4: ['101.6.15.70'], ipv6: ['fe80::1'] },
    { ipv4: [], ipv6: [] },
  ])('rejects empty, private or mixed public-resolver answers: %p', async ({ ipv4, ipv6 }) => {
    enableFallback();
    resolve4.mockResolvedValue(ipv4);
    resolve6.mockResolvedValue(ipv6);
    expect(await fetchSearchPages([url])).toEqual([]);
    expect(resolverConstructor).toHaveBeenCalledTimes(1);
    expect(httpsRequest).not.toHaveBeenCalled();
  });

  test('both public resolver failures leave evidence missing', async () => {
    enableFallback();
    resolve4.mockRejectedValue(new Error('Public DNS unavailable'));
    resolve6.mockRejectedValue(new Error('Public DNS unavailable'));
    expect(await fetchSearchPages([url])).toEqual([]);
    expect(httpsRequest).not.toHaveBeenCalled();
  });

  test.each([undefined, 'false', '1', 'TRUE'])(
    'never uses public DNS without the exact opt-in value: %p',
    async (flag) => {
      enableFallback();
      if (flag === undefined) delete process.env.TTOWN_LOCAL_SEARCH_PUBLIC_DNS;
      else process.env.TTOWN_LOCAL_SEARCH_PUBLIC_DNS = flag;
      expect(await fetchSearchPages([url])).toEqual([]);
      expect(resolverConstructor).not.toHaveBeenCalled();
      expect(httpsRequest).not.toHaveBeenCalled();
    },
  );

  test.each([undefined, 'preview', 'production', 'staging'])(
    'never uses fallback outside the explicit development environment: %p',
    async (environment) => {
      enableFallback();
      if (environment === undefined) delete process.env.TTOWN_ENV;
      else process.env.TTOWN_ENV = environment;
      expect(await fetchSearchPages([url])).toEqual([]);
      expect(resolverConstructor).not.toHaveBeenCalled();
      expect(httpsRequest).not.toHaveBeenCalled();
    },
  );

  test.each([
    { addresses: [] },
    { addresses: [{ address: '127.0.0.1', family: 4 }] },
    { addresses: [{ address: '10.0.0.1', family: 4 }] },
    { addresses: [{ address: '169.254.169.254', family: 4 }] },
    { addresses: [{ address: 'fd00::1', family: 6 }] },
    {
      addresses: [
        { address: '198.18.0.30', family: 4 },
        { address: '10.0.0.1', family: 4 },
      ],
    },
    {
      addresses: [
        { address: '198.18.0.30', family: 4 },
        { address: '93.184.216.34', family: 4 },
      ],
    },
  ])(
    'does not bypass normal private, empty or mixed system DNS answers: %p',
    async ({ addresses }) => {
      enableFallback();
      dnsLookup.mockResolvedValue(addresses);
      expect(await fetchSearchPages([url])).toEqual([]);
      expect(resolverConstructor).not.toHaveBeenCalled();
      expect(httpsRequest).not.toHaveBeenCalled();
    },
  );

  test('ordinary public system DNS stays on the normal pinned path despite the opt-in', async () => {
    enableFallback();
    dnsLookup.mockResolvedValue([{ address: '93.184.216.34', family: 4 }]);
    expect(await fetchSearchPages([url])).toHaveLength(1);
    expect(resolverConstructor).not.toHaveBeenCalled();
  });

  test('an ordinary system DNS error never triggers fallback', async () => {
    enableFallback();
    dnsLookup.mockRejectedValue(new Error('System DNS unavailable'));
    expect(await fetchSearchPages([url])).toEqual([]);
    expect(resolverConstructor).not.toHaveBeenCalled();
    expect(httpsRequest).not.toHaveBeenCalled();
  });

  test('public fallback resolution remains inside the original shared deadline', async () => {
    jest.useFakeTimers();
    enableFallback();
    resolve4.mockImplementation(() => new Promise(() => undefined));
    resolve6.mockImplementation(() => new Promise(() => undefined));
    const pending = fetchSearchPages([url, `${url}/2`]);
    await jest.advanceTimersByTimeAsync(10_001);
    expect(await pending).toEqual([]);
    expect(resolverConstructor).toHaveBeenCalledTimes(1);
    expect(httpsRequest).not.toHaveBeenCalled();
    expect(jest.getTimerCount()).toBe(0);
  });
});
