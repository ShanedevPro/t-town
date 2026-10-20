import type { MutationCtx, QueryCtx } from '../_generated/server';
import { isProtectedDeploymentEnv } from '../campus/env';
import { requireInvitedCampusActor, shouldAllowSimulatedIdentity } from '../campus/identity';

export type PublicWorldActor = {
  tokenIdentifier: string | null;
  universityId?: string;
  allowSimulatedIdentity: boolean;
};

export async function resolvePublicWorldActor(
  ctx: Pick<MutationCtx | QueryCtx, 'auth' | 'db'>,
): Promise<PublicWorldActor> {
  const identity = await ctx.auth.getUserIdentity();
  if (identity?.tokenIdentifier) {
    const actor = await requireInvitedCampusActor(ctx);
    return {
      tokenIdentifier: actor.tokenIdentifier,
      universityId: actor.universityId,
      allowSimulatedIdentity: false,
    };
  }

  if (shouldAllowSimulatedIdentity() && !isProtectedDeploymentEnv()) {
    return {
      tokenIdentifier: null,
      allowSimulatedIdentity: true,
    };
  }

  throw new Error('Sign in before controlling a player.');
}
