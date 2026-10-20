import { townProfile } from '../schoolRegistry/town';
import { ConvexError } from 'convex/values';
import type { MutationCtx, QueryCtx } from '../_generated/server';
import { requireInvitedCampusActor, type CampusIdentityArgs } from './identity';
import { TOWN_DAILY_DISCLOSURE_VERSION } from '../../shared/townDaily';
import { enabled } from './townDailyValidation';
export async function townDailyActor(ctx: QueryCtx | MutationCtx, args: CampusIdentityArgs) {
  const actor = await requireInvitedCampusActor(ctx, args);
  const profile = await townProfile(ctx.db, actor.tokenIdentifier);
  const deletion = await ctx.db
    .query('campusAccountDeletionJobs')
    .withIndex('byTokenIdentifier', (q) => q.eq('tokenIdentifier', actor.tokenIdentifier))
    .first();
  if (
    actor.townId !== 'ttown' ||
    !profile ||
    (deletion && ['processing', 'failed'].includes(deletion.status))
  )
    throw new ConvexError({ code: 'TOWN_DAILY_ACCESS' });
  return actor;
}
export async function disclosureFor(db: QueryCtx['db'], token: string, campus: string) {
  return db
    .query('townDailyDisclosures')
    .withIndex('byAccountCampus', (q) => q.eq('studentToken', token).eq('universityId', campus))
    .unique();
}
/** Enforce only new start/send flows; never call this from historical read endpoints. */
export async function assertTownChatDisclosure(
  ctx: Pick<QueryCtx, 'db'>,
  actorToken: string,
  campus: string,
): Promise<void> {
  if (!enabled()) return;
  const disclosure = await disclosureFor(ctx.db, actorToken, campus);
  if (!disclosure || disclosure.version !== TOWN_DAILY_DISCLOSURE_VERSION)
    throw new ConvexError({ code: 'TOWN_CHAT_DISCLOSURE_REQUIRED' });
}
