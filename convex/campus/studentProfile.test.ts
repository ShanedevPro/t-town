import { characters } from '../../data/characters';
import { DEFAULT_UNIVERSITY_ID, disciplineFactions } from './config';
import {
  buildStudentProfileDescription,
  defaultStudentProfileInput,
  getStudentStageDisplayName,
  studentStages,
  validateStudentProfileInput,
} from './studentProfile';
import {
  PLAYER_DESCRIPTION_MAX_CHARACTERS,
  PLAYER_DESCRIPTION_MAX_UTF8_BYTES,
  PROFILE_FIELD_MAX_CHARACTERS,
  PROFILE_FIELD_MAX_UTF8_BYTES,
} from './profileTextLimits';

const avatarNames = characters.map((character) => character.name);

describe('Campus Towns student profile', () => {
  test('defines a valid default profile shape', () => {
    const profile = validateStudentProfileInput(defaultStudentProfileInput, avatarNames);

    expect(profile.universityId).toBe(DEFAULT_UNIVERSITY_ID);
    expect(profile.nickname).toBe('Campus Student');
    expect(profile.avatar).toBe('student-yellow-hoodie');
    expect(profile.portraitId).toBeUndefined();
    expect(profile.studentStage).toBe('undergraduate');
    expect(profile.disciplineFaction).toBe('engineering_information');
  });

  test('allows only known student stages', () => {
    const stageIds = studentStages.map((stage) => stage.id);

    expect(stageIds).toEqual([
      'undergraduate',
      'master',
      'phd',
      'exchange',
      'staff',
      'alumni',
      'visitor',
    ]);
    expect(() =>
      validateStudentProfileInput(
        { ...defaultStudentProfileInput, studentStage: 'postdoc' },
        avatarNames,
      ),
    ).toThrow('Invalid student stage');
  });

  test('allows only known discipline factions', () => {
    const factionIds = disciplineFactions.map((faction) => faction.id);

    expect(factionIds).toContain('engineering_information');
    expect(() =>
      validateStudentProfileInput(
        { ...defaultStudentProfileInput, disciplineFaction: 'sports' },
        avatarNames,
      ),
    ).toThrow('Invalid discipline faction');
  });

  test('allows only existing avatar sprites', () => {
    expect(avatarNames).toContain('student-yellow-hoodie');
    expect(avatarNames).toContain('student-plum-overalls');
    expect(() =>
      validateStudentProfileInput(
        {
          ...defaultStudentProfileInput,
          avatar: 'pixel_avatar_99',
          portraitId: undefined,
        },
        [...avatarNames],
      ),
    ).toThrow('Invalid avatar');
  });

  test('derives a compatible map sprite from a valid portrait id', () => {
    const profile = validateStudentProfileInput(
      { ...defaultStudentProfileInput, avatar: 'f1', portraitId: 'avatar-10' },
      avatarNames,
    );

    expect(profile.portraitId).toBeUndefined();
    expect(profile.avatar).toBe('student-forest-overshirt');
    expect(() =>
      validateStudentProfileInput(
        { ...defaultStudentProfileInput, portraitId: 'avatar-99' },
        avatarNames,
      ),
    ).toThrow('Invalid portrait');
  });

  test('keeps entry year in a reasonable range', () => {
    const currentYear = new Date().getFullYear();

    expect(
      validateStudentProfileInput(
        { ...defaultStudentProfileInput, entryYear: currentYear },
        avatarNames,
      ).entryYear,
    ).toBe(currentYear);
    expect(() =>
      validateStudentProfileInput({ ...defaultStudentProfileInput, entryYear: 1800 }, avatarNames),
    ).toThrow('Entry year');
    expect(() =>
      validateStudentProfileInput(
        { ...defaultStudentProfileInput, entryYear: currentYear + 11 },
        avatarNames,
      ),
    ).toThrow('Entry year');
  });

  test('enforces character and UTF-8 byte limits for student profile text fields', () => {
    expect(
      validateStudentProfileInput(
        {
          ...defaultStudentProfileInput,
          schoolOrDepartment: '院'.repeat(PROFILE_FIELD_MAX_CHARACTERS),
          residentialCollege: 'a'.repeat(PROFILE_FIELD_MAX_CHARACTERS),
        },
        avatarNames,
      ),
    ).toMatchObject({
      schoolOrDepartment: '院'.repeat(PROFILE_FIELD_MAX_CHARACTERS),
      residentialCollege: 'a'.repeat(PROFILE_FIELD_MAX_CHARACTERS),
    });

    expect(() =>
      validateStudentProfileInput(
        {
          ...defaultStudentProfileInput,
          schoolOrDepartment: 'a'.repeat(PROFILE_FIELD_MAX_CHARACTERS + 1),
        },
        avatarNames,
      ),
    ).toThrow(`School or department must be ${PROFILE_FIELD_MAX_CHARACTERS} characters or fewer`);
    expect(() =>
      validateStudentProfileInput(
        {
          ...defaultStudentProfileInput,
          residentialCollege: '😀'.repeat(Math.floor(PROFILE_FIELD_MAX_UTF8_BYTES / 4) + 1),
        },
        avatarNames,
      ),
    ).toThrow(`Residential college must be ${PROFILE_FIELD_MAX_UTF8_BYTES} UTF-8 bytes or fewer`);
  });

  test('builds a player description from campus identity fields', () => {
    const profile = validateStudentProfileInput(
      {
        ...defaultStudentProfileInput,
        nickname: 'Little T',
        schoolOrDepartment: 'Computer Science and Technology',
        residentialCollege: 'Wuqiong College',
      },
      avatarNames,
    );

    const description = buildStudentProfileDescription(profile, {
      universityShortName: 'Default Town',
      disciplineFactionDisplayName: 'Engineering & Information',
      studentStageDisplayName: getStudentStageDisplayName(profile.studentStage),
    });

    expect(description).toContain('Little T');
    expect(description).toContain('Default Town');
    expect(description).toContain('Undergraduate');
    expect(description).toContain('Engineering & Information');
    expect(description).toContain('Computer Science and Technology');
    expect(description).toContain('Wuqiong College');
  });

  test('rejects an oversized final player description instead of truncating it', () => {
    const profile = validateStudentProfileInput(defaultStudentProfileInput, avatarNames);

    expect(() =>
      buildStudentProfileDescription(profile, {
        universityShortName: '校'.repeat(PLAYER_DESCRIPTION_MAX_CHARACTERS),
        disciplineFactionDisplayName: 'Engineering & Information',
        studentStageDisplayName: getStudentStageDisplayName(profile.studentStage),
      }),
    ).toThrow(
      `Player description must be ${PLAYER_DESCRIPTION_MAX_CHARACTERS} characters or fewer`,
    );

    expect(() =>
      buildStudentProfileDescription(profile, {
        universityShortName: '😀'.repeat(Math.floor(PLAYER_DESCRIPTION_MAX_UTF8_BYTES / 4) + 1),
        disciplineFactionDisplayName: 'Engineering & Information',
        studentStageDisplayName: getStudentStageDisplayName(profile.studentStage),
      }),
    ).toThrow(
      `Player description must be ${PLAYER_DESCRIPTION_MAX_UTF8_BYTES} UTF-8 bytes or fewer`,
    );
  });
});
