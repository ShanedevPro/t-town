import { makeFunctionReference, paginationOptsValidator } from 'convex/server';
import { ConvexError, v } from 'convex/values';
import type { Doc, Id } from './_generated/dataModel';
import {
  action,
  internalMutation,
  internalQuery,
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from './_generated/server';
import {
  campusIdentityArgValidators,
  requireAdminActor,
  requireInvitedCampusActor,
} from './campus/identity';
import { INITIAL_SUPPORTERS } from '../data/initialSupporters';
import { isExcludedPartner, partnerPosterContent, partnerPosterUrl } from '../data/partnerPosters';
import { MAX_SPONSOR_ARTWORK_BYTES } from './campus/sponsorArtwork';

const MAX_ACTIVE_CAMPAIGNS = 12;
const UNUSED_ARTWORK_CLEANUP_DELAY_MS = 24 * 60 * 60 * 1_000;
export const SPONSOR_MINUTE_BUCKET_TOLERANCE = 2;

const campaignStatus = v.union(v.literal('draft'), v.literal('published'), v.literal('archived'));

const sponsorLocale = v.union(v.literal('zh'), v.literal('en'));

const loadCampaignForPublishingQuery = makeFunctionReference<
  'query',
  { campaignId: Id<'sponsorCampaigns'> },
  Doc<'sponsorCampaigns'> | null
>('sponsors:loadCampaignForPublishing');

const publishCampaignMutation = makeFunctionReference<
  'mutation',
  {
    campaignId: Id<'sponsorCampaigns'>;
    expectedUpdatedAt: number;
    adminTokenIdentifier: string;
    adminEmail: string;
    adminUniversityId: string;
  },
  Doc<'sponsorCampaigns'>
>('sponsors:publishCampaignInternal');

const cleanupUnusedArtworkMutation = makeFunctionReference<
  'mutation',
  {
    storageId: Id<'_storage'>;
    adminTokenIdentifier: string;
    adminEmail: string;
    adminUniversityId: string;
  },
  { deleted: boolean }
>('sponsors:cleanupUnusedArtwork');

const validateStoredArtworkAction = makeFunctionReference<
  'action',
  { storageId: Id<'_storage'> },
  { format: 'webp'; width: number; height: number }
>('sponsorArtwork:validateStoredArtwork');

export type SponsorLocale = 'zh' | 'en';

export type SponsorCampaignView = {
  campaignId: Id<'sponsorCampaigns'>;
  sponsorName: string;
  artworkUrl: string | null;
  posterUrl?: string;
  metricsEnabled?: boolean;
  headline: string;
  body: string;
  ctaLabel?: string;
  ctaUrl?: string;
  startsAt: number;
  endsAt: number;
};

type CampaignContent = {
  sponsorName: string;
  sponsorNameEn?: string;
  permanent?: boolean;
  headlineZh: string;
  headlineEn: string;
  bodyZh: string;
  bodyEn: string;
  ctaLabelZh?: string;
  ctaLabelEn?: string;
  ctaUrl?: string;
  startsAt: number;
  endsAt: number;
  sortOrder: number;
};

type CampaignForSelection = Pick<
  Doc<'sponsorCampaigns'>,
  'status' | 'startsAt' | 'endsAt' | 'sortOrder' | 'createdAt'
> &
  Partial<
    Pick<
      Doc<'sponsorCampaigns'>,
      'seedKey' | 'builtinLogo' | 'posterKey' | 'sponsorName' | 'sponsorNameEn' | 'ctaUrl'
    >
  >;

export const getActiveSponsorCampaigns = query({
  args: {
    locale: sponsorLocale,
    // This bucket invalidates the reactive query as time advances. The server
    // still owns the authoritative current timestamp used for filtering.
    minuteBucket: v.number(),
    ...campusIdentityArgValidators,
  },
  handler: async (ctx, args): Promise<SponsorCampaignView[]> => {
    await requireInvitedCampusActor(ctx, args);
    return await loadActiveSponsorCampaigns(ctx, args.locale, args.minuteBucket);
  },
});

/**
 * Public exhibition view of already-published sponsor campaigns. This exposes
 * only the same bounded display model rendered on the public billboard; draft,
 * archived, audit, owner, and administration fields remain private.
 */
export const getPublicActiveSponsorCampaigns = query({
  args: {
    locale: sponsorLocale,
    minuteBucket: v.number(),
  },
  handler: async (ctx, args): Promise<SponsorCampaignView[]> => {
    return await loadActiveSponsorCampaigns(ctx, args.locale, args.minuteBucket);
  },
});

async function loadActiveSponsorCampaigns(
  ctx: QueryCtx,
  locale: SponsorLocale,
  minuteBucket: number,
): Promise<SponsorCampaignView[]> {
  const now = Date.now();
  assertCurrentSponsorMinuteBucket(minuteBucket, now);
  const published = await ctx.db
    .query('sponsorCampaigns')
    .withIndex('byStatusEndsAt', (q) => q.eq('status', 'published').gt('endsAt', now))
    .filter((q) => q.lte(q.field('startsAt'), now))
    .collect();
  const active = selectActiveSponsorCampaigns(published, now);

  return await Promise.all(
    active.map(async (campaign) =>
      buildSponsorCampaignView(campaign, await campaignArtworkUrl(ctx, campaign), locale),
    ),
  );
}

export function assertCurrentSponsorMinuteBucket(minuteBucket: number, now = Date.now()) {
  const currentBucket = Math.floor(now / 60_000);
  if (
    !Number.isSafeInteger(minuteBucket) ||
    Math.abs(minuteBucket - currentBucket) > SPONSOR_MINUTE_BUCKET_TOLERANCE
  ) {
    throw new ConvexError('The Sponsor campaign clock is out of date.');
  }
  return minuteBucket;
}

export const listCampaignsForAdmin = query({
  args: {
    status: v.optional(campaignStatus),
    paginationOpts: paginationOptsValidator,
    ...campusIdentityArgValidators,
  },
  handler: async (ctx, args) => {
    await requireAdminActor(ctx, args);
    const result = args.status
      ? await ctx.db
          .query('sponsorCampaigns')
          .withIndex('byStatusUpdatedAt', (q) => q.eq('status', args.status!))
          .order('desc')
          .paginate(args.paginationOpts)
      : await ctx.db
          .query('sponsorCampaigns')
          .withIndex('byUpdatedAt')
          .order('desc')
          .paginate(args.paginationOpts);

    return {
      ...result,
      page: await Promise.all(
        result.page.map(async (campaign) => ({
          ...campaign,
          artworkUrl: await campaignArtworkUrl(ctx, campaign),
        })),
      ),
    };
  },
});

export const listSponsorAuditLogs = query({
  args: {
    ...campusIdentityArgValidators,
  },
  handler: async (ctx, args) => {
    await requireAdminActor(ctx, args);
    return await ctx.db
      .query('campusAdminAuditLogs')
      .withIndex('byTargetTableCreatedAt', (q) => q.eq('targetTable', 'sponsorCampaigns'))
      .order('desc')
      .take(50);
  },
});

export const createCampaign = mutation({
  args: {
    sponsorName: v.string(),
    artworkStorageId: v.id('_storage'),
    headlineZh: v.string(),
    headlineEn: v.string(),
    bodyZh: v.string(),
    bodyEn: v.string(),
    ctaLabelZh: v.optional(v.string()),
    ctaLabelEn: v.optional(v.string()),
    ctaUrl: v.optional(v.string()),
    startsAt: v.number(),
    endsAt: v.number(),
    sortOrder: v.number(),
    ...campusIdentityArgValidators,
  },
  handler: async (ctx, args) => {
    const actor = await requireAdminActor(ctx, args);
    const content = validateCampaignContent(args);
    await validateArtworkMetadata(ctx.db, args.artworkStorageId);
    const now = Date.now();
    const campaignId = await ctx.db.insert('sponsorCampaigns', {
      ...content,
      artworkStorageId: args.artworkStorageId,
      status: 'draft',
      createdBy: actor.tokenIdentifier,
      updatedBy: actor.tokenIdentifier,
      createdAt: now,
      updatedAt: now,
    });
    await writeSponsorAudit(ctx, {
      universityId: actor.universityId,
      adminTokenIdentifier: actor.tokenIdentifier,
      adminEmail: actor.verifiedEmail,
      action: 'create_sponsor_campaign',
      targetId: campaignId,
    });
    return await ctx.db.get(campaignId);
  },
});

export const updateCampaign = mutation({
  args: {
    campaignId: v.id('sponsorCampaigns'),
    sponsorName: v.optional(v.string()),
    artworkStorageId: v.optional(v.id('_storage')),
    headlineZh: v.optional(v.string()),
    headlineEn: v.optional(v.string()),
    bodyZh: v.optional(v.string()),
    bodyEn: v.optional(v.string()),
    ctaLabelZh: v.optional(v.union(v.string(), v.null())),
    ctaLabelEn: v.optional(v.union(v.string(), v.null())),
    ctaUrl: v.optional(v.union(v.string(), v.null())),
    startsAt: v.optional(v.number()),
    endsAt: v.optional(v.number()),
    sortOrder: v.optional(v.number()),
    ...campusIdentityArgValidators,
  },
  handler: async (ctx, args) => {
    const actor = await requireAdminActor(ctx, args);
    const campaign = await requireCampaign(ctx, args.campaignId);
    if (campaign.status === 'published') {
      throw new ConvexError('Archive a published campaign before editing it.');
    }

    const content = validateCampaignContent({
      sponsorName: args.sponsorName ?? campaign.sponsorName,
      headlineZh: args.headlineZh ?? campaign.headlineZh,
      headlineEn: args.headlineEn ?? campaign.headlineEn,
      bodyZh: args.bodyZh ?? campaign.bodyZh,
      bodyEn: args.bodyEn ?? campaign.bodyEn,
      ctaLabelZh:
        args.ctaLabelZh === undefined ? campaign.ctaLabelZh : (args.ctaLabelZh ?? undefined),
      ctaLabelEn:
        args.ctaLabelEn === undefined ? campaign.ctaLabelEn : (args.ctaLabelEn ?? undefined),
      ctaUrl: args.ctaUrl === undefined ? campaign.ctaUrl : (args.ctaUrl ?? undefined),
      startsAt: args.startsAt ?? campaign.startsAt,
      endsAt: args.endsAt ?? campaign.endsAt,
      sortOrder: args.sortOrder ?? campaign.sortOrder,
    });
    const artworkStorageId = args.artworkStorageId ?? campaign.artworkStorageId;
    if (artworkStorageId) await validateArtworkMetadata(ctx.db, artworkStorageId);
    const now = nextUpdatedAt(campaign.updatedAt);
    await ctx.db.patch(campaign._id, {
      ...content,
      artworkStorageId,
      updatedBy: actor.tokenIdentifier,
      updatedAt: now,
    });
    if (campaign.artworkStorageId && artworkStorageId !== campaign.artworkStorageId) {
      await deleteArtworkIfUnused(ctx, campaign.artworkStorageId, {
        universityId: actor.universityId,
        adminTokenIdentifier: actor.tokenIdentifier,
        adminEmail: actor.verifiedEmail,
      });
    }
    await writeSponsorAudit(ctx, {
      universityId: actor.universityId,
      adminTokenIdentifier: actor.tokenIdentifier,
      adminEmail: actor.verifiedEmail,
      action: 'update_sponsor_campaign',
      targetId: campaign._id,
    });
    return await ctx.db.get(campaign._id);
  },
});

export const publishCampaign = action({
  args: {
    campaignId: v.id('sponsorCampaigns'),
    ...campusIdentityArgValidators,
  },
  handler: async (ctx, args) => {
    const actor = await requireAdminActor(ctx, args);
    const campaign = await ctx.runQuery(loadCampaignForPublishingQuery, {
      campaignId: args.campaignId,
    });
    if (!campaign) {
      throw new ConvexError('Sponsor campaign not found.');
    }
    if (campaign.status === 'published') {
      throw new ConvexError('Sponsor campaign is already published.');
    }
    validateCampaignContent(campaign);
    if (campaign.endsAt <= Date.now()) {
      throw new ConvexError('Sponsor campaign must end in the future when published.');
    }
    if (campaign.artworkStorageId) {
      await ctx.runAction(validateStoredArtworkAction, { storageId: campaign.artworkStorageId });
    } else if (!getBuiltinLogo(campaign.builtinLogo)) {
      throw new ConvexError('A logo is required.');
    }

    return await ctx.runMutation(publishCampaignMutation, {
      campaignId: campaign._id,
      expectedUpdatedAt: campaign.updatedAt,
      adminTokenIdentifier: actor.tokenIdentifier,
      adminEmail: actor.verifiedEmail,
      adminUniversityId: actor.universityId,
    });
  },
});

export const archiveCampaign = mutation({
  args: {
    campaignId: v.id('sponsorCampaigns'),
    ...campusIdentityArgValidators,
  },
  handler: async (ctx, args) => {
    const actor = await requireAdminActor(ctx, args);
    const campaign = await requireCampaign(ctx, args.campaignId);
    if (campaign.status === 'archived') {
      return campaign;
    }
    const now = nextUpdatedAt(campaign.updatedAt);
    await ctx.db.patch(campaign._id, {
      status: 'archived',
      updatedBy: actor.tokenIdentifier,
      updatedAt: now,
    });
    await writeSponsorAudit(ctx, {
      universityId: actor.universityId,
      adminTokenIdentifier: actor.tokenIdentifier,
      adminEmail: actor.verifiedEmail,
      action: 'archive_sponsor_campaign',
      targetId: campaign._id,
    });
    return await ctx.db.get(campaign._id);
  },
});

export const loadCampaignForPublishing = internalQuery({
  args: {
    campaignId: v.id('sponsorCampaigns'),
  },
  handler: async (ctx, args) => await ctx.db.get(args.campaignId),
});

export const publishCampaignInternal = internalMutation({
  args: {
    campaignId: v.id('sponsorCampaigns'),
    expectedUpdatedAt: v.number(),
    adminTokenIdentifier: v.string(),
    adminEmail: v.string(),
    adminUniversityId: v.string(),
  },
  handler: async (ctx, args) => {
    const campaign = await requireCampaign(ctx, args.campaignId);
    if (campaign.updatedAt !== args.expectedUpdatedAt || campaign.status === 'published') {
      throw new ConvexError('Sponsor campaign changed during publication. Please retry.');
    }
    const now = nextUpdatedAt(campaign.updatedAt);
    await ctx.db.patch(campaign._id, {
      status: 'published',
      updatedBy: args.adminTokenIdentifier,
      updatedAt: now,
    });
    await writeSponsorAudit(ctx, {
      universityId: args.adminUniversityId,
      adminTokenIdentifier: args.adminTokenIdentifier,
      adminEmail: args.adminEmail,
      action: 'publish_sponsor_campaign',
      targetId: campaign._id,
    });
    const published = await ctx.db.get(campaign._id);
    if (!published) {
      throw new ConvexError('Sponsor campaign not found after publication.');
    }
    return published;
  },
});

export const cleanupUnusedArtwork = internalMutation({
  args: {
    storageId: v.id('_storage'),
    adminTokenIdentifier: v.string(),
    adminEmail: v.string(),
    adminUniversityId: v.string(),
  },
  handler: async (ctx, args) => {
    const deleted = await deleteArtworkIfUnused(ctx, args.storageId, {
      universityId: args.adminUniversityId,
      adminTokenIdentifier: args.adminTokenIdentifier,
      adminEmail: args.adminEmail,
    });
    return { deleted };
  },
});

export const registerUploadedArtworkInternal = internalMutation({
  args: {
    storageId: v.id('_storage'),
    adminTokenIdentifier: v.string(),
    adminEmail: v.string(),
    adminUniversityId: v.string(),
  },
  handler: async (ctx, args) => {
    await validateArtworkMetadata(ctx.db, args.storageId);
    await writeSponsorAudit(ctx, {
      universityId: args.adminUniversityId,
      adminTokenIdentifier: args.adminTokenIdentifier,
      adminEmail: args.adminEmail,
      action: 'upload_sponsor_artwork',
      targetId: args.storageId,
    });
    await ctx.scheduler.runAfter(UNUSED_ARTWORK_CLEANUP_DELAY_MS, cleanupUnusedArtworkMutation, {
      storageId: args.storageId,
      adminTokenIdentifier: args.adminTokenIdentifier,
      adminEmail: args.adminEmail,
      adminUniversityId: args.adminUniversityId,
    });
    return args.storageId;
  },
});

export function selectActiveSponsorCampaigns<T extends CampaignForSelection>(
  campaigns: readonly T[],
  now: number,
  limit = MAX_ACTIVE_CAMPAIGNS,
): T[] {
  if (!Number.isFinite(now) || !Number.isSafeInteger(limit) || limit < 0) {
    return [];
  }
  return campaigns
    .filter(
      (campaign) =>
        !isExcludedPartner(campaign) &&
        campaign.status === 'published' &&
        campaign.startsAt <= now &&
        now < campaign.endsAt,
    )
    .sort(
      (left, right) =>
        left.sortOrder - right.sortOrder ||
        left.startsAt - right.startsAt ||
        left.createdAt - right.createdAt,
    )
    .slice(0, Math.min(limit, MAX_ACTIVE_CAMPAIGNS));
}

export function mergeAdminCampaigns<T extends { _id: unknown; updatedAt: number }>(
  recent: readonly T[],
  published: readonly T[],
): T[] {
  const campaigns = new Map<string, T>();
  for (const campaign of [...recent, ...published]) {
    campaigns.set(String(campaign._id), campaign);
  }
  return [...campaigns.values()].sort((left, right) => right.updatedAt - left.updatedAt);
}

export function buildSponsorCampaignView(
  campaign: Doc<'sponsorCampaigns'>,
  artworkUrl: string | null,
  locale: SponsorLocale,
): SponsorCampaignView {
  const ctaUrl = getSafeHttpsUrl(campaign.ctaUrl);
  const localizedCtaLabel = locale === 'zh' ? campaign.ctaLabelZh : campaign.ctaLabelEn;
  const poster = partnerPosterContent(campaign.posterKey);
  return {
    campaignId: campaign._id,
    sponsorName:
      locale === 'en' ? campaign.sponsorNameEn || campaign.sponsorName : campaign.sponsorName,
    artworkUrl,
    ...(partnerPosterUrl(campaign.posterKey)
      ? { posterUrl: partnerPosterUrl(campaign.posterKey) }
      : {}),
    ...(campaign.metricsPublic ? { metricsEnabled: true } : {}),
    headline: poster
      ? locale === 'zh'
        ? poster.headline
        : poster.nameEn
      : locale === 'zh'
        ? campaign.headlineZh
        : campaign.headlineEn,
    body: poster
      ? locale === 'zh'
        ? poster.introduction
        : poster.introductionEn
      : locale === 'zh'
        ? campaign.bodyZh
        : campaign.bodyEn,
    ...(ctaUrl && localizedCtaLabel ? { ctaLabel: localizedCtaLabel, ctaUrl } : {}),
    startsAt: campaign.startsAt,
    endsAt: campaign.endsAt,
  };
}

export function validateCampaignContent(input: CampaignContent): CampaignContent {
  const sponsorName = requireTrimmedText('Sponsor name', input.sponsorName, 80);
  const sponsorNameEn = optionalTrimmedText('English brand name', input.sponsorNameEn, 80);
  const headlineZh = requireTrimmedText('Chinese headline', input.headlineZh, 80);
  const headlineEn = requireTrimmedText('English headline', input.headlineEn, 120);
  const bodyZh = requireTrimmedText('Chinese body', input.bodyZh, 1_000);
  const bodyEn = requireTrimmedText('English body', input.bodyEn, 1_500);
  const ctaLabelZh = optionalTrimmedText('Chinese CTA label', input.ctaLabelZh, 40);
  const ctaLabelEn = optionalTrimmedText('English CTA label', input.ctaLabelEn, 60);
  const ctaUrl = input.ctaUrl?.trim() || undefined;

  if (!Number.isSafeInteger(input.startsAt) || !Number.isSafeInteger(input.endsAt)) {
    throw new ConvexError('Campaign schedule must use integer timestamps.');
  }
  if (input.startsAt >= input.endsAt) {
    throw new ConvexError('Campaign end time must be after its start time.');
  }
  if (!Number.isSafeInteger(input.sortOrder)) {
    throw new ConvexError('Campaign sort order must be an integer.');
  }
  if (Boolean(ctaLabelZh) !== Boolean(ctaLabelEn)) {
    throw new ConvexError('CTA labels must be provided in both Chinese and English.');
  }
  if (Boolean(ctaUrl) !== Boolean(ctaLabelZh && ctaLabelEn)) {
    throw new ConvexError('CTA URL and bilingual labels must be provided together.');
  }
  if (ctaUrl && ctaUrl.length > 2_048) {
    throw new ConvexError('CTA URL must be 2048 characters or fewer.');
  }
  if (ctaUrl && !getSafeHttpsUrl(ctaUrl)) {
    throw new ConvexError('CTA URL must be a valid HTTPS URL without credentials.');
  }

  return {
    sponsorName,
    ...(sponsorNameEn ? { sponsorNameEn } : {}),
    ...(input.permanent !== undefined ? { permanent: input.permanent } : {}),
    headlineZh,
    headlineEn,
    bodyZh,
    bodyEn,
    ...(ctaLabelZh && ctaLabelEn && ctaUrl ? { ctaLabelZh, ctaLabelEn, ctaUrl } : {}),
    startsAt: input.startsAt,
    endsAt: input.endsAt,
    sortOrder: input.sortOrder,
  };
}

export function getSafeHttpsUrl(value: string | undefined): string | undefined {
  if (!value) {
    return undefined;
  }
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'https:' || !url.hostname || url.username || url.password) {
      return undefined;
    }
    return url.toString();
  } catch {
    return undefined;
  }
}

