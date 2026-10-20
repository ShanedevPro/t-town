import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { campusResidents } from '../../data/campusResidents';
import { characters } from '../../data/characters';
import { isStudentAppearance } from '../../data/characterCatalog';
import { NpcPortrait, getCharacterPortraitData } from './game-shell/CharacterPortrait';

test('all nine active identities have complete HD assets and smooth rendered portraits', () => {
  expect(campusResidents).toHaveLength(9);
  const appearances = new Set<string>();
  for (const npc of campusResidents) {
    appearances.add(npc.character);
    const character = characters.find((c) => c.name === npc.character)!;
    expect(character).toBeDefined();
    expect(character.sampling).toBe('smooth');
    expect(character.frameSize).toBe(256);
    expect(character.displaySize).toBe(40);
    expect(isStudentAppearance(npc.character)).toBe(false);
    const png = readFileSync(
      new URL(`../../public${character.textureUrl.replace('/ai-town', '')}`, import.meta.url),
    );
    expect(png.readUInt32BE(16)).toBe(character.atlasSize.width);
    expect(png.readUInt32BE(20)).toBe(character.atlasSize.height);
    for (const direction of ['down', 'left', 'up', 'right']) {
      const poses = character.spritesheetData.animations![direction];
      expect(poses).toHaveLength(8);
      expect(new Set(poses).size).toBe(8);
      expect(poses).not.toContain(character.standingFrames[direction]);
    }
    const portrait = getCharacterPortraitData(npc.character);
    expect(portrait.didFallback).toBe(false);
    expect(portrait.spriteStyle.imageRendering).toBe('auto');
    const markup = renderToStaticMarkup(
      createElement(NpcPortrait, {
        universityId: 'thu_town',
        role: npc.key,
        characterKey: 'f1',
        name: npc.name,
      }),
    );
    expect(markup).toContain(`data-character-key="${npc.character}"`);
    expect(markup).toContain(`/assets/characters/avatars/${npc.avatar}`);
    expect(markup).toContain(`data-resident-avatar="${npc.key}"`);
    expect(markup).not.toContain('image-rendering:pixelated');
    if (npc.key.startsWith('resident:') && npc.character.startsWith('guest-')) {
      expect(character.mirroredDirections).toEqual([]);
      expect(character.spritesheetData.animations!.right).not.toEqual(
        character.spritesheetData.animations!.left,
      );
    }
  }
  expect(appearances.size).toBe(9);
});
