import { BaseTexture, ISpritesheetData, Spritesheet } from 'pixi.js';
import * as PIXI from 'pixi.js';

type CharacterSpritesheetCache = Map<string, Promise<Spritesheet>>;

type CharacterSpritesheetCacheHost = typeof globalThis & {
  __TTOWN_CHARACTER_SPRITESHEETS__?: CharacterSpritesheetCache;
};

const cacheHost = globalThis as CharacterSpritesheetCacheHost;
const characterSpritesheetCache: CharacterSpritesheetCache =
  cacheHost.__TTOWN_CHARACTER_SPRITESHEETS__ ??
  (cacheHost.__TTOWN_CHARACTER_SPRITESHEETS__ = new Map<string, Promise<Spritesheet>>());

export function getCharacterSpritesheetCacheKey(characterKey: string, textureUrl: string) {
  return `${characterKey}|${textureUrl}`;
}

export function namespaceCharacterSpritesheetData(
  spritesheetData: ISpritesheetData,
  namespace: string,
): ISpritesheetData {
  const frameName = (name: string) => `${namespace}:${name}`;
  const frames = Object.fromEntries(
    Object.entries(spritesheetData.frames).map(([name, frame]) => [frameName(name), frame]),
  );
  const animations = Object.fromEntries(
    Object.entries(spritesheetData.animations ?? {}).map(([name, frameNames]) => [
      name,
      frameNames.map(frameName),
    ]),
  );

  return {
    ...spritesheetData,
    frames,
    animations,
  };
}

export function loadCharacterSpritesheet({
  characterKey,
  textureUrl,
  spritesheetData,
  sampling = 'pixel',
}: {
  characterKey: string;
  textureUrl: string;
  spritesheetData: ISpritesheetData;
  sampling?: 'pixel' | 'smooth';
}): Promise<Spritesheet> {
  const cacheKey = `${getCharacterSpritesheetCacheKey(characterKey, textureUrl)}|${sampling}`;
  const cached = characterSpritesheetCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const spritesheetPromise = (async () => {
    const sheet = new Spritesheet(
      BaseTexture.from(textureUrl, {
        scaleMode: sampling === 'smooth' ? PIXI.SCALE_MODES.LINEAR : PIXI.SCALE_MODES.NEAREST,
      }),
      namespaceCharacterSpritesheetData(spritesheetData, cacheKey),
    );
    await sheet.parse();
    return sheet;
  })();

  characterSpritesheetCache.set(cacheKey, spritesheetPromise);
  void spritesheetPromise.catch(() => {
    if (characterSpritesheetCache.get(cacheKey) === spritesheetPromise) {
      characterSpritesheetCache.delete(cacheKey);
    }
  });

  return spritesheetPromise;
}
