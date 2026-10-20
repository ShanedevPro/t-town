import { makeFunctionReference } from 'convex/server';
import {
  emailFingerprintGeneration,
  readEmailFingerprintKey,
  readPreviousInternalSecret,
  recipientFingerprint,
} from './emailFingerprint';
export { recipientFingerprint } from './emailFingerprint';
import { Webhook } from 'svix';
import { httpAction } from './_generated/server';
import {
  EmailDeliveryError,
  executeEmailDelivery,
  parseClerkEmailCreatedEvent,
  readEmailRuntimeConfig,
  type EmailRuntimeConfig,
  type ReservationResult,
  utcDateKey,
  isLegacyThuQuotaRecipient,
  validateDeliveryMode,
} from './clerkEmail';

type ClerkWebhookEvent = {
  type?: unknown;
  data?: unknown;
  [key: string]: unknown;
};

const MAX_WEBHOOK_BODY_BYTES = 64 * 1024;
const MAX_WEBHOOK_BODY_READ_MS = 5_000;

const confirmClerkUserDeletedRef = makeFunctionReference<
  'mutation',
  {
    eventId: string;
    clerkUserId: string;
    clerkUserHash: string;
    previousClerkUserHash?: string;
    fingerprintGeneration?: string;
    now: number;
  },
  { kind: 'accepted' | 'duplicate' | 'ignored' | 'pending_reconciliation' | 'conflict' }
>('emailDelivery:acceptClerkUserDeleted');

const isAuthEmailRecipientAllowedRef = makeFunctionReference<'query', { email: string }, boolean>(
  'emailDelivery:isAuthEmailRecipientAllowed',
);

const reserveEmailDeliveryRef = makeFunctionReference<
  'mutation',
  {
    eventId: string;
    messageId: string;
    templateId: string;
    recipientHash: string;
    sourceHash: string;
    previousRecipientHash?: string;
    previousSourceHash?: string;
    fingerprintGeneration?: string;
    dateKey: string;
    mode: 'shadow' | 'aliyun';
    dailyLimit: number;
    recipientDailyLimit: number;
    sourceTemplateDailyLimit: number;
    nonThuRecipient?: boolean;
    now: number;
  },
  ReservationResult
>('emailDelivery:reserve');

const markEmailSentRef = makeFunctionReference<
  'mutation',
  { eventId: string; providerEnvId: string; now: number },
  { updated: boolean }
>('emailDelivery:markSent');

const markEmailIndeterminateRef = makeFunctionReference<
  'mutation',
  { eventId: string; errorCode: string; now: number },
  { updated: boolean }
>('emailDelivery:markIndeterminate');

const sendAliyunEmailRef = makeFunctionReference<
  'action',
  {
    recipient: string;
    subject: string;
    htmlBody?: string;
    textBody?: string;
  },
  string
>('aliyunEmailAction:send');

