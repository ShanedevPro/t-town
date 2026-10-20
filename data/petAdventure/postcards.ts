import assets from './postcard-assets.json';
import { deterministicUnit, type PetSpecies, type PetVenueId } from './game';
import { POSTCARD_RACCOON, sceneDefinition, type PostcardSceneKey } from './postcardScenes';

export type PostcardAsset = {
  id: string;
  version: string;
  species: PetSpecies;
  sceneKey: PostcardSceneKey;
  base: string;
  active: boolean;
};
export const POSTCARD_ASSETS = assets as PostcardAsset[];
export type SavedPostcard<T extends string = string> = {
  selectionVersion: string;
  mode: 'illustration' | 'map' | 'none';
  species: PetSpecies;
  eventId?: T;
  sceneKey?: string;
  assetId?: string;
  assetVersion?: string;
};
export function postcardAsset(postcard?: SavedPostcard) {
  if (postcard?.mode !== 'illustration') return undefined;
  return POSTCARD_ASSETS.find(
    (asset) =>
      asset.id === postcard.assetId &&
      asset.version === postcard.assetVersion &&
      asset.species === postcard.species &&
      asset.sceneKey === postcard.sceneKey,
  );
}
export function postcardAlt(postcard: SavedPostcard, language: 'en' | 'zh') {
  const scene = sceneDefinition(postcard.sceneKey);
  return (
    (language === 'zh' ? scene?.zh : scene?.en) ??
    (language === 'zh' ? '保存的旅行回忆' : 'A saved travel memory')
  );
}
type Event<T extends string> = {
  _id: T;
  sceneKey?: string;
  actionId: string;
  venue: PetVenueId;
  outcome?: string;
  participants?: readonly string[];
  occurredAt: number;
  storyId?: string;
  grantedItemIds: readonly string[];
};
export function matchingPostcard(
  species: PetSpecies,
  event: Event<string>,
): PostcardAsset | undefined {
  const scene = sceneDefinition(event.sceneKey);
  if (
    !scene ||
    scene.venue !== event.venue ||
    !scene.actions.includes(event.actionId) ||
    event.outcome !== (scene.mishap ? 'failed' : 'success')
  )
    return undefined;
  const participants = event.participants ?? [];
  if (
    scene.npc
      ? participants.length !== 1 || participants[0] !== POSTCARD_RACCOON
      : participants.length !== 0
  )
    return undefined;
  const hour = new Date(event.occurredAt + 8 * 3600_000).getUTCHours();
  if (scene.nightOnly && hour >= 4 && hour < 20) return undefined;
  return POSTCARD_ASSETS.find(
    (asset) => asset.active && asset.species === species && asset.sceneKey === event.sceneKey,
  );
}

/** Called once at settlement; no client-side reroll or generated-text input. */
export function selectPostcard<T extends string>(input: {
  species: PetSpecies;
  seed: string;
  events: readonly Event<T>[];
  recentAssetIds: readonly string[];
}): SavedPostcard<T> {
  const base = { selectionVersion: 'storybook-selector-v1', species: input.species };
  if (!input.events.length) return { ...base, mode: 'none' };
  const choices = [...input.events]
    .sort((a, b) => a.occurredAt - b.occurredAt || a._id.localeCompare(b._id))
    .map((event) => {
      const asset = matchingPostcard(input.species, event);
      const weight =
        event.storyId || sceneDefinition(event.sceneKey)?.special
          ? 4
          : event.grantedItemIds.length
            ? 2
            : 1;
      return {
        event,
        asset,
        weight: weight * (asset && input.recentAssetIds.slice(0, 3).includes(asset.id) ? 0.25 : 1),
      };
    });
  let draw =
    deterministicUnit(input.seed, 'postcard:highlight:v1') *
    choices.reduce((sum, c) => sum + c.weight, 0);
  let chosen = choices[choices.length - 1];
  for (const candidate of choices) {
    draw -= candidate.weight;
    if (draw < 0) {
      chosen = candidate;
      break;
    }
  }
  return {
    ...base,
    eventId: chosen.event._id,
    sceneKey: chosen.event.sceneKey,
    mode: chosen.asset ? 'illustration' : 'map',
    ...(chosen.asset ? { assetId: chosen.asset.id, assetVersion: chosen.asset.version } : {}),
  };
}
