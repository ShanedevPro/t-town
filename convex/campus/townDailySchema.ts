import { defineTable } from 'convex/server';
import { v } from 'convex/values';
export const bilingual = v.object({ zh: v.string(), en: v.string() });
export const report = v.object({
  kicker: v.optional(bilingual),
  title: bilingual,
  subtitle: v.optional(bilingual),
  paragraphs: v.object({ zh: v.array(v.string()), en: v.array(v.string()) }),
});
export const brief = v.object({
  kicker: v.optional(bilingual),
  title: bilingual,
  paragraphs: v.object({ zh: v.array(v.string()), en: v.array(v.string()) }),
});
export const paper = v.object({
  title: bilingual,
  headline: report,
  briefs: v.array(brief),
  messages: v.array(v.object({ residentKey: v.string(), text: bilingual })),
});
export const zhReport = v.object({
  kicker: v.optional(v.string()),
  title: v.string(),
  subtitle: v.optional(v.string()),
  paragraphs: v.array(v.string()),
});
export const zhPaper = v.object({
  title: v.string(),
  headline: zhReport,
  briefs: v.array(zhReport),
});
export const storyDraft = v.object({
  main: v.object({ title: v.string(), text: v.string(), residents: v.array(v.string()) }),
  minor: v.array(v.object({ title: v.string(), text: v.string(), residents: v.array(v.string()) })),
  commitments: v.array(v.string()),
});
export const sourceType = v.union(
  v.literal('forumPost'),
  v.literal('forumReply'),
  v.literal('privateMessage'),
);
export const stage = v.union(
  v.literal('story'),
  v.literal('chat'),
  v.literal('editor'),
  v.literal('translate'),
  v.literal('verify'),
  v.literal('publish'),
);
export const townDailyTables = {
  townDailyLineages: defineTable({
    townId: v.optional(v.literal('ttown')),
    universityId: v.string(),
    withdrawnFrom: v.optional(v.string()),
  }),
  townDailyDisclosures: defineTable({
    townId: v.optional(v.literal('ttown')),
    universityId: v.string(),
    studentToken: v.string(),
    version: v.string(),
    acceptedAt: v.number(),
  }).index('byAccountCampus', ['studentToken', 'universityId']),
  townDailySources: defineTable({
    townId: v.optional(v.literal('ttown')),
    universityId: v.string(),
    type: sourceType,
    originEditionId: v.optional(v.id('townDailyEditions')),
    cleanupCursor: v.optional(v.union(v.string(), v.null())),
    sourceId: v.string(),
    pairedId: v.optional(v.string()),
    parentId: v.optional(v.string()),
    studentToken: v.optional(v.string()),
    residentKey: v.optional(v.string()),
    disclosureVersion: v.optional(v.string()),
    disclosedAt: v.optional(v.number()),
    snapshot: v.string(),
    material: v.string(),
    valid: v.boolean(),
    createdAt: v.number(),
  })
    .index('bySource', ['type', 'sourceId'])
    .index('byPaired', ['pairedId'])
    .index('byParent', ['parentId'])
    .index('byAccount', ['studentToken']),
  townDailySourceUses: defineTable({
    townId: v.optional(v.literal('ttown')),
    sourceId: v.id('townDailySources'),
    editionId: v.id('townDailyEditions'),
  })
    .index('bySource', ['sourceId'])
    .index('byEdition', ['editionId']),
  townDailyEditions: defineTable({
    historical: v.optional(v.boolean()),
    townId: v.optional(v.literal('ttown')),
    universityId: v.string(),
    lineageId: v.id('townDailyLineages'),
    dateKey: v.string(),
    cutoff: v.number(),
    periodStart: v.number(),
    status: v.union(
      v.literal('generating'),
      v.literal('failed'),
      v.literal('published'),
      v.literal('hidden'),
    ),
    stage,
    participants: v.array(v.string()),
    sourceIds: v.array(v.id('townDailySources')),
    baseEditionId: v.optional(v.id('townDailyEditions')),
    baseCommitments: v.array(v.string()),
    story: v.optional(storyDraft),
    messages: v.array(v.object({ residentKey: v.string(), text: v.string() })),
    nextSpeaker: v.optional(v.string()),
    paperZh: v.optional(zhPaper),
    content: v.optional(paper),
    factualReviewPassed: v.optional(v.boolean()),
    // New editions retain their original logical-stage budgets across factual revisions.
    // Missing historical ledgers never receive inferred credits for automatic revision.
    complexStageAttempts: v.optional(v.object({
      story: v.number(), editor: v.number(), translate: v.number(), verify: v.number(), titleRepair: v.number(),
    })),
    factualRevisions: v.optional(v.number()),
    rejectedContentSignatures: v.optional(v.array(v.string())),
    leaseFence: v.number(),
    leaseUntil: v.number(),
    requestStarted: v.boolean(),
    // Physical fallback attempts survive lease loss, durable retries and manual resume.
    providerAttempts: v.optional(v.number()),
    titleRepairAttempts: v.optional(v.number()),
    retries: v.number(),
    lastError: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
    publishedAt: v.optional(v.number()),
  })
    .index('byTownStatusDate', ['townId', 'status', 'dateKey'])
    .index('byCampusDate', ['universityId', 'dateKey'])
    .index('byLineageDate', ['lineageId', 'dateKey'])
    .index('byCampusStatusDate', ['universityId', 'status', 'dateKey'])
    .index('byStatusLease', ['status', 'leaseUntil']),
  townDailyStoryStates: defineTable({
    townId: v.optional(v.literal('ttown')),
    universityId: v.string(),
    activeEditionId: v.optional(v.id('townDailyEditions')),
    latestEditionId: v.optional(v.id('townDailyEditions')),
    highWaterDate: v.optional(v.string()),
    commitments: v.array(v.string()),
    updatedAt: v.number(),
  }).index('byCampus', ['universityId']),
  townDailyEvents: defineTable({
    townId: v.optional(v.literal('ttown')),
    universityId: v.string(),
    editionId: v.id('townDailyEditions'),
    dateKey: v.string(),
    kind: v.union(v.literal('main'), v.literal('minor')),
    title: v.string(),
    text: v.string(),
    residents: v.array(v.string()),
  })
    .index('byEdition', ['editionId'])
    .index('byCampusDate', ['universityId', 'dateKey']),
  townDailyAudit: defineTable({
    townId: v.optional(v.literal('ttown')),
    universityId: v.string(),
    editionId: v.optional(v.id('townDailyEditions')),
    actorToken: v.optional(v.string()),
    action: v.string(),
    at: v.number(),
  })
    .index('byActor', ['actorToken'])
    .index('byEdition', ['editionId']),
};
