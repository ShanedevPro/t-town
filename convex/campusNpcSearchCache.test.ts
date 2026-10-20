import { convexTest } from 'convex-test';
import schema from './schema';
import { internal } from './_generated/api';
import { publicNewsCacheKey } from './campus/npcSearch';

const modules = {
  './_generated/server.js': () => import('./_generated/server.js'),
  './campusNpcChats.ts': () => import('./campusNpcChats'),
};
const result = {
  summary: 'One recent verified headline; coverage is not exhaustive.',
  checkedAt: Date.now(),
  sources: [
    {
      title: 'Test headline',
      url: 'https://www.tsinghua.edu.cn/info/1660/128219.htm',
      publishedAt: '2026-09-15',
    },
  ],
};

test.each(['zh', 'en'])(
  'actual cache mutation accepts the key emitted for %s and updates one row',
  async (language) => {
    const t = convexTest(schema, modules);
    const key = publicNewsCacheKey('清华最新新闻', language)!;
    await t.mutation(internal.campusNpcChats.writeSearchCache, { key, result });
    expect(await t.query(internal.campusNpcChats.readSearchCache, { key })).toEqual(result);
    const changed = { ...result, summary: 'Updated verified result' };
    const before = Date.now();
    await t.mutation(internal.campusNpcChats.writeSearchCache, { key, result: changed });
    expect(await t.query(internal.campusNpcChats.readSearchCache, { key })).toEqual(changed);
    const rows = await t.run((ctx) => ctx.db.query('campusNpcSearchCache').collect());
    expect(rows).toHaveLength(1);
    expect(rows[0].expiresAt).toBeGreaterThanOrEqual(before + 600_000);
    expect(rows[0].expiresAt).toBeLessThanOrEqual(Date.now() + 600_000);
  },
);

test.each([
  'tsinghua-news-v3:zh',
  'tsinghua-news-v4:en',
  'tsinghua-news-v5:fr',
  'tsinghua-news-v5:zh\n',
  'private-query',
])('actual mutation rejects stale or arbitrary key %s', async (key) => {
  const t = convexTest(schema, modules);
  await expect(
    t.mutation(internal.campusNpcChats.writeSearchCache, { key, result }),
  ).rejects.toThrow('Invalid public cache key');
  await t.run((ctx) =>
    ctx.db.insert('campusNpcSearchCache', { key, result, expiresAt: Date.now() + 600_000 }),
  );
  expect(await t.query(internal.campusNpcChats.readSearchCache, { key })).toBeNull();
});

test('actual cache query ignores expired current-version entries', async () => {
  const t = convexTest(schema, modules);
  const key = publicNewsCacheKey('latest tsinghua news', 'en')!;
  await t.run((ctx) => ctx.db.insert('campusNpcSearchCache', { key, result, expiresAt: 0 }));
  expect(await t.query(internal.campusNpcChats.readSearchCache, { key })).toBeNull();
});
