import { convexTest } from 'convex-test';
import { jest } from '@jest/globals';
import schema from './schema';
import { api, internal } from './_generated/api';
import type { Id } from './_generated/dataModel';

const modules = {
  './_generated/server.js': () => import('./_generated/server.js'),
  './partnerMetrics.ts': () => import('./partnerMetrics'),
  './sponsors.ts': () => import('./sponsors'),
};
const make = () => convexTest(schema, modules);
const args = () => ({ locale: 'zh' as const, minuteBucket: Math.floor(Date.now() / 60_000) });
async function setup() {
  const t = make();
  await t.mutation(internal.sponsors.seedInitialAcknowledgements, {});
  await t.mutation(internal.partnerMetrics.installPartnerPosters, {
    publishNew: true,
    enableMetrics: true,
  });
  const ticket = (await t.mutation(api.partnerMetrics.createSession, {}))!;
  const rows = await t.query(api.partnerMetrics.publicTotals, args());
  const campaignId = rows.rows[0].campaignId as Id<'sponsorCampaigns'>;
  return { t, ticket, campaignId };
}
afterEach(() => {
  jest.restoreAllMocks();
});

test('explicit idempotent migration preserves existing order/status/copy and appends three partners', async () => {
  const t = make();
  await t.mutation(internal.sponsors.seedInitialAcknowledgements, {});
  const before = await t.run((ctx) => ctx.db.query('sponsorCampaigns').collect());
  await t.run((ctx) =>
    ctx.db.patch(before[0]._id, { sortOrder: 17, status: 'archived', bodyZh: 'Keep custom copy' }),
  );
  const result = await t.mutation(internal.partnerMetrics.installPartnerPosters, {
    publishNew: true,
    enableMetrics: true,
  });
  expect(result.inserted).toHaveLength(2);
  const old = await t.run((ctx) => ctx.db.get(before[0]._id));
  expect(old).toMatchObject({ sortOrder: 17, status: 'archived', bodyZh: 'Keep custom copy' });
  const added = await t.run(async (ctx) =>
    Promise.all(result.inserted.map((id) => ctx.db.get(id as Id<'sponsorCampaigns'>))),
  );
  expect(added.map((row) => [row!.seedKey, row!.sortOrder])).toEqual([
    ['ai-lanjinghui', 18],
    ['atox', 19],
  ]);
  expect(added[1]?.bodyZh).toBe('替换为自己的社区项目。');
  expect(
    await t.mutation(internal.partnerMetrics.installPartnerPosters, {
      publishNew: true,
      enableMetrics: true,
    }),
  ).toEqual({ inserted: [], updated: [] });
});

test('records broad genuine interactions, website clicks are a subset, suppresses duplicate bursts', async () => {
  const { t, ticket, campaignId } = await setup();
  const events = [
    { campaignId, kind: 'impression' as const, source: 'map' as const },
    { campaignId, kind: 'impression' as const, source: 'panel' as const },
    ...(['open', 'switch', 'details', 'click'] as const).map((kind) => ({
      campaignId,
      kind,
      source: 'panel' as const,
    })),
  ];
  expect(
    (await t.mutation(api.partnerMetrics.record, { sessionId: ticket.sessionId, events })).accepted,
  ).toBe(6);
  expect(
    (await t.mutation(api.partnerMetrics.record, { sessionId: ticket.sessionId, events })).accepted,
  ).toBe(0);
  const result = await t.query(api.partnerMetrics.publicTotals, args());
  expect(result).toMatchObject({ impressions: 2, interactions: 4, clicks: 1 });
  expect(result.impressions).toBe(result.rows.reduce((sum, row) => sum + row.impressions, 0));
  const later = Date.now() + 1100;
  jest.spyOn(Date, 'now').mockReturnValue(later);
  expect(
    (await t.mutation(api.partnerMetrics.record, { sessionId: ticket.sessionId, events })).accepted,
  ).toBe(6);
  expect(await t.query(api.partnerMetrics.publicTotals, args())).toMatchObject({
    impressions: 4,
    interactions: 8,
    clicks: 2,
  });
});

test('never accepts hidden/expired partners, map website clicks, oversized batches or expired tickets', async () => {
  const { t, ticket, campaignId } = await setup();
  const event = { campaignId, kind: 'click' as const, source: 'map' as const };
  expect(
    (await t.mutation(api.partnerMetrics.record, { sessionId: ticket.sessionId, events: [event] }))
      .accepted,
  ).toBe(0);
  await expect(
    t.mutation(api.partnerMetrics.record, {
      sessionId: ticket.sessionId,
      events: Array(13).fill(event),
    }),
  ).rejects.toThrow('Invalid event batch');
  await t.run((ctx) => ctx.db.patch(campaignId, { status: 'draft' }));
  expect(
    (
      await t.mutation(api.partnerMetrics.record, {
        sessionId: ticket.sessionId,
        events: [{ ...event, kind: 'impression' }],
      })
    ).accepted,
  ).toBe(0);
  expect(
    (await t.query(api.partnerMetrics.publicTotals, args())).rows.some(
      (r) => r.campaignId === campaignId,
    ),
  ).toBe(false);
  await t.run((ctx) => ctx.db.patch(campaignId, { status: 'published', endsAt: Date.now() - 1 }));
  expect(
    (
      await t.mutation(api.partnerMetrics.record, {
        sessionId: ticket.sessionId,
        events: [{ ...event, kind: 'impression' }],
      })
    ).accepted,
  ).toBe(0);
  await t.run((ctx) => ctx.db.patch(ticket.sessionId, { expiresAt: Date.now() - 1 }));
  expect(
    await t.mutation(api.partnerMetrics.record, { sessionId: ticket.sessionId, events: [event] }),
  ).toMatchObject({ expired: true, accepted: 0 });
  expect(await t.mutation(internal.partnerMetrics.cleanupSessions, {})).toBe(1);
});

test('stats are off until explicitly installed; global ticket and per-minute limits bound writes', async () => {
  const empty = make();
  expect(await empty.mutation(api.partnerMetrics.createSession, {})).toBeNull();
  expect(await empty.query(api.partnerMetrics.publicTotals, args())).toMatchObject({
    enabled: false,
    impressions: 0,
    interactions: 0,
  });
  const { t, ticket, campaignId } = await setup();
  await t.run(async (ctx) => {
    const settings = (await ctx.db.query('partnerMetricSettings').unique())!;
    await ctx.db.patch(settings._id, { issued: 500 });
    await ctx.db.patch(ticket.sessionId, { batches: 60 });
  });
  expect(await t.mutation(api.partnerMetrics.createSession, {})).toBeNull();
  expect(
    (
      await t.mutation(api.partnerMetrics.record, {
        sessionId: ticket.sessionId,
        events: [{ campaignId, kind: 'impression', source: 'map' }],
      })
    ).accepted,
  ).toBe(0);
});

test('public partner statistics exclude Watcha historical campaigns', async () => {
  const { t, campaignId } = await setup();
  const before = await t.query(api.partnerMetrics.publicTotals, args());
  await t.run(async (ctx) => {
    const { _id, _creationTime, ...campaign } = (await ctx.db.get(campaignId))!;
    await ctx.db.insert('sponsorCampaigns', {
      ...campaign, seedKey: 'watcha', posterKey: 'watcha', sponsorName: '观猹', sponsorNameEn: 'Watcha',
    });
  });
  const result = await t.query(api.partnerMetrics.publicTotals, args());
  expect(result.rows).toEqual(before.rows);
  expect(result.rows.some((row) => row.name === '观猹')).toBe(false);
});
