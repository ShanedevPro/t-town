import { ConvexError, v } from 'convex/values';
import { internalMutation, mutation, query } from './_generated/server';
import { getSafeHttpsUrl } from './sponsors';
import { isExcludedPartner, NEW_PARTNER_ORDER, PARTNER_POSTERS, type PartnerPosterKey } from '../data/partnerPosters';
import {
  PARTNER_CLICK_GAP_MS,
  PARTNER_IMPRESSION_GAP_MS,
  type PartnerMetricsView,
} from '../data/partnerMetrics';

// Explicit release operation only. Never invoked by module import, a page load, or a public client.
// Re-running preserves published/hidden state, existing copy, URLs, and ordering.
export const installPartnerPosters = internalMutation({
  args: { publishNew: v.boolean(), enableMetrics: v.boolean() },
  handler: async (ctx, args) => {
    const existing = await ctx.db.query('sponsorCampaigns').take(101);
    if (existing.length > 100) throw new ConvexError('Too many partner records.');
    const now = Date.now();
    let order = Math.max(-1, ...existing.map((row) => row.sortOrder));
    const inserted: string[] = [];
    const updated: string[] = [];
    for (const key of Object.keys(PARTNER_POSTERS) as PartnerPosterKey[]) {
      const item = PARTNER_POSTERS[key];
      const matches = existing.filter(
        (row) =>
          row.seedKey === key ||
          row.builtinLogo === key ||
          (row.sponsorName === item.name && row.ctaUrl === item.website),
      );
      if (matches.length > 1) throw new ConvexError(`Ambiguous partner: ${key}`);
      const old = matches[0];
      if (old) {
        if (old.posterKey !== key || old.metricsPublic !== args.enableMetrics) {
          await ctx.db.patch(old._id, {
            posterKey: key,
            metricsPublic: args.enableMetrics,
            updatedAt: Math.max(now, old.updatedAt + 1),
            updatedBy: 'migration:partner-posters-v1',
          });
          updated.push(old._id);
        }
        continue;
      }
      if (!NEW_PARTNER_ORDER.includes(key)) continue;
      if (existing.length + inserted.length >= 100)
        throw new ConvexError('The board supports up to 100 entries.');
      const id = await ctx.db.insert('sponsorCampaigns', {
        seedKey: key,
        posterKey: key,
        builtinLogo: key,
        metricsPublic: args.enableMetrics,
        sponsorName: item.name,
        sponsorNameEn: item.nameEn,
        headlineZh: item.headline,
        headlineEn: item.nameEn,
        bodyZh: item.introduction,
        bodyEn: item.introductionEn,
        ctaUrl: item.website,
        ctaLabelZh: '访问官网',
        ctaLabelEn: 'Visit website',
        permanent: true,
        startsAt: 0,
        endsAt: Number.MAX_SAFE_INTEGER,
        sortOrder: ++order,
        status: args.publishNew ? 'published' : 'draft',
        createdAt: now,
        updatedAt: now,
        createdBy: 'migration:partner-posters-v1',
        updatedBy: 'migration:partner-posters-v1',
      });
      inserted.push(id);
    }
    const settings = await ctx.db.query('partnerMetricSettings').unique();
    if (!settings)
      await ctx.db.insert('partnerMetricSettings', {
        enabled: args.enableMetrics,
        startedAt: args.enableMetrics ? now : 0,
        issueHour: Math.floor(now / 3_600_000),
        issued: 0,
      });
    else if (settings.enabled !== args.enableMetrics)
      await ctx.db.patch(settings._id, {
        enabled: args.enableMetrics,
        startedAt: args.enableMetrics && settings.startedAt === 0 ? now : settings.startedAt,
      });
    for (const id of [...inserted, ...updated])
      await ctx.db.insert('campusAdminAuditLogs', {
        universityId: 'thu_town',
        adminTokenIdentifier: 'migration:partner-posters-v1',
        adminEmail: '',
        action: 'install_partner_poster',
        targetTable: 'sponsorCampaigns',
        targetId: id,
        createdAt: now,
      });
    return { inserted, updated };
  },
});

// Anonymous, short-lived, server-issued dedupe ticket. No identity, IP, fingerprint or browsing
// history is retained. Global issuance cap bounds anonymous storage abuse; this is not billing-grade
// fraud detection (a client cannot prove that a human actually looked at an image).
export const createSession = mutation({
  args: {},
  handler: async (ctx) => {
    const settings = await ctx.db.query('partnerMetricSettings').unique();
    if (!settings?.enabled) return null;
    const now = Date.now();
    const hour = Math.floor(now / 3_600_000);
    const issued = settings.issueHour === hour ? settings.issued : 0;
    if (issued >= 500) return null;
    await ctx.db.patch(settings._id, { issueHour: hour, issued: issued + 1 });
    const expiresAt = now + 24 * 3_600_000;
    const sessionId = await ctx.db.insert('partnerMetricSessions', {
      expiresAt,
      minute: Math.floor(now / 60_000),
      batches: 0,
      seen: [],
    });
    return { sessionId, expiresAt };
  },
});