async function validateArtworkMetadata(db: QueryCtx['db'], storageId: Id<'_storage'>) {
  const metadata = await db.system.get(storageId);
  if (!metadata) {
    throw new ConvexError('Sponsor artwork was not found.');
  }
  if (metadata.contentType?.toLowerCase() !== 'image/webp') {
    throw new ConvexError('Sponsor artwork must be uploaded as image/webp.');
  }
  if (metadata.size <= 0 || metadata.size > MAX_SPONSOR_ARTWORK_BYTES) {
    throw new ConvexError('Sponsor artwork must be 150 KB or smaller.');
  }
  return metadata;
}

async function requireCampaign(ctx: Pick<MutationCtx, 'db'>, campaignId: Id<'sponsorCampaigns'>) {
  const campaign = await ctx.db.get(campaignId);
  if (!campaign) {
    throw new ConvexError('Sponsor campaign not found.');
  }
  return campaign;
}

async function deleteArtworkIfUnused(
  ctx: Pick<MutationCtx, 'db' | 'storage'>,
  storageId: Id<'_storage'>,
  actor: {
    universityId: string;
    adminTokenIdentifier: string;
    adminEmail: string;
  },
) {
  const referencedCampaign = await ctx.db
    .query('sponsorCampaigns')
    .withIndex('byArtworkStorageId', (q) => q.eq('artworkStorageId', storageId))
    .first();
  if (referencedCampaign || !(await ctx.db.system.get(storageId))) {
    return false;
  }
  await ctx.storage.delete(storageId);
  await writeSponsorAudit(ctx, {
    ...actor,
    action: 'delete_unused_sponsor_artwork',
    targetId: storageId,
  });
  return true;
}

