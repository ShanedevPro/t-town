import { defaultPortraitPreset, isPortraitPreset, profileRoles, profileGenders, profileRoleForStage, type ProfileRole, type ProfileGender, type StaffRole, staffRoles } from '../../shared/characterProfile';
import {
  isAcademicField,
  normalizeCampusId,
  type AcademicFieldId,
  type CampusAffiliationType,
  type CampusId,
} from './entry';
import type { DisciplineFactionId } from './studentProfile';
import { acceptedStudentAppearanceIds, isStudentAppearance } from '../../data/characterCatalog';
import {
  isPlayerPortraitId,
  resolvePlayerMapCharacterKey,
  type PlayerPortraitId,
} from '../../data/portraits';
import { assertProfileFieldTextWithinLimits, ProfileTextLimitError } from './profileTextLimits';

export type CampusProfileInput = {
  nickname: string;
  avatar: string;
  portraitId?: string;
  portraitPresetId?: string;
  portraitStorageId?: string;
  profileRole?: string;
  staffRole?: string;
  gender?: string;
  homeUniversityId: string;
  campusId: CampusId | string | null;
  affiliationType: string;
  stage: string;
  schoolOrDepartment: string;
  residentialCollege?: string;
  major?: string;
  academicField: string;
};

export type CampusProfileFields = {
  nickname: string;
  avatar: string;
  portraitId?: PlayerPortraitId;
  portraitPresetId?: string;
  portraitStorageId?: string;
  portraitUrl?: string;
  profileRole?: ProfileRole;
  staffRole?: StaffRole;
  gender?: ProfileGender;
  homeUniversityId: string;
  campusId: CampusId | string | null;
  affiliationType: CampusAffiliationType;
  stage: CampusProfileRecordStage;
  schoolOrDepartment: string;
  residentialCollege?: string;
  major: string;
  academicField: AcademicFieldId;
};

export type CampusProfileRecord = CampusProfileFields & {
  tokenIdentifier: string;
  verifiedEmail: string;
  verifiedEmailDomain: string;
  createdAt: number;
  updatedAt: number;
};

const affiliationTypes = ['student', 'faculty_staff', 'alumni', 'mixed', 'unknown'] as const;
export const campusProfileAvatarIds = acceptedStudentAppearanceIds;
export const studentCampusProfileStages = ['undergraduate', 'master', 'phd', 'exchange'] as const;
export const campusProfileStages = [...studentCampusProfileStages, 'staff', 'alumni'] as const;

export type CampusProfileStage = (typeof campusProfileStages)[number];
// `visitor` is retained only so existing records can still be read. New records never validate to it.
export type CampusProfileRecordStage = CampusProfileStage | 'visitor';
export type CampusProfileValidationCode =
  | 'nicknameRequired'
  | 'nicknameTooLong'
  | 'avatarRequired'
  | 'avatarInvalid'
  | 'portraitInvalid'
  | 'homeUniversityRequired'
  | 'affiliationInvalid'
  | 'stageRequired'
  | 'stageInvalid'
  | 'schoolOrDepartmentRequired'
  | 'schoolOrDepartmentTooLong'
  | 'residentialCollegeTooLong'
  | 'majorTooLong'
  | 'academicFieldInvalid';

export class CampusProfileValidationError extends Error {
  constructor(
    readonly code: CampusProfileValidationCode,
    message: string,
  ) {
    super(message);
    this.name = 'CampusProfileValidationError';
  }
}

const disciplineFactionByAcademicField: Record<AcademicFieldId, DisciplineFactionId> = {
  unspecified: 'unspecified',
  philosophy: 'humanities_philosophy_history',
  economics: 'economics_management_industry',
  law: 'social_sciences_law_governance',
  education: 'social_sciences_law_governance',
  literature: 'humanities_philosophy_history',
  history: 'humanities_philosophy_history',
  science: 'fundamental_sciences',
  engineering: 'engineering_information',
  agriculture: 'life_medicine',
  medicine: 'life_medicine',
  management: 'economics_management_industry',
  arts: 'architecture_design_arts',
  interdisciplinary: 'engineering_information',
};

export function disciplineFactionForAcademicField(
  academicField: AcademicFieldId,
): DisciplineFactionId {
  return disciplineFactionByAcademicField[academicField];
}

export function campusProfileStagesForAffiliation(
  affiliationType: CampusAffiliationType,
): readonly CampusProfileStage[] {
  if (affiliationType === 'faculty_staff') {
    return ['staff'];
  }
  if (affiliationType === 'alumni') {
    return ['alumni'];
  }
  return affiliationType === 'mixed' || affiliationType === 'unknown' ? campusProfileStages : studentCampusProfileStages;
}

export function resolveCampusProfileStage(
  affiliationType: CampusAffiliationType,
  requestedStage: string,
): CampusProfileStage {
  if (affiliationType === 'faculty_staff') {
    return 'staff';
  }
  if (affiliationType === 'alumni') {
    return 'alumni';
  }

  const stage = requestedStage.trim();
  if (!stage) {
    throw new CampusProfileValidationError('stageRequired', 'Stage is required');
  }
  if (!campusProfileStagesForAffiliation(affiliationType).some((candidate) => candidate === stage)) {
    throw new CampusProfileValidationError(
      'stageInvalid',
      `Invalid student stage: ${requestedStage}`,
    );
  }
  return stage as CampusProfileStage;
}

