/** Public, non-sensitive registry projection. The server remains the admission authority. */
export const TTOWN_ID = 'ttown' as const;
export const TTOWN_RUNTIME_UNIVERSITY_ID = 'thu_town' as const;
// Compatibility affiliation sentinel, never a school or an approved email domain.
export const INVITED_GUEST_AFFILIATION_ID = 'invited_guest' as const;
export function invitedGuestLabel(language: string) {
  return language.startsWith('zh') ? '受邀访客' : 'Invited guest';
}
export type SchoolAudience = 'student' | 'staff' | 'alumni' | 'mixed' | 'unknown';
export type PublicSchool = {
  schoolId: string;
  nameZh: string;
  nameEn: string;
  aliases: string[];
  registrationEnabled: boolean;
};
export type ApprovedSchoolDomain = {
  domain: string;
  schoolId: string;
  audience: string[];
  revision: number;
};
export type PublicSchoolRegistry = { schools: PublicSchool[]; domains: ApprovedSchoolDomain[] };
export function exactEmailDomain(email: string): string | null {
  const normalized = email.trim().toLowerCase();
  if (normalized.length > 254 || /[\s<>;,]/.test(normalized)) return null;
  const parts = normalized.split('@');
  if (
    parts.length !== 2 ||
    !parts[0] ||
    parts[0].length > 64 ||
    !/^[a-z0-9.!#$%&'*+\/=?^_`{|}~-]+$/i.test(parts[0]) ||
    parts[0].startsWith('.') ||
    parts[0].endsWith('.') ||
    parts[0].includes('..')
  )
    return null;
  const domain = parts[1];
  if (
    domain.length > 253 ||
    !domain.includes('.') ||
    !domain.split('.').every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label))
  )
    return null;
  return domain;
}
export function approvedDomainForEmail(email: string, registry?: PublicSchoolRegistry | null) {
  const domain = exactEmailDomain(email);
  if (!domain || !registry) return null;
  const mappings = registry.domains.filter((row) => row.domain === domain);
  if (mappings.length !== 1) return null;
  const row = mappings[0];
  return registry.schools.some(
    (school) => school.schoolId === row.schoolId && school.registrationEnabled,
  )
    ? row
    : null;
}
