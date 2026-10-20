import { exactEmailDomain, INVITED_GUEST_AFFILIATION_ID, type PublicSchoolRegistry } from '../../../shared/schoolRegistry';
import {
  classifyVerifiedEmail,
  type CampusEmailClassification,
} from '../../../convex/campus/entry';
import {
  getRegistrationUniversity,
  registrationUniversityForIdentity,
} from '../../../shared/registrationUniversities';

export type RegistrationEligibility = { eligible: boolean; homeUniversityId: string | null };
// Presentation check only. Verified registration and admission recheck on the server.
export function matchesRegistrationEligibility(
  email: string, schoolId: string, invitedEmail: boolean, result: RegistrationEligibility,
) {
  return Boolean(exactEmailDomain(email) && result.eligible &&
    (invitedEmail
      ? result.homeUniversityId === INVITED_GUEST_AFFILIATION_ID
      : getRegistrationUniversity(schoolId) && result.homeUniversityId === schoolId));
}

// This is a consistency check, not verification or a new domain allowlist.
// Unrecognized domains still go through the existing email and server gates.
export function validateRegistrationUniversity(
  id: string,
  email: string,
  registry?: PublicSchoolRegistry | null,
): 'required' | 'mismatch' | undefined {
  const selected = getRegistrationUniversity(id);
  if (!selected) return 'required';
  const classified = registrationUniversityForIdentity(
    classifyVerifiedEmail(email, registry).homeUniversityId,
  );
  if (classified && classified.id !== selected.id) return 'mismatch';
}

export type RegistrationEmailGateResult =
  | {
      accepted: true;
      email: string;
      classification: CampusEmailClassification;
    }
  | {
      accepted: false;
      email: string;
      reason: 'invalid_email' | 'unsupported_email';
    };

export function resolveRegistrationEmailGate(
  email: string,
  allowWaitlist = false,
  registry?: PublicSchoolRegistry | null,
): RegistrationEmailGateResult {
  const normalizedEmail = email.trim().toLowerCase();
  if (!hasBasicEmailShape(normalizedEmail)) {
    return { accepted: false, email: normalizedEmail, reason: 'invalid_email' };
  }

  const classification = classifyVerifiedEmail(normalizedEmail, registry);
  if (!allowWaitlist && classification.status !== 'supported') {
    return { accepted: false, email: normalizedEmail, reason: 'unsupported_email' };
  }

  return {
    accepted: true,
    email: classification.email,
    classification,
  };
}

function hasBasicEmailShape(email: string) {
  return Boolean(exactEmailDomain(email));
}
