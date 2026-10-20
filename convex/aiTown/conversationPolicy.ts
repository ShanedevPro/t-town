export type ConversationPolicyPlayer = {
  human?: string;
};

export function conversationHasHumanParticipant(players: Array<ConversationPolicyPlayer | undefined>) {
  return players.some((player) => Boolean(player?.human));
}

export function shouldAgentAutoContinueAfterOwnMessage({
  hasHumanParticipant,
}: {
  hasHumanParticipant: boolean;
}) {
  return !hasHumanParticipant;
}

export function shouldUseHardConversationLimit({
  hasHumanParticipant,
}: {
  hasHumanParticipant: boolean;
}) {
  return !hasHumanParticipant;
}

export function shouldRememberConversation({
  hasHumanParticipant,
}: {
  hasHumanParticipant: boolean;
}) {
  return !hasHumanParticipant;
}
