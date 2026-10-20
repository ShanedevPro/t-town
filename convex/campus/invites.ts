import type { DatabaseReader, DatabaseWriter } from '../_generated/server';
import { ConvexError } from 'convex/values';
import { defaultBetaSettings, type BetaSettings } from './betaApplications';
import { isUniversityOpenForEntry } from './config';

export type CampusInviteStatus =
  | 'not_required'
  | 'invited'
  | 'used'
  | 'expired'
  | 'revoked'
  | 'not_invited';

export type CampusInviteAccess = {
  allowed: boolean;
  status: CampusInviteStatus;
};

// Explicit attribution for admissions consumed while the beta application gate
// is disabled. No invitation email is ever sent for these records.
export const OPEN_REGISTRATION_INVITED_BY = 'system:open-registration';

export function normalizeInviteEmail(email: string) {
  return email.trim().toLowerCase();
}

// Open registration admits verified identities without a questionnaire or a
// manual approval, but it never bypasses a revocation, a campus mismatch, or
// an invitation bound to a different account.
function isOpenRegistrationEnabled(settings: BetaSettings, universityId: string) {
  return !settings.applicationRequired && isUniversityOpenForEntry(universityId);
}

function inviteIdentityMatches(
  invite: { tokenIdentifier?: string },
  tokenIdentifier: string,
) {
  return !invite.tokenIdentifier || invite.tokenIdentifier === tokenIdentifier;
}

export async function readCampusInviteAccess(
  db: DatabaseReader,
  email: string,
  universityId: string,
  tokenIdentifier: string,
): Promise<CampusInviteAccess> {
  const [invite, settings] = await Promise.all([
    db
      .query('campusBetaInvites')
      .withIndex('byEmail', (q) => q.eq('email', normalizeInviteEmail(email)))
      .unique(),
    readBetaSettings(db),
  ]);
  const openRegistration = isOpenRegistrationEnabled(settings, universityId);

  if (!invite) {
    return openRegistration
      ? { allowed: true, status: 'not_required' }
      : { allowed: false, status: 'not_invited' };
  }
  if (invite.universityId !== universityId) {
    return { allowed: false, status: 'not_invited' };
  }
  if (invite.status === 'expired' || isUnactivatedInviteExpired(invite)) {
    // An expired invitation may self-enroll during open registration when the
    // identity still matches; the admission is persisted by consumeCampusInvite.
    if (openRegistration && inviteIdentityMatches(invite, tokenIdentifier)) {
      return { allowed: true, status: 'not_required' };
    }
    return { allowed: false, status: 'expired' };
  }
  if (invite.status === 'revoked') {
    return { allowed: false, status: 'revoked' };
  }
  if (invite.tokenIdentifier && invite.tokenIdentifier !== tokenIdentifier) {
    return { allowed: false, status: 'not_invited' };
  }
  return { allowed: true, status: invite.status };
}

export async function consumeCampusInvite(
  db: DatabaseWriter,
  email: string,
  universityId: string,
  tokenIdentifier: string,
  now = Date.now(),
) {
  const normalizedEmail = normalizeInviteEmail(email);
  const [invite, settings] = await Promise.all([
    db
      .query('campusBetaInvites')
      .withIndex('byEmail', (q) => q.eq('email', normalizedEmail))
      .unique(),
    readBetaSettings(db),
  ]);
  const openRegistration = isOpenRegistrationEnabled(settings, universityId);

  if (!invite) {
    if (!openRegistration) return false;
    // Durable admission for open registration: a used record survives the gate
    // being re-enabled. No email is queued and no application status changes.
    await db.insert('campusBetaInvites', {
      email: normalizedEmail,
      universityId,
      status: 'used',
      tokenIdentifier,
      invitedBy: OPEN_REGISTRATION_INVITED_BY,
      cohort: settings.currentCohort,
      usedAt: now,
      createdAt: now,
      updatedAt: now,
    });
    return true;
  }
  if (invite.universityId !== universityId || invite.status === 'revoked') {
    return false;
  }
  if (invite.status === 'expired' || isUnactivatedInviteExpired(invite, now)) {
    if (!openRegistration || !inviteIdentityMatches(invite, tokenIdentifier)) {
      if (isUnactivatedInviteExpired(invite, now)) {
        await db.patch(invite._id, {
          status: 'expired',
          expiredAt: invite.expiresAt ?? now,
          updatedAt: now,
        });
      }
      return false;
    }
    await db.patch(invite._id, {
      status: 'used',
      tokenIdentifier,
      expiredAt: undefined,
      usedAt: now,
      updatedAt: now,
    });
    return true;
  }
  if (invite.status === 'used') {
    return invite.tokenIdentifier === tokenIdentifier;
  }
  if (invite.tokenIdentifier && invite.tokenIdentifier !== tokenIdentifier) {
    return false;
  }
  await db.patch(invite._id, {
    status: 'used',
    tokenIdentifier,
    applicationId: invite.tokenIdentifier ? invite.applicationId : undefined,
    usedAt: invite.usedAt ?? now,
    updatedAt: now,
  });
  return true;
}

