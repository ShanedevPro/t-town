import { jest } from '@jest/globals';
import {
  clearFeedbackAccountDrafts,
  clearFeedbackDraft,
  editFeedbackDraft,
  feedbackError,
  getFeedbackDraft,
} from './feedbackDraft';
import { feedbackDescription, validFeedbackRequestId } from '../../../shared/gameFeedback';
import { randomUUID } from 'node:crypto';
beforeAll(() => {
  if (!globalThis.crypto)
    Object.defineProperty(globalThis, 'crypto', { configurable: true, value: { randomUUID } });
});
afterEach(() => {
  clearFeedbackAccountDrafts('alice');
  clearFeedbackAccountDrafts('bob');
  jest.restoreAllMocks();
});
test('closing and reopening keeps a draft and retry ID, isolated from other accounts and backends', () => {
  const a = getFeedbackDraft('local:alice');
  editFeedbackDraft(a, { description: 'Pet panel is not opening.' });
  a.attempted = true;
  expect(getFeedbackDraft('local:alice')).toBe(a);
  expect(getFeedbackDraft('prod:alice').description).toBe('');
  expect(getFeedbackDraft('local:bob').description).toBe('');
  const id = a.requestId;
  expect(getFeedbackDraft('local:alice').requestId).toBe(id);
});
test('editing after an uncertain submission creates a new intent instead of confirming old content', () => {
  const draft = getFeedbackDraft('local:alice');
  const original = draft.requestId;
  draft.attempted = true;
  editFeedbackDraft(draft, { description: 'A changed report after retry.' });
  expect(draft.requestId).not.toBe(original);
  expect(draft.attempted).toBe(false);
  const editing = draft.requestId;
  editFeedbackDraft(draft, { description: 'A changed report with extra details.' });
  expect(draft.requestId).toBe(editing);
});
test('attachment changes reset the upload receipt, and sign-out clears only that account', () => {
  const draft = getFeedbackDraft('local:alice');
  const id = draft.requestId;
  editFeedbackDraft(draft, { file: undefined });
  expect(draft.requestId).not.toBe(id);
  const bob = getFeedbackDraft('local:bob');
  clearFeedbackAccountDrafts('alice');
  expect(getFeedbackDraft('local:alice')).not.toBe(draft);
  expect(getFeedbackDraft('local:bob')).toBe(bob);
  clearFeedbackDraft('local:bob');
  expect(getFeedbackDraft('local:bob')).not.toBe(bob);
});
test('validation trims useful descriptions and errors do not leak server internals', () => {
  expect(feedbackDescription('  A useful report.  ')).toBe('A useful report.');
  expect(() => feedbackDescription('    ')).toThrow();
  expect(() => feedbackDescription('x'.repeat(2001))).toThrow();
  expect(validFeedbackRequestId(randomUUID())).toBe(true);
  expect(validFeedbackRequestId('short')).toBe(false);
  expect(feedbackError(new Error('private token or database error'), true)).not.toContain(
    'private',
  );
  expect(feedbackError({ data: 'rate_limited' }, false)).toContain('明天');
});
