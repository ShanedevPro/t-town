import type { RegistrationUniversityId } from './registrationUniversities';

// Archived research snapshot: the full-email registration form does not use this catalogue.
// Address suffixes, not mail server hostnames. This catalogue assists input;
// verified-email identity and admission remain the server's responsibility.
// Official evidence and intentional gaps: docs/design/entry-intro/integration-v1/email-domain-sources.md
export const registrationEmailDomains: Record<RegistrationUniversityId, readonly string[]> = {
  thu_town: ['mails.tsinghua.edu.cn', 'mail.tsinghua.edu.cn'],
  pku_town: ['stu.pku.edu.cn', 'pku.edu.cn', 'alumni.pku.edu.cn'],
  ruc: ['ruc.edu.cn', 'alu.ruc.edu.cn'],
  bnu: ['mail.bnu.edu.cn', 'bnu.edu.cn'],
  muc: ['muc.edu.cn'],
  ucas: ['mails.ucas.ac.cn', 'ucas.ac.cn', 'mails.ucas.edu.cn', 'ucas.edu.cn'],
  buaa: ['buaa.edu.cn'],
  bit: ['bit.edu.cn'],
  ustb: ['xs.ustb.edu.cn', 'ustb.edu.cn'],
  bupt: ['bupt.edu.cn'],
  bjtu: ['bjtu.edu.cn'],
  buct: ['mail.buct.edu.cn', 'buct.edu.cn', 'grad.buct.edu.cn'],
  cau: ['cau.edu.cn'],
  bjfu: ['bjfu.edu.cn'],
  cufe: ['email.cufe.edu.cn', 'cufe.edu.cn'],
  uibe: ['uibe.edu.cn'],
  cupl: ['cupl.edu.cn'],
  bfsu: ['bfsu.edu.cn'],
  blcu: ['stu.blcu.edu.cn', 'blcu.edu.cn'],
  cuc: ['cuc.edu.cn'],
  bjut: ['bjut.edu.cn'],
  cugb: ['email.cugb.edu.cn', 'cugb.edu.cn'],
  cumtb: ['student.cumtb.edu.cn', 'cumtb.edu.cn'],
  cup: ['student.cup.edu.cn', 'cup.edu.cn'],
  ncepu: ['ncepu.edu.cn'],
  ccmu: ['mail.ccmu.edu.cn', 'ccmu.edu.cn', 'xwh.ccmu.edu.cn', 'cimr.ccmu.edu.cn'],
  pumc: ['student.pumc.edu.cn', 'pumc.edu.cn'],
  bucm: ['bucm.edu.cn'],
  cnu: ['cnu.edu.cn'],
  bfa: ['bfa.edu.cn'],
  chntheatre: ['chntheatre.edu.cn'],
  cafa: ['cafa.edu.cn'],
  ccom: ['mail.ccom.edu.cn', 'ccom.edu.cn'],
  // No address format verified from a university-owned source. Keep full input.
  ccmusic: [],
  bda: ['bda.edu.cn'],
};

export function getRegistrationEmailDomains(id: RegistrationUniversityId | '') {
  return id ? registrationEmailDomains[id] : [];
}

export function splitRegistrationEmail(value: string) {
  const parts = value.trim().split('@');
  return {
    username: parts[0],
    domain: parts.length === 2 ? parts[1].toLowerCase() : '',
    complete: parts.length === 2,
  };
}

export function matchingRegistrationDomain(id: RegistrationUniversityId | '', value: string) {
  const parsed = splitRegistrationEmail(value);
  return parsed.complete && getRegistrationEmailDomains(id).includes(parsed.domain)
    ? parsed.domain
    : undefined;
}

export function emailAfterUniversityChange(value: string, id: RegistrationUniversityId) {
  if (!value.trim() || matchingRegistrationDomain(id, value)) return value.trim();
  const domain = getRegistrationEmailDomains(id)[0];
  // Retain a complete address when the new school's formats are unconfirmed.
  if (!domain) return value;
  return `${splitRegistrationEmail(value).username}@${domain}`;
}

export function registrationEmailFromInput(
  value: string,
  id: RegistrationUniversityId | '',
  domain: string,
) {
  const trimmed = value.trim();
  // Preserve pasted full addresses, including mismatches: never silently replace
  // their suffix. The component displays a mismatch and native validation blocks it.
  if (!trimmed || trimmed.includes('@') || !getRegistrationEmailDomains(id).length) return trimmed;
  return `${trimmed}@${domain}`;
}
