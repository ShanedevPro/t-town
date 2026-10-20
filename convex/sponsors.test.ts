import { readFileSync } from 'node:fs';
import type { Doc, Id } from './_generated/dataModel';
import {
  SPONSOR_MINUTE_BUCKET_TOLERANCE,
  assertCurrentSponsorMinuteBucket,
  buildSponsorCampaignView,
  mergeAdminCampaigns,
  selectActiveSponsorCampaigns,
  validateCampaignContent,
} from './sponsors';

const source = readFileSync(new URL('./sponsors.ts', import.meta.url), 'utf8');
const artworkSource = readFileSync(new URL('./sponsorArtwork.ts', import.meta.url), 'utf8');
const schemaSource = readFileSync(new URL('./schema.ts', import.meta.url), 'utf8');
const campusSchemaSource = readFileSync(new URL('./campus/schema.ts', import.meta.url), 'utf8');

describe('sponsor campaign backend', () => {
  test('defines an additive global campaign table with schedule indexes', () => {
    expect(schemaSource).toContain('sponsorCampaigns: defineTable');
    expect(schemaSource).toContain("artworkStorageId: v.optional(v.id('_storage'))");
    expect(schemaSource).toContain("v.literal('published')");
    expect(schemaSource).toContain(".index('byStatusStartsAt', ['status', 'startsAt'])");
    expect(schemaSource).toContain(".index('byStatusEndsAt', ['status', 'endsAt'])");
    expect(schemaSource).toContain(".index('byStatusUpdatedAt', ['status', 'updatedAt'])");
    expect(schemaSource).toContain(".index('byArtworkStorageId', ['artworkStorageId'])");
    expect(schemaSource).toContain(".index('byCreatedBy', ['createdBy'])");
    expect(schemaSource).not.toContain('universityId: v.string(),\n    sponsorName');
  });

  test('protects every admin operation and writes existing audit records', () => {
    for (const operation of [
      'listCampaignsForAdmin',
      'createCampaign',
      'updateCampaign',
      'publishCampaign',
      'archiveCampaign',
    ]) {
      const start = source.indexOf(`export const ${operation}`);
      expect(start).toBeGreaterThan(-1);
      expect(source.slice(start, start + 1_400)).toContain('requireAdminActor');
    }
    const uploadStart = artworkSource.indexOf('export const uploadArtwork');
    expect(uploadStart).toBeGreaterThan(-1);
    expect(artworkSource.slice(uploadStart, uploadStart + 1_400)).toContain('requireAdminActor');
    expect(source).toContain("targetTable: 'sponsorCampaigns'");
    expect(source).toContain("action: 'publish_sponsor_campaign'");
    expect(source).toContain("action: 'upload_sponsor_artwork'");
    expect(source).toContain("action: 'delete_unused_sponsor_artwork'");
    expect(source).toContain('ctx.scheduler.runAfter(UNUSED_ARTWORK_CLEANUP_DELAY_MS');
    expect(source).toContain("withIndex('byArtworkStorageId'");
  });

  test('exposes only the bounded published campaign view to the public exhibition shell', () => {
    const publicStart = source.indexOf('export const getPublicActiveSponsorCampaigns');
    const publicEnd = source.indexOf('async function loadActiveSponsorCampaigns');
    const publicQuery = source.slice(publicStart, publicEnd);

    expect(publicStart).toBeGreaterThan(-1);
    expect(publicQuery).toContain('loadActiveSponsorCampaigns');
    expect(publicQuery).not.toContain('campusIdentityArgValidators');
    expect(publicQuery).not.toContain('requireInvitedCampusActor');
    expect(publicQuery).not.toContain('requireAdminActor');
    expect(source).toContain("q.eq('status', 'published')");
    expect(source).toContain('selectActiveSponsorCampaigns(published, now)');
    expect(source).toContain('buildSponsorCampaignView(');
  });

  test('exposes one complete global supporter audit stream to authorized admins', () => {
    expect(campusSchemaSource).toContain(
      ".index('byTargetTableCreatedAt', ['targetTable', 'createdAt'])",
    );
    const auditQuery = source.slice(
      source.indexOf('export const listSponsorAuditLogs'),
      source.indexOf('export const createCampaign'),
    );
    expect(auditQuery).toContain('requireAdminActor');
    expect(auditQuery).toContain("q.eq('targetTable', 'sponsorCampaigns')");
    expect(auditQuery).not.toContain("eq('universityId'");
  });

  test('uses standard pagination and one atomic artwork upload action', () => {
    expect(source).toContain('paginationOpts: paginationOptsValidator');
    expect(source).toContain('.paginate(args.paginationOpts)');
    expect(artworkSource).toContain('export const uploadArtwork = action');
    expect(artworkSource).toContain('await storeSponsorArtwork(ctx, args.bytes');
    expect(artworkSource).toContain('await inspectSponsorArtwork(bytes)');
    expect(artworkSource).toContain('ctx.storage.store');
    expect(artworkSource).toContain('ctx.storage.delete(storageId)');
    expect(source).not.toContain('generateArtworkUploadUrl');
    expect(source).not.toContain('registerArtworkUpload = mutation');
  });

  test('selects only active published campaigns in stable sort order and caps at 12', () => {
    const now = 10_000;
    const campaigns: Array<{
      id: string;
      status: 'draft' | 'published' | 'archived';
      startsAt: number;
      endsAt: number;
      sortOrder: number;
      createdAt: number;
    }> = Array.from({ length: 15 }, (_, index) => ({
      id: `campaign-${index}`,
      status: 'published',
      startsAt: 1_000 + index,
      endsAt: 20_000,
      sortOrder: 15 - index,
      createdAt: index,
    }));
    campaigns.push({
      id: 'ended',
      status: 'published',
      startsAt: 1,
      endsAt: now,
      sortOrder: -10,
      createdAt: 20,
    });
    campaigns.push({
      id: 'future',
      status: 'published',
      startsAt: now + 1,
      endsAt: now + 2,
      sortOrder: -20,
      createdAt: 21,
    });
    campaigns.push({
      id: 'draft',
      status: 'draft',
      startsAt: 1,
      endsAt: 20_000,
      sortOrder: -30,
      createdAt: 22,
    });

    const active = selectActiveSponsorCampaigns(campaigns, now);

    expect(active).toHaveLength(12);
    expect(active.map((campaign) => campaign.sortOrder)).toEqual(
      [...active.map((campaign) => campaign.sortOrder)].sort((a, b) => a - b),
    );
    expect(active.map((campaign) => campaign.id)).not.toEqual(
      expect.arrayContaining(['ended', 'future', 'draft']),
    );
  });

  test('uses a reactive minute bucket while keeping time authority on the server', () => {
    const now = 600_000;
    const currentBucket = Math.floor(now / 60_000);
    expect(source).toContain('minuteBucket: v.number()');
    expect(source).toContain('assertCurrentSponsorMinuteBucket(minuteBucket, now)');
    expect(source).toContain('const now = Date.now()');
    expect(source).toContain("withIndex('byStatusEndsAt'");
    expect(assertCurrentSponsorMinuteBucket(currentBucket, now)).toBe(currentBucket);
    expect(
      assertCurrentSponsorMinuteBucket(currentBucket + SPONSOR_MINUTE_BUCKET_TOLERANCE, now),
    ).toBe(currentBucket + SPONSOR_MINUTE_BUCKET_TOLERANCE);
    expect(() => assertCurrentSponsorMinuteBucket(currentBucket + 0.5, now)).toThrow(
      'Sponsor campaign clock is out of date',
    );
    expect(() =>
      assertCurrentSponsorMinuteBucket(currentBucket + SPONSOR_MINUTE_BUCKET_TOLERANCE + 1, now),
    ).toThrow('Sponsor campaign clock is out of date');
  });

  test('keeps published campaigns visible beside the most recently edited records', () => {
    const recent = [
      { _id: 'draft-1', updatedAt: 300 },
      { _id: 'shared', updatedAt: 200 },
    ];
    const published = [
      { _id: 'published-old', updatedAt: 100 },
      { _id: 'shared', updatedAt: 200 },
    ];

    expect(mergeAdminCampaigns(recent, published).map((campaign) => campaign._id)).toEqual([
      'draft-1',
      'shared',
      'published-old',
    ]);
  });

  test('requires bilingual copy, a valid schedule, and an HTTPS CTA pair', () => {
    const valid = {
      sponsorName: 'Campus Foundation',
      headlineZh: '共同建设开放校园',
      headlineEn: 'Supporting an open campus',
      bodyZh: '感谢支持。',
      bodyEn: 'Thank you for supporting the project.',
      ctaLabelZh: '了解更多',
      ctaLabelEn: 'Learn more',
      ctaUrl: 'https://example.org/support',
      startsAt: 100,
      endsAt: 200,
      sortOrder: 3,
    };

    expect(validateCampaignContent(valid)).toEqual(valid);
    expect(() => validateCampaignContent({ ...valid, headlineZh: ' ' })).toThrow();
    expect(() => validateCampaignContent({ ...valid, endsAt: 100 })).toThrow();
    expect(() => validateCampaignContent({ ...valid, ctaUrl: 'http://example.org' })).toThrow();
    expect(() =>
      validateCampaignContent({ ...valid, ctaUrl: `https://example.org/${'a'.repeat(2_100)}` }),
    ).toThrow();
    expect(() => validateCampaignContent({ ...valid, ctaLabelEn: undefined })).toThrow();
  });

  test('localizes the public DTO and does not expose administrator fields', () => {
    const campaign = makeCampaign();

    const view = buildSponsorCampaignView(campaign, 'https://storage.example/artwork.webp', 'zh');

    expect(view).toEqual({
      campaignId: campaign._id,
      sponsorName: 'Campus Foundation',
      artworkUrl: 'https://storage.example/artwork.webp',
      headline: '共同建设开放校园',
      body: '感谢支持。',
      ctaLabel: '了解更多',
      ctaUrl: 'https://example.org/support',
      startsAt: 100,
      endsAt: 200,
    });
    expect(view).not.toHaveProperty('createdBy');
    expect(view).not.toHaveProperty('updatedBy');
    expect(view).not.toHaveProperty('status');
  });

  test('routes upload and publish through the real Node image decoder', () => {
    expect(source).toContain("'sponsorArtwork:validateStoredArtwork'");
    expect(source).toContain('ctx.runAction(validateStoredArtworkAction');
    expect(artworkSource).not.toContain('ctx.runAction');
    expect(artworkSource).toContain("logSponsorArtworkFailure('store', error)");
    expect(artworkSource).toContain("logSponsorArtworkFailure('register', error)");
    expect(source).toContain("metadata.contentType?.toLowerCase() !== 'image/webp'");
    expect(source).toContain('metadata.size > MAX_SPONSOR_ARTWORK_BYTES');
  });
});

