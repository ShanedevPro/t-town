import {
  PET_ITEM_BY_ID,
  PET_SPECIAL_ITEM_IDS,
  GATED_PET_ITEM_IDS,
  type PetItemDefinition,
} from './catalog';
import { PET_EVENTS_BY_VENUE, type PetEventAction, type PetEventTemplate } from './events';
import { deterministicIndex, deterministicUnit, petVenues, type PetVenueId } from './game';
import { isHomecomingContent } from './homecoming';

export type SelectedPetEvent = {
  template: PetEventTemplate;
  action: PetEventAction;
};

export function clampPetState(value: number) {
  return Math.max(0, Math.min(100, value));
}

export function selectPetEvent({
  seed,
  step,
  instruction,
  coinEventAlreadyPaid,
  remainingSpendCoins = 0,
}: {
  seed: string;
  step: number;
  instruction: string;
  coinEventAlreadyPaid: boolean;
  remainingSpendCoins?: number;
}): SelectedPetEvent {
  const venue = petVenues[Math.max(0, step) % petVenues.length];
  const templates = PET_EVENTS_BY_VENUE.get(venue) ?? [];
  const template = templates[deterministicIndex(seed, `template:${step}`, templates.length)];
  if (!template) throw new Error(`No pet event template for ${venue}`);

  const instructionWords = instruction.toLowerCase().split(/\s+/u).filter(Boolean);
  const budgetLegalActions = template.actions.filter(
    (action) => (action.coinCost ?? 0) <= remainingSpendCoins,
  );
  const instructionChoice = budgetLegalActions.find((action) =>
    instructionWords.some((word) => action.id.includes(word)),
  );
  if (instructionChoice && (!instructionChoice.coinReward || !coinEventAlreadyPaid)) {
    return { template, action: instructionChoice };
  }

  const coinAction = budgetLegalActions.find((action) => (action.coinReward ?? 0) > 0);
  if (coinAction && !coinEventAlreadyPaid && deterministicUnit(seed, `coin-help:${step}`) < 0.35) {
    return { template, action: coinAction };
  }

  const legalActions = budgetLegalActions.filter(
    (action) => !action.coinReward || !coinEventAlreadyPaid,
  );
  const nonCoinActions = legalActions.filter((action) => !action.coinReward);
  const pool = nonCoinActions.length > 0 ? nonCoinActions : legalActions;
  return {
    template,
    action: pool[deterministicIndex(seed, `action:${step}`, pool.length)] ?? template.actions[0],
  };
}

export function applyPetAction(
  state: { energy: number; mood: number },
  action: Pick<PetEventAction, 'energyDelta' | 'moodDelta'>,
  supplyEffect?: { energy?: number; mood?: number },
) {
  return {
    energy: clampPetState(state.energy + action.energyDelta + (supplyEffect?.energy ?? 0)),
    mood: clampPetState(state.mood + action.moodDelta + (supplyEffect?.mood ?? 0)),
  };
}

export function selectTripLoot({
  seed,
  count,
  eventCandidateIds,
  ownedItemIds = [],
  guaranteedItemIds = [],
}: {
  seed: string;
  count: number;
  eventCandidateIds: readonly string[];
  ownedItemIds?: readonly string[];
  guaranteedItemIds?: readonly string[];
}) {
  const owned = new Set(ownedItemIds);
  const candidates = [...new Set(eventCandidateIds)]
    .map((id) => PET_ITEM_BY_ID.get(id))
    .filter((item): item is PetItemDefinition =>
      Boolean(
        item &&
          item.kind === 'collectible' &&
          !GATED_PET_ITEM_IDS.has(item.id) &&
          (item.repeatable || !owned.has(item.id)),
      ),
    );
  const pool = candidates;
  const selected: PetItemDefinition[] = [];
  let specialCount = 0;

  const guaranteed = pool.find((item) => guaranteedItemIds.includes(item.id));
  if (guaranteed) {
    selected.push(guaranteed);
    specialCount = PET_SPECIAL_ITEM_IDS.has(guaranteed.id) ? 1 : 0;
  }
  for (let slot = selected.length; slot < Math.max(guaranteed ? 1 : 0, count); slot += 1) {
    const rotated = [...pool].sort((left, right) => {
      const leftScore = deterministicUnit(seed, `loot:${slot}:${left.id}`);
      const rightScore = deterministicUnit(seed, `loot:${slot}:${right.id}`);
      return leftScore - rightScore;
    });
    const preferred = rotated.find((item) => {
      const special = PET_SPECIAL_ITEM_IDS.has(item.id);
      return !selected.some((choice) => choice.id === item.id) && (!special || specialCount < 1);
    });
    const choice = preferred;
    if (!choice) break;
    selected.push(choice);
    if (PET_SPECIAL_ITEM_IDS.has(choice.id)) specialCount += 1;
    owned.add(choice.id);
  }

  return selected.map((item) => item.id);
}

export function petVenueLabel(
  venue: PetVenueId,
  language: 'en' | 'zh' = 'en',
  contentVersion = 'pet-adventure-v3-homecoming',
) {
  const labels: Record<PetVenueId, { en: string; zh: string }> = {
    night_market: { en: 'Night Market', zh: '夜市' },
    cafe: { en: 'Cafe', zh: '咖啡馆' },
    music_stage:
      isHomecomingContent(contentVersion)
        ? { en: 'Nightclub', zh: '夜店' }
        : { en: 'Music Stage', zh: '音乐舞台' },
    arcade:
      isHomecomingContent(contentVersion)
        ? { en: 'Internet Cafe', zh: '网吧' }
        : { en: 'Arcade', zh: '街机厅' },
    bookshop: { en: 'Bookshop', zh: '书店' },
    ai_community: { en: 'AI Community', zh: 'AI 社区' },
  };
  return labels[venue][language];
}
