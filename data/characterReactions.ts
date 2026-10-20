export const reactionKinds = ['love', 'happy', 'attention'] as const;
export type ReactionKind = (typeof reactionKinds)[number];
export type CharacterReaction = { kind: ReactionKind; startedAt: number; expiresAt: number };
export const reactionEmojis: Record<ReactionKind, string> = {
  love: '❤️',
  happy: '😊',
  attention: '❗',
};
export const REACTION_DURATION_MS = 3000;
export const REACTION_COOLDOWN_MS = 2000;
export function isReactionKind(value: unknown): value is ReactionKind {
  return reactionKinds.some((kind) => kind === value);
}
export function reactionEmoji(reaction: CharacterReaction | undefined, now: number) {
  return reaction && reaction.startedAt <= now && reaction.expiresAt > now
    ? reactionEmojis[reaction.kind]
    : undefined;
}