function makeCampaign(): Doc<'sponsorCampaigns'> {
  return {
    _id: 'campaign-id' as Id<'sponsorCampaigns'>,
    _creationTime: 100,
    sponsorName: 'Campus Foundation',
    artworkStorageId: 'storage-id' as Id<'_storage'>,
    headlineZh: '共同建设开放校园',
    headlineEn: 'Supporting an open campus',
    bodyZh: '感谢支持。',
    bodyEn: 'Thank you for supporting the project.',
    ctaLabelZh: '了解更多',
    ctaLabelEn: 'Learn more',
    ctaUrl: 'https://example.org/support',
    status: 'published',
    startsAt: 100,
    endsAt: 200,
    sortOrder: 3,
    createdBy: 'admin-token',
    updatedBy: 'admin-token',
    createdAt: 100,
    updatedAt: 100,
  };
}

test('excludes Watcha from public rotation while leaving approved partners available', () => {
  const base = {
    status: 'published' as const,
    startsAt: 0,
    endsAt: 100,
    sortOrder: 0,
    createdAt: 0,
  };
  expect(
    selectActiveSponsorCampaigns(
      [
        { ...base, seedKey: 'watcha' },
        { ...base, sponsorName: '观猹' },
        { ...base, ctaUrl: 'https://watcha.cn/' },
        { ...base, posterKey: 'watcha' },
        { ...base, seedKey: 'alibaba-cloud' },
      ],
      50,
    ),
  ).toEqual([{ ...base, seedKey: 'alibaba-cloud' }]);
});
