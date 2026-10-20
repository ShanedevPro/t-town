import { defineTable } from 'convex/server';
import { v } from 'convex/values';

const emailDeliveryStatus = v.union(
  v.literal('sending'),
  v.literal('sent'),
  v.literal('shadowed'),
  v.literal('failed'),
  v.literal('indeterminate'),
  v.literal('rate_limited'),
);

export const emailTables = {
  clerkEmailDeliveries: defineTable({
    eventId: v.string(),
    messageId: v.string(),
    templateId: v.string(),
    recipientHash: v.string(),
    dateKey: v.string(),
    status: emailDeliveryStatus,
    providerEnvId: v.optional(v.string()),
    errorCode: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
    lastAttemptAt: v.number(),
  })
    .index('byEventId', ['eventId'])
    .index('byMessageId', ['messageId'])
    .index('byRecipientDate', ['recipientHash', 'dateKey'])
    .index('byDateStatus', ['dateKey', 'status']),

  emailGlobalDailyQuotas: defineTable({
    dateKey: v.string(),
    count: v.number(),
    verificationCount: v.optional(v.number()),
    resetCount: v.optional(v.number()),
    // Combined non-THU (waitlist) auth messages reserved for this date.
    nonThuCount: v.optional(v.number()),
    rejectedEventFilter: v.optional(v.array(v.number())),
    rejectedEventSlots: v.optional(v.array(v.number())),
    createdAt: v.number(),
    updatedAt: v.number(),
  }).index('byDate', ['dateKey']),

  emailRecipientDailyQuotas: defineTable({
    recipientHash: v.string(),
    dateKey: v.string(),
    count: v.number(),
    verificationCount: v.optional(v.number()),
    resetCount: v.optional(v.number()),
    // Server times of the last NEW reservation per template, for the cooldown.
    lastVerificationAt: v.optional(v.number()),
    lastResetAt: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('byRecipientDate', ['recipientHash', 'dateKey'])
    .index('byDate', ['dateKey']),

  emailSourceDailyQuotas: defineTable({
    sourceHash: v.string(),
    templateId: v.string(),
    dateKey: v.string(),
    count: v.number(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('bySourceTemplateDate', ['sourceHash', 'templateId', 'dateKey'])
    .index('byDate', ['dateKey']),

  emailRecipientSourceDailyQuotas: defineTable({
    recipientHash: v.string(),
    sourceHash: v.string(),
    templateId: v.string(),
    dateKey: v.string(),
    count: v.number(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('byRecipientSourceTemplateDate', [
      'recipientHash',
      'sourceHash',
      'templateId',
      'dateKey',
    ])
    .index('byDate', ['dateKey']),

  clerkUserDeletionWebhookEvents: defineTable({
    eventId: v.string(),
    clerkUserHash: v.string(),
    disposition: v.union(
      v.literal('accepted'),
      v.literal('ignored'),
      v.literal('pending_reconciliation'),
    ),
    attemptCount: v.optional(v.number()),
    failureCode: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.optional(v.number()),
  })
    .index('byEventId', ['eventId'])
    .index('byClerkUserHash', ['clerkUserHash'])
    .index('byDispositionCreatedAt', ['disposition', 'createdAt'])
    .index('byCreatedAt', ['createdAt']),
};
