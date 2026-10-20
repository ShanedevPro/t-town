import { makeFunctionReference } from 'convex/server';
import { accountAccess } from '../schoolRegistry/access';
import { ConvexError, v } from 'convex/values';
import type { ActionCtx, MutationCtx, QueryCtx } from '../_generated/server';
import { classifyVerifiedEmail, type CampusAffiliationType, type CampusId } from './entry';
import { isProtectedDeploymentEnv, validateTtownProductionEnv } from './env';
import { assertSimulatedIdentityBinding } from './simulatedIdentity';

type EnvLike = Record<string, string | undefined>;

export const campusIdentityArgValidators = {
  simulatedEmail: v.optional(v.string()),
  tokenIdentifier: v.optional(v.string()),
};

export type CampusIdentityArgs = {
  simulatedEmail?: string;
  tokenIdentifier?: string;
};

export type CampusActor = {
  tokenIdentifier: string;
  verifiedEmail: string;
  verifiedEmailDomain: string;
  universityId: CampusId; // Compatibility namespace for the unchanged THU runtime.
  townId: 'ttown';
  homeUniversityId: string;
  admitted: boolean;
  affiliationType: CampusAffiliationType;
  isAdmin: boolean;
};

export function parseAdminEmails(value: string | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
}

export function shouldAllowSimulatedIdentity(env: EnvLike = process.env) {
  return env.TTOWN_ALLOW_SIMULATED_IDENTITY === 'true' && !isProtectedDeploymentEnv(env);
}

export function shouldAllowAnonymousIdentity(env: EnvLike = process.env) {
  return env.TTOWN_ALLOW_ANONYMOUS_IDENTITY === 'true' && !isProtectedDeploymentEnv(env);
}

export function buildCampusActorFromEmail({
  tokenIdentifier,
  email,
  adminEmails,
  classification: suppliedClassification,
  admitted = false,
}: {
  tokenIdentifier: string;
  email: string;
  adminEmails: readonly string[];
  classification?: ReturnType<typeof classifyVerifiedEmail>;
  admitted?: boolean;
}): CampusActor {
  const classification = suppliedClassification ?? classifyVerifiedEmail(email);
  if (
    classification.status !== 'supported' ||
    !classification.campusId ||
    !classification.affiliationType
  ) {
    throw new ConvexError('Use an approved, verified school email to enter T-Town.');
  }

  const normalizedAdminEmails = adminEmails.map((adminEmail) => adminEmail.trim().toLowerCase());

  return {
    tokenIdentifier,
    verifiedEmail: classification.email,
    verifiedEmailDomain: classification.domain,
    universityId: 'thu_town',
    townId: 'ttown',
    homeUniversityId: classification.homeUniversityId!,
    admitted,
    affiliationType: classification.affiliationType,
    isAdmin: normalizedAdminEmails.includes(classification.email),
  };
}

type ActorContext = Pick<ActionCtx | MutationCtx | QueryCtx, 'auth'> & {
  db?: QueryCtx['db'];
  runQuery?: ActionCtx['runQuery'];
};
async function verifiedIdentity(
  ctx: Pick<ActionCtx | MutationCtx | QueryCtx, 'auth'>,
  args: CampusIdentityArgs,
) {
  validateTtownProductionEnv();
  const identity = await ctx.auth.getUserIdentity();
  if (identity?.tokenIdentifier && identity.emailVerified && identity.email)
    return { token: identity.tokenIdentifier, email: identity.email.trim().toLowerCase() };
  if (args.simulatedEmail && shouldAllowSimulatedIdentity()) {
    const email = args.simulatedEmail.trim().toLowerCase(),
      token = args.tokenIdentifier?.trim() || `simulated:${email}`;
    assertSimulatedIdentityBinding({
      tokenIdentifier: token,
      isAdmin: parseAdminEmails(process.env.TTOWN_ADMIN_EMAILS).includes(email),
    });
    return { token, email };
  }
  throw new ConvexError('Sign in with a verified school email.');
}
export async function requireCampusActor(
  ctx: ActorContext,
  args: CampusIdentityArgs = {},
): Promise<CampusActor> {
  const { token, email } = await verifiedIdentity(ctx, args);
  const adminEmails = parseAdminEmails(process.env.TTOWN_ADMIN_EMAILS);
  const access = ctx.db
    ? await accountAccess(ctx.db, token, email)
    : ctx.runQuery
      ? await ctx.runQuery(
          makeFunctionReference<'query'>('schoolRegistry:resolveAccountInternal'),
          { token, email },
        )
      : null;
  if (!access) throw new ConvexError('School registry unavailable. Retry before entering.');
  if (access.revoked) throw new ConvexError('Account access has been revoked.');
  if (!access.admitted && !adminEmails.includes(email)) throw new ConvexError('Complete beta access and your character profile before entering T-Town.');
  return buildCampusActorFromEmail({
    tokenIdentifier: token,
    email,
    adminEmails,
    classification: access.classification,
    admitted: access.admitted,
  });
}

type DatabaseAuthContext = Pick<QueryCtx | MutationCtx, 'auth' | 'db'>;
type ActionAuthContext = Pick<ActionCtx, 'auth' | 'runQuery'>;

export async function requireInvitedCampusActor(
  ctx: DatabaseAuthContext | ActionAuthContext,
  args: CampusIdentityArgs = {},
) {
  const actor = await requireCampusActor(ctx, args);
  if (!actor.admitted && !actor.isAdmin)
    throw new ConvexError('Complete registration before entering T-Town.');
  return actor;
}

export async function requireAdminActor(
  ctx: Pick<ActionCtx | MutationCtx | QueryCtx, 'auth'>,
  args: CampusIdentityArgs = {},
) {
  const { token, email } = await verifiedIdentity(ctx, args);
  if (!parseAdminEmails(process.env.TTOWN_ADMIN_EMAILS).includes(email))
    throw new ConvexError('Admin access required.');
  // Explicit administrator allowlist bootstraps review even before the registry is imported.
  return {
    tokenIdentifier: token,
    verifiedEmail: email,
    verifiedEmailDomain: email.split('@')[1],
    universityId: 'thu_town' as const,
    townId: 'ttown' as const,
    homeUniversityId: 'thu_town',
    affiliationType: 'unknown' as const,
    isAdmin: true,
    admitted: true,
  };
}

export function requireAdminUniversityScope(
  admin: { universityId: string },
  targetUniversityId?: string,
) {
  return targetUniversityId ?? admin.universityId;
}
