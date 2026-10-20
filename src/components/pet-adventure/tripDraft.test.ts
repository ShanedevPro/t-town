import { emptyTripDraft, readTripDraft, saveTripDraft, tripDepartureFields } from './tripDraft';
const rows = new Map<string, string>();
beforeEach(() => {
  rows.clear();
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => rows.get(key) ?? null,
      setItem: (key: string, value: string) => rows.set(key, value),
    },
  });
});
afterAll(() => {
  Reflect.deleteProperty(globalThis, 'sessionStorage');
});
test('draft preserves mission and consent but removes obsolete supplies', () => {
  const draft = {
    ...emptyTripDraft(),
    instruction: 'bookshop',
    packedSupplyItemIds: ['rice', 'rice'],
    publicEncounters: true,
  };
  saveTripDraft('pet-a', draft);
  expect(readTripDraft('pet-a')).toEqual({ ...draft, packedSupplyItemIds: [] });
  expect(readTripDraft('pet-b')).toEqual(emptyTripDraft());
});
test('drafts do not expire; malformed records reset without guessing consent or spending', () => {
  rows.set(
    'old',
    JSON.stringify({
      version: 1,
      savedAt: Date.now() - 13 * 3600_000,
      publicEncounters: true,
      spendCap: 20,
    }),
  );
  rows.set('bad', '{"version":1}');
  rows.set('array', '[]');
  for (const key of ['bad', 'array']) expect(readTripDraft(key)).toEqual(emptyTripDraft());
  expect(readTripDraft('old')).toMatchObject({ publicEncounters: true, spendCap: 20 });
});

test('old persisted packing is discarded without losing mission, budget, or keepsake', () => {
  rows.set(
    'legacy',
    JSON.stringify({
      version: 1,
      savedAt: Date.now(),
      instruction: '🐾'.repeat(301),
      spendCap: 10,
      keepsakeAcquisitionId: 'keepsake-1',
      packedSupplyItemIds: ['rice'],
      publicEncounters: true,
    }),
  );
  expect(readTripDraft('legacy')).toEqual({
    instruction: '🐾'.repeat(300),
    spendCap: 10,
    keepsakeAcquisitionId: 'keepsake-1',
    packedSupplyItemIds: [],
    publicEncounters: true,
  });
});

test('a private draft keeps the revision it was edited against across refresh', () => {
  saveTripDraft('pet-a', {
    ...emptyTripDraft(),
    instruction: 'My unsaved change',
    planRevision: 2,
  });
  expect(readTripDraft('pet-a')).toMatchObject({
    instruction: 'My unsaved change',
    planRevision: 2,
  });
});

test.each([0, 2, undefined])(
  'departure omits persisted plan revision %s without losing trip choices',
  (planRevision) => {
    const draft = {
      ...emptyTripDraft(),
      instruction: '去书店看看 🐾',
      spendCap: 10,
      keepsakeAcquisitionId: 'keepsake-1',
      publicEncounters: true,
      planRevision,
    };
    saveTripDraft('pet-a', draft);
    const restored = readTripDraft('pet-a');
    expect(restored.planRevision).toBe(planRevision);
    expect(tripDepartureFields(restored)).toEqual({
      instruction: draft.instruction,
      spendCap: 10,
      keepsakeAcquisitionId: 'keepsake-1',
      publicEncounters: true,
      packedSupplyItemIds: [],
    });
    expect(readTripDraft('pet-a').planRevision).toBe(planRevision);
  },
);