export const record = mutation({
  args: {
    sessionId: v.id('partnerMetricSessions'),
    events: v.array(
      v.object({
        campaignId: v.id('sponsorCampaigns'),
        kind: v.union(
          v.literal('impression'),
          v.literal('click'),
          v.literal('open'),
          v.literal('switch'),
          v.literal('details'),
        ),
        source: v.union(v.literal('map'), v.literal('panel')),
      }),
    ),
  },
  handler: async (ctx, args) => {
    if (!args.events.length || args.events.length > 12)
      throw new ConvexError('Invalid event batch.');
    const now = Date.now();
    const session = await ctx.db.get(args.sessionId);
    if (!session || session.expiresAt <= now) return { accepted: 0, expired: true };
    const settings = await ctx.db.query('partnerMetricSettings').unique();
    if (!settings?.enabled) return { accepted: 0, expired: false };
    const minute = Math.floor(now / 60_000);
    const batches = session.minute === minute ? session.batches : 0;
    if (batches >= 60) return { accepted: 0, expired: false };
    const seen = session.seen.filter((entry) => now - entry.at < PARTNER_IMPRESSION_GAP_MS);
    let accepted = 0;
    for (const event of args.events) {
      const campaign = await ctx.db.get(event.campaignId);
      if (
        !campaign?.metricsPublic ||
        campaign.status !== 'published' ||
        now < campaign.startsAt ||
        now >= campaign.endsAt
      )
        continue;
      if (['click', 'open', 'switch', 'details'].includes(event.kind) && event.source !== 'panel')
        continue;
      if (event.kind === 'click' && !getSafeHttpsUrl(campaign.ctaUrl)) continue;
      const last = seen.find(
        (entry) =>
          entry.campaignId === event.campaignId &&
          entry.kind === event.kind &&
          entry.source === event.source,
      );
      const gap = event.kind === 'impression' ? PARTNER_IMPRESSION_GAP_MS : PARTNER_CLICK_GAP_MS;
      if (last && now - last.at < gap) continue;
      // Cap per-ticket cardinality as well as batch size, even across changing campaigns.
      if (!last && seen.length >= 200) continue;
      if (last) last.at = now;
      else
        seen.push({
          campaignId: event.campaignId,
          kind: event.kind,
          source: event.source,
          at: now,
        });
      const total = await ctx.db
        .query('partnerMetricTotals')
        .withIndex('byCampaign', (q) => q.eq('campaignId', event.campaignId))
        .unique();
      const patch = {
        impressions: (total?.impressions ?? 0) + (event.kind === 'impression' ? 1 : 0),
        clicks: (total?.clicks ?? 0) + (event.kind === 'click' ? 1 : 0),
        interactions: (total?.interactions ?? 0) + (event.kind !== 'impression' ? 1 : 0),
        updatedAt: now,
      };
      if (total) await ctx.db.patch(total._id, patch);
      else await ctx.db.insert('partnerMetricTotals', { campaignId: event.campaignId, ...patch });
      accepted++;
    }
    await ctx.db.patch(session._id, { minute, batches: batches + 1, seen });
    return { accepted, expired: false };
  },
});

export const publicTotals = query({
  args: { locale: v.union(v.literal('zh'), v.literal('en')), minuteBucket: v.number() },
  handler: async (ctx, { locale }): Promise<PartnerMetricsView> => {
    const settings = await ctx.db.query('partnerMetricSettings').unique();
    if (!settings?.enabled)
      return {
        enabled: false,
        startedAt: null,
        updatedAt: null,
        impressions: 0,
        clicks: 0,
        interactions: 0,
        rows: [],
      };
    const campaigns = (
      await ctx.db
        .query('sponsorCampaigns')
        .withIndex('byStatusUpdatedAt', (q) => q.eq('status', 'published'))
        .take(100)
    )
      .filter((row) => !isExcludedPartner(row) && row.metricsPublic && row.startsAt <= Date.now())
      .sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt - b.createdAt);
    let updatedAt = settings.startedAt;
    const rows = await Promise.all(
      campaigns.map(async (campaign) => {
        const total = await ctx.db
          .query('partnerMetricTotals')
          .withIndex('byCampaign', (q) => q.eq('campaignId', campaign._id))
          .unique();
        updatedAt = Math.max(updatedAt, total?.updatedAt ?? 0);
        return {
          campaignId: String(campaign._id),
          name:
            locale === 'en' ? campaign.sponsorNameEn || campaign.sponsorName : campaign.sponsorName,
          impressions: total?.impressions ?? 0,
          clicks: total?.clicks ?? 0,
          interactions: total?.interactions ?? 0,
        };
      }),
    );
    return {
      enabled: true,
      startedAt: settings.startedAt,
      updatedAt,
      rows,
      impressions: rows.reduce((n, r) => n + r.impressions, 0),
      clicks: rows.reduce((n, r) => n + r.clicks, 0),
      interactions: rows.reduce((n, r) => n + r.interactions, 0),
    };
  },
});

export const cleanupSessions = internalMutation({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db
      .query('partnerMetricSessions')
      .withIndex('byExpiry', (q) => q.lte('expiresAt', Date.now()))
      .take(1000);
    for (const row of rows) await ctx.db.delete(row._id);
    return rows.length;
  },
});
