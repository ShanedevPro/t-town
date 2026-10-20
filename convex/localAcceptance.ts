// Internal controls for deterministic, disposable local acceptance fixtures.
import { v } from 'convex/values';
import type { Doc, TableNames } from './_generated/dataModel';
import { internalMutation, internalQuery } from './_generated/server';
import {
  AUTONOMOUS_AGENT_DAILY_BUDGET_UNITS,
  AUTONOMOUS_AGENT_QUOTA_TOKEN,
  AUTONOMOUS_AGENT_QUOTA_ROW_KEY,
  autonomousAgentQuotaDateStamp,
} from './aiTown/autonomousAgentQuota';
export function assertLocalAcceptance(env: Record<string, string | undefined> = process.env) {
  if (
    env.TTOWN_ENV !== 'development' ||
    env.TTOWN_LOCAL_PET_QA !== 'true' ||
    env.TTOWN_LOCAL_LLM_EVALUATION !== 'true'
  )
    throw new Error('Disposable local acceptance runtime required.');
}
/** Creates only a new synthetic school for registry UI fixtures; never updates a school. */
export const createRegistrySchoolFixture = internalMutation({
  args: { schoolId: v.string() },
  handler: async (ctx, { schoolId }) => {
    assertLocalAcceptance();
    if (!/^qa-registry-[a-z0-9-]{3,64}$/.test(schoolId))
      throw new Error('Unique synthetic registry school required.');
    const existing = await ctx.db
      .query('schools')
      .withIndex('bySchoolId', (q) => q.eq('schoolId', schoolId))
      .unique();
    if (existing) throw new Error('Preserve the existing registry fixture.');
    return await ctx.db.insert('schools', {
      schoolId,
      nameZh: `LOCAL QA ${schoolId}`,
      nameEn: `LOCAL QA ${schoolId}`,
      aliases: [],
      registrationEnabled: false,
      revision: 1,
      updatedAt: Date.now(),
    });
  },
});
export const setAutonomousBudget = internalMutation({
  args: { remainingUnits: v.number() },
  handler: async (ctx, { remainingUnits }) => {
    assertLocalAcceptance();
    if (!Number.isInteger(remainingUnits) || remainingUnits < 0 || remainingUnits > 20)
      throw new Error('Local acceptance grants at most 20 autonomous units at a time.');
    const row = await ctx.db
      .query('campusUserDailyQuotas')
      .withIndex('byUserDay', (q) =>
        q
          .eq('universityId', 'thu_town')
          .eq('tokenIdentifier', AUTONOMOUS_AGENT_QUOTA_TOKEN)
          .eq('dateKey', AUTONOMOUS_AGENT_QUOTA_ROW_KEY),
      )
      .unique();
    const now = Date.now();
    const fields = {
      issuePublishAttempts: AUTONOMOUS_AGENT_DAILY_BUDGET_UNITS - remainingUnits,
      issueDraftAttempts: 0,
      chatMessageAttempts: 0,
      lastChatMessageAt: autonomousAgentQuotaDateStamp(now),
      updatedAt: now,
    };
    if (row) await ctx.db.patch(row._id, fields);
    else
      await ctx.db.insert('campusUserDailyQuotas', {
        ...fields,
        universityId: 'thu_town',
        tokenIdentifier: AUTONOMOUS_AGENT_QUOTA_TOKEN,
        dateKey: AUTONOMOUS_AGENT_QUOTA_ROW_KEY,
        createdAt: now,
      });
    return { remainingUnits, dateStamp: fields.lastChatMessageAt };
  },
});

/** Inspection is internal-only and restricted to the disposable acceptance runtime. */
export const dailyEvidence = internalQuery({
  args: { dateKey: v.optional(v.string()) },
  handler: async (ctx, { dateKey }) => {
    assertLocalAcceptance();
    const runs = dateKey
      ? await ctx.db
          .query('townDailyEditions')
          .withIndex('byCampusDate', (q) => q.eq('universityId', 'thu_town').eq('dateKey', dateKey))
          .take(1)
      : await ctx.db
          .query('townDailyEditions')
          .withIndex('byCampusDate', (q) => q.eq('universityId', 'thu_town'))
          .order('desc')
          .take(10);
    return await Promise.all(
      runs.map(async (run) => ({
        run,
        sources: await Promise.all(run.sourceIds.map((id) => ctx.db.get(id))),
      })),
    );
  },
});
export const petJobs = internalQuery({
  args: { ownerTokenIdentifier: v.string() },
  handler: async (ctx, { ownerTokenIdentifier }) => {
    assertLocalAcceptance();
    if (!ownerTokenIdentifier.includes(':local-ready-'))
      throw new Error('Synthetic acceptance owner required.');
    return await ctx.db
      .query('petModelJobs')
      .withIndex('byOwner', (q) => q.eq('ownerTokenIdentifier', ownerTokenIdentifier))
      .take(100);
  },
});

