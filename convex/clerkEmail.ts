import type { EmailWebhookEvent } from '@clerk/backend/webhooks';
import { exactEmailDomain } from '../shared/schoolRegistry';

export const CLERK_EMAIL_TEMPLATE_IDS = ['verification_code', 'reset_password_code'] as const;
export const EMAIL_GLOBAL_DAILY_HARD_LIMIT = 1_200;
export const EMAIL_RECIPIENT_DAILY_HARD_LIMIT = 5;
// Shared campus networks may serve many accounts within the global budgets.
// Clerk-side bot protection remains a separate production control and must be
// verified before delegated delivery.
export const EMAIL_SOURCE_TEMPLATE_DAILY_HARD_LIMIT = 600;
export const EMAIL_SOURCE_TEMPLATE_DAILY_DEFAULT_LIMIT = 100;
// Additional combined daily budget for waitlist (non-THU) auth recipients. It
// counts inside the existing global daily limit; this cap never raises that limit.
export const EMAIL_NON_THU_DAILY_HARD_LIMIT = 50;
// Minimum spacing between NEW delivery events for one recipient + template.
// Same-event retries keep their existing dedup behavior and are not affected.
export const EMAIL_RECIPIENT_TEMPLATE_COOLDOWN_MS = 60_000;
export type ClerkEmailTemplateId = (typeof CLERK_EMAIL_TEMPLATE_IDS)[number];
export type EmailMode = 'shadow' | 'aliyun';

export type ValidatedClerkEmail = {
  messageId: string;
  templateId: ClerkEmailTemplateId;
  recipient: string;
  sourceIp: string;
  subject: string;
  htmlBody?: string;
  textBody?: string;
  deliveredByClerk: boolean;
};

export type EmailRuntimeConfig = {
  mode: EmailMode;
  dailyLimit: number;
  recipientDailyLimit: number;
  sourceTemplateDailyLimit: number;
  aliyun?: {
    accessKeyId: string;
    accessKeySecret: string;
    accountName: string;
    endpoint: string;
  };
};

export type ReservationResult =
  | { kind: 'ready'; retry: boolean }
  | { kind: 'shadowed'; retry: boolean }
  | {
      kind: 'duplicate';
      status: 'sent' | 'shadowed' | 'failed' | 'indeterminate' | 'rate_limited';
    }
  | {
      kind: 'rate_limited';
      scope?:
        | 'global_daily_limit'
        | 'global_template_daily_limit'
        | 'recipient_daily_limit'
        | 'recipient_template_daily_limit'
        | 'recipient_source_template_daily_limit'
        | 'source_template_daily_limit'
        | 'recipient_template_cooldown'
        | 'waitlist_cap';
    }
  | { kind: 'in_progress' }
  | { kind: 'conflict' };

export type EmailDeliveryDependencies = {
  reserve: () => Promise<ReservationResult>;
  send: () => Promise<string>;
  markSent: (providerEnvId: string) => Promise<unknown>;
  markIndeterminate: (errorCode: string) => Promise<unknown>;
  log: (code: 'provider_delivery_failed' | 'delivery_state_update_failed') => void;
};

export class EmailDeliveryError extends Error {
  constructor(readonly code: 'provider_delivery_failed' | 'delivery_state_update_failed') {
    super(code);
    this.name = 'EmailDeliveryError';
  }
}

