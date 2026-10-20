import { clearGoldieDraft, goldieDraftKey } from './storage';
test('deleting an account clears its practice draft and preserves other accounts', () => {
  const values = new Map([
    [goldieDraftKey('me'), 'private practice'],
    [goldieDraftKey('other'), 'keep'],
  ]);
  clearGoldieDraft('me', {
    removeItem: (key) => {
      values.delete(key);
    },
  });
  expect(values.has(goldieDraftKey('me'))).toBe(false);
  expect(values.get(goldieDraftKey('other'))).toBe('keep');
});
test('account deletion removes native editor drafts and receipts without clearing another account', () => {
  const keys = [
    'ttown:goldie:quests:visits:http://localhost:3295:me:thu_town',
    'ttown:goldie:quests:claim:http://localhost:3295:me:thu_town:companion',
    'ttown:forum:v1:me:post',
    'ttown:forum:v1:me:reply-post-id',
    'ttown:forum:v1:someone:post',
    'ttown:draft:v2:me:thu_town:social',
    'ttown:draft:v2:me:thu_town:issue',
    'ttown:goldie:pending:v2:me:thu_town',
    'ttown:issue-editor:v2:me:thu_town:session',
    'ttown:issue-editor:v1:me:session',
    'ttown:issue-editor:v2:someone:thu_town:session',
  ];
  const values = new Map(keys.map((key) => [key, 'private']));
  const storage = {
    get length() {
      return values.size;
    },
    key: (index: number) => [...values.keys()][index] ?? null,
    removeItem: (key: string) => {
      values.delete(key);
    },
  };
  clearGoldieDraft('me', storage);
  expect([...values.keys()]).toEqual([
    'ttown:forum:v1:someone:post',
    'ttown:issue-editor:v2:someone:thu_town:session',
  ]);
});
