import type { PublicSchoolRegistry } from '../../../shared/schoolRegistry';
import { resolveRegistrationEmailGate, validateRegistrationUniversity } from './registrationGate';

// Use the same classifier as registration, not the provisional research catalogue.
export function shouldOfferRegistrationEmailReport(
  email: string,
  university: string = '',
  registry?: PublicSchoolRegistry | null,
) {
  const result = resolveRegistrationEmailGate(email, true, registry);
  if (!result.accepted) return false;
  if (validateRegistrationUniversity(university, email, registry) === 'mismatch') return true;
  if (result.classification.status === 'supported') return false;
  // A recognized, intentionally closed campus is not a missing email suffix.
  return true;
}
