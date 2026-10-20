import { ConvexError } from 'convex/values';
import type { Doc } from '../_generated/dataModel';
import { betaDiscoverySources, betaFeatureInterests } from './betaApplications';
import { approvedDomainForEmail, type PublicSchoolRegistry } from '../../shared/schoolRegistry';

export const WAITLIST_PRIVACY_VERSION = 'waitlist-2026-09-21';
export const WAITLIST_SUBMISSION_RATE_WINDOW_MS = 15 * 60 * 1000;
export const WAITLIST_SUBMISSION_RATE_LIMIT = 5;
export const WAITLIST_CANARY_ENV_VAR = 'TTOWN_WAITLIST_CANARY_EMAIL';
export const UNKNOWN_HOME_UNIVERSITY_ID = 'unknown';

export type WaitlistSchool = {
  id: string;
  nameZh: string;
  nameEn: string;
};

export type WaitlistSchoolVerification = 'recognized' | 'pending' | 'verified';

export type WaitlistStatus = 'requested' | 'waitlisted' | 'completed' | 'withdrawn';

export type WaitlistRecord = Doc<'campusRequests'>;

// Compatibility-only waitlist recognition uses the managed registry too.
// Pending candidates never become a verified school association here.
export function recognizeWaitlistSchool(
  email: string,
  registry?: PublicSchoolRegistry,
): WaitlistSchool | null {
  const mapping = approvedDomainForEmail(email, registry);
  const school = registry?.schools.find((row) => row.schoolId === mapping?.schoolId);
  return school ? { id: school.schoolId, nameZh: school.nameZh, nameEn: school.nameEn } : null;
}
export function findWaitlistSchoolByName(
  name: string | undefined,
  registry?: PublicSchoolRegistry,
): WaitlistSchool | null {
  const normalized = name?.trim().toLowerCase();
  if (!normalized) return null;
  const school = registry?.schools.find((row) =>
    [row.nameZh, row.nameEn, ...row.aliases].some((label) => label.toLowerCase() === normalized),
  );
  return school ? { id: school.schoolId, nameZh: school.nameZh, nameEn: school.nameEn } : null;
}
export function isApprovedSchoolEmail(email: string, registry?: PublicSchoolRegistry) {
  return Boolean(approvedDomainForEmail(email, registry));
}
// Retained export for old tools; this no longer defines a THU-only policy.
export const isTsinghuaEmail = isApprovedSchoolEmail;

export function isWaitlistCanaryEmail(
  email: string,
  env: Record<string, string | undefined> = process.env,
) {
  const canary = env[WAITLIST_CANARY_ENV_VAR]?.trim().toLowerCase();
  if (!canary) return false;
  const normalized = email.trim().toLowerCase();
  return Boolean(normalized) && normalized === canary;
}

// The canary is an exact-address admission test only. It never widens any other
// permission and never matches a domain, prefix, or display variant.
export function isWaitlistIntakeOpen(
  settings: { waitlistOpen?: boolean },
  email: string,
  env: Record<string, string | undefined> = process.env,
) {
  return settings.waitlistOpen === true || isWaitlistCanaryEmail(email, env);
}

export function hasWaitlistEmailShape(email: string) {
  const normalized = email.trim().toLowerCase();
  const parts = normalized.split('@');
  return (
    normalized.length <= 254 &&
    !/[\s<>;,]/.test(normalized) &&
    parts.length === 2 &&
    Boolean(parts[0]) &&
    Boolean(parts[1]) &&
    parts[1].includes('.')
  );
}

export type WaitlistSubmissionInput = {
  schoolName: string;
  featureInterests: string[];
  featureInterestOther?: string;
  motivation?: string;
  wechatId?: string;
  discoverySource?: string;
  discoverySourceOther?: string;
  privacyConsentVersion: string;
};

export type ValidatedWaitlistSubmission = {
  homeUniversityId: string;
  schoolName: string;
  schoolVerification: Exclude<WaitlistSchoolVerification, 'verified'>;
  featureInterests: string[];
  featureInterestOther?: string;
  motivation?: string;
  wechatId?: string;
  discoverySource?: string;
  discoverySourceOther?: string;
  privacyConsentVersion: string;
};

