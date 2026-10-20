import { describe, expect, test } from '@jest/globals';
import { assertCharacterSetupChoices } from '../../../shared/characterProfile';
import {
  canContinueCharacterStep,
  characterPayload,
  characterSteps,
  changeCharacterRole,
  type CharacterDraft,
} from './characterWizardState';
const draft: CharacterDraft = {
  nickname: ' Explorer ',
  avatar: 'student01',
  portraitPresetId: 'portrait-v1-06',
  profileRole: 'student',
  stage: 'phd',
  gender: 'undisclosed',
  schoolOrDepartment: '',
  major: '',
  academicField: 'unspecified',
};
describe('guided character setup', () => {
  test('each identity gets only its applicable question', () => {
    expect(characterSteps('student')).toContain('study');
    expect(characterSteps('student')).not.toContain('staff');
    expect(characterSteps('faculty_staff')).toContain('staff');
    expect(characterSteps('faculty_staff')).not.toContain('study');
    expect(characterSteps('alumni')).not.toContain('study');
    expect(characterSteps('alumni')).not.toContain('staff');
    expect(characterSteps('alumni')).toHaveLength(7);
  });
  test('switching identity clears incompatible choices, but keeps portrait and map appearance', () => {
    const staff = changeCharacterRole(draft, 'faculty_staff');
    expect(staff).toMatchObject({
      stage: 'staff',
      staffRole: undefined,
      avatar: draft.avatar,
      portraitPresetId: draft.portraitPresetId,
    });
    expect(canContinueCharacterStep('review', staff)).toBe(false);
    const postdoc = { ...staff, staffRole: 'postdoc' as const };
    expect(characterPayload(postdoc)).toMatchObject({
      profileRole: 'faculty_staff',
      stage: 'staff',
      staffRole: 'postdoc',
    });
    expect(changeCharacterRole(postdoc, 'student')).toMatchObject({
      stage: '',
      staffRole: undefined,
    });
    expect(characterPayload(changeCharacterRole(postdoc, 'alumni'))).toMatchObject({
      stage: 'alumni',
      staffRole: undefined,
    });
  });
  test('gender is an explicit required choice; optional academic details can stay empty', () => {
    expect(canContinueCharacterStep('review', { ...draft, gender: undefined })).toBe(false);
    expect(canContinueCharacterStep('gender', { ...draft, gender: 'another' })).toBe(false);
    expect(characterPayload(draft)).toMatchObject({
      nickname: 'Explorer',
      gender: 'undisclosed',
      schoolOrDepartment: '',
      major: '',
      academicField: 'unspecified',
    });
  });
  test('invalid nickname and absent identity cannot reach final save', () => {
    for (const invalid of [
      { ...draft, nickname: ' ' },
      { ...draft, nickname: 'a'.repeat(41) },
      { ...draft, profileRole: '' as const },
    ])
      expect(() => characterPayload(invalid)).toThrow();
  });
  test('appearance changes do not replace uploaded portraits', () => {
    const uploaded = {
      ...draft,
      portraitPresetId: undefined,
      portraitStorageId: 'owned-upload',
      portraitUrl: '/portrait.webp',
      avatar: 'student02',
    };
    expect(characterPayload(uploaded)).toMatchObject({
      portraitStorageId: 'owned-upload',
      portraitUrl: '/portrait.webp',
      avatar: 'student02',
    });
  });
  test('server rejects missing gender, missing work role and work role on students', () => {
    expect(() => assertCharacterSetupChoices({ profileRole: 'student' })).toThrow();
    expect(() =>
      assertCharacterSetupChoices({ profileRole: 'faculty_staff', gender: 'male' }),
    ).toThrow();
    expect(() =>
      assertCharacterSetupChoices({
        profileRole: 'student',
        gender: 'female',
        staffRole: 'postdoc',
      }),
    ).toThrow();
    expect(() =>
      assertCharacterSetupChoices({
        profileRole: 'faculty_staff',
        gender: 'undisclosed',
        staffRole: 'postdoc',
      }),
    ).not.toThrow();
  });
});
