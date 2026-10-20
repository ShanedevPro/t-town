import { invitationMessage } from './inviteEmail';

const previousEntryUrl = process.env.TTOWN_INVITE_ENTRY_URL;
afterEach(() => {
  if (previousEntryUrl === undefined) delete process.env.TTOWN_INVITE_ENTRY_URL;
  else process.env.TTOWN_INVITE_ENTRY_URL = previousEntryUrl;
});

test.each([undefined, '', '   '])('requires an explicit invitation entry URL: %s', (value) => {
  if (value === undefined) delete process.env.TTOWN_INVITE_ENTRY_URL;
  else process.env.TTOWN_INVITE_ENTRY_URL = value;
  expect(() => invitationMessage('student@example.invalid', undefined)).toThrow(
    'Set TTOWN_INVITE_ENTRY_URL',
  );
});

test('uses the configured HTTPS entry URL and preserves recipient and expiry', () => {
  process.env.TTOWN_INVITE_ENTRY_URL = ' https://town.example.invalid/ai-town/ ';
  const message = invitationMessage(
    'student@example.invalid',
    Date.parse('2026-10-22T14:00:00Z'),
  );
  expect(message.recipient).toBe('student@example.invalid');
  expect(message.textBody).toContain('https://town.example.invalid/ai-town/');
  expect(message.textBody).toContain('2026-10-22 14:00:00 UTC');
});

test.each([
  'http://town.example.invalid/ai-town/',
  'https://user@town.example.invalid/ai-town/',
  'https://user:password@town.example.invalid/ai-town/',
  'https://town.example.invalid/ai-town/?token=test',
  'https://town.example.invalid/ai-town/#test',
])('rejects unsafe invitation entry URLs: %s', (url) => {
  process.env.TTOWN_INVITE_ENTRY_URL = url;
  expect(() => invitationMessage('student@example.invalid', undefined)).toThrow(
    'Invalid invitation entry URL.',
  );
});
