import { ConvexError } from 'convex/values';
import { classifyVerifiedEmail, type CampusAffiliationType, type CampusId } from './entry';

export const BETA_SETTINGS_KEY = 'global';
export const BETA_PRIVACY_CONSENT_VERSION = 'beta-2026-09-16';
export const LEGACY_BETA_PRIVACY_CONSENT_VERSION = 'beta-2026-08-26';
export const BETA_APPLICATION_RATE_WINDOW_MS = 15 * 60 * 1000;
export const BETA_APPLICATION_RATE_LIMIT = 5;
export const BETA_RATE_LIMIT_RETENTION_MS = 24 * 60 * 60 * 1000;

export const betaFeatureInterests = [
  'npc_chat',
  'campus_governance',
  'social_square',
  'campus_world',
  'other',
] as const;

export const betaDiscoverySources = [
  'friend',
  'wechat_group',
  'moments',
  'xiaohongshu',
  'offline',
  'other',
] as const;

export const betaAvailabilityOptions = [
  'one_session',
  'two_three_sessions',
  'four_plus_sessions',
] as const;

export type BetaApplicationStatus =
  | 'submitted'
  | 'shortlisted'
  | 'approved'
  | 'not_selected'
  | 'withdrawn';

export type BetaApplicationInput = {
  email: string;
  departmentStage?: string;
  motivation: string;
  featureInterests: string[];
  wechatId?: string;
  participationIntent?: 'yes' | 'unsure';
  availability?: string;
  feedbackCommitment?: boolean;
  discoverySource?: string;
  discoverySourceOther?: string;
  featureInterestOther?: string;
  privacyConsentVersion: string;
  website?: string;
};

export type ValidatedBetaApplication = {
  email: string;
  universityId: CampusId;
  affiliationType: CampusAffiliationType;
  departmentStage?: string;
  motivation: string;
  featureInterests: string[];
  wechatId?: string;
  participationIntent?: 'yes' | 'unsure';
  availability?: string;
  feedbackCommitment?: true;
  discoverySource?: string;
  discoverySourceOther?: string;
  featureInterestOther?: string;
  privacyConsentVersion: string;
};

export type BetaSettings = {
  applicationsOpen: boolean;
  applicationRequired: boolean;
  invitationLimitEnabled: boolean;
  // Waitlist intake is stored next to the beta flags but never derived from them.
  waitlistOpen: boolean;
  currentCohort: string;
  totalCapacity: number;
  thuCapacity: number;
  pkuCapacity: number;
  inviteTtlDays: number;
  privacyConsentVersion: string;
};

export const defaultBetaSettings: BetaSettings = {
  applicationsOpen: false,
  applicationRequired: true,
  invitationLimitEnabled: true,
  waitlistOpen: false,
  currentCohort: 'beta-01',
  totalCapacity: 10,
  thuCapacity: 10,
  pkuCapacity: 0,
  inviteTtlDays: 7,
  privacyConsentVersion: BETA_PRIVACY_CONSENT_VERSION,
};

export function validateBetaApplication(input: BetaApplicationInput): ValidatedBetaApplication {
  if (input.website?.trim()) {
    throw new ConvexError('Unable to accept this application.');
  }

  const classification = classifyVerifiedEmail(input.email);
  if (
    classification.status !== 'supported' ||
    !classification.campusId ||
    !classification.affiliationType
  ) {
    throw new ConvexError(
      'Closed-beta applications currently require a supported Tsinghua campus email.',
    );
  }

  const featureInterests = [...new Set(input.featureInterests)];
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
  if (input.privacyConsentVersion !== BETA_PRIVACY_CONSENT_VERSION) {
    throw new ConvexError('Review and accept the current closed-beta privacy notice.');
  }
  if (input.participationIntent !== 'yes' && input.participationIntent !== 'unsure') {
    throw new ConvexError('Choose your participation intent.');
  }
  const wechatId = requiredText('WeChat ID', input.wechatId ?? '', 1, 80);
  if (/[\u0000-\u001f\u007f]/.test(wechatId)) {
    throw new ConvexError('WeChat ID must be a single line of text.');
  }
  const discoverySource = optionalText('Discovery source', input.discoverySource, 120);
  if (
    discoverySource &&
    !betaDiscoverySources.includes(discoverySource as (typeof betaDiscoverySources)[number])
  ) {
    throw new ConvexError('Choose a valid discovery source.');
  }
  const featureInterestOther = optionalText('Other feature', input.featureInterestOther, 200);
  const discoverySourceOther = optionalText(
    'Other discovery source',
    input.discoverySourceOther,
    120,
  );

  return {
    email: classification.email,
    universityId: classification.campusId,
    affiliationType: classification.affiliationType,
    departmentStage: optionalText('School, department, or stage', input.departmentStage, 80),
    motivation: requiredText('Application reason', input.motivation, 0, 500),
    featureInterests,
    participationIntent: input.participationIntent,
    wechatId,
    discoverySource,
    ...(featureInterests.includes('other') && featureInterestOther ? { featureInterestOther } : {}),
    ...(discoverySource === 'other' && discoverySourceOther ? { discoverySourceOther } : {}),
    privacyConsentVersion: input.privacyConsentVersion,
  };
}

