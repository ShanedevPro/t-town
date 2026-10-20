import { normalizeRecipientForQuota } from './clerkEmail';

// Keep the previous value only while persisted quota/replay records still need
// it. Retirement must check those records, including pending deletion events.
export function readPreviousInternalSecret(
  name: 'TTOWN_EMAIL_FINGERPRINT_SECRET',
  current: string,
  env: Record<string, string | undefined> = process.env,
) {
  const previous = env[`${name}_PREVIOUS`];
  if (
    previous !== undefined &&
    (previous.length < 32 || previous.trim() !== previous || previous === current)
  ) {
    throw new Error('Invalid previous internal secret configuration.');
  }
  return previous;
}

export async function emailFingerprintGeneration(key = readEmailFingerprintKey()) {
  const bytes = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`ttown-fingerprint-generation-v1\0${key}`),
  );
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function assertEmailFingerprintGeneration(generation?: string) {
  // Older actions may still be running during deployment. Once rotation starts,
  // force them to retry instead of writing another old-generation record.
  if (generation === undefined && process.env.TTOWN_EMAIL_FINGERPRINT_SECRET_PREVIOUS === undefined)
    return;
  const key = readEmailFingerprintKey();
  readPreviousInternalSecret('TTOWN_EMAIL_FINGERPRINT_SECRET', key);
  if (generation !== (await emailFingerprintGeneration(key)))
    throw new Error('Email fingerprint configuration changed; retry the event.');
}

// Pin this key before rotating the webhook signature. Existing quota and replay
// rows must keep the same identity across a change of transport credentials.
export function readEmailFingerprintKey(env: Record<string, string | undefined> = process.env) {
  const dedicatedKey = env.TTOWN_EMAIL_FINGERPRINT_SECRET;
  const key = dedicatedKey ?? env.CLERK_WEBHOOK_SIGNING_SECRET;
  if (!key || key.trim() !== key || (dedicatedKey !== undefined && key.length < 32)) {
    throw new Error('Email fingerprint key is not configured correctly.');
  }
  return key;
}

export async function recipientFingerprint(recipient: string, fingerprintKey: string) {
  const quotaRecipient = normalizeRecipientForQuota(recipient);
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(fingerprintKey),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const digest = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(`ttown-email-recipient-v1\0${quotaRecipient}`),
  );
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