// Server-side form validation. The email is taken from the verified identity and
// is never an argument, so a caller cannot claim a school it does not own.
export function validateWaitlistSubmission(
  input: WaitlistSubmissionInput,
  verifiedEmail: string,
  registry?: PublicSchoolRegistry,
): ValidatedWaitlistSubmission {
  if (input.privacyConsentVersion !== WAITLIST_PRIVACY_VERSION) {
    throw new ConvexError('Review and accept the current waitlist privacy notice.');
  }

  if (input.featureInterests.length > betaFeatureInterests.length)
    throw new ConvexError('Too many feature options.');
  if (input.schoolName.length > 100)
    throw new ConvexError('School name must be at most 100 characters.');
  const featureInterests = [...new Set(input.featureInterests ?? [])];
  if (
    featureInterests.length === 0 ||
    featureInterests.length > betaFeatureInterests.length ||
    featureInterests.some(
      (interest) =>
        !betaFeatureInterests.includes(interest as (typeof betaFeatureInterests)[number]),
    )
  ) {
    throw new ConvexError('Choose at least one valid feature to test.');
  }

  const featureInterestOther = optionalText('Other feature', input.featureInterestOther, 100);
  if (featureInterests.includes('other') && !featureInterestOther) {
    throw new ConvexError('Describe the feature you want to test.');
  }

  const motivation = optionalText('Motivation', input.motivation, 300);
  const wechatId = optionalText('WeChat ID', input.wechatId, 80);
  if (wechatId && /[\u0000-\u001f\u007f]/.test(wechatId)) {
    throw new ConvexError('WeChat ID must be a single line of text.');
  }

  const discoverySource = optionalText('Discovery source', input.discoverySource, 120);
  if (
    discoverySource &&
    !betaDiscoverySources.includes(discoverySource as (typeof betaDiscoverySources)[number])
  ) {
    throw new ConvexError('Choose a valid discovery source.');
  }
  const discoverySourceOther = optionalText(
    'Other discovery source',
    input.discoverySourceOther,
    120,
  );

  if (discoverySource === 'other' && !discoverySourceOther)
    throw new ConvexError('Describe the discovery source.');

  // A recognized school is always server-derived; the submitted name is ignored
  // so it cannot contradict the verified domain. An unrecognized domain — even a
  // valid `.edu` one — stays pending review under the applicant's own wording.
  const knownSchool = recognizeWaitlistSchool(verifiedEmail, registry);
  const school = knownSchool
    ? {
        homeUniversityId: knownSchool.id,
        schoolName: knownSchool.nameZh,
        schoolVerification: 'recognized' as const,
      }
    : {
        homeUniversityId: UNKNOWN_HOME_UNIVERSITY_ID,
        schoolName: requiredText('School name', input.schoolName, 1, 100),
        schoolVerification: 'pending' as const,
      };

  return {
    ...school,
    featureInterests,
    ...(featureInterests.includes('other') && featureInterestOther ? { featureInterestOther } : {}),
    ...(motivation ? { motivation } : {}),
    ...(wechatId ? { wechatId } : {}),
    ...(discoverySource ? { discoverySource } : {}),
    ...(discoverySource === 'other' && discoverySourceOther ? { discoverySourceOther } : {}),
    privacyConsentVersion: input.privacyConsentVersion,
  };
}

export function canSubmitWaitlist({
  intakeOpen,
  supportedCampusEmail,
  record,
}: {
  intakeOpen: boolean;
  supportedCampusEmail: boolean;
  record: WaitlistRecord | null;
}) {
  if (supportedCampusEmail) return false;
  if (!record) return intakeOpen;
  // An existing applicant keeps editing or withdrawing while intake is closed; a
  // withdrawn record only comes back when intake reopens.
  return record.status === 'withdrawn' ? intakeOpen : true;
}

// Owner-facing projection: review notes and reviewer identity stay server-side.
export function sanitizeWaitlistRecordForOwner(record: WaitlistRecord) {
  return {
    _id: record._id,
    status: record.status,
    homeUniversityId: record.homeUniversityId,
    verifiedEmailDomain: record.verifiedEmailDomain,
    schoolVerification: record.schoolVerification,
    schoolName: record.schoolName,
    featureInterests: record.featureInterests,
    featureInterestOther: record.featureInterestOther,
    motivation: record.motivation,
    wechatId: record.wechatId,
    discoverySource: record.discoverySource,
    discoverySourceOther: record.discoverySourceOther,
    privacyConsentVersion: record.privacyConsentVersion,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    withdrawnAt: record.withdrawnAt,
  };
}

export type WaitlistRateWindow = {
  rateWindowStartedAt: number;
  rateWindowCount: number;
};

// Pure window accounting so the caller can persist it with the same write that
// stores the answers. Withdrawals never call this and stay available.
export function nextWaitlistRateWindow(
  record: Pick<WaitlistRecord, 'rateWindowStartedAt' | 'rateWindowCount'> | null,
  now: number,
): WaitlistRateWindow {
  const startedAt = record?.rateWindowStartedAt;
  if (startedAt === undefined || startedAt <= now - WAITLIST_SUBMISSION_RATE_WINDOW_MS) {
    return { rateWindowStartedAt: now, rateWindowCount: 1 };
  }
  const count = record?.rateWindowCount ?? 0;
  if (count >= WAITLIST_SUBMISSION_RATE_LIMIT) {
    throw new ConvexError('Too many waitlist updates were submitted. Please try again later.');
  }
  return { rateWindowStartedAt: startedAt, rateWindowCount: count + 1 };
}

export function normalizeAdminWaitlistNote(note: string | undefined) {
  if (!note?.trim()) return undefined;
  const normalized = note.trim();
  if (normalized.length > 500) throw new ConvexError('Internal note is too long.');
  return normalized;
}

export function normalizeAdminWaitlistSchoolName(name: string | undefined) {
  if (!name?.trim()) return undefined;
  return requiredText('School name', name, 1, 100);
}

function requiredText(label: string, value: string, minLength: number, maxLength: number) {
  if (value.length > maxLength) throw new ConvexError(`${label} is too long.`);
  const normalized = value.trim();
  if (normalized.length < minLength || normalized.length > maxLength) {
    throw new ConvexError(`${label} must be between ${minLength} and ${maxLength} characters.`);
  }
  return normalized;
}

function optionalText(label: string, value: string | undefined, maxLength: number) {
  if (value && value.length > maxLength) throw new ConvexError(`${label} is too long.`);
  if (!value?.trim()) return undefined;
  return requiredText(label, value, 1, maxLength);
}
