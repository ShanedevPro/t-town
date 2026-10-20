import { readFileSync } from 'node:fs';

const contactsSource = readFileSync(new URL('./ContactsPanel.tsx', import.meta.url), 'utf8');

describe('ContactsPanel resilient UI contract', () => {
  test('waits for the selected session before exposing profile actions', () => {
    expect(contactsSource).toMatch(
      /const privateSessionLoading = Boolean\(\s*currentProfile && !watching && privateSession === undefined,?\s*\);/,
    );
    expect(contactsSource).toContain('data-testid="webgame-contact-session-loading"');
    expect(contactsSource).toMatch(
      /privateSessionLoading\s*\|\|\s*publicConversationLoading/,
    );
  });

  test('limits chat to the backend contract and exposes a live draft count', () => {
    expect(contactsSource).toContain('export const CONTACT_MESSAGE_MAX_LENGTH = 800;');
    expect(contactsSource).toContain('maxLength={CONTACT_MESSAGE_MAX_LENGTH}');
    expect(contactsSource).toContain('data-testid="webgame-contact-message-count"');
    expect(contactsSource).toContain('{text.length} / {CONTACT_MESSAGE_MAX_LENGTH}');
  });

  test('uses independent conversation-ending feedback and keeps send drafts recoverable', () => {
    const leaveBlock =
      contactsSource.match(/async function onLeaveConversation\(\) \{([\s\S]*?)\n  \}/)?.[1] ?? '';
    const sendBlock =
      contactsSource.match(/async function sendMessage\(\) \{([\s\S]*?)\n  \}/)?.[1] ?? '';

    expect(leaveBlock).toContain("t('gameShell.contacts.conversationActionFailed')");
    expect(leaveBlock).not.toContain("t('gameShell.contacts.messageSendFailed')");
    expect(sendBlock).toContain("if (result.status === 'failed')");
    expect(sendBlock).toContain('return;');
    expect(sendBlock.indexOf("if (result.status === 'failed')")).toBeLessThan(
      sendBlock.indexOf('clearSentDraft()'),
    );
  });

  test('allows arbitrary long names and message strings to wrap', () => {
    expect(contactsSource).toContain('[overflow-wrap:anywhere]');
    const styles = readFileSync(new URL('./qq-chat.css', import.meta.url), 'utf8');
    expect(styles).toContain('text-overflow: ellipsis');
  });
});