export function isUnactivatedInviteExpired(
  invite: { status: string; expiresAt?: number },
  now = Date.now(),
) {
  return invite.status === 'invited' && invite.expiresAt !== undefined && invite.expiresAt <= now;
}

export async function readBetaSettings(db: DatabaseReader): Promise<BetaSettings> {
  const settings = await db
    .query('campusBetaSettings')
    .withIndex('byKey', (q) => q.eq('key', 'global'))
    .unique();
  if (!settings) return defaultBetaSettings;
  return {
    applicationsOpen: settings.applicationsOpen,
    applicationRequired: settings.applicationRequired ?? true,
    invitationLimitEnabled: settings.invitationLimitEnabled ?? true,
    waitlistOpen: settings.waitlistOpen ?? false,
    currentCohort: settings.currentCohort,
    totalCapacity: settings.totalCapacity,
    thuCapacity: settings.thuCapacity,
    pkuCapacity: settings.pkuCapacity,
    inviteTtlDays: settings.inviteTtlDays,
    privacyConsentVersion: settings.privacyConsentVersion,
  };
}

export async function readActiveInviteCounts(db: DatabaseReader, now = Date.now()) {
  const [invited, used] = await Promise.all([
    db
      .query('campusBetaInvites')
      .withIndex('byStatus', (q) => q.eq('status', 'invited'))
      .collect(),
    db
      .query('campusBetaInvites')
      .withIndex('byStatus', (q) => q.eq('status', 'used'))
      .collect(),
  ]);
  const active = [...invited.filter((invite) => !isUnactivatedInviteExpired(invite, now)), ...used];
  return {
    total: active.length,
    thu: active.filter((invite) => invite.universityId === 'thu_town').length,
    pku: active.filter((invite) => invite.universityId === 'pku_town').length,
  };
}

export async function assertInviteCapacity(
  db: DatabaseReader,
  universityId: string,
  additionalSeats: number,
  now = Date.now(),
) {
  const settings = await readBetaSettings(db);
  const counts = settings.invitationLimitEnabled
    ? await readActiveInviteCounts(db, now)
    : { total: 0, thu: 0, pku: 0 };
  assertInviteCapacitySnapshot(settings, counts, universityId, additionalSeats);
  return settings;
}

export function assertInviteCapacitySnapshot(
  settings: BetaSettings,
  counts: { total: number; thu: number; pku: number },
  universityId: string,
  additionalSeats: number,
) {
  if (!isUniversityOpenForEntry(universityId)) {
    throw new ConvexError('This campus is not open for beta invitations.');
  }
  if (!settings.invitationLimitEnabled) return;
  if (counts.total + additionalSeats > settings.totalCapacity) {
    throw new ConvexError('The current closed-beta capacity is full.');
  }
  const universityCount = universityId === 'thu_town' ? counts.thu : counts.pku;
  const universityCapacity =
    universityId === 'thu_town' ? settings.thuCapacity : settings.pkuCapacity;
  if (universityCount + additionalSeats > universityCapacity) {
    throw new ConvexError('The current closed-beta capacity for this university is full.');
  }
}
