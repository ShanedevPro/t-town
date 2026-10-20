import { productionStarterTables } from './productionStarter/schema';
import { betaTables } from './betaAccess/schema';
import { registryTables } from './schoolRegistry/schema';
import { gameFeedbackTables } from './gameFeedbackSchema';
import { goldieQuestTables } from './campus/goldieQuestSchema';
import { petAdventureTables } from './petAdventure/schema';
import { townDailyTables } from './campus/townDailySchema';
import { forumTables } from './campus/forumSchema';
import { emailIssueTables } from './emailIssueSchema';
import { defineSchema, defineTable } from 'convex/server';
import { v } from 'convex/values';
import { agentTables } from './agent/schema';
import { aiTownTables } from './aiTown/schema';
import { conversationId, playerId } from './aiTown/ids';
import { campusTables } from './campus/schema';
import { engineTables } from './engine/schema';
import { emailTables } from './emailSchema';
import { inviteEmailTables } from './inviteEmailSchema';
import { onboardingTables } from './campus/onboardingSchema';

export default defineSchema({
  ...productionStarterTables,
  ...registryTables,
  ...betaTables,
  ...gameFeedbackTables,
  ...goldieQuestTables,
  ...emailIssueTables,
  ...petAdventureTables,
  ...townDailyTables,
  ...forumTables,
  music: defineTable({
    storageId: v.string(),
    type: v.union(v.literal('background'), v.literal('player')),
  }),

  messages: defineTable({
    conversationId,
    messageUuid: v.string(),
    author: playerId,
    text: v.string(),
    worldId: v.optional(v.id('worlds')),
  })
    .index('conversationId', ['worldId', 'conversationId'])
    .index('byAuthor', ['author'])
    .index('byWorldAuthor', ['worldId', 'author'])
    .index('messageUuid', ['conversationId', 'messageUuid']),

  blackboardContacts: defineTable({
    email: v.string(),
    emailEnabled: v.boolean(),
    wechatEnabled: v.boolean(),
    wechatTitleZh: v.string(),
    wechatTitleEn: v.string(),
    qrStorageId: v.optional(v.id('_storage')),
    qrExpiresAt: v.optional(v.number()),
    updatedAt: v.number(),
    updatedBy: v.string(),
  }),

  sponsorCampaigns: defineTable({
    sponsorName: v.string(),
    sponsorNameEn: v.optional(v.string()),
    permanent: v.optional(v.boolean()),
    builtinLogo: v.optional(v.string()),
    seedKey: v.optional(v.string()),
    posterKey: v.optional(v.string()),
    metricsPublic: v.optional(v.boolean()),
    artworkStorageId: v.optional(v.id('_storage')),
    headlineZh: v.string(),
    headlineEn: v.string(),
    bodyZh: v.string(),
    bodyEn: v.string(),
    ctaLabelZh: v.optional(v.string()),
    ctaLabelEn: v.optional(v.string()),
    ctaUrl: v.optional(v.string()),
    status: v.union(v.literal('draft'), v.literal('published'), v.literal('archived')),
    startsAt: v.number(),
    endsAt: v.number(),
    sortOrder: v.number(),
    createdBy: v.string(),
    updatedBy: v.string(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('byStatusStartsAt', ['status', 'startsAt'])
    .index('byStatusEndsAt', ['status', 'endsAt'])
    .index('byStatusUpdatedAt', ['status', 'updatedAt'])
    .index('byArtworkStorageId', ['artworkStorageId'])
    .index('byCreatedBy', ['createdBy'])
    .index('byUpdatedBy', ['updatedBy'])
    .index('byUpdatedAt', ['updatedAt']),

  partnerMetricSettings: defineTable({
    enabled: v.boolean(),
    startedAt: v.number(),
    issueHour: v.number(),
    issued: v.number(),
  }),
  partnerMetricSessions: defineTable({
    expiresAt: v.number(),
    minute: v.number(),
    batches: v.number(),
    seen: v.array(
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
        at: v.number(),
      }),
    ),
  }).index('byExpiry', ['expiresAt']),
  partnerMetricTotals: defineTable({
    campaignId: v.id('sponsorCampaigns'),
    impressions: v.number(),
    clicks: v.number(),
    interactions: v.number(),
    updatedAt: v.number(),
  }).index('byCampaign', ['campaignId']),

  ...campusTables,
  ...onboardingTables,
  ...emailTables,
  ...inviteEmailTables,
  ...agentTables,
  ...aiTownTables,
  ...engineTables,
});