async function writeSponsorAudit(
  ctx: Pick<MutationCtx, 'db'>,
  args: {
    universityId: string;
    adminTokenIdentifier: string;
    adminEmail: string;
    action: string;
    targetId: string;
  },
) {
  await ctx.db.insert('campusAdminAuditLogs', {
    ...args,
    targetTable: 'sponsorCampaigns',
    createdAt: Date.now(),
  });
}

function requireTrimmedText(label: string, value: string, maxLength: number) {
  const normalized = value.trim();
  if (!normalized) {
    throw new ConvexError(`${label} is required.`);
  }
  if (normalized.length > maxLength) {
    throw new ConvexError(`${label} must be ${maxLength} characters or fewer.`);
  }
  return normalized;
}

function optionalTrimmedText(label: string, value: string | undefined, maxLength: number) {
  if (!value?.trim()) {
    return undefined;
  }
  return requireTrimmedText(label, value, maxLength);
}

function nextUpdatedAt(previousUpdatedAt: number) {
  return Math.max(Date.now(), previousUpdatedAt + 1);
}

const BUILTIN_LOGOS: Record<string, string> = {
  watcha: '/ai-town/assets/examples/partner.svg',
  'ai-lanjinghui': '/ai-town/assets/examples/partner.svg',
  atox: '/ai-town/assets/examples/partner.svg',
  'tsinghua-xlab': '/ai-town/assets/examples/partner.svg',
  wjark: '/ai-town/assets/examples/partner.svg',
  'alibaba-cloud': '/ai-town/assets/examples/partner.svg',
};
function getBuiltinLogo(id?: string) {
  return id && Object.prototype.hasOwnProperty.call(BUILTIN_LOGOS, id)
    ? BUILTIN_LOGOS[id]
    : undefined;
}
async function campaignArtworkUrl(
  ctx: Pick<QueryCtx, 'storage'>,
  campaign: Doc<'sponsorCampaigns'>,
) {
  return campaign.artworkStorageId
    ? ctx.storage.getUrl(campaign.artworkStorageId)
    : (getBuiltinLogo(campaign.builtinLogo) ?? null);
}

