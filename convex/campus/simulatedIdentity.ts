import { ConvexError } from 'convex/values';

type EnvLike = Record<string, string | undefined>;

const MIN_ADMIN_TOKEN_LENGTH = 32;

export function assertSimulatedIdentityBinding({
  tokenIdentifier,
  isAdmin,
  env = process.env,
}: {
  tokenIdentifier: string;
  isAdmin: boolean;
  env?: EnvLike;
}) {
  const token = tokenIdentifier.trim();
  if (!token) throw new ConvexError('Simulated identity token is required.');

  if (isAdmin) {
    const expected = env.TTOWN_SIMULATED_ADMIN_TOKEN_IDENTIFIER?.trim();
    if (!expected || expected.length < MIN_ADMIN_TOKEN_LENGTH || token !== expected) {
      throw new ConvexError('Simulated administrator identity is not authorized.');
    }
    return token;
  }

  const generation=env.TTOWN_LOCAL_PREVIEW_GENERATION;
  if(generation && !token.startsWith(`demo:${generation}:`)) throw new ConvexError('This local preview session has expired. Register again.');
  const expected = env.TTOWN_SIMULATED_USER_TOKEN_IDENTIFIER?.trim();
  const starterGeneration = env.TTOWN_LOCAL_PREVIEW_GENERATION || env.TTOWN_STARTER_PREVIEW_GENERATION;
  const starterPrefix = `demo:${starterGeneration}:signal-starter-v1:`;
  if (env.TTOWN_ENV === 'development' && env.TTOWN_ALLOW_SIMULATED_IDENTITY === 'true' &&
      env.TTOWN_STARTER_RESIDENTS_ENABLED === 'true' && starterGeneration &&
      token.startsWith(starterPrefix) && /^resident-(0[1-9]|1[0-2])$/.test(token.slice(starterPrefix.length))) return token;
  if (expected && token !== expected) {
    throw new ConvexError('Simulated identity is not authorized for this QA deployment.');
  }
  return token;
}
