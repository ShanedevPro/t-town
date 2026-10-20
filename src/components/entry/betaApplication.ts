import { resolveRegistrationEmailGate } from './registrationGate';

export type BetaFeatureInterest =
  | 'npc_chat'
  | 'campus_governance'
  | 'social_square'
  | 'campus_world'
  | 'other';

export const BETA_PRIVACY_CONSENT_VERSION = 'beta-2026-09-16';

export type BetaAvailability = 'one_session' | 'two_three_sessions' | 'four_plus_sessions';
export type BetaParticipationIntent = 'yes' | 'unsure';

export type BetaApplicationSubmission = {
  email: string;
  departmentStage?: string;
  motivation: string;
  featureInterests: BetaFeatureInterest[];
  wechatId?: string;
  participationIntent?: BetaParticipationIntent;
  availability?: BetaAvailability;
  feedbackCommitment?: boolean;
  discoverySource?: string;
  discoverySourceOther?: string;
  featureInterestOther?: string;
  privacyConsentVersion: string;
  website?: string;
};

export type BetaApplicationFormValues = {
  email: string;
  departmentStage: string;
  wechatId: string;
  motivation: string;
  featureInterests: BetaFeatureInterest[];
  participationIntent: BetaParticipationIntent | '';
  discoverySource?: string;
  discoverySourceOther?: string;
  featureInterestOther?: string;
  privacyAccepted: boolean;
  website: string;
};

export function prepareBetaApplicationSubmission(
  values: BetaApplicationFormValues,
  privacyConsentVersion = BETA_PRIVACY_CONSENT_VERSION,
) {
  const emailGate = resolveRegistrationEmailGate(values.email);
  if (!emailGate.accepted) {
    return { ok: false, error: 'entry.betaApplicationCampusEmailRequired' } as const;
  }
  if (!values.wechatId.trim()) {
    return { ok: false, error: 'entry.betaApplicationWechatRequired' } as const;
  }
  if (/[\u0000-\u001f\u007f]/.test(values.wechatId.trim())) {
    return { ok: false, error: 'entry.betaApplicationWechatInvalid' } as const;
  }
  if (
    (values.featureInterestOther?.trim().length ?? 0) > 200 ||
    (values.discoverySourceOther?.trim().length ?? 0) > 120
  ) {
    return { ok: false, error: 'entry.betaApplicationOtherTooLong' } as const;
  }
  if (values.wechatId.trim().length > 80) {
    return { ok: false, error: 'entry.betaApplicationWechatTooLong' } as const;
  }
  if (values.motivation.trim().length > 500) {
    return { ok: false, error: 'entry.betaApplicationMotivationTooLong' } as const;
  }
  if (values.featureInterests.length === 0) {
    return { ok: false, error: 'entry.betaApplicationIncomplete' } as const;
  }
  if (values.participationIntent !== 'yes' && values.participationIntent !== 'unsure') {
    return { ok: false, error: 'entry.betaApplicationParticipationRequired' } as const;
  }
  if (!values.privacyAccepted) {
    return { ok: false, error: 'entry.betaApplicationConsentRequired' } as const;
  }
  return {
    ok: true,
    application: {
      email: emailGate.email,
      departmentStage: values.departmentStage.trim() || undefined,
      wechatId: values.wechatId.trim() || undefined,
      motivation: values.motivation.trim(),
      featureInterests: values.featureInterests,
      participationIntent: values.participationIntent,
      ...(values.discoverySource ? { discoverySource: values.discoverySource } : {}),
      ...(values.discoverySource === 'other' && values.discoverySourceOther?.trim()
        ? { discoverySourceOther: values.discoverySourceOther.trim() }
        : {}),
      ...(values.featureInterests.includes('other') && values.featureInterestOther?.trim()
        ? { featureInterestOther: values.featureInterestOther.trim() }
        : {}),
      privacyConsentVersion,
      website: values.website,
    } satisfies BetaApplicationSubmission,
  } as const;
}

export type BetaApplicationReceipt = {
  accepted: true;
  receiptId: string;
};

export class BetaApplicationSubmissionError extends Error {
  constructor(readonly reason: 'closed' | 'rate_limited' | 'failed') {
    super('Unable to submit beta application.');
    this.name = 'BetaApplicationSubmissionError';
  }
}

export function resolveBetaApplicationApiUrl({
  explicitUrl,
  convexUrl,
}: {
  explicitUrl?: string;
  convexUrl?: string;
}) {
  if (explicitUrl?.trim()) return requireHttpUrl(explicitUrl.trim());
  if (!convexUrl?.trim()) throw new Error('Beta application service is not configured.');
  const parsed = new URL(convexUrl.trim());
  if (parsed.hostname.endsWith('.convex.cloud')) {
    parsed.hostname = parsed.hostname.replace(/\.convex\.cloud$/, '.convex.site');
    parsed.pathname = '/api/beta/applications';
    return parsed.toString();
  }
  if (['127.0.0.1', 'localhost'].includes(parsed.hostname) && parsed.port === '3210') {
    parsed.port = '3211';
    parsed.pathname = '/api/beta/applications';
    return parsed.toString();
  }
  throw new Error('VITE_TTOWN_BETA_API_URL is required for this deployment.');
}

export async function submitBetaApplication(
  apiUrl: string,
  input: BetaApplicationSubmission,
): Promise<BetaApplicationReceipt> {
  const response = await fetch(apiUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
    credentials: 'omit',
  });
  const payload = (await response.json().catch(() => null)) as {
    accepted?: boolean;
    receiptId?: string;
    error?: string;
  } | null;
  if (!response.ok || !payload?.accepted || !payload.receiptId) {
    throw new BetaApplicationSubmissionError(
      response.status === 429 ? 'rate_limited' : response.status === 403 ? 'closed' : 'failed',
    );
  }
  return { accepted: true, receiptId: payload.receiptId };
}

function requireHttpUrl(value: string) {
  const parsed = new URL(value);
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) {
    throw new Error('Beta application service must use a credential-free HTTP(S) URL.');
  }
  return parsed.toString();
}
