import { characters } from '../../data/characters';
import { styleBCharacters } from '../../data/styleBCharacters';
import { jiahaoCharacter } from '../../data/residentCharacters';
import { studentPresetIds, resolveCharacterKey } from '../../data/characterCatalog';
import { validateCampusProfileInput } from '../../convex/campus/campusProfile';
import { getCharacterPortraitData } from './game-shell/CharacterPortrait';
import { selectCharacterBubble } from './characterStatus';
import { resolvePlayerMapCharacterKey } from '../../data/portraits';
import { acceptedStudentAppearanceIds } from '../../data/characterCatalog';
import {
  validateStudentProfileInput,
  defaultStudentProfileInput,
} from '../../convex/campus/studentProfile';

test('all 21 presets have four walk cycles and correct standing portrait crops', () => {
  const presets = styleBCharacters;
  expect(presets).toHaveLength(21);
  expect(presets.filter((c) => c.kind === 'npc')).toHaveLength(9);
  expect(studentPresetIds).toHaveLength(12);
  for (const c of presets) {
    expect(Object.keys(c.spritesheetData.frames)).toHaveLength(12);
    for (const direction of ['down', 'left', 'right', 'up']) {
      expect(c.spritesheetData.animations?.[direction]).toEqual(
        [0, 1, 2, 1].map((i) => `${direction}_${i}`),
      );
    }
    const portrait = getCharacterPortraitData(c.name, 'lg');
    expect(portrait.frame).toEqual({ x: 64, y: 0, w: 64, h: 64 });
    expect(portrait.spriteStyle.backgroundSize).toBe('192px 256px');
  }
});

test('Jiahao has eight-pose walks in all directions and separate idle, with valid atlas bounds', () => {
  expect(characters.find((character) => character.name === jiahaoCharacter.name)).toBe(
    jiahaoCharacter,
  );
  expect(studentPresetIds).not.toContain(jiahaoCharacter.name);
  expect(jiahaoCharacter.spritesheetData.animations!.right).toBe(
    jiahaoCharacter.spritesheetData.animations!.left,
  );
  expect(jiahaoCharacter.speed).toBe(1000 / (120 * 60));
  expect(jiahaoCharacter.mirroredDirections).toEqual(['right']);
  expect(jiahaoCharacter.spritesheetData.animations!.right_idle).toEqual(['left_idle']);
  for (const direction of ['down', 'left', 'right', 'up']) {
    const animation = jiahaoCharacter.spritesheetData.animations![direction];
    expect(animation).toHaveLength(8);
    expect(new Set(animation).size).toBe(8);
    expect(animation).not.toContain(jiahaoCharacter.standingFrames[direction]);
    expect(jiahaoCharacter.spritesheetData.animations![`${direction}_idle`]).toEqual([
      jiahaoCharacter.standingFrames[direction],
    ]);
    for (const name of animation) {
      const frame = jiahaoCharacter.spritesheetData.frames[name].frame;
      expect(frame.x + frame.w).toBeLessThanOrEqual(jiahaoCharacter.atlasSize.width);
      expect(frame.y + frame.h).toBeLessThanOrEqual(jiahaoCharacter.atlasSize.height);
    }
  }
});

test('old NPC IDs resolve by role and retired human looks resolve to Style B', () => {
  expect(resolveCharacterKey('f1', 'President')).toBe('npc-president');
  expect(resolveCharacterKey('f1', 'External Cooperation Officer')).toBe('npc-external');
  expect(resolveCharacterKey('f1')).toBe('student-yellow-hoodie');
});

test('profile validation accepts student presets and legacy IDs, and rejects NPC-only choices', () => {
  const profile = {
    nickname: 'Test',
    avatar: 'student-yellow-hoodie',
    homeUniversityId: 'pku_town',
    campusId: 'pku_town',
    affiliationType: 'student',
    stage: 'undergraduate',
    schoolOrDepartment: 'Computer Science',
    academicField: 'engineering',
  };
  expect(validateCampusProfileInput(profile).avatar).toBe(profile.avatar);
  expect(validateCampusProfileInput({ ...profile, avatar: 'f8' }).avatar).toBe(
    'student-forest-overshirt',
  );
  expect(() => validateCampusProfileInput({ ...profile, avatar: 'npc-president' })).toThrow(
    'Invalid avatar',
  );
});

test('only one bubble appears, in the required priority order', () => {
  expect(
    selectCharacterBubble({ reaction: '❤️', speaking: true, thinking: true, activity: '📖' }),
  ).toBe('❤️');
  expect(selectCharacterBubble({ speaking: true, thinking: true, activity: '📖' })).toBe('💬');
  expect(selectCharacterBubble({ thinking: true, activity: '📖' })).toBe('💭');
  expect(selectCharacterBubble({ activity: '📖' })).toBe('📖');
});

test('a saved new look takes priority over a legacy portrait without permitting NPC avatars', () => {
  const input = {
    ...defaultStudentProfileInput,
    avatar: 'student-plum-overalls',
    portraitId: 'avatar-12',
  };
  const profile = validateStudentProfileInput(input, acceptedStudentAppearanceIds);
  expect(profile.avatar).toBe('student-plum-overalls');
  expect(profile.portraitId).toBeUndefined();
  expect(resolvePlayerMapCharacterKey('avatar-12', profile.avatar)).toBe(profile.avatar);
  expect(() =>
    validateStudentProfileInput(
      { ...input, avatar: 'npc-president' },
      acceptedStudentAppearanceIds,
    ),
  ).toThrow('Invalid avatar');
});
