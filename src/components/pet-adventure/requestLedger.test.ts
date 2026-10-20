import { completePetRequest, pendingPetRequest } from './requestLedger';
test('uncertain mutations retain IDs across callers; only confirmed results clear them', () => {
  const data = new Map<string, string>();
  const store = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
    removeItem: (key: string) => {
      data.delete(key);
    },
  };
  expect(pendingPetRequest('test-owner-a', 'buy-rice', () => 'a', store)).toBe('a');
  expect(pendingPetRequest('test-owner-a', 'buy-rice', () => 'b', store)).toBe('a');
  expect(pendingPetRequest('test-owner-b', 'buy-rice', () => 'b', store)).toBe('b');
  completePetRequest('test-owner-a', 'buy-rice', store);
  expect(pendingPetRequest('test-owner-a', 'buy-rice', () => 'c', store)).toBe('c');
});
