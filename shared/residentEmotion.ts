export const npcEmotions = ['neutral', 'happy', 'shy', 'proud', 'attentive', 'annoyed'] as const;
export type NpcEmotion = (typeof npcEmotions)[number];
export function parseNpcEmotion(value: unknown): NpcEmotion | undefined {
  return typeof value === 'string' && npcEmotions.some((emotion) => emotion === value)
    ? (value as NpcEmotion)
    : undefined;
}
