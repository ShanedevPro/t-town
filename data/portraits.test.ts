import { isPlayerPortraitId, resolvePlayerMapCharacterKey } from './portraits';
import { legacyStudentAppearanceIds, studentPresetIds } from './characterCatalog';
import { characters } from './characters';
import { existsSync } from 'node:fs';

describe('retired portrait compatibility', () => {
  test.each(legacyStudentAppearanceIds)(
    'renders saved %s as an available Style B student',
    (id) => {
      const resolved = resolvePlayerMapCharacterKey(undefined, id);
      expect(studentPresetIds).toContain(resolved);
      const character = characters.find((entry) => entry.name === resolved)!;
      expect(character.kind).toBe('student');
      expect(
        existsSync(
          new URL(`../public${character.textureUrl.replace('/ai-town', '')}`, import.meta.url),
        ),
      ).toBe(true);
    },
  );

  test.each(Array.from({ length: 12 }, (_, i) => `avatar-${String(i + 1).padStart(2, '0')}`))(
    'accepts saved portrait ID %s without needing its old artwork',
    (id) => {
      expect(isPlayerPortraitId(id)).toBe(true);
      expect(studentPresetIds).toContain(resolvePlayerMapCharacterKey(id, 'f1'));
    },
  );

  test('keeps explicit new choices ahead of old portrait overrides', () => {
    expect(resolvePlayerMapCharacterKey('avatar-12', 'student-red-track')).toBe(
      'student-red-track',
    );
    expect(resolvePlayerMapCharacterKey('avatar-12', 'f1')).toBe('student-cream-knitwear');
    expect(resolvePlayerMapCharacterKey(undefined, 'f8')).toBe('student-forest-overshirt');
  });

  test('falls back invalid stored appearances to the default student', () => {
    expect(isPlayerPortraitId('avatar-99')).toBe(false);
    expect(resolvePlayerMapCharacterKey('missing', 'missing')).toBe('student-yellow-hoodie');
    expect(resolvePlayerMapCharacterKey(undefined, 'npc-president')).toBe('student-yellow-hoodie');
  });
});
