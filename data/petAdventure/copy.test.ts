import { petMomentIconId, petMomentTitle } from './copy';
import { PET_ITEM_BY_ID } from './catalog';
import type { PetVenueId } from './game';

describe('saved moment presentation', () => {
  it.each([
    ['cafe', 'wdk-hot-coffee'],
    ['night_market', 'wdk-ramen-sticker'],
    ['music_stage', 'wdk-midnight-vinyl'],
    ['arcade', 'wdk-souvenir-arcade-token'],
    ['bookshop', 'wdk-folded-mini-book'],
    ['ai_community', 'wdk-idea-napkin'],
  ] as [PetVenueId, string][])('%s uses existing semantic artwork', (venue, item) => {
    expect(petMomentIconId(venue)).toBe(item);
    expect(PET_ITEM_BY_ID.get(item)).toBeDefined();
    expect(petMomentTitle('rest', venue, 'en')).not.toBe(venue);
    expect(petMomentTitle('rest', venue, 'zh')).toBeTruthy();
  });
});
