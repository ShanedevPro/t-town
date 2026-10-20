import type { CampusIssueDraftInput } from '../../campusIssueDraft';
export type LocalSocialDraft = {
  category: 'buddy' | 'interest' | 'career' | 'new_friends';
  title: string;
  body: string;
  tags: string[];
  availability: string;
};
export const nativeDraftKey = (account: string, campus: string, kind: 'social' | 'issue') =>
  `ttown:draft:v2:${account}:${campus}:${kind}`;
export function readLocalDraft<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') as T | null;
  } catch {
    return null;
  }
}
export function writeLocalDraft(key: string, value: unknown) {
  try {
    const encoded = JSON.stringify(value);
    localStorage.setItem(key, encoded);
    return localStorage.getItem(key) === encoded;
  } catch {
    return false;
  }
}
export function removeLocalDraft(key: string) {
  try {
    localStorage.removeItem(key);
  } catch {
    /* Public actions stay usable. */
  }
}
export function isSocialDraft(value: unknown): value is LocalSocialDraft {
  if (!value || typeof value !== 'object') return false;
  const d = value as LocalSocialDraft;
  return (
    ['buddy', 'interest', 'career', 'new_friends'].includes(d.category) &&
    typeof d.title === 'string' &&
    d.title.length <= 24 &&
    typeof d.body === 'string' &&
    d.body.length <= 180 &&
    Array.isArray(d.tags) &&
    d.tags.length <= 3 &&
    d.tags.every((t) => typeof t === 'string' && t.length < 100) &&
    typeof d.availability === 'string' &&
    d.availability.length < 100
  );
}
export function isIssueDraft(value: unknown): value is CampusIssueDraftInput {
  if (!value || typeof value !== 'object') return false;
  const d = value as CampusIssueDraftInput;
  return (
    typeof d.title === 'string' &&
    d.title.length <= 80 &&
    typeof d.description === 'string' &&
    d.description.length <= 600 &&
    ['student_life', 'academic', 'operations', 'research', 'external', 'general'].includes(
      d.category,
    ) &&
    typeof d.sourceSessionId === 'string' &&
    !!d.sourceSessionId &&
    typeof d.sponsorNpcName === 'string' &&
    typeof d.sponsorNpcRole === 'string'
  );
}
