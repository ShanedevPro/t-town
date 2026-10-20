export const portraitPresets = [
  { id: 'portrait-v1-01', nameZh: '晴朗', nameEn: 'Sunny' },
  { id: 'portrait-v1-02', nameZh: '书卷', nameEn: 'Scholar' },
  { id: 'portrait-v1-03', nameZh: '活力', nameEn: 'Sporty' },
  { id: 'portrait-v1-04', nameZh: '沉稳', nameEn: 'Thoughtful' },
  { id: 'portrait-v1-05', nameZh: '暖阳', nameEn: 'Warmth' },
  { id: 'portrait-v1-06', nameZh: '知性', nameEn: 'Curious' },
  { id: 'portrait-v1-07', nameZh: '清风', nameEn: 'Breezy' },
  { id: 'portrait-v1-08', nameZh: '从容', nameEn: 'Graceful' },
] as const;
export type PortraitPresetId = (typeof portraitPresets)[number]['id'];
export const defaultPortraitPreset: PortraitPresetId = 'portrait-v1-01';
export const isPortraitPreset = (id: unknown): id is PortraitPresetId =>
  portraitPresets.some((p) => p.id === id);
export const portraitAsset = (id: PortraitPresetId) =>
  `assets/portraits/profile-beta-v1/${id}.webp`;
export const profileRoles = ['student', 'faculty_staff', 'alumni'] as const;
export type ProfileRole = (typeof profileRoles)[number];
export const profileGenders = ['male', 'female', 'another', 'undisclosed'] as const;
export type ProfileGender = (typeof profileGenders)[number];
export const staffRoles = ['faculty', 'postdoc', 'research', 'administration'] as const;
export type StaffRole = (typeof staffRoles)[number];
export const selectableGenders = ['male', 'female', 'undisclosed'] as const;
export function assertCharacterSetupChoices(input: {
  profileRole?: string;
  stage?: string;
  staffRole?: string;
  gender?: string;
}) {
  if (!selectableGenders.some((value) => value === input.gender))
    throw new Error('Please choose your gender.');
  const role = input.profileRole ?? profileRoleForStage(input.stage);
  if (role === 'faculty_staff' && !staffRoles.some((value) => value === input.staffRole))
    throw new Error('Please choose your work role.');
  if (role !== 'faculty_staff' && input.staffRole)
    throw new Error('Work role only applies to faculty and staff.');
}
export type CharacterProfileFields = {
  nickname: string;
  avatar: string;
  portraitPresetId?: string;
  portraitStorageId?: string;
  portraitUrl?: string;
  profileRole: ProfileRole;
  staffRole?: StaffRole;
  gender?: ProfileGender;
  stage: string;
  schoolOrDepartment: string;
  major: string;
  academicField: string;
};
export const profileRoleForStage = (stage?: string): ProfileRole =>
  stage === 'staff' ? 'faculty_staff' : stage === 'alumni' ? 'alumni' : 'student';