export function isSupportedBetaPrivacyVersion(version: string) {
  return (
    version === BETA_PRIVACY_CONSENT_VERSION ||
    version === 'beta-2026-09-14' ||
    version === LEGACY_BETA_PRIVACY_CONSENT_VERSION
  );
}

export function isAcceptedBetaPrivacyVersion(submitted: string, configured: string) {
  // Retain known stored settings; new submissions must accept the current notice.
  // An unknown administrator-configured version must still fail closed.
  return submitted === BETA_PRIVACY_CONSENT_VERSION && isSupportedBetaPrivacyVersion(configured);
}

export function validateBetaSettings(
  input: Omit<
    BetaSettings,
    'applicationRequired' | 'invitationLimitEnabled' | 'waitlistOpen'
  > & {
    applicationRequired?: boolean;
    invitationLimitEnabled?: boolean;
    waitlistOpen?: boolean;
  },
): BetaSettings {
  const currentCohort = requiredText('Cohort', input.currentCohort, 1, 40);
  const privacyConsentVersion = requiredText(
    'Privacy consent version',
    input.privacyConsentVersion,
    1,
    80,
  );
  const totalCapacity = requireInteger('Total capacity', input.totalCapacity, 1, 10_000);
  const thuCapacity = requireInteger('THU capacity', input.thuCapacity, 0, 10_000);
  const pkuCapacity = requireInteger('PKU capacity', input.pkuCapacity, 0, 10_000);
  const inviteTtlDays = requireInteger('Invite lifetime', input.inviteTtlDays, 1, 90);
  const applicationRequired = input.applicationRequired ?? true;
  const invitationLimitEnabled = input.invitationLimitEnabled ?? true;
  const waitlistOpen = input.waitlistOpen ?? false;
  if (invitationLimitEnabled && thuCapacity + pkuCapacity < totalCapacity) {
    throw new ConvexError('Per-school capacity must cover the total beta capacity.');
  }
  return {
    applicationsOpen: input.applicationsOpen,
    applicationRequired,
    invitationLimitEnabled,
    waitlistOpen,
    currentCohort,
    totalCapacity,
    thuCapacity,
    pkuCapacity,
    inviteTtlDays,
    privacyConsentVersion,
  };
}

export function assertBetaApplicationReviewTransition(
  currentStatus: BetaApplicationStatus,
  nextStatus: 'shortlisted' | 'not_selected' | 'withdrawn',
) {
  if (currentStatus === 'approved') {
    throw new ConvexError('An approved application must be managed through its invitation.');
  }
  if (currentStatus === 'withdrawn') {
    throw new ConvexError('A withdrawn application cannot be reviewed again.');
  }
  return nextStatus;
}

function requiredText(label: string, value: string, minLength: number, maxLength: number) {
  const normalized = value.trim();
  if (normalized.length < minLength || normalized.length > maxLength) {
    throw new ConvexError(`${label} must be between ${minLength} and ${maxLength} characters.`);
  }
  return normalized;
}

function optionalText(label: string, value: string | undefined, maxLength: number) {
  if (!value?.trim()) return undefined;
  return requiredText(label, value, 1, maxLength);
}

function requireInteger(label: string, value: number, min: number, max: number) {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new ConvexError(`${label} must be an integer between ${min} and ${max}.`);
  }
  return value;
}