export function parseClerkEmailCreatedEvent(event: unknown): ValidatedClerkEmail | null {
  if (!isRecord(event) || event.type !== 'email.created' || event.object !== 'event') return null;
  const sourceIp = clerkClientIp(event.event_attributes);
  if (!sourceIp) return null;

  const data = event.data;
  if (!isRecord(data) || data.object !== 'email') return null;
  if (!isSafeIdentifier(data.id, 256)) return null;
  if (!isSafeIdentifier(data.email_address_id, 256)) return null;
  if (typeof data.from_email_name !== 'string' || !data.from_email_name.trim()) return null;
  if (typeof data.delivered_by_clerk !== 'boolean') return null;
  if (!isAllowedTemplateId(data.slug)) return null;
  if (typeof data.to_email_address !== 'string') return null;

  // Parsing only validates the syntactic shape. Waitlist eligibility is decided
  // server-side by emailDelivery:isAuthEmailRecipientAllowed before reserving.
  const recipient = data.to_email_address.trim().toLowerCase();
  if (!isSingleEmailAddress(recipient)) return null;

  if (typeof data.subject !== 'string') return null;
  const subject = data.subject.trim();
  if (!subject || subject.length > 256 || /[\r\n]/.test(subject)) return null;

  const htmlBody = nonEmptyBoundedString(data.body, 64 * 1024);
  const textBody = nonEmptyBoundedString(data.body_plain, 64 * 1024);
  if (!htmlBody && !textBody) return null;

  // EmailWebhookEvent is imported from Clerk's official server package. Runtime
  // validation above intentionally remains stricter than this compile-time check.
  const officialEvent: EmailWebhookEvent = event as EmailWebhookEvent;
  if (officialEvent.data.id !== data.id) return null;

  return {
    messageId: data.id,
    templateId: data.slug,
    recipient,
    sourceIp,
    subject,
    ...(htmlBody ? { htmlBody } : { textBody: textBody! }),
    deliveredByClerk: data.delivered_by_clerk,
  };
}

export function validateDeliveryMode(
  email: ValidatedClerkEmail,
  mode: EmailMode,
): 'ready' | 'clerk_delivery_mismatch' {
  if (mode === 'shadow') return email.deliveredByClerk ? 'ready' : 'clerk_delivery_mismatch';
  return email.deliveredByClerk ? 'clerk_delivery_mismatch' : 'ready';
}

export function readEmailRuntimeConfig(
  env: Record<string, string | undefined> = process.env,
): EmailRuntimeConfig {
  const mode = env.TTOWN_EMAIL_MODE;
  if (mode !== 'shadow' && mode !== 'aliyun') {
    throw new Error('TTOWN_EMAIL_MODE must be shadow or aliyun.');
  }
  const dailyLimit = parsePositiveLimit(
    env.TTOWN_EMAIL_DAILY_LIMIT,
    'TTOWN_EMAIL_DAILY_LIMIT',
    EMAIL_GLOBAL_DAILY_HARD_LIMIT,
  );
  const recipientDailyLimit = parsePositiveLimit(
    env.TTOWN_EMAIL_RECIPIENT_DAILY_LIMIT,
    'TTOWN_EMAIL_RECIPIENT_DAILY_LIMIT',
    EMAIL_RECIPIENT_DAILY_HARD_LIMIT,
  );
  if (recipientDailyLimit > dailyLimit) {
    throw new Error('TTOWN_EMAIL_RECIPIENT_DAILY_LIMIT cannot exceed the global daily limit.');
  }
  const sourceTemplateDailyLimit = parsePositiveLimit(
    env.TTOWN_EMAIL_SOURCE_TEMPLATE_DAILY_LIMIT ?? String(EMAIL_SOURCE_TEMPLATE_DAILY_DEFAULT_LIMIT),
    'TTOWN_EMAIL_SOURCE_TEMPLATE_DAILY_LIMIT',
    EMAIL_SOURCE_TEMPLATE_DAILY_HARD_LIMIT,
  );
  if (mode === 'shadow') return { mode, dailyLimit, recipientDailyLimit, sourceTemplateDailyLimit };

  const accessKeyId = requireEnv(env, 'ALIYUN_DM_ACCESS_KEY_ID');
  const accessKeySecret = requireEnv(env, 'ALIYUN_DM_ACCESS_KEY_SECRET');
  const accountName = requireEnv(env, 'ALIYUN_DM_ACCOUNT_NAME');
  const endpoint = requireEnv(env, 'ALIYUN_DM_ENDPOINT');
  if (!/^dm(?:\.[a-z0-9-]+)*\.aliyuncs\.com$/i.test(endpoint)) {
    throw new Error('ALIYUN_DM_ENDPOINT must be an Alibaba Cloud DirectMail host name.');
  }
  if (!isSingleEmailAddress(accountName)) {
    throw new Error('ALIYUN_DM_ACCOUNT_NAME must be a single sender email address.');
  }
  return {
    mode,
    dailyLimit,
    recipientDailyLimit,
    sourceTemplateDailyLimit,
    aliyun: { accessKeyId, accessKeySecret, accountName, endpoint },
  };
}

