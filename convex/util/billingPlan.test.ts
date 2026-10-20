import { complexModelCandidates } from './billingPlan';

test('switching plans selects independent primary and fallback settings', () => {
  const env = {
    LLM_TOKEN_PLAN_COMPLEX_MODEL: 'qwen3.8-max',
    LLM_TOKEN_PLAN_COMPLEX_FALLBACK_MODELS: 'deepseek-v4-pro,glm-5.3,qwen3.8-flash',
    LLM_COMPLEX_MODEL: 'paid-primary',
    LLM_COMPLEX_FALLBACK_MODELS: 'paid-secondary,paid-flash',
  };
  expect(complexModelCandidates('default', { ...env, LLM_BILLING_MODE: 'token_plan' }))
    .toEqual(['qwen3.8-max', 'deepseek-v4-pro', 'glm-5.3', 'qwen3.8-flash']);
  expect(complexModelCandidates('default', { ...env, LLM_BILLING_MODE: 'pay_as_you_go' }))
    .toEqual(['paid-primary', 'paid-secondary', 'paid-flash']);
});

test('empty fallbacks disable the chain; lists are trimmed and deduplicated', () => {
  expect(complexModelCandidates('default', { LLM_BILLING_MODE: 'token_plan', LLM_TOKEN_PLAN_COMPLEX_FALLBACK_MODELS: '' }))
    .toEqual(['qwen3.8-max']);
  expect(complexModelCandidates('default', { LLM_COMPLEX_FALLBACK_MODELS: ' a, ,a, default,b ' }))
    .toEqual(['default', 'a', 'b']);
  expect(complexModelCandidates('legacy', {})).toEqual(['legacy']);
});
