import { v } from 'convex/values';
export const npcEmotionValidator = v.union(
  v.literal('neutral'),
  v.literal('happy'),
  v.literal('shy'),
  v.literal('proud'),
  v.literal('attentive'),
  v.literal('annoyed'),
);
