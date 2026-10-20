import type { PetItemDefinition, PetItemRarity } from './catalog';

export type PetLanguage = 'en' | 'zh';
export type PetDiscoveryFilter = 'all' | 'owned' | 'missing';

export const PET_CATEGORY_ORDER = [
  'food',
  'cafe',
  'music',
  'games',
  'books',
  'explore',
  'origin',
  'social',
] as const;

const categoryLabels: Record<string, { en: string; zh: string }> = {
  food: { en: 'Food', zh: '美食' },
  cafe: { en: 'Cafe', zh: '咖啡馆' },
  music: { en: 'Music', zh: '音乐' },
  games: { en: 'Games', zh: '游戏' },
  books: { en: 'Books', zh: '书店' },
  explore: { en: 'Explore', zh: '探索' },
  origin: { en: 'Origin', zh: '原点' },
  social: { en: 'Social', zh: '社交' },
};

const rarityLabels: Record<PetItemRarity, { en: string; zh: string }> = {
  common: { en: 'Common', zh: '普通' },
  uncommon: { en: 'Uncommon', zh: '少见' },
  rare: { en: 'Rare', zh: '稀有' },
  precious: { en: 'Precious', zh: '珍贵' },
  epic: { en: 'Epic', zh: '史诗' },
  legendary: { en: 'Legendary', zh: '传说' },
};

const raritySymbols: Record<PetItemRarity, string> = {
  common: '○',
  uncommon: '●',
  rare: '◆',
  precious: '▲',
  epic: '■',
  legendary: '★',
};

export function petCategoryLabel(category: string, language: PetLanguage) {
  return categoryLabels[category]?.[language] ?? category;
}

export function petRarityLabel(rarity: PetItemRarity, language: PetLanguage) {
  return rarityLabels[rarity][language];
}

export function petRaritySymbol(rarity: PetItemRarity) {
  return raritySymbols[rarity];
}

export type PetCollectibleFilterOptions = {
  language: PetLanguage;
  query?: string;
  category?: string;
  discovery?: PetDiscoveryFilter;
  discoveredIds?: ReadonlySet<string>;
};

export function filterPetCollectibles(
  items: readonly PetItemDefinition[],
  options: PetCollectibleFilterOptions,
): PetItemDefinition[] {
  const query = (options.query ?? '').trim().toLowerCase();
  const category = options.category ?? 'all';
  const discovery = options.discovery ?? 'all';
  const discoveredIds = options.discoveredIds ?? new Set<string>();
  return items.filter((item) => {
    if (item.kind !== 'collectible') return false;
    if (category !== 'all' && item.category !== category) return false;
    if (discovery === 'owned' && !discoveredIds.has(item.id)) return false;
    if (discovery === 'missing' && discoveredIds.has(item.id)) return false;
    if (
      query &&
      !item.nameEn.toLowerCase().includes(query) &&
      !item.nameZh.toLowerCase().includes(query)
    ) {
      return false;
    }
    return true;
  });
}
