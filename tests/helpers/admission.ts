import type { MutationCtx } from '../../convex/_generated/server';

// Existing player fixtures need an admission record after registration and beta
// activation became separate steps. This does not bypass any runtime gate.
export async function seedAdmission(
  db: MutationCtx['db'],
  tokenIdentifier: string,
  verifiedEmail: string,
  homeUniversityId = 'thu_town',
) {
  return db.insert('accountAdmissions', {
    tokenIdentifier, verifiedEmail, homeUniversityId, townId: 'ttown',
    verifiedEmailDomain: verifiedEmail.split('@')[1], approvedDomainRevision: 1,
    status: 'active', source: 'registration', admittedAt: Date.now(), updatedAt: Date.now(),
  });
}