export const acknowledgementFields = {
  campaignId: v.optional(v.id('sponsorCampaigns')),
  expectedUpdatedAt: v.optional(v.number()),
  sponsorName: v.string(),
  sponsorNameEn: v.string(),
  headlineZh: v.string(),
  headlineEn: v.string(),
  bodyZh: v.string(),
  bodyEn: v.string(),
  ctaUrl: v.string(),
  permanent: v.boolean(),
  startsAt: v.number(),
  endsAt: v.number(),
  artworkStorageId: v.optional(v.id('_storage')),
  builtinLogo: v.optional(v.string()),
  posterKey: v.optional(v.string()),
  metricsPublic: v.optional(v.boolean()),
  publish: v.boolean(),
};

// Validate the full uploaded file before the atomic content/status update.
export const saveAcknowledgement = action({
  args: { ...acknowledgementFields, ...campusIdentityArgValidators },
  handler: async (ctx, args) => {
    const actor = await requireAdminActor(ctx, args);
    if (Boolean(args.artworkStorageId) === Boolean(args.builtinLogo))
      throw new ConvexError('Choose one logo.');
    if (args.artworkStorageId)
      await ctx.runAction(makeFunctionReference<'action'>('sponsorArtwork:validateStoredLogo'), {
        storageId: args.artworkStorageId,
      });
    else if (!getBuiltinLogo(args.builtinLogo)) throw new ConvexError('Invalid logo.');
    const { simulatedEmail: _email, tokenIdentifier: _token, ...fields } = args;
    return ctx.runMutation(
      makeFunctionReference<'mutation'>('sponsors:saveAcknowledgementInternal'),
      {
        ...fields,
        actorToken: actor.tokenIdentifier,
        actorEmail: actor.verifiedEmail,
        actorUniversity: actor.universityId,
      },
    );
  },
});

