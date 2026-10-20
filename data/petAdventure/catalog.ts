import catalogJson from './items.catalog.json';
import { PET_ITEM_COPY } from './itemCopy';
import type { PetVenueId } from './game';

export type PetItemKind = 'collectible' | 'consumable';
export type PetItemRarity = 'common' | 'uncommon' | 'rare' | 'precious' | 'epic' | 'legendary';

export type PetItemDefinition = {
  id: string;
  nameZh: string;
  nameEn: string;
  kind: PetItemKind;
  category: string;
  rarity: PetItemRarity;
  repeatable: boolean;
  sourceRule: string;
  useEffect?: { energy?: number; mood?: number } | null;
  priceCoins?: number;
  maxUsesPerTrip?: number;
  carryStoryline?: 'music' | 'food' | 'exploration' | 'research' | null;
  fictionalAchievement?: boolean;
  nextActivityBonus?: {
    stat: 'knowledge' | 'creativity';
    bonus: number;
    requires: string;
    expires: string;
  } | null;
};

type RawItem = Omit<PetItemDefinition, 'nameEn'> & { nameEn?: string };

const englishOverrides: Record<string, string> = {
  'wdk-ramen-sticker': 'Midnight Ramen Sticker',
  'wdk-takeaway-coffee': 'Takeaway Coffee',
  'wdk-glow-bracelet': 'Neon Glow Bracelet',
  'wdk-arcade-ticket': 'Arcade Ticket',
  'wdk-botanical-bookmark': 'Botanical Bookmark',
  'wdk-idea-napkin': 'Idea Napkin',
  'wdk-stamped-entry-ticket': 'Stamped Entry Ticket',
  'wdk-square-stamp-card': 'Square Stamp Card',
  'wdk-rice-ball': 'Rice Ball',
  'wdk-hot-coffee': 'Hot Coffee',
  'wdk-small-cake': 'Small Cake',
  'wdk-hot-soup': 'Hot Soup',
  'wdk-research-workbook': 'Research Workbook',
  'wdk-creative-practice-card': 'Creative Practice Card',
  'wdk-cross-campus-note': 'Cross-campus Note',
  'wdk-exchanged-campus-sticker': 'Campus Exchange Sticker',
};

function titleFromId(id: string) {
  return id
    .replace(/^wdk-/, '')
    .split('-')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

// Frozen pre-recovery rules: running packed trips must never inherit new home effects.
const legacyPackedDefinitions: Array<
  Pick<PetItemDefinition, 'id' | 'kind' | 'useEffect' | 'nextActivityBonus' | 'maxUsesPerTrip'>
> = [
  { id: 'wdk-rice-ball', kind: 'consumable', useEffect: { energy: 20 }, maxUsesPerTrip: 2 },
  { id: 'wdk-hot-coffee', kind: 'consumable', useEffect: { energy: 10 }, maxUsesPerTrip: 2 },
  { id: 'wdk-small-cake', kind: 'consumable', useEffect: { mood: 15 }, maxUsesPerTrip: 2 },
  { id: 'wdk-hot-soup', kind: 'consumable', useEffect: { energy: 10, mood: 5 }, maxUsesPerTrip: 2 },
  {
    id: 'wdk-research-workbook',
    kind: 'consumable',
    useEffect: {},
    maxUsesPerTrip: 1,
    nextActivityBonus: {
      stat: 'knowledge',
      bonus: 1,
      requires: 'next_valid_research_or_learning_activity',
      expires: 'trip_end',
    },
  },
  {
    id: 'wdk-creative-practice-card',
    kind: 'consumable',
    useEffect: {},
    maxUsesPerTrip: 1,
    nextActivityBonus: {
      stat: 'creativity',
      bonus: 1,
      requires: 'next_valid_creative_activity',
      expires: 'trip_end',
    },
  },
];
export const LEGACY_PACKED_SUPPLIES = new Map(
  legacyPackedDefinitions.map((item) => [item.id, item]),
);
const homeRecovery: Record<string, { energy?: number; mood?: number }> = {
  'wdk-research-workbook': { energy: 20, mood: 10 },
  'wdk-creative-practice-card': { mood: 30 },
};
export const PET_ITEMS = (catalogJson.items as RawItem[]).map<PetItemDefinition>((item) => ({
  ...item,
  ...(homeRecovery[item.id] ? { useEffect: homeRecovery[item.id], nextActivityBonus: null } : {}),
  nameEn:
    PET_ITEM_COPY[item.id]?.nameEn ??
    item.nameEn ??
    englishOverrides[item.id] ??
    titleFromId(item.id),
}));

export const PET_ITEM_BY_ID = new Map(PET_ITEMS.map((item) => [item.id, item]));
export const PET_SUPPLIES = PET_ITEMS.filter((item) => item.kind === 'consumable');
export const PET_COLLECTIBLES = PET_ITEMS.filter((item) => item.kind === 'collectible');
export const PET_SPECIAL_ITEM_IDS = new Set(
  PET_COLLECTIBLES.filter((item) => !item.repeatable).map((item) => item.id),
);

export const GATED_PET_ITEM_IDS = new Set([
  'wdk-cross-campus-note',
  'wdk-exchanged-campus-sticker',
]);

export const DISCOVERABLE_PET_COLLECTIBLES = PET_COLLECTIBLES.filter(
  (item) => !GATED_PET_ITEM_IDS.has(item.id),
);

export const PET_EXCHANGE_VALUES: Readonly<Record<string, number>> = {
  'wdk-arcade-ticket': 2,
  'wdk-stamped-entry-ticket': 2,
  'wdk-square-stamp-card': 3,
};

export function venueForItem(item: Pick<PetItemDefinition, 'id' | 'category'>): PetVenueId {
  if (item.category === 'food') return 'night_market';
  if (item.category === 'cafe') return 'cafe';
  if (item.category === 'music') return 'music_stage';
  if (item.category === 'games') return 'arcade';
  if (item.category === 'books') return 'bookshop';
  if (item.category === 'origin') return 'ai_community';
  const explicit: Record<string, PetVenueId> = {
    'wdk-metro-ticket-sticker': 'night_market',
    'wdk-square-stamp-card': 'night_market',
    'wdk-night-run-bib': 'night_market',
    'wdk-team-photo': 'arcade',
    'wdk-friendship-bracelet': 'cafe',
    'wdk-shared-doodle': 'cafe',
    'wdk-volunteer-sticker': 'music_stage',
    'wdk-paper-airplane': 'bookshop',
  };
  if (explicit[item.id]) return explicit[item.id];
  if (item.category === 'explore') return 'bookshop';
  throw new Error(`No authored display venue for ${item.id}`);
}

export const PET_ITEM_EVENT_BINDINGS = new Map(
  DISCOVERABLE_PET_COLLECTIBLES.map((item) => [item.id, venueForItem(item)]),
);

export function petItemAssetPath(itemId: string, size: 64 | 128 = 128) {
  return `/ai-town/assets/pet-adventure/items/${size}/${itemId}.png`;
}

export function petPortraitPath(species: string) {
  return `/ai-town/assets/pet-adventure/pets/${species}/portrait-256.png`;
}

export function petHeroPath(species: string) {
  return `/ai-town/assets/pet-adventure/pets/${species}/hero-512.png`;
}

export function petIconPath(species: string) {
  return `/ai-town/assets/pet-adventure/pets/${species}/icon-64.png`;
}
