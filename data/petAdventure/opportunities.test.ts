import {
  legalPetOpportunities,
  PET_BOUND_ITEM_IDS,
  PET_STORIES,
  choosePetFallback,
} from './opportunities';
import {
  PET_ITEMS,
  DISCOVERABLE_PET_COLLECTIBLES,
  GATED_PET_ITEM_IDS,
  PET_SPECIAL_ITEM_IDS,
} from './catalog';
import { PET_ITEM_COPY } from './itemCopy';
import { PET_ACTIVITY_FACTS } from './activities';
import { selectTripLoot } from './simulation';

const base = {
  now: Date.UTC(2026, 8, 23, 0),
  seed: 'coverage',
  step: 0,
  energy: 100,
  budget: 20,
  coinPaid: false,
  chapters: {},
  previousActions: [],
  owned: [],
};
test('all 82 items have bilingual copy and every available collectible has an explicit source', () => {
  expect(Object.keys(PET_ITEM_COPY).sort()).toEqual(PET_ITEMS.map((item) => item.id).sort());
  expect([...PET_BOUND_ITEM_IDS].sort()).toEqual(
    DISCOVERABLE_PET_COLLECTIBLES.map((item) => item.id).sort(),
  );
  expect(PET_SPECIAL_ITEM_IDS.size).toBe(12);
  for (const item of PET_ITEMS)
    for (const text of Object.values(PET_ITEM_COPY[item.id]))
      expect(text.trim().length).toBeGreaterThan(5);
  for (const [, [en, zh]] of Object.entries(PET_ACTIVITY_FACTS)) {
    expect(en).not.toMatch(/[\u3400-\u9fff]/u);
    expect(zh).toMatch(/[\u3400-\u9fff]/u);
  }
});

const reachable = new Set<string>();
for (let day = 0; day < 14; day++)
  for (let hour = 0; hour < 24; hour++)
    for (let chapter = 0; chapter < 5; chapter++) {
      for (const choice of legalPetOpportunities({
        ...base,
        now: base.now + (day * 24 + hour) * 3600_000,
        seed: `reach:${day}`,
        chapters: { music: chapter, food: chapter, night: chapter, research: chapter },
      })) {
        choice.items.forEach((id) => reachable.add(id));
      }
    }
test.each(DISCOVERABLE_PET_COLLECTIBLES.map((item) => [item.id]))(
  '%s has a reachable qualifying action',
  (itemId) => {
    expect(reachable.has(itemId)).toBe(true);
  },
);
test('closed campus items never enter a reward pool', () => {
  for (const id of GATED_PET_ITEM_IDS) expect(reachable.has(id)).toBe(false);
});
test('time gates use UTC+8 boundaries, not browser lighting', () => {
  const at = (hour: number) =>
    legalPetOpportunities({ ...base, now: Date.UTC(2026, 8, 22, 16) + hour * 3600_000 });
  const contains = (hour: number, suffix: string) =>
    at(hour).some((choice) => choice.id === `activity:wdk-${suffix}`);
  expect(contains(3, 'before-dawn-photo')).toBe(false);
  expect(contains(4, 'before-dawn-photo')).toBe(true);
  expect(contains(5, 'before-dawn-photo')).toBe(true);
  expect(contains(6, 'before-dawn-photo')).toBe(false);
  expect(contains(6, 'breakfast-sleeve')).toBe(true);
  expect(contains(10, 'breakfast-sleeve')).toBe(false);
  expect(contains(18, 'late-night-receipt')).toBe(false);
  expect(contains(19, 'late-night-receipt')).toBe(true);
});
test('chapters progress only to the next chapter and once per trip', () => {
  expect(Object.values(PET_STORIES).map((chapters) => chapters.length)).toEqual([3, 3, 3, 5]);
  const first = legalPetOpportunities(base).filter((choice) => choice.storyId);
  expect(first.every((choice) => choice.chapter === 1)).toBe(true);
  expect(first.find((choice) => choice.guaranteedItem === 'wdk-mysterious-note')?.storyId).toBe(
    'night',
  );
  expect(
    legalPetOpportunities({ ...base, storyAdvanced: 'night' }).some((choice) => choice.storyId),
  ).toBe(false);
});
test('zero budget is useful, exhausted energy has a quiet fallback, and coins never repeat', () => {
  const free = legalPetOpportunities({ ...base, budget: 0 });
  expect(free.every((choice) => !choice.coinCost)).toBe(true);
  expect(free.some((choice) => choice.items.includes('wdk-square-stamp-card'))).toBe(true);
  const exhausted = legalPetOpportunities({ ...base, energy: 0, budget: 0, coinPaid: true });
  expect(exhausted.every((choice) => !choice.coinReward && choice.energyDelta >= 0)).toBe(true);
  expect(choosePetFallback(exhausted, 0).items).toEqual([]);
});
test('loot never invents a source and reserves the special slot for a promised chapter prize', () => {
  expect(
    selectTripLoot({ seed: 'empty', count: 3, eventCandidateIds: [], ownedItemIds: [] }),
  ).toEqual([]);
  const result = selectTripLoot({
    seed: 'guarantee',
    count: 3,
    eventCandidateIds: ['wdk-offkey-receipt', 'wdk-mysterious-note', 'wdk-arcade-ticket'],
    guaranteedItemIds: ['wdk-mysterious-note'],
    ownedItemIds: [],
  });
  expect(result).toContain('wdk-mysterious-note');
  expect(result).not.toContain('wdk-offkey-receipt');
  expect(result.filter((id) => PET_SPECIAL_ITEM_IDS.has(id))).toHaveLength(1);
});