export const handleClerkWebhook = httpAction(async (ctx, request) => {
  const signingSecret = process.env.CLERK_WEBHOOK_SIGNING_SECRET;
  if (!signingSecret) {
    console.error('[T-Town:clerk-webhook] missing signing secret');
    return new Response('Webhook is not configured.', { status: 503 });
  }

  let body: string;
  try {
    body = await readBoundedWebhookBody(request);
  } catch {
    return new Response('Invalid webhook body.', { status: 413 });
  }

  let event: ClerkWebhookEvent;
  let eventId: string;
  let eventTimestampMs: number;
  try {
    eventId = requiredHeader(request, 'svix-id');
    const eventTimestamp = requiredHeader(request, 'svix-timestamp');
    event = verifyClerkWebhookEvent(
      body,
      {
        'svix-id': eventId,
        'svix-timestamp': eventTimestamp,
        'svix-signature': requiredHeader(request, 'svix-signature'),
      },
      signingSecret,
    );
    eventTimestampMs = verifiedWebhookTimestampMs(eventTimestamp);
  } catch {
    return new Response('Invalid webhook signature.', { status: 400 });
  }

  let fingerprintKey: string;
  let previousFingerprintKey: string | undefined;
  try {
    fingerprintKey = readEmailFingerprintKey();
    previousFingerprintKey = readPreviousInternalSecret(
      'TTOWN_EMAIL_FINGERPRINT_SECRET',
      fingerprintKey,
    );
  } catch {
    console.error('[T-Town:clerk-webhook] invalid fingerprint configuration');
    return new Response('Webhook is not configured.', { status: 503 });
  }

  const clerkUserId = clerkDeletedUserId(event);
  if (clerkUserId) {
    const result = await ctx.runMutation(confirmClerkUserDeletedRef, {
      eventId,
      clerkUserId,
      fingerprintGeneration: await emailFingerprintGeneration(fingerprintKey),
      clerkUserHash: await clerkUserFingerprint(clerkUserId, fingerprintKey),
      ...(previousFingerprintKey
        ? { previousClerkUserHash: await clerkUserFingerprint(clerkUserId, previousFingerprintKey) }
        : {}),
      now: Date.now(),
    });
    if (result.kind === 'conflict') {
      return new Response('Webhook event conflict.', { status: 409 });
    }
    if (result.kind === 'pending_reconciliation') {
      return new Response('Account deletion reconciliation is pending.', { status: 503 });
    }
    return new Response(null, { status: 204 });
  }
  if (event.type !== 'email.created') return new Response(null, { status: 204 });

  const email = parseClerkEmailCreatedEvent(event);
  if (!email) return new Response('Unsupported email event.', { status: 400 });

  // Waitlist eligibility is decided server-side before reserving or sending.
  // Denials reuse the generic parse-failure response (account enumeration
  // protection) and never log the recipient, subject, or body.
  let recipientAllowed: boolean;
  try {
    recipientAllowed = await ctx.runQuery(isAuthEmailRecipientAllowedRef, {
      email: email.recipient,
    });
  } catch {
    logEmailFailure('recipient_eligibility_unavailable');
    return new Response('Email delivery is not configured.', { status: 503 });
  }
  if (!recipientAllowed) {
    logEmailFailure('recipient_not_allowed');
    return new Response('Unsupported email event.', { status: 400 });
  }

  let config: EmailRuntimeConfig;
  try {
    config = readEmailRuntimeConfig();
  } catch {
    logEmailFailure('email_configuration_invalid');
    return new Response('Email delivery is not configured.', { status: 503 });
  }
  if (validateDeliveryMode(email, config.mode) !== 'ready') {
    logEmailFailure('clerk_delivery_mismatch');
    return new Response('Email delivery mode mismatch.', { status: 409 });
  }

  const now = Date.now();
  // Derived from the parsed signed recipient only, never from client input.
  const nonThuRecipient = !isLegacyThuQuotaRecipient(email.recipient);
  const recipientHash = await recipientFingerprint(email.recipient, fingerprintKey);
  const sourceHash = await sourceFingerprint(email.sourceIp, fingerprintKey);
  const fingerprintGeneration = await emailFingerprintGeneration(fingerprintKey);
  const previousHashes = previousFingerprintKey
    ? {
        previousRecipientHash: await recipientFingerprint(email.recipient, previousFingerprintKey),
        previousSourceHash: await sourceFingerprint(email.sourceIp, previousFingerprintKey),
      }
    : {};
  try {
    const result = await executeEmailDelivery({
      reserve: () =>
        ctx.runMutation(reserveEmailDeliveryRef, {
          eventId,
          messageId: email.messageId,
          templateId: email.templateId,
          recipientHash,
          sourceHash,
          ...previousHashes,
          fingerprintGeneration,
          dateKey: utcDateKey(eventTimestampMs),
          mode: config.mode,
          dailyLimit: config.dailyLimit,
          recipientDailyLimit: config.recipientDailyLimit,
          sourceTemplateDailyLimit: config.sourceTemplateDailyLimit,
          nonThuRecipient,
          now,
        }),
      send: async () => {
        if (!config.aliyun) throw new Error('Aliyun delivery is unavailable in shadow mode.');
        return await ctx.runAction(sendAliyunEmailRef, {
          recipient: email.recipient,
          subject: email.subject,
          ...(email.htmlBody ? { htmlBody: email.htmlBody } : { textBody: email.textBody }),
        });
      },
      markSent: async (providerEnvId) => {
        const result = await ctx.runMutation(markEmailSentRef, {
          eventId,
          providerEnvId,
          now: Date.now(),
        });
        if (!result.updated) throw new Error('Email delivery state was not updated.');
      },
      markIndeterminate: async (errorCode) => {
        const result = await ctx.runMutation(markEmailIndeterminateRef, {
          eventId,
          errorCode,
          now: Date.now(),
        });
        if (!result.updated) throw new Error('Email delivery state was not updated.');
      },
      log: (code) => logEmailFailure(code),
    });
    if (result.kind === 'rate_limited') {
      logEmailQuotaRejection(result.scope);
      return new Response(null, { status: 204 });
    }
    if (result.kind === 'in_progress') {
      return new Response('Email delivery is already in progress.', { status: 503 });
    }
    if (result.kind === 'conflict') {
      return new Response('Email event conflict.', { status: 409 });
    }
    return new Response(null, { status: 204 });
  } catch (error) {
    if (!(error instanceof EmailDeliveryError)) logEmailFailure('email_delivery_failed');
    return new Response('Email delivery failed.', { status: 502 });
  }
});

