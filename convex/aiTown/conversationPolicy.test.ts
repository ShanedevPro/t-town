import {
  conversationHasHumanParticipant,
  shouldRememberConversation,
  shouldAgentAutoContinueAfterOwnMessage,
  shouldUseHardConversationLimit,
} from './conversationPolicy';

describe('conversation policy', () => {
  test('detects a student participant from the player human token', () => {
    expect(
      conversationHasHumanParticipant([
        { human: undefined },
        { human: 'local-user' },
      ]),
    ).toBe(true);
  });

  test('does not let NPCs follow up after their own message in student chats', () => {
    expect(
      shouldAgentAutoContinueAfterOwnMessage({
        hasHumanParticipant: true,
      }),
    ).toBe(false);
  });

  test('keeps original follow-up behavior available for NPC-NPC chats', () => {
    expect(
      shouldAgentAutoContinueAfterOwnMessage({
        hasHumanParticipant: false,
      }),
    ).toBe(true);
  });

  test('does not use hard duration or message-count ending for student chats', () => {
    expect(
      shouldUseHardConversationLimit({
        hasHumanParticipant: true,
      }),
    ).toBe(false);
  });

  test('keeps hard duration and message-count ending for NPC-NPC simulation', () => {
    expect(
      shouldUseHardConversationLimit({
        hasHumanParticipant: false,
      }),
    ).toBe(true);
  });

  test('does not remember private student conversations as NPC memory', () => {
    expect(
      shouldRememberConversation({
        hasHumanParticipant: true,
      }),
    ).toBe(false);
  });

  test('keeps NPC-NPC conversation memory', () => {
    expect(
      shouldRememberConversation({
        hasHumanParticipant: false,
      }),
    ).toBe(true);
  });
});