export async function executeEmailDelivery(deps: EmailDeliveryDependencies) {
  const reservation = await deps.reserve();
  if (reservation.kind !== 'ready') return reservation;

  let providerEnvId: string;
  try {
    providerEnvId = await deps.send();
  } catch (error) {
    const errorCode = sanitizeProviderError(error);
    try {
      await deps.markIndeterminate(errorCode);
    } catch {
      deps.log('delivery_state_update_failed');
      throw new EmailDeliveryError('delivery_state_update_failed');
    }
    deps.log('provider_delivery_failed');
    throw new EmailDeliveryError('provider_delivery_failed');
  }

  try {
    await deps.markSent(providerEnvId);
  } catch {
    deps.log('delivery_state_update_failed');
    throw new EmailDeliveryError('delivery_state_update_failed');
  }
  return { kind: 'sent' as const, providerEnvId };
}

export const SAFE_PROVIDER_ERROR_CODES = [
  'provider_throttled',
  'provider_authentication_failed',
  'provider_timeout',
  'provider_network_failed',
  'provider_response_invalid',
  'provider_rejected_request',
  'provider_unavailable',
  'provider_request_failed',
] as const;

export function sanitizeProviderError(error: unknown) {
  // Preserve only exact safe codes, including structured cross-action errors.
  let current: unknown = error;
  for (let depth = 0; depth < 3 && isRecord(current); depth += 1) {
    let data = current.data;
    // The Convex action wrapper may serialize its structured data as JSON.
    if (typeof data === 'string' && data.length <= 128) {
      try {
        const parsed: unknown = JSON.parse(data);
        if (
          isRecord(parsed) &&
          Object.keys(parsed).length === 1 &&
          ('code' in parsed || 'Code' in parsed)
        ) {
          data = parsed;
        }
      } catch {
        // Never inspect raw messages or arbitrary serialized provider payloads.
      }
    }
    for (const candidate of [
      current.code,
      isRecord(data) ? data.code : undefined,
      isRecord(data) ? data.Code : undefined,
    ]) {
      const known = SAFE_PROVIDER_ERROR_CODES.find((code) => code === candidate);
      if (known) return known;
    }
    current = current.cause;
  }
  const signals = collectProviderErrorSignals(error);
  if (/throttl|limit|quota|\b429\b/i.test(signals)) return 'provider_throttled';
  if (/accesskey|auth|credential|signature|forbidden|unauthorized|\b40[13]\b/i.test(signals)) {
    return 'provider_authentication_failed';
  }
  if (/timeout|timedout|etimedout/i.test(signals)) return 'provider_timeout';
  if (/econn|enotfound|eai_again|network|socket|fetchfailed|tls|ssl/i.test(signals)) {
    return 'provider_network_failed';
  }
  if (/missing_env_id|invalidresponse|responseinvalid/i.test(signals)) {
    return 'provider_response_invalid';
  }
  if (/invalid|parameter|address|account|\b400\b|\b422\b/i.test(signals)) {
    return 'provider_rejected_request';
  }
  if (/serviceunavailable|internalerror|\b50[0234]\b/i.test(signals)) {
    return 'provider_unavailable';
  }
  return 'provider_request_failed';
}

