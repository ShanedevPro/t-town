import {
  completedNpcSearchUrls,
  isTsinghuaNewsArticleUrl,
  parseNpcSearchResponse,
  TSINGHUA_NEWS_INDEX,
  validatePublicNpcQuery,
} from './npcSearch';

test.each(['清华最新新闻', '清华大学最新新闻？', 'Latest Tsinghua News!'])(
  'allows a repeated fixed public topic from closed chat history: %s',
  (query) => {
    const privateContext = {
      history: [{ status: 'ended', messages: [{ author: 'student', text: query }] }],
    };
    expect(validatePublicNpcQuery(` ${query} `, privateContext)).toBe(query);
  },
);

test.each([
  ['查找秘密项目', { notes: { interest: '秘密项目' } }],
  ['清华最新新闻 关于秘密项目', { history: [{ text: '秘密项目' }] }],
  ['清华课程', { history: [{ messages: [{ text: '清华课程' }] }] }],
])('still rejects arbitrary queries matching private context: %s', (query, context) => {
  expect(() => validatePublicNpcQuery(query as string, context)).toThrow('Private notebook');
});

test.each([
  '清华最新新闻 alex@example.com',
  '清华最新新闻 13812345678',
  '清华最新新闻 sk-abcdefgh1234',
  '清华最新\n新闻',
])('checks sensitive identifiers and syntax before any fixed-topic exemption: %s', (query) => {
  expect(() => validatePublicNpcQuery(query, { history: [{ text: query }] })).toThrow(
    'bounded public topic',
  );
});

const url = 'https://www.tsinghua.edu.cn/info/1660/128219.htm';
const checkedAt = Date.parse('2026-09-15T03:00:00Z');
const response = (sources: unknown[] = [{ url, title: '校园科研进展' }]): any => ({
  status: 'completed',
  output: [
    { type: 'web_search_call', status: 'completed', action: { sources: [{ url }] } },
    {
      type: 'message',
      status: 'completed',
      content: [{ type: 'output_text', text: '```json\n' + JSON.stringify({ sources }) + '\n```' }],
    },
  ],
});
const parse = (raw: unknown) => parseNpcSearchResponse(raw, '清华最新新闻', checkedAt);

test('normalizes only a bounded completed search label array, retaining tool URL provenance', () => {
  const raw = response();
  raw.output[1].content[0].text = JSON.stringify([
    { url, title: 'Library visitor service', publishedAt: '2099-01-01' },
  ]);
  expect(
    parseNpcSearchResponse(raw, 'Tsinghua library visitor service', checkedAt).sources,
  ).toEqual([{ url, title: 'Library visitor service' }]);
  raw.output[0].action.sources = [];
  expect(() =>
    parseNpcSearchResponse(raw, 'Tsinghua library visitor service', checkedAt),
  ).toThrow();
});
test.each([
  { labels: [] },
  { labels: [{ url, title: 'Source', summary: 'Unverified fact' }] },
  { labels: [{ url, title: 1 }] },
  { labels: [[{ url, title: 'Source' }]] },
  { labels: Array.from({ length: 17 }, () => ({ url, title: 'Source' })) },
])('rejects malformed bare source label arrays', ({ labels }) => {
  const raw = response();
  raw.output[1].content[0].text = JSON.stringify(labels);
  expect(() =>
    parseNpcSearchResponse(raw, 'Tsinghua library visitor service', checkedAt),
  ).toThrow();
});
test('generic search does not use an unfinished assistant label message', () => {
  const raw = response();
  raw.output[1].status = 'in_progress';
  expect(() =>
    parseNpcSearchResponse(raw, 'Tsinghua library visitor service', checkedAt),
  ).toThrow();
});
test('oversized bare arrays cannot salvage a nested object envelope', () => {
  const raw = response();
  raw.output[1].content[0].text =
    '[ ' + ' '.repeat(32_768) + JSON.stringify({ sources: [{ url, title: 'Source' }] }) + ' ]';
  expect(() =>
    parseNpcSearchResponse(raw, 'Tsinghua library visitor service', checkedAt),
  ).toThrow();
});

