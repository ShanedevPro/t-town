import { readEmailRuntimeConfig } from '../clerkEmail';
import { tokenPlanCredentials, usesTokenPlan } from '../util/billingPlan';

type EnvLike = Record<string, string | undefined>;

export function isProductionEnv(env: EnvLike = process.env) {
  return env.TTOWN_ENV === 'production';
}

export function isProtectedDeploymentEnv(env: EnvLike = process.env) {
  return env.TTOWN_ENV !== 'development';
}

function requireProtectedHttpsUrl(name: string, value: string) {
  try {
    const parsed = new URL(value);
    if (parsed.protocol === 'https:' && !parsed.username && !parsed.password) return;
  } catch {
    // Use one provider-neutral error so configuration failures never echo secrets or URLs.
  }
  throw new Error(`${name} must be a credential-free HTTPS URL in protected deployments.`);
}

function requireProtectedApplicationOrigins(value: string) {
  const origins = value
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  if (origins.length === 0) {
    throw new Error('TTOWN_BETA_APPLICATION_ORIGINS is required in protected deployments.');
  }
  for (const origin of origins) {
    try {
      const parsed = new URL(origin);
      if (
        parsed.protocol === 'https:' &&
        !parsed.username &&
        !parsed.password &&
        parsed.origin === origin
      ) {
        continue;
      }
    } catch {
      // Use one value-neutral error so configuration failures never echo origins or credentials.
    }
    throw new Error(
      'TTOWN_BETA_APPLICATION_ORIGINS must contain exact credential-free HTTPS origins in protected deployments.',
    );
  }
}

export function validateTtownProductionEnv(env: EnvLike = process.env) {
  if (usesTokenPlan(env)) tokenPlanCredentials(env);
  if (env.TTOWN_ENV === 'development') {
    return { ok: true as const };
  }
  if (env.TTOWN_ENV !== 'preview' && env.TTOWN_ENV !== 'production') {
    throw new Error('TTOWN_ENV must explicitly select a protected deployment mode.');
  }
  if (!env.CLERK_JWT_ISSUER_DOMAIN) {
    throw new Error('CLERK_JWT_ISSUER_DOMAIN is required in protected deployments.');
  }
  if (!env.CLERK_WEBHOOK_SIGNING_SECRET) {
    throw new Error('CLERK_WEBHOOK_SIGNING_SECRET is required in protected deployments.');
  }
  if (!env.TTOWN_ADMIN_EMAILS) {
    throw new Error('TTOWN_ADMIN_EMAILS is required in protected deployments.');
  }
  if (!env.TTOWN_BETA_APPLICATION_ORIGINS) {
    throw new Error('TTOWN_BETA_APPLICATION_ORIGINS is required in protected deployments.');
  }
  requireProtectedApplicationOrigins(env.TTOWN_BETA_APPLICATION_ORIGINS);
  if (!env.TTOWN_BETA_RATE_LIMIT_SALT || env.TTOWN_BETA_RATE_LIMIT_SALT.length < 32) {
    throw new Error(
      'TTOWN_BETA_RATE_LIMIT_SALT must be a random value of at least 32 characters in protected deployments.',
    );
  }
  const chatUrl = env.LLM_CHAT_API_URL ?? env.LLM_API_URL;
  const chatKey = env.LLM_CHAT_API_KEY ?? env.LLM_API_KEY;
  if (!chatUrl) {
    throw new Error('LLM_CHAT_API_URL or LLM_API_URL is required in protected deployments.');
  }
  requireProtectedHttpsUrl('LLM chat endpoint', chatUrl);
  if (!chatKey) {
    throw new Error('LLM_CHAT_API_KEY or LLM_API_KEY is required in protected deployments.');
  }

  const embeddingUrl = env.LLM_EMBEDDING_API_URL ?? env.LLM_API_URL ?? chatUrl;
  const embeddingKey =
    env.LLM_EMBEDDING_API_KEY ??
    env.LLM_API_KEY ??
    (embeddingUrl === chatUrl ? chatKey : undefined);
  requireProtectedHttpsUrl('LLM embedding endpoint', embeddingUrl);
  if (!embeddingKey) {
    throw new Error(
      'LLM_EMBEDDING_API_KEY or LLM_API_KEY is required for the configured embedding provider.',
    );
  }

  for (const key of [
    'LLM_MODEL',
    'LLM_FAST_MODEL',
    'LLM_COMPLEX_MODEL',
    'LLM_EMBEDDING_MODEL',
  ] as const) {
    if (!env[key]) throw new Error(`${key} is required in protected deployments.`);
  }
  if (env.TTOWN_ALLOW_SIMULATED_IDENTITY === 'true') {
    throw new Error('Simulated identity must be disabled in protected deployments.');
  }
  if (env.TTOWN_SIMULATED_USER_TOKEN_IDENTIFIER || env.TTOWN_SIMULATED_ADMIN_TOKEN_IDENTIFIER) {
    throw new Error('Simulated identity tokens must be unset in protected deployments.');
  }
  if (env.TTOWN_ALLOW_ANONYMOUS_IDENTITY === 'true') {
    throw new Error('Anonymous identity must be disabled in protected deployments.');
  }
  readEmailRuntimeConfig(env);
  return { ok: true as const };
}
