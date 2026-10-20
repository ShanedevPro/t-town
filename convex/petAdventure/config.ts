import { ConvexError } from 'convex/values';
import { isPetAdventureEnabled } from '../../data/petAdventure/game';

export function requirePetAdventureEnabled() {
  if (!isPetAdventureEnabled()) {
    throw new ConvexError('Pet Adventure is not enabled.');
  }
}
