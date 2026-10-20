import { defineTable } from 'convex/server';
import { v } from 'convex/values';

export const inviteEmailStatus = v.union(
  v.literal('queued'),
  v.literal('sending'),
  v.literal('accepted'),
  v.literal('failed'),
  v.literal('uncertain'),
  v.literal('canceled'),
);

export const inviteEmailTables = {
  campusInviteEmailDeliveries: defineTable({
    inviteId: v.id('campusBetaInvites'),
    generation: v.number(),
    universityId: v.string(),
    recipientTokenIdentifier: v.string(),
    status: inviteEmailStatus,
    attempts: v.number(),
    providerEnvId: v.optional(v.string()),
    errorCode: v.optional(v.string()),
    lastAttemptAt: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('byInviteGeneration', ['inviteId', 'generation'])
    .index('byRecipient', ['recipientTokenIdentifier'])
    .index('byStatusUpdatedAt', ['status', 'updatedAt']),
};
