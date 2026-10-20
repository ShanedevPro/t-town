import {
  nativeDraftKey,
  readLocalDraft,
  writeLocalDraft,
  isIssueDraft,
  isSocialDraft,
} from './drafts';
import { clearGoldieDraft } from './storage';

afterEach(() => {
  delete (globalThis as { localStorage?: Storage }).localStorage;
});
test('drafts and pending receipts stay isolated across accounts and campuses', () => {
  const values = new Map<string, string>();
  const local = {
    getItem: (k: string) => values.get(k) ?? null,
    setItem: (k: string, v: string) => {
      values.set(k, v);
    },
    removeItem: (k: string) => {
      values.delete(k);
    },
    key: (i: number) => [...values.keys()][i] ?? null,
    get length() {
      return values.size;
    },
  };
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: local });
  const source = {
    title: '自习空间',
    description: '延长一间自习室开放时间。',
    category: 'student_life',
    sourceSessionId: 'my-session',
    sponsorNpcName: 'Tina',
    sponsorNpcRole: 'Campus Life',
  };
  const mine = nativeDraftKey('me', 'thu_town', 'issue');
  const other = nativeDraftKey('other', 'thu_town', 'issue');
  expect(mine).not.toBe(nativeDraftKey('me', 'pku_town', 'issue'));
  expect(writeLocalDraft(mine, source)).toBe(true);
  writeLocalDraft(other, { ...source, sourceSessionId: 'other-session' });
  expect(readLocalDraft(mine)).toEqual(source);
  writeLocalDraft('ttown:goldie:pending:v2:me:thu_town', [{ requestId: 'retained' }]);
  clearGoldieDraft('me', local);
  expect(readLocalDraft(mine)).toBeNull();
  expect(readLocalDraft('ttown:goldie:pending:v2:me:thu_town')).toBeNull();
  expect(readLocalDraft(other)).toMatchObject({ sourceSessionId: 'other-session' });
});
test('unavailable storage and damaged drafts do not report a successful save', () => {
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() {
      throw new Error('Storage unavailable');
    },
  });
  expect(writeLocalDraft('draft', { title: 'unsaved' })).toBe(false);
  expect(readLocalDraft('draft')).toBeNull();
  expect(isIssueDraft({ title: 'No source session' })).toBe(false);
  expect(isSocialDraft({ category: 'fake', title: '', body: '', tags: [], availability: '' })).toBe(
    false,
  );
});