test('returns search-associated titles, deterministic disclaimer and lookup time without extraction', () => {
  const raw = response([{ url, title: '校园科研进展', publishedAt: '2099-01-01' }]);
  const result = parse(raw);
  expect(result).toEqual({
    summary: '校园科研进展\n发布时间尚未核实，不能保证是最新新闻',
    sources: [{ url, title: '校园科研进展' }],
    checkedAt,
    grounding: 'page_text',
  });
  expect(parseNpcSearchResponse(raw, 'latest tsinghua news', checkedAt).summary).toContain(
    'Publication dates have not been verified',
  );
});
test('ignores generated factual summaries and all publication-date claims', () => {
  for (const publishedAt of ['2026-09-15', '2099-01-01', '2001-01-01', 'invalid']) {
    const raw = response();
    raw.output[1].content[0].text = JSON.stringify({
      summary: 'Invented current event',
      sources: [{ url, title: 'Article', publishedAt }],
    });
    const result = parse(raw);
    expect(result.sources).toEqual([{ url, title: 'Article' }]);
    expect(result.summary).not.toContain('Invented');
  }
});
test.each(['failed', 'incomplete', 'in_progress', undefined])(
  'requires completed root %s',
  (status) => {
    expect(() => parse({ ...response(), status })).toThrow();
  },
);
test.each([0, 1])('requires completed search and final message %s', (i) => {
  const raw = response();
  raw.output[i].status = 'in_progress';
  expect(() => parse(raw)).toThrow();
});
test('rejects root error, annotations-only, extractor-only and unrelated URL provenance', () => {
  for (const raw of [
    { ...response(), error: { message: 'failed' } },
    {
      ...response(),
      output: [
        response().output[1],
        { type: 'web_extractor_call', status: 'completed', urls: [url] },
      ],
    },
    response([{ url: 'https://www.tsinghua.edu.cn/info/1/99.htm', title: 'Invented' }]),
  ])
    expect(() => parse(raw)).toThrow();
  const raw = response();
  raw.output[0].action.sources = [];
  raw.output[1].content[0].annotations = [{ url }];
  expect(() => parse(raw)).toThrow();
});
test.each(['', ' ', '***', '<script>x</script>', 'line\nbreak', 'x'.repeat(161)])(
  'rejects invalid article title %s',
  (title) => {
    expect(() => parse(response([{ url, title }]))).toThrow();
  },
);
test('prefers articles, deduplicates and caps at three without model summary', () => {
  const sources = [1, 2, 3, 4].map((id) => ({
    title: `Title ${id}`,
    url: `https://www.tsinghua.edu.cn/info/1/${id}.htm`,
  }));
  const raw = response([
    { url: TSINGHUA_NEWS_INDEX, title: 'Fake article' },
    sources[0],
    ...sources,
  ]);
  raw.output[0].action.sources = [{ url: TSINGHUA_NEWS_INDEX }, ...sources];
  expect(parse(raw).sources).toEqual(sources.slice(0, 3));
});
test('canonical searched index is explicitly navigation and never a fabricated article', () => {
  const raw = response([{ url: TSINGHUA_NEWS_INDEX, title: 'Fabricated breaking news' }]);
  raw.output[0].action.sources = [{ url: TSINGHUA_NEWS_INDEX }];
  expect(parse(raw).sources).toEqual([
    { url: TSINGHUA_NEWS_INDEX, title: '清华新闻网栏目导航（非新闻文章）' },
  ]);
  raw.output[0].action.sources = [];
  expect(() => parse(raw)).toThrow();
});
test('empty sources and malformed final JSON fail honestly', () => {
  expect(() => parse(response([]))).toThrow();
  const raw = response();
  raw.output[1].content[0].text = 'not json';
  expect(() => parse(raw)).toThrow();
});
test('generic search ignores generated summaries, requires source provenance and strips model dates', () => {
  const raw = response();
  raw.output[1].content[0].text = JSON.stringify({
    summary: 'Source links found; page facts require independent retrieval.',
    sources: [{ url, title: 'Article', publishedAt: '2026-09-15' }],
  });
  expect(parseNpcSearchResponse(raw, '清华课程', checkedAt)).toEqual({
    summary: 'Source links found; page facts require independent retrieval.',
    sources: [{ url, title: 'Article' }],
    checkedAt,
    grounding: 'page_text',
  });
  expect(parseNpcSearchResponse(response(), '清华课程', checkedAt).grounding).toBe('page_text');
});
test('typed search provenance ignores nulls and unrelated fields', () => {
  expect(
    completedNpcSearchUrls({
      output: [
        null,
        { type: 'web_search_call', status: 'completed', url, action: { sources: [null] } },
      ],
    }),
  ).toEqual([]);
});
test.each([
  'http://www.tsinghua.edu.cn/info/1/2.htm',
  'https://www.tsinghua.edu.cn.evil.example/info/1/2.htm',
  'https://user@www.tsinghua.edu.cn/info/1/2.htm',
  'https://www.tsinghua.edu.cn:8443/info/1/2.htm',
  'https://www.tsinghua.edu.cn/info/1/2.htm?next=https://evil.example',
  'https://www.tsinghua.edu.cn/info/1/2.htm#anchor',
  'https://127.0.0.1/info/1/2.htm',
  'https://department.tsinghua.edu.cn/info/1/2.htm',
])('rejects unsafe or noncentral article URL %s', (value) => {
  expect(isTsinghuaNewsArticleUrl(value)).toBe(false);
  const raw = response([{ url: value, title: 'Article' }]);
  raw.output[0].action.sources = [{ url: value }];
  expect(() => parse(raw)).toThrow();
});