export const saveAcknowledgementInternal = internalMutation({
  args: {
    ...acknowledgementFields,
    actorToken: v.string(),
    actorEmail: v.string(),
    actorUniversity: v.string(),
  },
  handler: async (ctx, args) => {
    const old = args.campaignId ? await requireCampaign(ctx, args.campaignId) : null;
    if (args.posterKey && !partnerPosterUrl(args.posterKey))
      throw new ConvexError('Invalid partner poster.');
    if (old && args.expectedUpdatedAt !== old.updatedAt)
      throw new ConvexError('This entry changed. Reload before saving.');
    if (Boolean(args.artworkStorageId) === Boolean(args.builtinLogo))
      throw new ConvexError('Choose one logo.');
    if (args.artworkStorageId) await validateArtworkMetadata(ctx.db, args.artworkStorageId);
    else if (!getBuiltinLogo(args.builtinLogo)) throw new ConvexError('Invalid logo.');
    const content = validateCampaignContent({
      ...args,
      ctaLabelZh: '访问官网',
      ctaLabelEn: 'Visit website',
      startsAt: args.permanent ? 0 : args.startsAt,
      endsAt: args.permanent ? Number.MAX_SAFE_INTEGER : args.endsAt,
      sortOrder: old?.sortOrder ?? 0,
    });
    if (!content.ctaUrl) throw new ConvexError('An HTTPS website is required.');
    requireTrimmedText('English brand name', args.sponsorNameEn, 80);
    if (args.publish && content.endsAt <= Date.now())
      throw new ConvexError('The display period has already ended.');
    const now = old ? nextUpdatedAt(old.updatedAt) : Date.now();
    const status = args.publish ? ('published' as const) : ('draft' as const);
    if (old?.status === 'published' && !args.publish)
      throw new ConvexError('Use Hide to remove a published entry.');
    const patch = {
      ...content,
      status,
      artworkStorageId: args.artworkStorageId,
      builtinLogo: args.builtinLogo,
      posterKey: args.posterKey === undefined ? old?.posterKey : args.posterKey || undefined,
      metricsPublic: args.metricsPublic ?? old?.metricsPublic ?? false,
      updatedBy: args.actorToken,
      updatedAt: now,
    };
    let id: Id<'sponsorCampaigns'>;
    if (old) {
      id = old._id;
      await ctx.db.patch(id, patch);
      if (old.artworkStorageId && old.artworkStorageId !== args.artworkStorageId)
        await deleteArtworkIfUnused(ctx, old.artworkStorageId, {
          adminTokenIdentifier: args.actorToken,
          adminEmail: args.actorEmail,
          universityId: args.actorUniversity,
        });
    } else {
      const records = await ctx.db.query('sponsorCampaigns').take(101);
      if (records.length >= 100) throw new ConvexError('The board supports up to 100 entries.');
      id = await ctx.db.insert('sponsorCampaigns', {
        ...patch,
        sortOrder: Math.max(-1, ...records.map((c) => c.sortOrder)) + 1,
        createdBy: args.actorToken,
        createdAt: now,
      });
    }
    await writeSponsorAudit(ctx, {
      adminTokenIdentifier: args.actorToken,
      adminEmail: args.actorEmail,
      universityId: args.actorUniversity,
      targetId: id,
      action: args.publish ? 'publish_acknowledgement' : 'save_acknowledgement_draft',
    });
    return id;
  },
});

