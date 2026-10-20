import { ConvexError } from 'convex/values';
import type { MutationCtx, QueryCtx } from '../_generated/server';
import {
  initialQuestState,
  GOLDIE_QUEST_VERSION,
  effectiveTrackedQuest,
  type QuestFact,
  type QuestState,
  type QuestId,
} from '../../shared/goldieQuests';
export const readQuestRecord = (ctx: QueryCtx | MutationCtx, token: string) =>
  ctx.db
    .query('goldieQuestProgress')
    .withIndex('byOwner', (q) => q.eq('ownerTokenIdentifier', token).eq('universityId', 'thu_town'))
    .unique();
export async function assertQuestAccountAvailable(ctx: QueryCtx | MutationCtx, token: string) {
  const deletion = await ctx.db
    .query('campusAccountDeletionJobs')
    .withIndex('byTokenIdentifier', (q) => q.eq('tokenIdentifier', token))
    .first();
  if (deletion && ['processing', 'failed'].includes(deletion.status))
    throw new ConvexError('Account deletion is in progress.');
}
export async function ensureQuestRecord(ctx: MutationCtx, token: string) {
  await assertQuestAccountAvailable(ctx, token);
  const existing = await readQuestRecord(ctx, token);
  if (existing) {
    if (existing.version < GOLDIE_QUEST_VERSION) {
      const state = await readQuestState(ctx, token);
      await ctx.db.patch(existing._id, {
        version: GOLDIE_QUEST_VERSION,
        tracked: state.tracked,
        companionWelcomeSeenAt: state.companionWelcomeSeenAt,
        goldieWelcomeSeenAt: state.goldieWelcomeSeenAt,
      });
      return (await ctx.db.get(existing._id))!;
    }
    return existing;
  }
  const defaults = initialQuestState();
  const id = await ctx.db.insert('goldieQuestProgress', {
    ...defaults,
    facts: [],
    ownerTokenIdentifier: token,
    universityId: 'thu_town',
    updatedAt: Date.now(),
  });
  return (await ctx.db.get(id))!;
}
/** Only successful business mutations call this helper; it is not a public endpoint. */
export async function recordQuestFact(
  ctx: MutationCtx,
  token: string,
  key: QuestFact,
  source: string,
) {
  const state = await ensureQuestRecord(ctx, token);
  if (!state.facts.some((f) => f.key === key))
    await ctx.db.patch(state._id, {
      facts: [...state.facts, { key, source, at: Date.now() }],
      updatedAt: Date.now(),
    });
}
export async function readQuestState(
  ctx: QueryCtx | MutationCtx,
  token: string,
): Promise<QuestState> {
  const record = await readQuestRecord(ctx, token);
  const state: QuestState = record
    ? {
        version: record.version,
        facts: record.facts.map((f) => f.key as QuestFact),
        claimed: record.claimed as QuestId[],
        tracked: record.tracked as QuestId,
        paused: record.paused,
        graduatedAt: record.graduatedAt,
        companionWelcomeSeenAt: record.companionWelcomeSeenAt,
        goldieWelcomeSeenAt: record.goldieWelcomeSeenAt,
      }
    : initialQuestState();
  // Entry adoption and a trip started before opening the journal still count.
  const pet = await ctx.db
    .query('pets')
    .withIndex('byOwner', (q) => q.eq('ownerTokenIdentifier', token))
    .unique();
  if (
    pet?.universityId === 'thu_town' &&
    pet.adoptionStatus === 'named' &&
    !state.facts.includes('pet_named')
  )
    state.facts.push('pet_named');
  if (pet?.universityId === 'thu_town' && pet.adoptionStatus === 'named')
    state.companion = { species: pet.species, name: pet.name };
  if (record && record.version < GOLDIE_QUEST_VERSION) {
    if (state.facts.includes('pet_named')) state.companionWelcomeSeenAt ??= record.updatedAt || 1;
    if (state.facts.includes('goldie_met')) state.goldieWelcomeSeenAt ??= record.updatedAt || 1;
  }
  state.version = GOLDIE_QUEST_VERSION;
  const trip = await ctx.db
    .query('petTrips')
    .withIndex('byOwnerStarted', (q) => q.eq('ownerTokenIdentifier', token))
    .order('desc')
    .first();
  if (trip?.universityId === 'thu_town')
    for (const fact of ['plan_saved', 'trip_started'] as const)
      if (!state.facts.includes(fact)) state.facts.push(fact);
  const wallet = await ctx.db
    .query('petOwners')
    .withIndex('byOwner', (q) => q.eq('ownerTokenIdentifier', token))
    .unique();
  state.coins = wallet?.coins ?? 0;
  state.tracked = effectiveTrackedQuest(state);
  return state;
}