export function clerkDeletedUserId(event: ClerkWebhookEvent) {
  if (event.type !== 'user.deleted' || !isRecord(event.data)) return null;
  return typeof event.data.id === 'string' ? event.data.id : null;
}

export function verifyClerkWebhookEvent(
  body: string,
  headers: Record<'svix-id' | 'svix-timestamp' | 'svix-signature', string>,
  signingSecret: string,
) {
  return new Webhook(signingSecret).verify(body, headers) as ClerkWebhookEvent;
}

export function verifiedWebhookTimestampMs(value: string) {
  if (!/^\d{1,16}$/.test(value)) throw new Error('Invalid verified webhook timestamp.');
  const milliseconds = Number(value) * 1000;
  if (!Number.isSafeInteger(milliseconds)) throw new Error('Invalid verified webhook timestamp.');
  return milliseconds;
}

export async function sourceFingerprint(sourceIp: string, signingSecret: string) {
  return await hmacSha256Hex(signingSecret, `ttown-email-source-v1\0${sourceIp.toLowerCase()}`);
}

export function logEmailQuotaRejection(
  scope: Extract<ReservationResult, { kind: 'rate_limited' }>['scope'],
) {
  const codes = {
    global_daily_limit: 'email_quota_global_daily_limit',
    global_template_daily_limit: 'email_quota_global_template_daily_limit',
    recipient_daily_limit: 'email_quota_recipient_daily_limit',
    recipient_template_daily_limit: 'email_quota_recipient_template_daily_limit',
    recipient_source_template_daily_limit: 'email_quota_recipient_source_template_daily_limit',
    source_template_daily_limit: 'email_quota_source_template_daily_limit',
    recipient_template_cooldown: 'email_quota_recipient_template_cooldown',
    waitlist_cap: 'email_quota_waitlist_cap',
  } as const;
  const code = scope ? codes[scope] : 'email_quota_unspecified';
  console.warn(`[T-Town:clerk-email] ${code}`);
}

export async function clerkUserFingerprint(clerkUserId: string, signingSecret: string) {
  return await hmacSha256Hex(signingSecret, `ttown-clerk-user-deletion-v1\0${clerkUserId.trim()}`);
}

export async function readBoundedWebhookBody(
  request: Request,
  maxBytes = MAX_WEBHOOK_BODY_BYTES,
  maxReadMs = MAX_WEBHOOK_BODY_READ_MS,
) {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) {
    throw new Error('Invalid webhook body limit.');
  }
  if (!Number.isSafeInteger(maxReadMs) || maxReadMs < 1) {
    throw new Error('Invalid webhook body read deadline.');
  }

  const contentLengthHeader = request.headers.get('content-length');
  if (contentLengthHeader !== null) {
    if (!/^\d+$/.test(contentLengthHeader)) throw new Error('Invalid Content-Length.');
    const contentLength = Number(contentLengthHeader);
    if (!Number.isSafeInteger(contentLength) || contentLength > maxBytes) {
      throw new Error('Webhook body is too large.');
    }
  }

  const reader = request.body?.getReader();
  if (!reader) throw new Error('Webhook body is empty.');

  const decoder = new TextDecoder('utf-8', { fatal: true });
  let body = '';
  let bytesRead = 0;
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => reject(new Error('Webhook body read timed out.')), maxReadMs);
  });
  try {
    while (true) {
      const { done, value } = await Promise.race([reader.read(), deadline]);
      if (done) break;
      bytesRead += value.byteLength;
      if (bytesRead > maxBytes) {
        await reader.cancel();
        throw new Error('Webhook body is too large.');
      }
      body += decoder.decode(value, { stream: true });
    }
    body += decoder.decode();
  } catch {
    try {
      await reader.cancel();
    } catch {
      // The bounded read has already failed; cancellation is best effort.
    }
    throw new Error('Invalid webhook body.');
  } finally {
    if (timeoutId !== undefined) clearTimeout(timeoutId);
  }
  if (bytesRead === 0 || !body) throw new Error('Webhook body is empty.');
  return body;
}

function requiredHeader(request: Request, name: string) {
  const value = request.headers.get(name);
  if (!value) throw new Error(`Missing ${name}`);
  return value;
}

function logEmailFailure(
  code:
    | 'email_configuration_invalid'
    | 'clerk_delivery_mismatch'
    | 'recipient_not_allowed'
    | 'recipient_eligibility_unavailable'
    | 'provider_delivery_failed'
    | 'delivery_state_update_failed'
    | 'email_delivery_failed',
) {
  console.error(`[T-Town:clerk-email] ${code}`);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

async function hmacSha256Hex(secret: string, value: string) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const digest = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
