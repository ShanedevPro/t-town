import { normalizeEmailIssueInput, type EmailIssueInput } from '../../../shared/emailIssueReports';
import { resolveBetaApplicationApiUrl } from './betaApplication';

export function resolveEmailIssueUrl(options: { convexUrl?: string; explicitUrl?: string }) {
  const url = new URL(resolveBetaApplicationApiUrl(options));
  url.pathname = '/api/registration/email-issues';
  url.search = '';
  url.hash = '';
  return url.toString();
}

export class EmailIssueSubmissionError extends Error {
  constructor(readonly reason: 'rate_limited' | 'failed') {
    super(reason);
    this.name = 'EmailIssueSubmissionError';
  }
}

export async function submitEmailIssue(apiUrl: string, input: EmailIssueInput) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'omit',
      signal: controller.signal,
      body: JSON.stringify(normalizeEmailIssueInput(input)),
    });
    const payload = (await response.json().catch(() => null)) as {
      accepted?: boolean;
      receiptId?: string;
    } | null;
    if (
      !response.ok ||
      payload?.accepted !== true ||
      typeof payload.receiptId !== 'string' ||
      !payload.receiptId
    ) {
      throw new EmailIssueSubmissionError(response.status === 429 ? 'rate_limited' : 'failed');
    }
    return payload.receiptId;
  } finally {
    clearTimeout(timeout);
  }
}
