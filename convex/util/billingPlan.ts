type Env = Record<string, string | undefined>;

export const COMPLEX_FALLBACK_MODELS = ['deepseek-v4-pro', 'glm-5.3', 'qwen3.8-flash'];

export function complexModelCandidates(defaultModel: string, env: Env = process.env) {
  const tokenPlan = usesTokenPlan(env);
  const primary = tokenPlan
    ? env.LLM_TOKEN_PLAN_COMPLEX_MODEL || 'qwen3.8-max'
    : env.LLM_COMPLEX_MODEL || defaultModel;
  const configured = tokenPlan
    ? env.LLM_TOKEN_PLAN_COMPLEX_FALLBACK_MODELS
    : env.LLM_COMPLEX_FALLBACK_MODELS;
  const fallbacks = configured === undefined
    ? (tokenPlan ? COMPLEX_FALLBACK_MODELS : [])
    : configured.split(',').map((model) => model.trim()).filter(Boolean);
  return [...new Set([primary, ...fallbacks])];
}

export function complexModelSettings(
  model: string,
  maxTokens = 1800,
  caller: { enable_thinking?: boolean; reasoning_effort?: 'low' | 'medium' | 'high' | 'xhigh' | 'max' } = {},
) {
  const qwenThinking = model.startsWith('qwen') && Boolean(caller.enable_thinking);
  return {
    enable_thinking: model === 'glm-5.3' || qwenThinking,
    // Clear primary-only controls before trying a different model family.
    reasoning_effort: model === 'glm-5.3' ? 'low' as const : qwenThinking ? caller.reasoning_effort : undefined,
    max_tokens: model === 'glm-5.3' ? Math.max(4096, maxTokens) : maxTokens,
  };
}

// Provider root: llm.ts appends /v1/chat/completions.
export const TOKEN_PLAN_URL = 'https://token-plan.cn-beijing.maas.aliyuncs.com/compatible-mode';

export function usesTokenPlan(env: Env = process.env) {
  const mode = env.LLM_BILLING_MODE ?? 'pay_as_you_go';
  if (mode !== 'pay_as_you_go' && mode !== 'token_plan') {
    throw new Error('LLM_BILLING_MODE must be pay_as_you_go or token_plan.');
  }
  return mode === 'token_plan';
}

export function tokenPlanCredentials(env: Env = process.env) {
  if (!env.LLM_TOKEN_PLAN_API_KEY?.trim()) {
    throw new Error('LLM_TOKEN_PLAN_API_KEY is required in token_plan mode.');
  }
  return { url: TOKEN_PLAN_URL, apiKey: env.LLM_TOKEN_PLAN_API_KEY };
}
