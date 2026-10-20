// Test fixture mirrors reviewed import decisions; never used as runtime authority.
import { reviewedDomainSeed } from '../convex/schoolRegistry/seed';
import { registrationUniversities } from './registrationUniversities';
import type { PublicSchoolRegistry } from './schoolRegistry';
export const reviewedRegistryFixture: PublicSchoolRegistry = {
  schools: registrationUniversities.map((s) => ({
    schoolId: s.id,
    nameZh: s.zh,
    nameEn: s.en,
    aliases: [...s.aliases],
    registrationEnabled: true,
  })),
  domains: reviewedDomainSeed
    .filter((d) => d.status === 'approved' && d.associationStatus === 'direct')
    .map((d) => ({
      domain: d.domain,
      schoolId: d.schoolId,
      audience: [...d.audience],
      revision: 1,
    })),
};
