import { defineTable } from 'convex/server';
import { v } from 'convex/values';
export const goldieDraftValidator = v.object({
  category: v.string(),
  tags: v.string(),
  availability: v.string(),
  request: v.string(),
  message: v.string(),
  title: v.string(),
  body: v.string(),
  npcMessage: v.string(),
  proposalTitle: v.string(),
  proposalBody: v.string(),
});
const legacyGoldieProgressValidator = v.object({
  courseVersion: v.number(),
  revision: v.number(),
  status: v.union(v.literal('active'), v.literal('paused'), v.literal('completed')),
  step: v.number(),
  completed: v.array(v.string()),
  graduatedAt: v.union(v.number(), v.null()),
  replayStage: v.union(v.number(), v.null()),
  draft: goldieDraftValidator,
  incomingChoice: v.union(v.literal('accept'), v.literal('decline'), v.null()),
  vote: v.union(v.literal('support'), v.literal('oppose'), v.null()),
});
export const goldieProgressValidator = v.union(
  legacyGoldieProgressValidator,
  v.object({
    courseVersion: v.number(),
    revision: v.number(),
    status: v.union(v.literal('active'), v.literal('paused'), v.literal('completed')),
    stepId: v.string(),
    completed: v.array(v.string()),
    graduatedAt: v.union(v.number(), v.null()),
    sourceSessionId: v.union(v.string(), v.null()),
    replay: v.boolean(),
  }),
);
export const onboardingTables = {
  campusOnboarding: defineTable({
    townId: v.optional(v.literal('ttown')),
    tokenIdentifier: v.string(),
    campusId: v.string(),
    progress: goldieProgressValidator,
    lastRequestId: v.string(),
    recentRequestIds: v.optional(v.array(v.string())),
    updatedAt: v.number(),
  }).index('byTokenIdentifier', ['tokenIdentifier']),
};
