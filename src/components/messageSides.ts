export type MessageSide = 'left' | 'right';

export function getMessageSide(
  authorId: string,
  participantIds: readonly string[],
  humanPlayerId?: string,
): MessageSide {
  if (humanPlayerId) {
    return authorId === humanPlayerId ? 'right' : 'left';
  }

  const participantIndex = participantIds.indexOf(authorId);
  return participantIndex === 1 ? 'right' : 'left';
}