/** Model an older saved profile only on a fresh, disposable admission fixture. */
export const makeLegacyEntryFixture = internalMutation({
  args: { owner: v.string() },
  handler: async (ctx, { owner }) => {
    assertLocalAcceptance();
    const generation = process.env.TTOWN_LOCAL_PREVIEW_GENERATION;
    if (!generation || !owner.startsWith(`demo:${generation}:local-ready-entry-ui-legacy-`))
      throw new Error('Current disposable legacy entry owner required.');
    const profile = await ctx.db
      .query('studentProfiles')
      .withIndex('byTokenIdentifier', (q) => q.eq('tokenIdentifier', owner))
      .unique();
    const trip = await ctx.db
      .query('petTrips')
      .withIndex('byOwnerStarted', (q) => q.eq('ownerTokenIdentifier', owner))
      .first();
    if (
      !profile ||
      profile.campusId !== 'thu_town' ||
      profile._creationTime < Date.now() - 5 * 60_000 ||
      trip
    )
      throw new Error('Fresh unused profile required; existing fixture history must be preserved.');
    const { _id, _creationTime, campusId, ...legacy } = profile;
    await ctx.db.replace(_id, legacy);
    return {
      before: profile,
      after: await ctx.db.get(_id),
      missingFields: ['campusId'],
      scope: 'Synthetic pre-upgrade missing-campus record; not an import of another user profile.',
    };
  },
});

/** Remove only an unused failed bootstrap edition; its evidence is exported first. */
export const discardUnusedDailyFixture = internalMutation({
  args: { editionId: v.id('townDailyEditions') },
  handler: async (ctx, { editionId }) => {
    assertLocalAcceptance();
    const run = await ctx.db.get(editionId);
    if (
      !run ||
      run.status !== 'failed' ||
      run.sourceIds.length ||
      run.story ||
      run.messages.length ||
      run.content ||
      run.providerAttempts !== 0
    )
      throw new Error('Only an unused failed bootstrap fixture can be discarded.');
    const state = await ctx.db
      .query('townDailyStoryStates')
      .withIndex('byCampus', (q) => q.eq('universityId', 'thu_town'))
      .unique();
    if (state?.latestEditionId === editionId)
      throw new Error('Published continuity must be preserved.');
    if (state?.activeEditionId === editionId)
      await ctx.db.patch(state._id, { activeEditionId: undefined });
    await ctx.db.delete(editionId);
    return true;
  },
});

/** Fixture clock only: never available outside an explicitly disposable local runtime. */
export const backdateDailyFixture = internalMutation({
  args: {
    owner: v.string(),
    dateKey: v.string(),
    postId: v.id('forumPosts'),
    sessionId: v.id('campusNpcChatSessions'),
  },
  handler: async (ctx, args) => {
    assertLocalAcceptance();
    if (!args.owner.includes(':local-ready-source-') || !/^2026-09-2[1-9]$/.test(args.dateKey))
      throw new Error('Bounded synthetic source fixture required.');
    const post = await ctx.db.get(args.postId),
      session = await ctx.db.get(args.sessionId);
    if (post?.authorToken !== args.owner || session?.studentToken !== args.owner)
      throw new Error('Fixture ownership mismatch.');
    const at = Date.parse(`${args.dateKey}T10:00:00Z`);
    await ctx.db.patch(post._id, { createdAt: at, updatedAt: at });
    const turns = await ctx.db
      .query('campusNpcChatTurns')
      .filter((q) => q.eq(q.field('sessionId'), args.sessionId))
      .take(4);
    if (turns.length !== 1 || turns[0].status !== 'completed')
      throw new Error('One completed fixture turn required.');
    const turn = turns[0];
    await ctx.db.patch(turn._id, { createdAt: at + 1, completedAt: at + 3 });
    await ctx.db.patch(turn.studentMessageId!, { createdAt: at + 1 });
    await ctx.db.patch(turn.npcMessageId!, { createdAt: at + 2 });
    const disclosures = await ctx.db
      .query('townDailyDisclosures')
      .withIndex('byAccountCampus', (q) =>
        q.eq('studentToken', args.owner).eq('universityId', 'thu_town'),
      )
      .take(2);
    if (disclosures.length !== 1) throw new Error('One disclosure fixture required.');
    await ctx.db.patch(disclosures[0]._id, { acceptedAt: at - 1000 });
    return { at, turnId: turn._id, studentMessageId: turn.studentMessageId };
  },
});

