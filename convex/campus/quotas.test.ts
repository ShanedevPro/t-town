import {
  CHAT_DAILY_LIMIT,
  DRAFT_DAILY_LIMIT,
  ISSUE_DAILY_LIMIT,
  MAX_CHAT_MESSAGE_LENGTH,
  getCampusDateKey,
  hasDevelopmentChatExemption,
  nextQuotaState,
} from './quotas';
import { readFileSync } from 'fs';

const schemaSource = readFileSync(new URL('./schema.ts', import.meta.url), 'utf8');
const quotaSource = readFileSync(new URL('./quotas.ts', import.meta.url), 'utf8');

describe('campus quotas', () => {
  test('only the explicitly configured development account gets unlimited chat', () => {
    const env = { TTOWN_ENV: 'development', TTOWN_DEV_UNLIMITED_CHAT_TOKEN: 'tester' };
    expect(hasDevelopmentChatExemption('tester', env)).toBe(true);
    expect(hasDevelopmentChatExemption('other-user', env)).toBe(false);
    expect(hasDevelopmentChatExemption('', env)).toBe(false);
    expect(hasDevelopmentChatExemption('tester', {})).toBe(false);
    for (const mode of ['production', 'preview', 'developmnt', undefined]) {
      expect(hasDevelopmentChatExemption('tester', { ...env, TTOWN_ENV: mode })).toBe(false);
    }
  });

  test('unlimited chat preserves usage counting and does not bypass other limits', () => {
    const args = {
      quota: { issuePublishAttempts: 1, issueDraftAttempts: 2, chatMessageAttempts: 1000 },
      kind: 'chat_message' as const,
      now: 1000,
    };
    expect(() => nextQuotaState(args)).toThrow('Daily chat limit reached.');
    expect(nextQuotaState({ ...args, unlimitedChat: true }).chatMessageAttempts).toBe(1001);
    expect(() => nextQuotaState({ ...args, kind: 'issue_publish', unlimitedChat: true })).toThrow(
      'Daily issue limit reached.',
    );
    expect(() => nextQuotaState({ ...args, kind: 'issue_draft', unlimitedChat: true })).toThrow(
      'Daily draft limit reached.',
    );
  });

  test('uses UTC+8 date key', () => {
    expect(getCampusDateKey(Date.UTC(2026, 4, 28, 15, 59))).toBe('2026-05-28');
    expect(getCampusDateKey(Date.UTC(2026, 4, 28, 16, 0))).toBe('2026-05-29');
  });

  test('defines MVP limits', () => {
    expect(ISSUE_DAILY_LIMIT).toBe(1);
    expect(DRAFT_DAILY_LIMIT).toBe(2);
    expect(CHAT_DAILY_LIMIT).toBe(30);
    expect(MAX_CHAT_MESSAGE_LENGTH).toBe(800);
  });

  test('counts issue attempts before success', () => {
    const result = nextQuotaState({
      quota: { issuePublishAttempts: 0, issueDraftAttempts: 0, chatMessageAttempts: 0 },
      kind: 'issue_publish',
      now: 1000,
    });

    expect(result.issuePublishAttempts).toBe(1);
  });

  test('throws when daily issue limit is reached', () => {
    expect(() =>
      nextQuotaState({
        quota: { issuePublishAttempts: 1, issueDraftAttempts: 0, chatMessageAttempts: 0 },
        kind: 'issue_publish',
        now: 1000,
      }),
    ).toThrow('Daily issue limit reached.');
  });

  test('counts chat attempts without an arbitrary send cooldown', () => {
    expect(
      nextQuotaState({
        quota: {
          issuePublishAttempts: 0,
          issueDraftAttempts: 0,
          chatMessageAttempts: 1,
          lastChatMessageAt: 1000,
        },
        kind: 'chat_message',
        now: 1001,
      }),
    ).toMatchObject({
      chatMessageAttempts: 2,
      lastChatMessageAt: 1000,
    });
  });

  test('does not expose a refund path for consumed attempt budgets', () => {
    expect(quotaSource).not.toContain('releaseCampusQuota');
    expect(quotaSource).not.toContain('Math.max(0');
  });

  test('stores per-user daily quota rows by university and UTC+8 day', () => {
    expect(schemaSource).toContain('campusUserDailyQuotas');
    expect(schemaSource).toContain(
      ".index('byUserDay', ['universityId', 'tokenIdentifier', 'dateKey'])",
    );
    expect(schemaSource).toContain(".index('byUniversityDay', ['universityId', 'dateKey'])");
  });
});
