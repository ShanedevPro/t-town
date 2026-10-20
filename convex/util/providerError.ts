export type ProviderFailure = 'auth' | 'quota' | 'access' | 'transient' | 'invalid';

/** Retain only classified metadata, never the provider body or echoed prompt. */
export class ProviderRequestError extends Error {
  constructor(
    public status: number,
    public failure: ProviderFailure,
  ) {
    super(`Chat completion failed with code ${status}.`);
    this.name = 'ProviderRequestError';
  }
}

export function classifyProviderFailure(status: number, body: string): ProviderFailure {
  if (status === 401) return 'auth';
  // Only the documented free-only error can create a durable quota skip.
  if (status === 403 && body.includes('AllocationQuota.FreeTierOnly')) return 'quota';
  if (status === 403 && /Arrearage|overdue|account.*disabled/i.test(body)) return 'auth';
  if (status === 403 || status === 404) return 'access';
  if (status === 408 || status === 429 || status >= 500) return 'transient';
  return 'invalid';
}
