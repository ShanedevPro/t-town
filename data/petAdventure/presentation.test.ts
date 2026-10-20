import {
  PET_CATEGORY_ORDER,
  filterPetCollectibles,
  petCategoryLabel,
  petRarityLabel,
  petRaritySymbol,
} from './presentation';
import { PET_COLLECTIBLES, PET_ITEMS, type PetItemRarity } from './catalog';

const RARITIES: PetItemRarity[] = ['common', 'uncommon', 'rare', 'precious', 'epic', 'legendary'];

describe('pet collectible presentation helpers', () => {
  test('PET_CATEGORY_ORDER lists every collectible category exactly once', () => {
    const actual = new Set(PET_COLLECTIBLES.map((item) => item.category));
    expect(new Set(PET_CATEGORY_ORDER)).toEqual(actual);
    expect(new Set(PET_CATEGORY_ORDER).size).toBe(PET_CATEGORY_ORDER.length);
    expect(PET_CATEGORY_ORDER).not.toContain('supplies');
  });

  test('category labels are bilingual and unknown categories fall back to the raw key', () => {
    for (const category of PET_CATEGORY_ORDER) {
      expect(petCategoryLabel(category, 'en')).not.toBe(category);
      expect(petCategoryLabel(category, 'zh')).not.toBe(category);
      expect(petCategoryLabel(category, 'en')).not.toEqual(petCategoryLabel(category, 'zh'));
    }
    expect(petCategoryLabel('mystery-category', 'en')).toBe('mystery-category');
    expect(petCategoryLabel('mystery-category', 'zh')).toBe('mystery-category');
  });

  test('rarity labels cover all six rarities in both languages', () => {
    for (const rarity of RARITIES) {
      expect(petRarityLabel(rarity, 'en').length).toBeGreaterThan(0);
      expect(petRarityLabel(rarity, 'zh').length).toBeGreaterThan(0);
      expect(petRarityLabel(rarity, 'en')).not.toEqual(petRarityLabel(rarity, 'zh'));
    }
    expect(RARITIES.map((rarity) => petRarityLabel(rarity, 'en'))).toEqual([
      'Common', 'Uncommon', 'Rare', 'Precious', 'Epic', 'Legendary',
    ]);
  });

  test('rarity symbols are distinct single non-emoji characters', () => {
    const symbols = RARITIES.map((rarity) => petRaritySymbol(rarity));
    expect(new Set(symbols).size).toBe(RARITIES.length);
    for (const symbol of symbols) {
      expect([...symbol]).toHaveLength(1);
      const codePoint = symbol.codePointAt(0) ?? 0;
      expect(codePoint).toBeGreaterThanOrEqual(0x2500);
      expect(codePoint).toBeLessThan(0x2700);
    }
  });

  test('empty query preserves authored order and keeps all 76 collectibles regardless of locking', () => {
    const filtered = filterPetCollectibles(PET_ITEMS, {
      language: 'en',
      query: '',
      category: 'all',
      discovery: 'all',
      discoveredIds: new Set(),
    });
    expect(filtered).toHaveLength(76);
    expect(filtered.map((item) => item.id)).toEqual(PET_COLLECTIBLES.map((item) => item.id));
    expect(filtered.every((item) => item.kind === 'collectible')).toBe(true);
  });

  test('search matches English and Chinese names case-insensitively with trimmed query', () => {
    const enHits = filterPetCollectibles(PET_ITEMS, { language: 'en', query: '  RAMEN  ' });
    expect(enHits.map((item) => item.id)).toContain('wdk-ramen-sticker');
    const zhHits = filterPetCollectibles(PET_ITEMS, { language: 'zh', query: '拉面' });
    expect(zhHits.map((item) => item.id)).toContain('wdk-ramen-sticker');
    const zhHitsInEn = filterPetCollectibles(PET_ITEMS, { language: 'en', query: '拉面' });
    expect(zhHitsInEn.map((item) => item.id)).toContain('wdk-ramen-sticker');
  });

  test('combined filters intersect query, category, and discovery', () => {
    const discovered = new Set(['wdk-ramen-sticker', 'wdk-dj-setlist']);
    const ownedFood = filterPetCollectibles(PET_ITEMS, {
      language: 'zh',
      query: 'sticker',
      category: 'food',
      discovery: 'owned',
      discoveredIds: discovered,
    });
    expect(ownedFood.map((item) => item.id)).toEqual(['wdk-ramen-sticker']);
    const missingMusic = filterPetCollectibles(PET_ITEMS, {
      language: 'en',
      category: 'music',
      discovery: 'missing',
      discoveredIds: discovered,
    });
    expect(missingMusic.map((item) => item.id)).not.toContain('wdk-dj-setlist');
    expect(missingMusic.every((item) => item.category === 'music')).toBe(true);
    expect(missingMusic).toHaveLength(
      PET_COLLECTIBLES.filter((item) => item.category === 'music').length - 1,
    );
  });

  test('category filter narrows results and unknown category matches nothing', () => {
    for (const category of PET_CATEGORY_ORDER) {
      const filtered = filterPetCollectibles(PET_ITEMS, { language: 'en', category });
      expect(filtered.length).toBeGreaterThan(0);
      expect(filtered.every((item) => item.category === category)).toBe(true);
    }
    expect(filterPetCollectibles(PET_ITEMS, { language: 'en', category: 'nope' })).toEqual([]);
  });

  test('filtering never mutates its arguments', () => {
    const items = [...PET_ITEMS];
    const itemsSnapshot = JSON.stringify(items);
    const discoveredIds = new Set(['wdk-ramen-sticker']);
    const options = {
      language: 'en' as const,
      query: '  sticker  ',
      category: 'all',
      discovery: 'owned' as const,
      discoveredIds,
    };
    const optionsSnapshot = { ...options, discoveredIds: new Set(discoveredIds) };
    filterPetCollectibles(items, options);
    expect(JSON.stringify(items)).toBe(itemsSnapshot);
    expect(items).toHaveLength(PET_ITEMS.length);
    expect([...discoveredIds]).toEqual([...optionsSnapshot.discoveredIds]);
    expect(options.query).toBe(optionsSnapshot.query);
    expect(options.category).toBe(optionsSnapshot.category);
    expect(options.discovery).toBe(optionsSnapshot.discovery);
  });
});