export const listAcknowledgementsForAdmin = query({
  args: { ...campusIdentityArgValidators },
  handler: async (ctx, args) => {
    await requireAdminActor(ctx, args);
    const records = await ctx.db.query('sponsorCampaigns').collect();
    records.sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt - b.createdAt);
    return Promise.all(
      records.map(async (record) => ({
        ...record,
        artworkUrl: await campaignArtworkUrl(ctx, record),
      })),
    );
  },
});

export const moveAcknowledgement = mutation({
  args: {
    campaignId: v.id('sponsorCampaigns'),
    direction: v.union(v.literal('up'), v.literal('down')),
    ...campusIdentityArgValidators,
  },
  handler: async (ctx, args) => {
    const actor = await requireAdminActor(ctx, args);
    const records = await ctx.db.query('sponsorCampaigns').collect();
    records.sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt - b.createdAt);
    const index = records.findIndex((r) => r._id === args.campaignId);
    if (index < 0) throw new ConvexError('Entry not found.');
    const other = index + (args.direction === 'up' ? -1 : 1);
    if (other < 0 || other >= records.length) return;
    [records[index], records[other]] = [records[other], records[index]];
    for (const [i, record] of records.entries())
      if (record.sortOrder !== i)
        await ctx.db.patch(record._id, {
          sortOrder: i,
          updatedAt: nextUpdatedAt(record.updatedAt),
          updatedBy: actor.tokenIdentifier,
        });
    await writeSponsorAudit(ctx, {
      adminTokenIdentifier: actor.tokenIdentifier,
      adminEmail: actor.verifiedEmail,
      universityId: actor.universityId,
      targetId: args.campaignId,
      action: 'reorder_acknowledgement',
    });
  },
});

