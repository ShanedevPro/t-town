import {
  classifyVerifiedEmail,
  getCampusEntryRoute,
  type CampusAccessMode,
  type CampusDestination,
  type CampusEntryScreen,
  type CampusEmailClassification,
  type CampusId,
} from './entry';
import { type CampusProfileRecord } from './campusProfile';
import type { CampusInviteAccess, CampusInviteStatus } from './invites';
import { getUniversityLaunchStatus, isUniversityOpenForEntry } from './config';

export type ActivationWaitingReason =
  | 'invitation_code' | 'capacity_full' | 'capacity_review_required' | 'activation_required';

export type CampusEntryState = {
  isAuthenticated: boolean;
  tokenIdentifier: string | null;
  verifiedEmail: string | null;
  classification: CampusEmailClassification | null;
  profile: CampusProfileRecord | null;
  recommendedNextScreen: CampusEntryScreen;
  campusId: CampusId | null;
  accessMode: CampusAccessMode;
  availableDestinations: CampusDestination[];
  inviteStatus: CampusInviteStatus;
  betaStatus?: 'waiting' | 'registration_required';
  invitationCodeRequired?: boolean;
  activationWaitingReason?: ActivationWaitingReason;
};

export type CampusRequestRecord = {
  tokenIdentifier: string;
  verifiedEmail: string;
  verifiedEmailDomain: string;
  homeUniversityId: string;
  status: 'requested';
  createdAt: number;
  updatedAt: number;
};

export function buildCampusEntryState({
  tokenIdentifier,
  verifiedEmail,
  profile,
  inviteAccess = { allowed: true, status: 'not_required' },
  waitlistScreen = false,
  classification: suppliedClassification,
}: {
  tokenIdentifier: string | null;
  verifiedEmail: string | null;
  profile: CampusProfileRecord | null;
  inviteAccess?: CampusInviteAccess;
  // Opt-in only: the pure helper keeps its legacy `campus_not_ready` contract so
  // existing callers and tests are unchanged unless they ask for the waitlist UI.
  waitlistScreen?: boolean;
  classification?: CampusEmailClassification;
}): CampusEntryState {
  if (!tokenIdentifier || !verifiedEmail) {
    return {
      isAuthenticated: false,
      tokenIdentifier: null,
      verifiedEmail: null,
      classification: null,
      profile: null,
      recommendedNextScreen: 'landing',
      campusId: null,
      accessMode: 'guest',
      availableDestinations: [],
      inviteStatus: inviteAccess.status,
    };
  }

  const classification = suppliedClassification ?? classifyVerifiedEmail(verifiedEmail);
  if (waitlistScreen && classification.status !== 'supported') {
    // A verified non-THU identity always reaches the waitlist state, even while
    // intake is closed, so it can still view or withdraw its own record. It never
    // receives a campus destination or a profile.
    return {
      isAuthenticated: true,
      tokenIdentifier,
      verifiedEmail: classification.email,
      classification,
      profile: null,
      recommendedNextScreen: 'waitlist',
      campusId: null,
      accessMode: 'waitlist',
      availableDestinations: [],
      inviteStatus: inviteAccess.status,
    };
  }
  if (classification.status === 'supported' && !inviteAccess.allowed) {
    return {
      isAuthenticated: true,
      tokenIdentifier,
      verifiedEmail: classification.email,
      classification,
      profile,
      recommendedNextScreen: 'visitor',
      campusId: classification.campusId,
      accessMode: 'visitor',
      availableDestinations: classification.campusId
        ? [{ campusId: classification.campusId, accessMode: 'visitor' }]
        : [],
      inviteStatus: inviteAccess.status,
    };
  }
  const route = getCampusEntryRoute({ classification, hasProfile: Boolean(profile) });

  return {
    isAuthenticated: true,
    tokenIdentifier,
    verifiedEmail: classification.email,
    classification,
    profile,
    recommendedNextScreen: route.recommendedNextScreen,
    campusId: route.campusId,
    accessMode: route.accessMode,
    availableDestinations: classification.availableDestinations,
    inviteStatus: inviteAccess.status,
  };
}

export function buildCampusRequestRecord({
  tokenIdentifier,
  verifiedEmail,
  now,
}: {
  tokenIdentifier: string;
  verifiedEmail: string;
  now: number;
}): CampusRequestRecord {
  const normalizedTokenIdentifier = tokenIdentifier.trim();
  if (!normalizedTokenIdentifier) {
    throw new Error('Token identifier is required');
  }

  const classification = classifyVerifiedEmail(verifiedEmail);
  if (classification.status === 'supported') {
    throw new Error('Campus is already supported');
  }
  if (
    classification.homeUniversityId &&
    getUniversityLaunchStatus(classification.homeUniversityId) &&
    !isUniversityOpenForEntry(classification.homeUniversityId)
  ) {
    throw new Error('Campus is not accepting requests while it is coming soon');
  }
  if (classification.status === 'rejected' || !classification.homeUniversityId) {
    throw new Error('Education email is required');
  }

  return {
    tokenIdentifier: normalizedTokenIdentifier,
    verifiedEmail: classification.email,
    verifiedEmailDomain: classification.domain,
    homeUniversityId: classification.homeUniversityId,
    status: 'requested',
    createdAt: now,
    updatedAt: now,
  };
}
