import { DEFAULT_UNIVERSITY_ID, disciplineFactions } from './config';
import {
  acceptedStudentAppearanceIds,
  defaultStudentAppearance,
  isStudentAppearance,
} from '../../data/characterCatalog';
import {
  isPlayerPortraitId,
  resolvePlayerMapCharacterKey,
  type PlayerPortraitId,
} from '../../data/portraits';
import {
  assertPlayerDescriptionWithinLimits,
  assertProfileFieldTextWithinLimits,
} from './profileTextLimits';

export const studentStages = [
  { id: 'undergraduate', displayName: 'Undergraduate' },
  { id: 'master', displayName: 'Master' },
  { id: 'phd', displayName: 'PhD' },
  { id: 'exchange', displayName: 'Exchange' },
  { id: 'staff', displayName: 'Staff' },
  { id: 'alumni', displayName: 'Alumni' },
  // Kept for existing profiles only. The campus-profile creation path rejects new visitors.
  { id: 'visitor', displayName: 'Visitor' },
] as const;

export const MIN_ENTRY_YEAR = 1900;
export const MAX_ENTRY_YEAR_OFFSET = 10;

export type StudentStage = (typeof studentStages)[number]['id'];
export type DisciplineFactionId = (typeof disciplineFactions)[number]['id'];

export type StudentProfileInput = {
  nickname: string;
  avatar: string;
  portraitId?: string;
  entryYear: number;
  studentStage: string;
  universityId: string;
  schoolOrDepartment?: string;
  residentialCollege?: string;
  disciplineFaction: string;
};

export type StudentProfileFields = {
  nickname: string;
  avatar: string;
  portraitId?: PlayerPortraitId;
  entryYear: number;
  studentStage: StudentStage;
  universityId: string;
  schoolOrDepartment: string;
  residentialCollege: string;
  disciplineFaction: DisciplineFactionId;
};

export const defaultStudentProfileInput: StudentProfileInput = {
  nickname: 'Campus Student',
  avatar: defaultStudentAppearance,
  entryYear: new Date().getFullYear(),
  studentStage: 'undergraduate',
  universityId: DEFAULT_UNIVERSITY_ID,
  schoolOrDepartment: '',
  residentialCollege: '',
  disciplineFaction: 'engineering_information',
};

export function validateStudentProfileInput(
  input: StudentProfileInput,
  avatarNames: readonly string[],
): StudentProfileFields {
  const nickname = input.nickname.trim();
  if (!nickname) {
    throw new Error('Nickname is required');
  }
  if (nickname.length > 40) {
    throw new Error('Nickname must be 40 characters or fewer');
  }

  const universityId = input.universityId.trim();
  if (!universityId) {
    throw new Error('University is required');
  }

  const requestedPortraitId = input.portraitId?.trim();
  let portraitId: PlayerPortraitId | undefined;
  if (requestedPortraitId) {
    if (!isPlayerPortraitId(requestedPortraitId)) {
      throw new Error(`Invalid portrait: ${requestedPortraitId}`);
    }
    portraitId = requestedPortraitId;
  }
  if (!acceptedStudentAppearanceIds.includes(input.avatar)) {
    throw new Error(`Invalid avatar: ${input.avatar}`);
  }
  const avatar = resolvePlayerMapCharacterKey(portraitId, input.avatar);
  if (isStudentAppearance(avatar)) portraitId = undefined;
  if (!avatarNames.includes(avatar) || !acceptedStudentAppearanceIds.includes(avatar)) {
    throw new Error(`Invalid avatar: ${avatar}`);
  }

  const currentYear = new Date().getFullYear();
  const maxEntryYear = currentYear + MAX_ENTRY_YEAR_OFFSET;
  if (
    !Number.isInteger(input.entryYear) ||
    input.entryYear < MIN_ENTRY_YEAR ||
    input.entryYear > maxEntryYear
  ) {
    throw new Error(`Entry year must be between ${MIN_ENTRY_YEAR} and ${maxEntryYear}`);
  }

  if (!isStudentStage(input.studentStage)) {
    throw new Error(`Invalid student stage: ${input.studentStage}`);
  }
  if (!isDisciplineFaction(input.disciplineFaction)) {
    throw new Error(`Invalid discipline faction: ${input.disciplineFaction}`);
  }

  const schoolOrDepartment = input.schoolOrDepartment?.trim() ?? '';
  const residentialCollege = input.residentialCollege?.trim() ?? '';
  assertProfileFieldTextWithinLimits(schoolOrDepartment, 'School or department');
  assertProfileFieldTextWithinLimits(residentialCollege, 'Residential college');

  return {
    nickname,
    avatar,
    ...(portraitId ? { portraitId } : {}),
    entryYear: input.entryYear,
    studentStage: input.studentStage,
    universityId,
    schoolOrDepartment,
    residentialCollege,
    disciplineFaction: input.disciplineFaction,
  };
}

export function getStudentStageDisplayName(stageId: string) {
  return studentStages.find((stage) => stage.id === stageId)?.displayName ?? stageId;
}

export function getDisciplineFactionDisplayName(factionId: string) {
  return disciplineFactions.find((faction) => faction.id === factionId)?.displayName ?? factionId;
}

export function buildStudentProfileDescription(
  profile: StudentProfileFields,
  labels: {
    universityShortName: string;
    disciplineFactionDisplayName: string;
    studentStageDisplayName: string;
  },
) {
  const details =
    profile.studentStage === 'staff'
      ? [
          `${profile.nickname} is a human faculty or staff member in ${labels.universityShortName}.`,
          `Campus affiliation: ${labels.studentStageDisplayName}.`,
          `Discipline faction: ${labels.disciplineFactionDisplayName}.`,
        ]
      : profile.studentStage === 'alumni'
        ? [
            `${profile.nickname} is a human member of the alumni community in ${labels.universityShortName}.`,
            `Campus affiliation: ${labels.studentStageDisplayName}.`,
            `Discipline faction: ${labels.disciplineFactionDisplayName}.`,
          ]
        : profile.studentStage === 'visitor'
          ? [
              `${profile.nickname} is a human visitor in ${labels.universityShortName}.`,
              `Campus affiliation: ${labels.studentStageDisplayName}.`,
              `Discipline faction: ${labels.disciplineFactionDisplayName}.`,
            ]
          : [
              `${profile.nickname} is a human student in ${labels.universityShortName}.`,
              `${profile.nickname} joined in ${profile.entryYear} as a ${labels.studentStageDisplayName} student.`,
              `Discipline faction: ${labels.disciplineFactionDisplayName}.`,
            ];

  if (profile.schoolOrDepartment) {
    details.push(`School or department: ${profile.schoolOrDepartment}.`);
  }
  if (profile.residentialCollege) {
    details.push(`Residential college: ${profile.residentialCollege}.`);
  }

  const description = details.join(' ');
  assertPlayerDescriptionWithinLimits(description);
  return description;
}

function isStudentStage(stageId: string): stageId is StudentStage {
  return studentStages.some((stage) => stage.id === stageId);
}

function isDisciplineFaction(factionId: string): factionId is DisciplineFactionId {
  return disciplineFactions.some((faction) => faction.id === factionId);
}
