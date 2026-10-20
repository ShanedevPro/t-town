import { defineTable } from 'convex/server';
import { v } from 'convex/values';
export const goldieQuestTables = {
  goldieQuestProgress: defineTable({
    ownerTokenIdentifier: v.string(),
    universityId: v.string(),
    version: v.number(),
    facts: v.array(v.object({ key: v.string(), source: v.string(), at: v.number() })),
    claimed: v.array(v.string()),
    tracked: v.string(),
    paused: v.boolean(),
    graduatedAt: v.optional(v.number()),
    companionWelcomeSeenAt: v.optional(v.number()),
    goldieWelcomeSeenAt: v.optional(v.number()),
    updatedAt: v.number(),
    lastPosition: v.optional(v.object({ x: v.number(), y: v.number(), worldId: v.id('worlds') })),
  }).index('byOwner', ['ownerTokenIdentifier', 'universityId']),
  goldieQuestReceipts: defineTable({
    ownerTokenIdentifier: v.string(),
    universityId: v.string(),
    requestId: v.string(),
    fingerprint: v.string(),
    result: v.object({
      requestId: v.string(),
      questIds: v.array(v.string()),
      coins: v.number(),
      items: v.array(v.object({ itemId: v.string(), quantity: v.number() })),
      claimedAt: v.number(),
    }),
  })
    .index('byOwner', ['ownerTokenIdentifier'])
    .index('byRequest', ['ownerTokenIdentifier', 'requestId']),
  goldieTravelPlans: defineTable({
    ownerTokenIdentifier: v.string(),
    universityId: v.string(),
    instruction: v.string(),
    spendCap: v.number(),
    publicEncounters: v.boolean(),
    keepsakeAcquisitionId: v.optional(v.id('petItemAcquisitions')),
    revision: v.number(),
    updatedAt: v.number(),
    requestId: v.string(),
  }).index('byOwner', ['ownerTokenIdentifier', 'universityId']),
};
