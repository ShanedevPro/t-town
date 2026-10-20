import {
  deterministicIndex,
  isNearMetro,
  isPetAdventureClientEnabled,
  isPetAdventureEnabled,
  normalizePetText,
  recoverPetAtHome,
  rollLootCount,
  utc8DayKey,
} from './game';
import {
  DISCOVERABLE_PET_COLLECTIBLES,
  GATED_PET_ITEM_IDS,
  PET_COLLECTIBLES,
  PET_ITEM_EVENT_BINDINGS,
  PET_ITEMS,
  PET_SUPPLIES,
} from './catalog';
import { PET_COIN_EVENT_ACTIONS, PET_EVENT_TEMPLATES } from './events';
import { applyPetAction, selectPetEvent, selectTripLoot } from './simulation';
import { missingPetActionCopyIds } from './copy';

describe('pet adventure contract', () => {
  test('feature flags are exact-string and default off', () => {
    expect(isPetAdventureEnabled({})).toBe(false);
    expect(isPetAdventureEnabled({ TTOWN_PET_ADVENTURE_ENABLED: 'TRUE' })).toBe(false);
    expect(isPetAdventureEnabled({ TTOWN_PET_ADVENTURE_ENABLED: 'true' })).toBe(true);
    expect(isPetAdventureClientEnabled(true)).toBe(false);
    expect(isPetAdventureClientEnabled('true')).toBe(true);
  });

  test('catalog contains 76 collectibles, 6 supplies, and only two gated items', () => {
    expect(PET_ITEMS).toHaveLength(82);
    expect(PET_COLLECTIBLES).toHaveLength(76);
    expect(PET_SUPPLIES).toHaveLength(6);
    expect(GATED_PET_ITEM_IDS.size).toBe(2);
    expect(DISCOVERABLE_PET_COLLECTIBLES).toHaveLength(74);
    expect(PET_ITEM_EVENT_BINDINGS.size).toBe(74);
  });

  test('ships three authored templates per venue and only explicit coin actions', () => {
    expect(PET_EVENT_TEMPLATES).toHaveLength(18);
    for (const venue of new Set(PET_EVENT_TEMPLATES.map((event) => event.venue))) {
      expect(PET_EVENT_TEMPLATES.filter((event) => event.venue === venue)).toHaveLength(3);
    }
    expect([...PET_COIN_EVENT_ACTIONS.values()].sort((a, b) => a - b)).toEqual([
      5, 5, 5, 5, 5, 10,
    ]);
    expect(PET_EVENT_TEMPLATES.flatMap((event) => event.actions)).not.toContainEqual(
      expect.objectContaining({ id: 'random_trip_coin' }),
    );
    expect(missingPetActionCopyIds()).toEqual([]);
  });

  test('event selection is deterministic and never pays two coin actions', () => {
    const first = selectPetEvent({
      seed: 'stable-seed',
      step: 3,
      instruction: '',
      coinEventAlreadyPaid: false,
    });
    expect(
      selectPetEvent({
        seed: 'stable-seed',
        step: 3,
        instruction: '',
        coinEventAlreadyPaid: false,
      }),
    ).toEqual(first);
    const afterReward = selectPetEvent({
      seed: 'stable-seed',
      step: 3,
      instruction: '',
      coinEventAlreadyPaid: true,
    });
    expect(afterReward.action.coinReward ?? 0).toBe(0);
  });

  test('paid activities never exceed the launch spend cap and every event has a free choice', () => {
    for (const event of PET_EVENT_TEMPLATES) {
      expect(event.actions.some((action) => (action.coinCost ?? 0) === 0)).toBe(true);
    }
    for (let seed = 0; seed < 100; seed += 1) {
      for (let step = 0; step < 6; step += 1) {
        const noBudget = selectPetEvent({
          seed: `budget-${seed}`,
          step,
          instruction: '',
          coinEventAlreadyPaid: false,
          remainingSpendCoins: 0,
        });
        expect(noBudget.action.coinCost ?? 0).toBe(0);
        const smallBudget = selectPetEvent({
          seed: `budget-${seed}`,
          step,
          instruction: '',
          coinEventAlreadyPaid: false,
          remainingSpendCoins: 2,
        });
        expect(smallBudget.action.coinCost ?? 0).toBeLessThanOrEqual(2);
      }
    }
  });

  test('loot caps special items and does not use gated catalog entries', () => {
    const loot = selectTripLoot({
      seed: 'loot-seed',
      count: 3,
      eventCandidateIds: DISCOVERABLE_PET_COLLECTIBLES.map((item) => item.id),
    });
    expect(loot).toHaveLength(3);
    expect(new Set(loot).size).toBe(3);
    expect(loot.some((id) => GATED_PET_ITEM_IDS.has(id))).toBe(false);
    const selected = loot.map((id) => PET_ITEMS.find((item) => item.id === id)!);
    expect(selected.filter((item) => !['common', 'uncommon'].includes(item.rarity)).length).toBeLessThanOrEqual(1);
  });

  test('state recovery and action deltas are bounded', () => {
    expect(recoverPetAtHome(10, 10, 0, 10 * 60 * 60 * 1000)).toEqual({
      energy: 100,
      mood: 40,
      recoveredAt: 10 * 60 * 60 * 1000,
    });
    expect(applyPetAction({ energy: 2, mood: 99 }, { energyDelta: -10, moodDelta: 5 })).toEqual({
      energy: 0,
      mood: 100,
    });
  });

  test('input helpers enforce code-point limits and UTC+8 days', () => {
    expect(normalizePetText('  🐾abc  ', 3)).toBe('🐾ab');
    expect(utc8DayKey(Date.UTC(2026, 0, 1, 17))).toBe('2026-01-02');
    expect(isNearMetro({ x: 38, y: 6 })).toBe(true);
    expect(isNearMetro({ x: 0, y: 0 })).toBe(false);
  });

  test('deterministic indexes and pity loot stay inside rules', () => {
    expect(deterministicIndex('seed', 'salt', 4)).toBeGreaterThanOrEqual(0);
    expect(deterministicIndex('seed', 'salt', 4)).toBeLessThan(4);
    expect(rollLootCount('anything', 1)).toBe(1);
  });
});