export const deletionEvidence = internalQuery({
  args: { owner: v.string() },
  handler: async (ctx, { owner }) => {
    assertLocalAcceptance();
    if (!owner.includes(':local-ready-delete-'))
      throw new Error('Synthetic deletion owner required.');
    const job = await ctx.db
      .query('campusAccountDeletionJobs')
      .withIndex('byTokenIdentifier', (q) => q.eq('tokenIdentifier', owner))
      .first();
    const profile = await ctx.db
      .query('studentProfiles')
      .withIndex('byTokenIdentifier', (q) => q.eq('tokenIdentifier', owner))
      .first();
    const pet = await ctx.db
      .query('pets')
      .withIndex('byOwner', (q) => q.eq('ownerTokenIdentifier', owner))
      .first();
    const trips = await ctx.db
      .query('petTrips')
      .withIndex('byOwnerStarted', (q) => q.eq('ownerTokenIdentifier', owner))
      .take(1);
    const feedback = await ctx.db
      .query('gameFeedback')
      .withIndex('byOwner', (q) => q.eq('owner', owner))
      .first();
    return {
      job,
      remaining: { profile: !!profile, pet: !!pet, trips: trips.length > 0, feedback: !!feedback },
    };
  },
});

/** Import a preserved, sanitized pre-upgrade save into one disposable acceptance account. */
export const importLegacyTrip = internalMutation({
  args: { owner: v.string(), worldId: v.id('worlds'), records: v.any() },
  handler: async (ctx, { owner, worldId, records }) => {
    assertLocalAcceptance();
    if (!owner.includes(':local-ready-legacy-import@') || JSON.stringify(records).length > 200000)
      throw new Error('Bounded synthetic legacy import required.');
    if (
      records.trip.status !== 'settled' ||
      records.trip.timingProfile !== undefined ||
      records.trip.dueAt - records.trip.startedAt !== 12 * 3600000 ||
      !Array.isArray(records.events) ||
      records.events.length > 12 ||
      !Array.isArray(records.inventory) ||
      records.inventory.length > 40
    )
      throw new Error('Expected preserved twelve-hour settled legacy trip.');
    const existing = await ctx.db
      .query('petTrips')
      .withIndex('byOwnerStarted', (q) => q.eq('ownerTokenIdentifier', owner))
      .first();
    if (existing) throw new Error('Legacy fixture was already imported; preserve it.');
    const profile = await ctx.db
      .query('studentProfiles')
      .withIndex('byTokenIdentifier', (q) => q.eq('tokenIdentifier', owner))
      .unique();
    const pet = await ctx.db
      .query('pets')
      .withIndex('byOwner', (q) => q.eq('ownerTokenIdentifier', owner))
      .unique();
    if (!profile || !pet) throw new Error('Register and adopt for the synthetic account first.');
    const clean = <T extends TableNames>(row: Doc<T>) => {
      const { _id, _creationTime, ...data } = row;
      return data;
    };
    await ctx.db.replace(profile._id, {
      ...clean<'studentProfiles'>(records.profile),
      tokenIdentifier: owner,
      verifiedEmail: profile.verifiedEmail,
      verifiedEmailDomain: profile.verifiedEmailDomain,
    });
    await ctx.db.replace(pet.ownerId, {
      ...clean<'petOwners'>(records.owner),
      ownerTokenIdentifier: owner,
    });
    await ctx.db.replace(pet._id, {
      ...clean<'pets'>(records.pet),
      ownerTokenIdentifier: owner,
      ownerId: pet.ownerId,
    });
    const tripId = await ctx.db.insert('petTrips', {
      ...clean<'petTrips'>(records.trip),
      ownerTokenIdentifier: owner,
      petId: pet._id,
      worldId,
    });
    for (const event of records.events)
      await ctx.db.insert('petTripEvents', {
        ...clean<'petTripEvents'>(event),
        tripId,
        ownerTokenIdentifier: owner,
      });
    for (const old of await ctx.db
      .query('petInventories')
      .withIndex('byOwner', (q) => q.eq('ownerTokenIdentifier', owner))
      .collect())
      await ctx.db.delete(old._id);
    for (const item of records.inventory)
      await ctx.db.insert('petInventories', {
        ...clean<'petInventories'>(item),
        ownerTokenIdentifier: owner,
      });
    return { tripId, durationHours: 12, eventCount: records.events.length };
  },
});
