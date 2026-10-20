import content from '../../data/production-starter-content.json';

export const CONTENT = content;
export const BATCH_ID = 'signal-starter-production-20261010-v1';
export const PAYLOAD_SHA256 = 'cdc77f9909052b3bfea1f76c82bec977dfa9f77eb432b0e3cc00896829cac36b';
export const TOKEN_PREFIX = `preset:${BATCH_ID}:`;
export const presetToken = (key: string) => TOKEN_PREFIX + key;

export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonicalJson).join(',') + ']';
  if (value && typeof value === 'object') {
    const row = value as Record<string, unknown>;
    return '{' + Object.keys(row).sort().map(key => JSON.stringify(key) + ':' + canonicalJson(row[key])).join(',') + '}';
  }
  return JSON.stringify(value);
}

export async function assertPinnedContent() {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonicalJson(CONTENT)));
  const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  if (hash !== PAYLOAD_SHA256 || CONTENT.batchId !== BATCH_ID ||
    CONTENT.cards.length !== 12 || CONTENT.posts.length !== 10 || CONTENT.replies.length !== 10)
    throw new Error('Production starter content fingerprint mismatch.');
}
