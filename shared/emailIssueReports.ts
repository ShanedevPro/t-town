import { getRegistrationUniversity } from './registrationUniversities';

export const EMAIL_ISSUE_NOTE_LIMIT = 1000;
export const EMAIL_ISSUE_SUPPORT_EMAIL = 'support@example.invalid';
export type EmailIssueInput = {
  universityId: string;
  domain: string;
  note: string;
  locale: 'zh' | 'en';
  requestId: string;
};
export type EmailIssueStatus = 'pending' | 'confirmed' | 'dismissed';

// Accept unknown institutional domains, including .ac.cn, without granting access.
export function normalizeEmailIssueInput(value: unknown): EmailIssueInput {
  if (!value || typeof value !== 'object') throw new Error('invalid_report');
  const input = value as Record<string, unknown>;
  if (
    typeof input.universityId !== 'string' ||
    (input.universityId !== '' && !getRegistrationUniversity(input.universityId))
  ) {
    throw new Error('invalid_report');
  }
  if (
    typeof input.domain !== 'string' ||
    typeof input.note !== 'string' ||
    typeof input.requestId !== 'string' ||
    !['zh', 'en'].includes(String(input.locale))
  ) {
    throw new Error('invalid_report');
  }
  const domain = input.domain.trim().toLowerCase();
  if (
    domain.length > 253 ||
    !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(domain) ||
    input.note.length > EMAIL_ISSUE_NOTE_LIMIT ||
    !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(input.requestId)
  ) {
    throw new Error('invalid_report');
  }
  return {
    universityId: input.universityId,
    domain,
    note: input.note.trim(),
    locale: input.locale as 'zh' | 'en',
    requestId: input.requestId.toLowerCase(),
  };
}
