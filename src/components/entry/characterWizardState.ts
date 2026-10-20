import {
  selectableGenders,
  staffRoles,
  type CharacterProfileFields,
  type ProfileRole,
} from '../../../shared/characterProfile';

export const studyStages = ['undergraduate', 'master', 'phd', 'exchange'] as const;
export type CharacterStep =
  | 'portrait'
  | 'appearance'
  | 'nickname'
  | 'identity'
  | 'study'
  | 'staff'
  | 'gender'
  | 'details'
  | 'review';
export function characterSteps(role: ProfileRole | ''): CharacterStep[] {
  return [
    'portrait',
    'appearance',
    'nickname',
    'identity',
    ...(role === 'alumni'
      ? []
      : [role === 'faculty_staff' ? ('staff' as const) : ('study' as const)]),
    'gender',
    'details',
    'review',
  ];
}
export type CharacterDraft = Omit<CharacterProfileFields, 'profileRole'> & {
  profileRole: ProfileRole | '';
};
export function canContinueCharacterStep(step: CharacterStep, draft: CharacterDraft): boolean {
  if (step === 'nickname')
    return Boolean(draft.nickname.trim()) && draft.nickname.trim().length <= 40;
  if (step === 'identity')
    return ['student', 'faculty_staff', 'alumni'].includes(draft.profileRole);
  if (step === 'study') return studyStages.some((stage) => stage === draft.stage);
  if (step === 'staff') return staffRoles.some((role) => role === draft.staffRole);
  if (step === 'gender') return selectableGenders.some((value) => value === draft.gender);
  if (step === 'review')
    return characterSteps(draft.profileRole)
      .filter((item) => item !== 'review')
      .every((item) => canContinueCharacterStep(item, draft));
  return true;
}
export function changeCharacterRole(draft: CharacterDraft, role: ProfileRole): CharacterDraft {
  if (draft.profileRole === role) return draft;
  return {
    ...draft,
    profileRole: role,
    stage: role === 'student' ? '' : role === 'faculty_staff' ? 'staff' : 'alumni',
    staffRole: undefined,
  };
}
export function characterPayload(draft: CharacterDraft): CharacterProfileFields {
  if (!canContinueCharacterStep('review', draft)) throw new Error('Incomplete character profile.');
  return {
    ...draft,
    nickname: draft.nickname.trim(),
    profileRole: draft.profileRole as ProfileRole,
    stage:
      draft.profileRole === 'student'
        ? draft.stage
        : draft.profileRole === 'faculty_staff'
          ? 'staff'
          : 'alumni',
    staffRole: draft.profileRole === 'faculty_staff' ? draft.staffRole : undefined,
    schoolOrDepartment: draft.schoolOrDepartment.trim(),
    major: draft.major.trim(),
  };
}
