import {
  CHARACTER_PORTRAIT_DISPLAY_SIZE,
  CHARACTER_PORTRAIT_FRAME_SIZE,
  CharacterPortrait,
  PlayerPortrait,
  NpcPortrait,
  getCharacterPortraitData,
} from './CharacterPortrait';
import { readFileSync } from 'node:fs';
import { characters } from '../../../data/characters';
import { SocialPortrait } from './SocialPortrait';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

describe('getCharacterPortraitData', () => {
  it.each(characters.map((character) => character.name))(
    'uses the standing front frame for %s',
    (characterKey) => {
      expect(getCharacterPortraitData(characterKey).frame).toEqual({
        x: characterKey.startsWith('resident-') || characterKey.startsWith('guest-') ? 0 : 64,
        y: characterKey.startsWith('resident-')
          ? 768
          : characterKey.startsWith('guest-')
            ? 1024
            : 0,
        w: characterKey.startsWith('resident-') || characterKey.startsWith('guest-') ? 256 : 64,
        h: characterKey.startsWith('resident-') || characterKey.startsWith('guest-') ? 256 : 64,
      });
    },
  );

  it('falls back invalid character keys to yellow hoodie', () => {
    const portrait = getCharacterPortraitData('unknown-governance-role');
    expect(portrait.requestedCharacterKey).toBe('unknown-governance-role');
    expect(portrait.resolvedCharacterKey).toBe('student-yellow-hoodie');
    expect(portrait.didFallback).toBe(true);
  });

  it('crops a saved legacy character from its new atlas', () => {
    const portrait = getCharacterPortraitData('f2', 'md');
    expect(portrait.textureUrl).toBe('/ai-town/assets/characters/style-b/mint-sweatshirt.png');
    expect(portrait.displaySize).toBe(CHARACTER_PORTRAIT_DISPLAY_SIZE.md);
    expect(portrait.scale).toBe(0.75);
    expect(portrait.spriteStyle).toMatchObject({
      width: 48,
      height: 48,
      backgroundPosition: '-48px 0px',
      backgroundRepeat: 'no-repeat',
      backgroundSize: '144px 192px',
      imageRendering: 'pixelated',
    });
  });

  it('returns pixelated lg crop style data', () => {
    const portrait = getCharacterPortraitData('f8', 'lg');
    expect(portrait.displaySize).toBe(CHARACTER_PORTRAIT_DISPLAY_SIZE.lg);
    expect(portrait.scale).toBe(1);
    expect(portrait.spriteStyle).toMatchObject({
      width: 64,
      height: 64,
      backgroundPosition: '-64px 0px',
      backgroundSize: '192px 256px',
      imageRendering: 'pixelated',
    });
  });

  it('uses Style B for saved player, NPC and social portraits', () => {
    const player = renderToStaticMarkup(
      createElement(PlayerPortrait, {
        characterKey: 'f1',
        portraitId: 'avatar-12',
        name: 'Student',
      }),
    );
    const npc = renderToStaticMarkup(
      createElement(NpcPortrait, {
        universityId: 'thu_town',
        role: 'President',
        characterKey: 'f1',
        name: 'President',
      }),
    );
    const social = renderToStaticMarkup(
      createElement(SocialPortrait, { characterKey: 'f8', name: 'Student' }),
    );
    expect(player).toContain('data-character-key="student-cream-knitwear"');
    expect(npc).toContain('data-character-key="npc-president"');
    expect(social).toContain('data-character-key="student-forest-overshirt"');
    for (const html of [player, npc, social]) {
      expect(html).toContain('/assets/characters/style-b/');
      expect(html).not.toContain('<img');
    }
  });

  it('defines deliberate square frames for every UI context', () => {
    expect(CHARACTER_PORTRAIT_FRAME_SIZE).toEqual({
      compact: 48,
      profile: 80,
      picker: 64,
    });

    const source = readFileSync(new URL('./CharacterPortrait.tsx', import.meta.url), 'utf8');
    expect(source).toContain(
      "export type CharacterPortraitVariant = 'compact' | 'profile' | 'picker'",
    );
    expect(source).toContain("'data-portrait-variant': variant");
    expect(source).toContain("'aria-hidden': decorative || undefined");
    expect(source).toContain('border-[#8a6849] bg-[#f1d49d]');
  });

  it('keeps named portraits accessible and adjacent-name portraits decorative', () => {
    const named = renderToStaticMarkup(
      createElement(CharacterPortrait, {
        characterKey: 'f1',
        name: 'Ada',
        variant: 'profile',
      }),
    );
    const decorative = renderToStaticMarkup(
      createElement(CharacterPortrait, {
        characterKey: 'f1',
        name: 'Ada',
        variant: 'compact',
        decorative: true,
      }),
    );

    expect(named).toContain('role="img"');
    expect(named).toContain('aria-label="Ada"');
    expect(named).toContain('data-portrait-variant="profile"');
    expect(decorative).toContain('aria-hidden="true"');
    expect(decorative).not.toContain('role="img"');
    expect(decorative).not.toContain('aria-label="Ada"');
  });
});
