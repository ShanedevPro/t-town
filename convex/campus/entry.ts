import {
  approvedDomainForEmail,
  exactEmailDomain,
  type PublicSchoolRegistry,
} from '../../shared/schoolRegistry';
import { isUniversityOpenForEntry, PKU_UNIVERSITY_ID, THU_UNIVERSITY_ID } from './config';

export type CampusId = typeof THU_UNIVERSITY_ID | typeof PKU_UNIVERSITY_ID;
export type CampusAccessMode = 'full' | 'visitor' | 'guest' | 'waitlist';
export type CampusEntryStatus = 'supported' | 'not_ready' | 'rejected';
export type CampusEntryScreen =
  | 'landing'
  | 'auth'
  | 'campus_profile'
  | 'visitor'
  | 'beta_not_invited'
  | 'campus_not_ready'
  | 'waitlist'
  | 'email_not_supported'
  | 'game';
export type CampusAffiliationType = 'student' | 'faculty_staff' | 'alumni' | 'mixed' | 'unknown';

export type CampusDestination = {
  campusId: CampusId;
  accessMode: CampusAccessMode;
};

export type CampusEmailClassification = {
  status: CampusEntryStatus;
  email: string;
  domain: string;
  homeUniversityId: string | null;
  campusId: CampusId | null;
  accessMode: CampusAccessMode;
  affiliationType: CampusAffiliationType | null;
  availableDestinations: CampusDestination[];
  recommendedNextScreen: CampusEntryScreen;
};

export type AcademicFieldId =
  | 'unspecified'
  | 'philosophy'
  | 'economics'
  | 'law'
  | 'education'
  | 'literature'
  | 'history'
  | 'science'
  | 'engineering'
  | 'agriculture'
  | 'medicine'
  | 'management'
  | 'arts'
  | 'interdisciplinary';

export type AcademicField = {
  id: AcademicFieldId;
  officialCode: string;
  englishName: string;
  chineseName: string;
};

export const academicFields: AcademicField[] = [
  { id: 'unspecified', officialCode: '', englishName: 'Unspecified', chineseName: '未填写' },
  { id: 'philosophy', officialCode: '01', englishName: 'Philosophy', chineseName: '哲学' },
  { id: 'economics', officialCode: '02', englishName: 'Economics', chineseName: '经济学' },
  { id: 'law', officialCode: '03', englishName: 'Law', chineseName: '法学' },
  { id: 'education', officialCode: '04', englishName: 'Education', chineseName: '教育学' },
  { id: 'literature', officialCode: '05', englishName: 'Literature', chineseName: '文学' },
  { id: 'history', officialCode: '06', englishName: 'History', chineseName: '历史学' },
  { id: 'science', officialCode: '07', englishName: 'Science', chineseName: '理学' },
  { id: 'engineering', officialCode: '08', englishName: 'Engineering', chineseName: '工学' },
  { id: 'agriculture', officialCode: '09', englishName: 'Agriculture', chineseName: '农学' },
  { id: 'medicine', officialCode: '10', englishName: 'Medicine', chineseName: '医学' },
  { id: 'management', officialCode: '12', englishName: 'Management', chineseName: '管理学' },
  { id: 'arts', officialCode: '13', englishName: 'Arts', chineseName: '艺术学' },
  {
    id: 'interdisciplinary',
    officialCode: '14',
    englishName: 'Interdisciplinary Studies',
    chineseName: '交叉学科',
  },
];

// Kept as an exported legacy contract for old records. New beta accounts are never
// routed into another university as guests.
export const defaultGuestDestinations: CampusDestination[] = [];

export function normalizeCampusId(campusId: string): CampusId | string {
  const normalizedCampusId = campusId.trim();
  if (normalizedCampusId === 'thu-town' || normalizedCampusId === 'thu') {
    return THU_UNIVERSITY_ID;
  }
  if (normalizedCampusId === 'pku-town' || normalizedCampusId === 'pku') {
    return PKU_UNIVERSITY_ID;
  }
  return normalizedCampusId;
}

export function classifyVerifiedEmail(
  email: string,
  registry?: PublicSchoolRegistry | null,
): CampusEmailClassification {
  const normalizedEmail = email.trim().toLowerCase();
  const domain = exactEmailDomain(normalizedEmail) ?? '';
  const match = approvedDomainForEmail(normalizedEmail, registry);
  const audience = match?.audience ?? [];
  const affiliationType: CampusAffiliationType =
    audience.length !== 1
      ? 'mixed'
      : audience[0] === 'staff'
        ? 'faculty_staff'
        : ['student', 'alumni', 'mixed'].includes(audience[0])
          ? (audience[0] as CampusAffiliationType)
          : 'unknown';
  return match
    ? {
        status: 'supported',
        email: normalizedEmail,
        domain,
        homeUniversityId: match.schoolId,
        campusId: THU_UNIVERSITY_ID,
        accessMode: 'full',
        affiliationType,
        availableDestinations: [{ campusId: THU_UNIVERSITY_ID, accessMode: 'full' }],
        recommendedNextScreen: 'campus_profile',
      }
    : {
        status: 'rejected',
        email: normalizedEmail,
        domain,
        homeUniversityId: null,
        campusId: null,
        accessMode: 'guest',
        affiliationType: null,
        availableDestinations: [],
        recommendedNextScreen: 'email_not_supported',
      };
}

export function getCampusEntryRoute({
  classification,
  hasProfile,
}: {
  classification: CampusEmailClassification;
  hasProfile: boolean;
}) {
  if (classification.status === 'rejected') {
    return {
      recommendedNextScreen: 'email_not_supported' as const,
      campusId: null,
      accessMode: 'guest' as const,
    };
  }

  if (classification.status === 'not_ready') {
    return {
      recommendedNextScreen: 'campus_not_ready' as const,
      campusId: null,
      accessMode: 'waitlist' as const,
    };
  }

  if (!hasProfile) {
    return {
      recommendedNextScreen: 'campus_profile' as const,
      campusId: classification.campusId,
      accessMode: classification.accessMode,
    };
  }

  return {
    recommendedNextScreen: 'game' as const,
    campusId: classification.campusId,
    accessMode: classification.accessMode,
  };
}

export function isAcademicField(fieldId: string): fieldId is AcademicFieldId {
  return academicFields.some((field) => field.id === fieldId);
}
