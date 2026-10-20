import { requireBetaGrant } from '../betaAccess/gate';
import { ConvexError } from 'convex/values';
import type { DatabaseReader, DatabaseWriter } from '../_generated/server';
import type { CampusEmailClassification } from '../campus/entry';
import { classifyVerifiedEmail } from '../campus/entry';
import { exactEmailDomain, INVITED_GUEST_AFFILIATION_ID, type PublicSchoolRegistry } from '../../shared/schoolRegistry';
export async function publicRegistry(db: DatabaseReader): Promise<PublicSchoolRegistry> {
  const schools = await db.query('schools').collect();
  const domains = await db
    .query('schoolEmailDomains')
    .withIndex('byStatus', (q) => q.eq('status', 'approved'))
    .collect();
  return {
    schools: schools.map(({ schoolId, nameZh, nameEn, aliases, registrationEnabled }) => ({
      schoolId,
      nameZh,
      nameEn,
      aliases,
      registrationEnabled,
    })),
    domains: domains
      .filter((d) => d.schoolId && d.associationStatus === 'direct')
      .map((d) => ({
        domain: d.domain,
        schoolId: d.schoolId!,
        audience: d.audience,
        revision: d.revision,
      })),
  };
}
export async function classifyRegistryEmail(db: DatabaseReader, email: string) {
  return classifyVerifiedEmail(email, await publicRegistry(db));
}
export async function exactEmailInvitation(db: DatabaseReader, email: string) {
  const normalized = email.trim().toLowerCase();
  if (!exactEmailDomain(normalized)) return null;
  return db.query('townEmailInvitations').withIndex('byEmail', q => q.eq('email', normalized)).unique();
}
function invitedClassification(email: string): CampusEmailClassification {
  return {
    status: 'supported', email, domain: exactEmailDomain(email)!,
    homeUniversityId: INVITED_GUEST_AFFILIATION_ID,
    campusId: 'thu_town', accessMode: 'full', affiliationType: 'unknown',
    availableDestinations: [{ campusId: 'thu_town', accessMode: 'full' }],
    recommendedNextScreen: 'campus_profile',
  };
}
// School recognition remains separate: invitations never enter the public registry.
export async function classifyRegistrationEmail(db: DatabaseReader, email: string) {
  const classification = await classifyRegistryEmail(db, email);
  if (classification.status === 'supported') return classification;
  const invitation = await exactEmailInvitation(db, email);
  return invitation?.status === 'allowed' ? invitedClassification(classification.email) : classification;
}
export async function accountAccess(
  db: DatabaseReader,
  token: string,
  email: string,
): Promise<{
  classification: CampusEmailClassification;
  admitted: boolean;
  revoked: boolean;
  revision: number;
  invitationRevision?: number;
}> {
  const normalized = email.trim().toLowerCase();
  const [schoolClassification, invitation, admission, invites, accountInvites, deletion] = await Promise.all([
    classifyRegistryEmail(db, normalized),
    exactEmailInvitation(db, normalized),
    db
      .query('accountAdmissions')
      .withIndex('byAccount', (q) => q.eq('tokenIdentifier', token))
      .unique(),
    db
      .query('campusBetaInvites')
      .withIndex('byEmail', (q) => q.eq('email', normalized))
      .collect(),
    db
      .query('campusBetaInvites')
      .withIndex('byTokenIdentifier', (q) => q.eq('tokenIdentifier', token))
      .collect(),
    db
      .query('campusAccountDeletionJobs')
      .withIndex('byTokenIdentifier', (q) => q.eq('tokenIdentifier', token))
      .first(),
  ]);
  const registration = await db.query('townRegistrations').withIndex('byAccount', q => q.eq('tokenIdentifier', token)).unique();
  const invitationRequired =
    (admission?.verifiedEmail === normalized &&
      (admission.source === 'email_invitation' || admission.homeUniversityId === INVITED_GUEST_AFFILIATION_ID)) ||
    (registration?.verifiedEmail === normalized && registration.homeUniversityId === INVITED_GUEST_AFFILIATION_ID) ||
    (schoolClassification.status !== 'supported' && Boolean(invitation));
  const classification = invitationRequired && invitation?.status === 'allowed'
    ? invitedClassification(normalized) : schoolClassification;
  const revoked = registration?.accessStatus === 'revoked' ||
    admission?.status === 'revoked' ||
    [...invites, ...accountInvites].some((i) => i.status === 'revoked') ||
    Boolean(deletion && ['processing', 'failed', 'completed'].includes(deletion.status)) ||
    (invitationRequired && invitation?.status !== 'allowed');
  // A verified email change invalidates the snapshot, even if the old domain was approved.
  if (
    !revoked &&
    admission?.status === 'active' &&
    admission.verifiedEmail === normalized &&
    exactEmailDomain(normalized)
  ) {
    return {
      classification: {
        ...classification,
        status: 'supported',
        domain: admission.verifiedEmailDomain,
        homeUniversityId: invitationRequired ? INVITED_GUEST_AFFILIATION_ID : admission.homeUniversityId,
        campusId: 'thu_town',
        accessMode: 'full',
        affiliationType: classification.affiliationType ?? 'unknown',
        availableDestinations: [{ campusId: 'thu_town', accessMode: 'full' }],
        recommendedNextScreen: 'campus_profile',
      },
      admitted: true,
      revoked: false,
      revision: admission.approvedDomainRevision,
      invitationRevision: invitationRequired ? invitation?.revision : undefined,
    };
  }
  const domain = exactEmailDomain(normalized);
  const row = domain
    ? await db
        .query('schoolEmailDomains')
        .withIndex('byDomain', (q) => q.eq('domain', domain))
        .unique()
    : null;
  return { classification, admitted: false, revoked, revision: invitationRequired ? 0 : row?.revision ?? 0,
    invitationRevision: invitationRequired ? invitation?.revision : undefined };
}
export async function admitAccount(
  db: DatabaseWriter,
  token: string,
  email: string,
  selectedSchool?: string,
) {
  const access = await accountAccess(db, token, email);
  if (access.revoked) throw new ConvexError('Account access has been revoked.');
  if (access.classification.status !== 'supported' || !access.classification.homeUniversityId)
    throw new ConvexError('This education email is not approved. Report the domain for review.');
  if (selectedSchool && selectedSchool !== access.classification.homeUniversityId)
    throw new ConvexError('The selected school does not match the verified email.');
  await requireBetaGrant({db}, token, email);
  const existing = await db
    .query('accountAdmissions')
    .withIndex('byAccount', (q) => q.eq('tokenIdentifier', token))
    .unique();
  const now = Date.now();
  if (!access.admitted) {
    const data = {
      tokenIdentifier: token,
      townId: 'ttown' as const,
      verifiedEmail: access.classification.email,
      verifiedEmailDomain: access.classification.domain,
      homeUniversityId: access.classification.homeUniversityId,
      approvedDomainRevision: access.revision,
      admittedAt: existing?.admittedAt ?? now,
      status: 'active' as const,
      source: access.classification.homeUniversityId === INVITED_GUEST_AFFILIATION_ID
        ? 'email_invitation' as const : 'registration' as const,
      invitationRevision: access.invitationRevision,
      updatedAt: now,
    };
    if (existing) await db.patch(existing._id, data);
    else await db.insert('accountAdmissions', data);
  }
  return access.classification;
}