function collectProviderErrorSignals(error: unknown) {
  const signals: string[] = [];
  let current: unknown = error;
  for (let depth = 0; depth < 3 && isRecord(current); depth += 1) {
    for (const key of ['code', 'name', 'status', 'statusCode']) {
      const value = current[key];
      if (typeof value === 'string' || typeof value === 'number') signals.push(String(value));
    }
    const data = current.data;
    if (isRecord(data)) {
      for (const key of ['Code', 'code', 'status', 'statusCode']) {
        const value = data[key];
        if (typeof value === 'string' || typeof value === 'number') signals.push(String(value));
      }
    }
    current = current.cause;
  }
  return signals
    .join('|')
    .replace(/[^A-Za-z0-9_.:-]/g, '')
    .slice(0, 512);
}

export function utcDateKey(now: number) {
  if (!Number.isSafeInteger(now) || now < 0) throw new Error('Invalid email timestamp.');
  return new Date(now).toISOString().slice(0, 10);
}

// Frozen legacy fingerprint grouping, NOT a school recognition or admission list.
// Changing it would reset persisted replay/quota identities during this release.
export function isLegacyThuQuotaRecipient(recipient: string) {
  return /^(?:mails\.tsinghua\.edu\.cn|mail\.tsinghua\.edu\.cn|tsinghua\.org\.cn)$/.test(
    exactEmailDomain(recipient) ?? '',
  );
}
export function normalizeRecipientForQuota(recipient: string) {
  const normalized = recipient.trim().toLowerCase();
  const at = normalized.lastIndexOf('@');
  if (at <= 0) return normalized;
  const localPart = normalized.slice(0, at);
  const domain = normalized.slice(at + 1);
  if (!isLegacyThuQuotaRecipient(normalized)) return normalized;
  const tagSeparator = localPart.indexOf('+');
  const mailbox = tagSeparator > 0 ? localPart.slice(0, tagSeparator) : localPart;
  return `${mailbox}@${domain}`;
}

function parsePositiveLimit(value: string | undefined, name: string, hardLimit: number) {
  if (!value || !/^\d+$/.test(value)) throw new Error(`${name} must be a positive integer.`);
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > hardLimit) {
    throw new Error(`${name} must be between 1 and ${hardLimit}.`);
  }
  return parsed;
}

function requireEnv(env: Record<string, string | undefined>, name: string) {
  const value = env[name]?.trim();
  if (!value) throw new Error(`${name} is required when TTOWN_EMAIL_MODE=aliyun.`);
  return value;
}

function isAllowedTemplateId(value: unknown): value is ClerkEmailTemplateId {
  return (
    typeof value === 'string' && (CLERK_EMAIL_TEMPLATE_IDS as readonly string[]).includes(value)
  );
}

function clerkClientIp(value: unknown) {
  if (!isRecord(value) || !isRecord(value.http_request)) return false;
  const clientIp = value.http_request.client_ip;
  if (
    typeof clientIp !== 'string' ||
    clientIp.length < 3 ||
    clientIp.length > 64 ||
    !/^[0-9a-f:.]+$/i.test(clientIp) ||
    (!clientIp.includes('.') && !clientIp.includes(':')) ||
    typeof value.http_request.user_agent !== 'string'
  ) {
    return null;
  }
  return clientIp.toLowerCase();
}

function nonEmptyBoundedString(value: unknown, maxLength: number) {
  return typeof value === 'string' && value.trim() && value.length <= maxLength ? value : null;
}

export function isSingleEmailAddress(value: string) {
  const parts = value.split('@');
  return (
    parts.length === 2 &&
    Boolean(parts[0]) &&
    Boolean(parts[1]) &&
    !/[\s\r\n,]/.test(value) &&
    value.length <= 320
  );
}

function isSafeIdentifier(value: unknown, maxLength: number): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= maxLength &&
    /^[A-Za-z0-9_.:-]+$/.test(value)
  );
}

function isRecord(value: unknown): value is Record<string, any> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}
