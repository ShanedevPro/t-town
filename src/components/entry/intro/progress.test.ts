import {
  bindIntroRegistration,
  clearIntroProgress,
  readIntroProgress,
  saveIntroProgress,
} from './progress';

function memoryStorage(): Storage {
  const values = new Map<string, string>();
  return {
    getItem: (k) => values.get(k) ?? null,
    setItem: (k, v) => {
      values.set(k, v);
    },
    removeItem: (k) => {
      values.delete(k);
    },
    clear: () => values.clear(),
    key: (i) => [...values.keys()][i] ?? null,
    get length() {
      return values.size;
    },
  };
}
test('restores stable story scenes and resumes a refreshed drowsy scene from the classroom', () => {
  const store = memoryStorage();
  saveIntroProgress('ground', 'intro', store);
  expect(readIntroProgress(store)?.scene).toBe('ground');
  saveIntroProgress('drowsy', 'intro', store);
  expect(readIntroProgress(store)?.scene).toBe('real');
});
test('registration intent is account-bound, expires, and never crosses into another account', () => {
  const store = memoryStorage();
  saveIntroProgress('mystery', 'registration', store);
  expect(bindIntroRegistration('account-one', store)).toBe(true);
  expect(readIntroProgress(store)?.tokenIdentifier).toBe('account-one');
  expect(bindIntroRegistration('account-two', store)).toBe(false);
  expect(readIntroProgress(store)).toBeNull();
  saveIntroProgress('real', 'intro', store);
  expect(bindIntroRegistration('account-two', store)).toBe(false);
  expect(readIntroProgress(store, Date.now() + 25 * 3600_000)).toBeNull();
  clearIntroProgress(store);
  expect(readIntroProgress(store)).toBeNull();
});
test('corrupt or inaccessible browser storage never blocks entry', () => {
  const store = memoryStorage();
  store.setItem('ttown:entry-intro:v1', '{broken');
  expect(readIntroProgress(store)).toBeNull();
  store.setItem(
    'ttown:entry-intro:v1',
    JSON.stringify({ phase: 'intro', scene: 'invitation', updatedAt: Date.now() }),
  );
  expect(readIntroProgress(store)).toBeNull();
  const denied = {
    getItem: () => {
      throw new Error('Denied');
    },
    setItem: () => {
      throw new Error('Denied');
    },
    removeItem: () => {
      throw new Error('Denied');
    },
  } as unknown as Storage;
  expect(readIntroProgress(denied)).toBeNull();
  expect(() => saveIntroProgress('real', 'intro', denied)).not.toThrow();
  expect(() => clearIntroProgress(denied)).not.toThrow();
});