export function validateCampusProfileInput(input: CampusProfileInput): CampusProfileFields {
  const nickname = input.nickname.trim();
  if (!nickname) {
    throw new CampusProfileValidationError('nicknameRequired', 'Nickname is required');
  }
  if (nickname.length > 40) {
    throw new CampusProfileValidationError(
      'nicknameTooLong',
      'Nickname must be 40 characters or fewer',
    );
  }

  const requestedPortraitId = input.portraitId?.trim();
  let portraitId: PlayerPortraitId | undefined;
  if (requestedPortraitId) {
    if (!isPlayerPortraitId(requestedPortraitId)) {
      throw new CampusProfileValidationError(
        'portraitInvalid',
        `Invalid portrait: ${requestedPortraitId}`,
      );
    }
    portraitId = requestedPortraitId;
  }

  const requestedAvatar = input.avatar.trim();
  if (requestedAvatar && !campusProfileAvatarIds.includes(requestedAvatar)) {
    throw new CampusProfileValidationError('avatarInvalid', `Invalid avatar: ${requestedAvatar}`);
  }
  const avatar =
    portraitId || requestedAvatar
      ? resolvePlayerMapCharacterKey(portraitId, requestedAvatar)
      : requestedAvatar;

  if (!avatar) {
    throw new CampusProfileValidationError('avatarRequired', 'Avatar is required');
  }
  if (!campusProfileAvatarIds.some((avatarId) => avatarId === avatar)) {
    throw new CampusProfileValidationError('avatarInvalid', `Invalid avatar: ${avatar}`);
  }

  const homeUniversityId = normalizeCampusId(input.homeUniversityId);
  if (!homeUniversityId) {
    throw new CampusProfileValidationError('homeUniversityRequired', 'Home university is required');
  }

  if (!isAffiliationType(input.affiliationType)) {
    throw new CampusProfileValidationError(
      'affiliationInvalid',
      `Invalid affiliation type: ${input.affiliationType}`,
    );
  }
  const profileRole = input.profileRole ?? profileRoleForStage(input.stage);
  if (!profileRoles.some(role => role === profileRole)) throw new Error('Invalid identity.');
  if (input.staffRole && !staffRoles.some(role => role === input.staffRole)) throw new Error('Invalid work role.');
  if (profileRole !== 'faculty_staff' && input.staffRole) throw new Error('Work role only applies to faculty and staff.');
  if (input.gender && !profileGenders.some(g => g === input.gender)) throw new Error('Invalid gender.');
  if (input.portraitPresetId && !isPortraitPreset(input.portraitPresetId)) throw new Error('Invalid portrait preset.');
  if (input.portraitPresetId && input.portraitStorageId) throw new Error('Choose one portrait reference.');
  const stage = resolveCampusProfileStage(profileRole as ProfileRole, input.stage);

  const schoolOrDepartment = input.schoolOrDepartment.trim();
  assertCampusProfileFieldWithinLimits(
    schoolOrDepartment,
    'School or department',
    'schoolOrDepartmentTooLong',
  );

  const major = input.major?.trim() ?? '';
  assertCampusProfileFieldWithinLimits(major, 'Major', 'majorTooLong');

  const residentialCollege = input.residentialCollege?.trim() ?? '';
  assertCampusProfileFieldWithinLimits(
    residentialCollege,
    'Residential college',
    'residentialCollegeTooLong',
  );

  if (!isAcademicField(input.academicField)) {
    throw new CampusProfileValidationError(
      'academicFieldInvalid',
      `Invalid academic field: ${input.academicField}`,
    );
  }

  return {
    nickname,
    avatar,
    profileRole: profileRole as ProfileRole,
    ...(profileRole === 'faculty_staff' && input.staffRole ? { staffRole: input.staffRole as StaffRole } : {}),
    ...(input.gender ? { gender: input.gender as ProfileGender } : {}),
    ...(input.portraitStorageId ? { portraitStorageId: input.portraitStorageId } : { portraitPresetId: input.portraitPresetId ?? defaultPortraitPreset }),
    ...(portraitId ? { portraitId } : {}),
    homeUniversityId,
    campusId:
      typeof input.campusId === 'string' ? normalizeCampusId(input.campusId) : input.campusId,
    affiliationType: input.affiliationType,
    stage,
    schoolOrDepartment,
    ...(residentialCollege ? { residentialCollege } : {}),
    major,
    academicField: input.academicField,
  };
}

export function buildCampusProfileRecord({
  tokenIdentifier,
  verifiedEmail,
  input,
  now,
}: {
  tokenIdentifier: string;
  verifiedEmail: string;
  input: CampusProfileInput;
  now: number;
}): CampusProfileRecord {
  const normalizedTokenIdentifier = tokenIdentifier.trim();
  if (!normalizedTokenIdentifier) {
    throw new Error('Token identifier is required');
  }

  const normalizedEmail = verifiedEmail.trim().toLowerCase();
  const verifiedEmailDomain = normalizedEmail.split('@').at(-1) ?? '';
  if (!normalizedEmail || !verifiedEmailDomain || normalizedEmail === verifiedEmailDomain) {
    throw new Error('Verified email is required');
  }

  return {
    tokenIdentifier: normalizedTokenIdentifier,
    verifiedEmail: normalizedEmail,
    verifiedEmailDomain,
    ...validateCampusProfileInput(input),
    createdAt: now,
    updatedAt: now,
  };
}

function isAffiliationType(type: string): type is CampusAffiliationType {
  return affiliationTypes.some((affiliationType) => affiliationType === type);
}

function assertCampusProfileFieldWithinLimits(
  value: string,
  fieldName: string,
  code: Extract<
    CampusProfileValidationCode,
    'schoolOrDepartmentTooLong' | 'residentialCollegeTooLong' | 'majorTooLong'
  >,
): void {
  try {
    assertProfileFieldTextWithinLimits(value, fieldName);
  } catch (error) {
    if (error instanceof ProfileTextLimitError) {
      throw new CampusProfileValidationError(code, error.message);
    }
    throw error;
  }
}