// One-time, idempotent migration. A hidden or edited seeded record is never restored.
export const seedInitialAcknowledgements = internalMutation({
  args: {},
  handler: async (ctx) => {
    const records = await ctx.db.query('sponsorCampaigns').collect();
    const inserted: string[] = [];
    for (const [index, item] of INITIAL_SUPPORTERS.entries()) {
      if (records.some((r) => r.seedKey === item.id || r.sponsorName === item.name.zh)) continue;
      const now = Date.now();
      const id = await ctx.db.insert('sponsorCampaigns', {
        seedKey: item.id,
        builtinLogo: item.id,
        sponsorName: item.name.zh,
        sponsorNameEn: item.name.en,
        headlineZh: item.introduction.zh,
        headlineEn: item.introduction.en,
        bodyZh: item.contribution.zh,
        bodyEn: item.contribution.en,
        ctaUrl: item.website,
        ctaLabelZh: '访问官网',
        ctaLabelEn: 'Visit website',
        permanent: true,
        startsAt: 0,
        endsAt: Number.MAX_SAFE_INTEGER,
        sortOrder: index,
        status: 'published',
        createdAt: now,
        updatedAt: now,
        createdBy: 'migration:initial-acknowledgements',
        updatedBy: 'migration:initial-acknowledgements',
      });
      inserted.push(id);
      await writeSponsorAudit(ctx, {
        adminTokenIdentifier: 'migration:initial-acknowledgements',
        adminEmail: '',
        universityId: 'thu_town',
        targetId: id,
        action: 'seed_acknowledgement',
      });
    }
    return { inserted };
  },
});
