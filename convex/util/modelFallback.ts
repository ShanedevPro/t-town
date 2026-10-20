import { ProviderRequestError } from './providerError';

export type ModelCircuit = { model: string; reason: string; until: number };
export type ModelRouteStore = {
  read: () => Promise<ModelCircuit[]>;
  record: (
    entry: ModelCircuit & { latencyMs: number; inputTokens?: number; outputTokens?: number },
  ) => Promise<void>;
};

export async function routeModelFallback<T>(options: {
  candidates: readonly string[];
  store?: ModelRouteStore;
  generate: (
    model: string,
    deadline: number,
  ) => Promise<{ outcome: T; inputTokens?: number; outputTokens?: number }>;
  now?: () => number;
  budgetMs?: number;
  candidateBudgetMs?: (model: string) => number | undefined;
  shouldStop?: (error: unknown) => boolean;
}) {
  const now = options.now ?? Date.now;
  const deadline = now() + (options.budgetMs ?? 120_000);
  const circuits = (await options.store?.read()) ?? [];
  // One shared credential backs the whole chain. Do not probe another model while it is known bad.
  if (
    circuits.some((entry) => entry.reason === 'auth' && (entry.until === -1 || entry.until > now()))
  ) {
    throw new ProviderRequestError(401, 'auth');
  }
  let lastError: unknown = new Error('Waiting for an available model.');
  for (const model of options.candidates) {
    if (
      circuits.some((entry) => entry.model === model && (entry.until === -1 || entry.until > now()))
    )
      continue;
    const started = now();
    const hasFlashFallback = options.candidates
      .slice(options.candidates.indexOf(model) + 1)
      .includes('qwen3.8-flash');
    const remaining =
      deadline -
      started -
      (hasFlashFallback ? Math.min(35_000, (options.budgetMs ?? 120_000) / 3) : 0);
    if (remaining <= 0) continue;
    // The reserve is a minimum, not a ceiling. With no eligible premium models,
    // Flash can use the whole remaining budget for generation plus one repair.
    // GLM-5.3 is thinking-only; live Council output exceeded the old 20s cap.
    // The global deadline and Flash reserve still take precedence.
    const premiumBudget =
      options.candidateBudgetMs?.(model) ??
      (model === 'glm-5.3' || model === 'kimi-k3' ? 45_000 : 20_000);
    const candidateDeadline =
      started + (model === 'qwen3.8-flash' ? remaining : Math.min(remaining, premiumBudget));
    try {
      const result = await options.generate(model, candidateDeadline);
      await options.store?.record({
        model,
        reason: 'success',
        until: 0,
        latencyMs: now() - started,
        inputTokens: result.inputTokens,
        outputTokens: result.outputTokens,
      });
      return result.outcome;
    } catch (error) {
      if (options.shouldStop?.(error)) throw error;
      lastError = error;
      const reason = error instanceof ProviderRequestError ? error.failure : 'transient';
      await options.store?.record({
        model,
        reason,
        until: reason === 'quota' ? -1 : now() + (reason === 'access' ? 3_600_000 : 60_000),
        latencyMs: now() - started,
      });
      if (reason === 'auth') throw error;
    }
  }
  throw lastError;
}
