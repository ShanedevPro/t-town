import { convexTest } from 'convex-test';
import { jest } from '@jest/globals';
import schema from './schema';
import { api, internal } from './_generated/api';
import { internalAction } from './_generated/server';
import { v } from 'convex/values';
import { legalPetOpportunities } from '../data/petAdventure/opportunities';
import { passesPetEncounterRoll } from '../data/petAdventure/homecoming';
import { POSTCARD_CONTENT_VERSION, petSpecies, deterministicUnit } from '../data/petAdventure/game';
import { POSTCARD_ASSETS } from '../data/petAdventure/postcards';
import {
  emptyTripDraft,
  readTripDraft,
  tripDepartureFields,
} from '../src/components/pet-adventure/tripDraft';
import type { Id } from './_generated/dataModel';

const modules = {
  './petAdventure.ts': () => import('./petAdventure'),
  './_generated/server.js': () => import('./_generated/server.js'),
  // Deterministic model double for transaction tests. Real-provider checks are separate.
  './petAdventure/ai.ts': async () => ({
    run: internalAction({
      args: { jobId: v.id('petModelJobs') },
      handler: async (ctx, { jobId }) => {
        const claim = await ctx.runMutation(internal.petAdventure.claimModelJob, { jobId });
        if (!claim) return;
        await ctx.runMutation(internal.petAdventure.recordModelAttempt, {
          jobId,
          lease: claim.leaseUntil,
        });
        const context = JSON.parse(claim.context);
        if (context.reportFormat === 'homecoming-v1') {
          expect(context.mission).toBeTruthy();
          expect(
            context.moments.every(
              (m: { id: string; description: string }) => m.id && m.description,
            ),
          ).toBe(true);
        }
        const output =
          context.task === 'decision'
            ? JSON.stringify({ actionId: context.choices[0].actionId })
            : JSON.stringify({
                ...(context.reportFormat === 'homecoming-v1'
                  ? {
                      title: 'Back home',
                      eventIds: context.moments.map((moment: { id: string }) => moment.id),
                    }
                  : {}),
                text: 'A quiet, recorded day.',
                lines: ['Hello from the same street.'],
              });
        await ctx.runMutation(internal.petAdventure.finishModelJob, {
          jobId,
          lease: claim.leaseUntil,
          output,
          latencyMs: 1,
        });
      },
    }),
  }),
};

test.each(['new', 'legacy', 'invalid-ai'] as const)(
  'transaction applies gentle outcome and safe fallback without changing legacy penalties: %s',
  async (kind) => {
    jest.useFakeTimers().setSystemTime(new Date('2026-09-28T12:00:00Z'));
    try {
      const { t, user, trip } = await startPersonalTrip();
      const seed = Array.from({ length: 1000 }, (_, i) => `both-rolls-${i}`).find(
        (s) =>
          deterministicUnit(s, 'postcard:mishap-budget') < 0.3 &&
          deterministicUnit(s, 'setback:0') < 0.3,
      )!;
      await t.run((ctx) =>
        ctx.db.patch(trip._id, {
          rngSeed: seed,
          majorSetbackBudget: true,
          contentVersion:
            kind === 'legacy' ? 'pet-adventure-v3-homecoming' : POSTCARD_CONTENT_VERSION,
        }),
      );
      await t.mutation(internal.petAdventure.runTripStep, { tripId: trip._id, step: 0 });
      const job = (await t.run(async (ctx) =>
        ctx.db.get((await ctx.db.get(trip._id))!.decisionJobId!),
      ))!;
      const legal = legalPetOpportunities({
        now: Date.now(),
        seed,
        step: 0,
        energy: 100,
        budget: 5,
        coinPaid: false,
        chapters: {},
        previousActions: [],
        owned: [],
      });
      const action = {
        ...legal.find((c) => c.id === 'try_arcade_challenge')!,
        ability: 'creativity' as const,
        outcome: 'failed' as const,
      };
      const rest = legal.find((c) => c.id === 'rest_by_warm_stall')!;
      await t.run((ctx) =>
        ctx.db.patch(job._id, { maxAttempts: 1, choicesJson: JSON.stringify([action, rest]) }),
      );
      const claim = (await t.mutation(internal.petAdventure.claimModelJob, { jobId: job._id }))!;
      const args = {
        jobId: job._id,
        lease: claim.leaseUntil,
        output: kind === 'invalid-ai' ? 'invalid' : JSON.stringify({ actionId: action.id }),
        latencyMs: 1,
      };
      await t.mutation(internal.petAdventure.finishModelJob, args);
      await t.mutation(internal.petAdventure.finishModelJob, args);
      const report = await user.query(api.petAdventure.getReport, { tripId: trip._id });
      expect(report.events).toHaveLength(1);
      const event = report.events[0];
      const stored = (await t.run((ctx) => ctx.db.get(trip._id)))!;
      if (kind === 'new') {
        expect(event).toMatchObject({
          smallMishap: true,
          isMajorSetback: false,
          moodDelta: -3,
          coinCost: 3,
          energyDelta: -10,
        });
        expect(stored.setbackPenalty).toBeUndefined();
      } else if (kind === 'legacy') {
        expect(event.sceneKey).toBeUndefined();
        expect(event.isMajorSetback).toBe(true);
        expect(stored.setbackPenalty).toEqual({ stat: 'creativity', amount: 2 });
      } else {
        expect(event.actionId).toBe(rest.id);
        expect(event.smallMishap).toBe(false);
        expect(event.coinCost).toBe(0);
      }
    } finally {
      jest.useRealTimers();
    }
  },
);

test.each(petSpecies)(
  'postcard settlement snapshots %s, survives retries and grounds report/chat',
  async (species) => {
    jest.useFakeTimers().setSystemTime(new Date('2026-09-28T12:00:00Z'));
    try {
      const { t, user, pet, trip } = await startPersonalTrip();
      await t.run(async (ctx) => {
        await ctx.db.patch(pet._id, { species });
        await ctx.db.patch(trip._id, { launchSpecies: species });
      });
      await t.mutation(internal.petAdventure.runTripStep, { tripId: trip._id, step: 0 });
      const job = (await t.run(async (ctx) =>
        ctx.db.get((await ctx.db.get(trip._id))!.decisionJobId!),
      ))!;
      const activity = legalPetOpportunities({
        contentVersion: POSTCARD_CONTENT_VERSION,
        now: Date.now(),
        seed: 'test',
        step: 0,
        energy: 100,
        budget: 20,
        coinPaid: false,
        chapters: {},
        previousActions: [],
        owned: [],
      }).find((c) => c.id === 'sketch_idea_napkin')!;
      await t.run((ctx) => ctx.db.patch(job._id, { choicesJson: JSON.stringify([activity]) }));
      const claim = (await t.mutation(internal.petAdventure.claimModelJob, { jobId: job._id }))!;
      await t.mutation(internal.petAdventure.finishModelJob, {
        jobId: job._id,
        lease: claim.leaseUntil,
        output: JSON.stringify({ actionId: activity.id }),
        latencyMs: 1,
      });
      jest.setSystemTime(trip.dueAt + 1);
      await t.mutation(internal.petAdventure.finalizeTrip, { tripId: trip._id });
      const first = await user.query(api.petAdventure.getReport, { tripId: trip._id });
      expect(first.postcard).toMatchObject({
        species,
        mode: 'illustration',
        eventId: first.events[0]._id,
      });
      expect(
        POSTCARD_ASSETS.some((a) => a.id === first.postcard?.assetId && a.species === species),
      ).toBe(true);
      const reportJob = (await t.run(async (ctx) =>
        (await ctx.db.query('petModelJobs').collect()).find((j) => j.kind === 'report'),
      ))!;
      expect(JSON.parse(reportJob.context).selectedMoment.id).toBe(first.photoEventId);
      // A missing focus is invalid even when its other event references are valid.
      await t.run((ctx) => ctx.db.patch(reportJob._id, { maxAttempts: 1 }));
      const reportClaim = (await t.mutation(internal.petAdventure.claimModelJob, {
        jobId: reportJob._id,
      }))!;
      await t.mutation(internal.petAdventure.finishModelJob, {
        jobId: reportJob._id,
        lease: reportClaim.leaseUntil,
        output: JSON.stringify({ title: 'No focus', text: 'A trip.', eventIds: [] }),
        latencyMs: 1,
      });
      expect(
        (await user.query(api.petAdventure.getReport, { tripId: trip._id })).trip.narrativeStatus,
      ).toBe('failed');
      await t.mutation(internal.petAdventure.finalizeTrip, { tripId: trip._id });
      const second = await user.query(api.petAdventure.getReport, { tripId: trip._id });
      expect(second.postcard).toEqual(first.postcard);
      const home = await user.query(api.petAdventure.getHome, {});
      expect(home.owner?.reservedCoins).toBe(0);
      expect(home.recentTrips?.[0]?.postcard).toEqual(first.postcard);
      await user.mutation(api.petAdventure.sendChatMessage, {
        tripId: trip._id,
        eventId: first.photoEventId,
        text: 'Tell me about this picture.',
        requestId: 'postcard-chat',
      });
      const chat = (await t.run(async (ctx) =>
        (await ctx.db.query('petModelJobs').collect()).find((j) => j.kind === 'chat'),
      ))!;
      expect(JSON.parse(chat.context).selectedMoment.id).toBe(first.photoEventId);
      expect((await t.run((ctx) => ctx.db.query('petChatSessions').first()))?.eventId).toBe(
        first.photoEventId,
      );
      expect((await t.run((ctx) => ctx.db.get(trip._id)))?.growth).toEqual(trip.growth);
    } finally {
      jest.useRealTimers();
    }
  },
);

const managedEnvKeys = [
  'TTOWN_ENV',
  'TTOWN_PET_ADVENTURE_ENABLED',
  'TTOWN_ALLOW_SIMULATED_IDENTITY',
  'TTOWN_PERSONAL_CAMPUS',
  'TTOWN_PET_TIMING_PROFILE',
  'TTOWN_LOCAL_PET_QA',
  'TTOWN_LOCAL_LLM_EVALUATION',
] as const;
const previousEnv = Object.fromEntries(
  managedEnvKeys.map((key) => [key, process.env[key]]),
) as Record<string, string | undefined>;

beforeEach(() => {
  process.env.TTOWN_ENV = 'development';
  process.env.TTOWN_PET_ADVENTURE_ENABLED = 'true';
  process.env.TTOWN_ALLOW_SIMULATED_IDENTITY = 'false';
  process.env.TTOWN_PERSONAL_CAMPUS = 'false';
  delete process.env.TTOWN_PET_TIMING_PROFILE;
  delete process.env.TTOWN_LOCAL_PET_QA;
  delete process.env.TTOWN_LOCAL_LLM_EVALUATION;
});

afterAll(() => {
  for (const [key, value] of Object.entries(previousEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

const identity = {
  subject: 'user_pet_test',
  tokenIdentifier: 'https://pet.test|user_pet_test',
  email: 'pet-test@mails.tsinghua.edu.cn',
  emailVerified: true,
};

async function admitTestIdentity(
  t: ReturnType<typeof convexTest>,
  token = identity.tokenIdentifier,
) {
  await t.run((ctx) =>
    ctx.db.insert('accountAdmissions', {
      tokenIdentifier: token,
      townId: 'ttown',
      verifiedEmail: identity.email,
      verifiedEmailDomain: 'mails.tsinghua.edu.cn',
      homeUniversityId: 'thu_town',
      approvedDomainRevision: 1,
      admittedAt: Date.now(),
      status: 'active',
      source: 'registration',
      updatedAt: Date.now(),
    }),
  );
}

async function makeTest() {
  const t = convexTest(schema, modules);
  await admitTestIdentity(t);
  return { t, user: t.withIdentity(identity) };
}

// Travel and purchase tests have an explicit earned balance. Adoption itself now grants zero coins.
async function fundTestWallet(
  t: Awaited<ReturnType<typeof makeTest>>['t'],
  token = identity.tokenIdentifier,
) {
  await t.run(async (ctx) => {
    const owner = (await ctx.db
      .query('petOwners')
      .withIndex('byOwner', (q) => q.eq('ownerTokenIdentifier', token))
      .unique())!;
    await ctx.db.patch(owner._id, { coins: 100 });
  });
}

async function preparePersonalTrip() {
  process.env.TTOWN_PERSONAL_CAMPUS = 'true';
  const { t, user } = await makeTest();
  const pet = await user.mutation(api.petAdventure.openEgg, { requestId: 'egg-safety' });
  await fundTestWallet(t);
  await user.mutation(api.petAdventure.finishNaming, { name: 'Abu', requestId: 'name-safety' });
  const worldId = await t.run(async (ctx) => {
    const engineId = await ctx.db.insert('engines', { running: true, generationNumber: 0 });
    const id = await ctx.db.insert('worlds', {
      nextId: 1,
      agents: [],
      conversations: [],
      players: [],
    });
    await ctx.db.insert('worldStatus', {
      worldId: id,
      engineId,
      universityId: 'thu_town',
      isDefault: true,
      lastViewed: Date.now(),
      status: 'running',
    });
    await ctx.db.insert('studentProfiles', {
      tokenIdentifier: identity.tokenIdentifier,
      universityId: 'thu_town',
      nickname: 'Test',
      avatar: 'f1',
      entryYear: 2026,
      studentStage: 'undergraduate',
      schoolOrDepartment: 'Computer Science',
      residentialCollege: '',
      disciplineFaction: 'science',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
    return id;
  });
  return { t, user, pet, worldId };
}

async function startPersonalTrip(publicEncounters = false) {
  const { t, user, pet, worldId } = await preparePersonalTrip();
  const trip = await user.mutation(api.petAdventure.startTrip, {
    worldId,
    reportedPosition: { x: 38, y: 6 },
    instruction: 'Read quietly.',
    spendCap: 5,
    packedSupplyItemIds: [],
    publicEncounters,
    requestId: 'trip-safety',
  });
  return { t, user, pet, trip, worldId };
}

// Saved mutual-consent fixture: deterministic coverage independent of the encounter roll.
async function socialAccuracyFixture(reverse = false, sameName = false) {
  const fixture = await startPersonalTrip(true);
  const { t, pet, trip } = fixture;
  const other = await t.run(async (ctx) => {
    await ctx.db.patch(pet._id, { publicEncounters: true, name: 'Kapi', species: 'capybara' });
    const { _id: _p, _creationTime: _pc, ...petFields } = (await ctx.db.get(pet._id))!;
    const otherPetId = await ctx.db.insert('pets', {
      ...petFields,
      name: sameName ? 'Kapi' : 'Abu',
      species: 'dog',
      ownerTokenIdentifier: 'other-owner',
    });
    const { _id: _t, _creationTime: _tc, ...tripFields } = (await ctx.db.get(trip._id))!;
    const otherTripId = await ctx.db.insert('petTrips', {
      ...tripFields,
      petId: otherPetId,
      ownerTokenIdentifier: 'other-owner',
    });
    const encounterId = await ctx.db.insert('petEncounters', {
      tripId: reverse ? otherTripId : trip._id,
      counterpartTripId: reverse ? trip._id : otherTripId,
      ownerTokenIdentifier: reverse ? 'other-owner' : identity.tokenIdentifier,
      counterpartOwnerTokenIdentifier: reverse ? identity.tokenIdentifier : 'other-owner',
      venue: 'music_stage',
      participantPetNames: reverse
        ? [sameName ? 'Kapi' : 'Abu', 'Kapi']
        : ['Kapi', sameName ? 'Kapi' : 'Abu'],
      dialogue: [],
      occurredAt: Date.now(),
      counterpartDeleted: false,
      createdAt: Date.now(),
    });
    return { otherPetId, otherTripId, encounterId };
  });
  return { ...fixture, ...other };
}

test.each([false, true])(
  'social context resolves same-name counterparts by trip IDs, reverse=%s',
  async (reverse) => {
    jest.useFakeTimers().setSystemTime(new Date('2026-09-29T12:00:00Z'));
    try {
      const { t, user, trip } = await socialAccuracyFixture(reverse, true);
      await user.mutation(api.petAdventure.sendChatMessage, {
        tripId: trip._id,
        text: 'Who did I meet?',
        requestId: 'social-identity',
      });
      const job = (await t.run(async (ctx) =>
        (await ctx.db.query('petModelJobs').collect()).find((j) => j.kind === 'chat'),
      ))!;
      const context = JSON.parse(job.context);
      expect(context.socialFacts.self.species).toBe('capybara');
      expect(context.socialFacts.otherPets).toMatchObject([
        { name: 'Kapi', species: 'dog', kind: 'other_player_pet' },
      ]);
      expect(context.trip).not.toHaveProperty('report');
      expect(context.trip).not.toHaveProperty('reportTitle');
      await t.finishAllScheduledFunctions(() => jest.runAllTimers());
    } finally {
      jest.useRealTimers();
    }
  },
);

test.each(['chat', 'report'] as const)(
  'contradictory %s retries then saves factual fallback exactly once',
  async (kind) => {
    jest.useFakeTimers().setSystemTime(new Date('2026-09-29T12:00:00Z'));
    try {
      const { t, user, trip } = await socialAccuracyFixture();
      if (kind === 'report') {
        jest.setSystemTime(trip.dueAt);
        await t.mutation(internal.petAdventure.finalizeTrip, { tripId: trip._id });
      } else
        await user.mutation(api.petAdventure.sendChatMessage, {
          tripId: trip._id,
          language: 'en',
          text: 'Who did you meet?',
          requestId: 'social-chat',
        });
      const job = (await t.run(async (ctx) =>
        (await ctx.db.query('petModelJobs').collect()).find((j) => j.kind === kind),
      ))!;
      const context = JSON.parse(job.context);
      if (kind === 'report') expect(context.socialFacts.otherPets[0]).not.toHaveProperty('name');
      for (let attempt = 0; attempt < job.maxAttempts; attempt++) {
        const claim = (await t.mutation(internal.petAdventure.claimModelJob, { jobId: job._id }))!;
        await t.mutation(internal.petAdventure.recordModelAttempt, {
          jobId: job._id,
          lease: claim.leaseUntil,
        });
        const args = {
          jobId: job._id,
          lease: claim.leaseUntil,
          output: JSON.stringify({
            title: 'Home again',
            text: 'I did not meet any other pets.',
            eventIds: [],
          }),
          latencyMs: 1,
        };
        await t.mutation(internal.petAdventure.finishModelJob, args);
        await t.mutation(internal.petAdventure.finishModelJob, args);
        if (attempt < job.maxAttempts - 1)
          expect((await t.run((ctx) => ctx.db.get(job._id)))!.status).toBe('pending');
      }
      expect((await t.run((ctx) => ctx.db.get(job._id)))!.status).toBe('failed');
      if (kind === 'chat') {
        const messages = await t.run((ctx) => ctx.db.query('petChatMessages').collect());
        expect(messages.filter((m) => m.author === 'pet')).toHaveLength(1);
        expect(messages.find((m) => m.author === 'pet')!.text).toContain('did meet Abu');
      } else {
        const report = await user.query(api.petAdventure.getReport, { tripId: trip._id });
        expect(report.trip.narrative).toContain("another player's pet");
        expect(report.trip.narrative).not.toContain('Abu');
        expect(report.trip.narrativeTitle).toBeUndefined();
        expect(report.trip.status).toBe('settled');
      }
      await t.finishAllScheduledFunctions(() => jest.runAllTimers());
    } finally {
      jest.useRealTimers();
    }
  },
);

test.each(
  ['chat', 'report'].flatMap((kind) =>
    ['consent', 'trip-optout', 'block', 'deletion'].map((privacy) => ({ kind, privacy })),
  ),
)('late $kind cannot publish revoked encounter identities: $privacy', async ({ kind, privacy }) => {
  jest.useFakeTimers().setSystemTime(new Date('2026-09-29T12:00:00Z'));
  try {
    const { t, user, trip, otherPetId, otherTripId, encounterId } = await socialAccuracyFixture();
    if (kind === 'report') {
      jest.setSystemTime(trip.dueAt);
      await t.mutation(internal.petAdventure.finalizeTrip, { tripId: trip._id });
    } else
      await user.mutation(api.petAdventure.sendChatMessage, {
        tripId: trip._id,
        text: 'Who did you meet?',
        requestId: 'social-private',
      });
    const job = (await t.run(async (ctx) =>
      (await ctx.db.query('petModelJobs').collect()).find((j) => j.kind === kind),
    ))!;
    const claim = (await t.mutation(internal.petAdventure.claimModelJob, { jobId: job._id }))!;
    await t.run(async (ctx) => {
      if (privacy === 'consent') await ctx.db.patch(otherPetId, { publicEncounters: false });
      if (privacy === 'trip-optout') await ctx.db.patch(otherTripId, { publicEncounters: false });
      if (privacy === 'deletion') {
        await ctx.db.patch(encounterId, { counterpartDeleted: true });
        await ctx.db.delete(otherPetId);
      }
      if (privacy === 'block')
        await ctx.db.insert('campusSocialBlocks', {
          universityId: 'thu_town',
          allianceId: 'test',
          blockerTokenIdentifier: identity.tokenIdentifier,
          blockedTokenIdentifier: 'other-owner',
          createdAt: Date.now(),
        });
    });
    await t.mutation(internal.petAdventure.finishModelJob, {
      jobId: job._id,
      lease: claim.leaseUntil,
      output: JSON.stringify({ title: 'With Abu', text: 'I met Abu.', eventIds: [] }),
      latencyMs: 1,
    });
    expect((await t.run((ctx) => ctx.db.get(job._id)))!.status).toBe('failed');
    if (kind === 'chat') {
      const replies = await t.run((ctx) => ctx.db.query('petChatMessages').collect());
      expect(replies.find((m) => m.author === 'pet')!.text).not.toContain('Abu');
      expect(replies.find((m) => m.author === 'pet')!.encounterIds).toEqual([]);
    } else
      expect(
        (await user.query(api.petAdventure.getReport, { tripId: trip._id })).trip.narrative,
      ).toBeUndefined();
    await t.finishAllScheduledFunctions(() => jest.runAllTimers());
  } finally {
    jest.useRealTimers();
  }
});

test('empty authorized facts and a legacy pending chat use neutral fallback, not a blanket denial', async () => {
  jest.useFakeTimers().setSystemTime(new Date('2026-09-29T12:00:00Z'));
  try {
    const { t, user, trip } = await startPersonalTrip();
    await user.mutation(api.petAdventure.sendChatMessage, {
      tripId: trip._id,
      text: 'Who did you meet?',
      language: 'en',
      requestId: 'empty-social',
    });
    const job = (await t.run(async (ctx) =>
      (await ctx.db.query('petModelJobs').collect()).find((j) => j.kind === 'chat'),
    ))!;
    const oldContext = JSON.parse(job.context);
    delete oldContext.socialFacts;
    await t.run((ctx) =>
      ctx.db.patch(job._id, { context: JSON.stringify(oldContext), tripId: undefined }),
    );
    for (let attempt = 0; attempt < job.maxAttempts; attempt++) {
      const claim = (await t.mutation(internal.petAdventure.claimModelJob, { jobId: job._id }))!;
      await t.mutation(internal.petAdventure.recordModelAttempt, {
        jobId: job._id,
        lease: claim.leaseUntil,
      });
      await t.mutation(internal.petAdventure.finishModelJob, {
        jobId: job._id,
        lease: claim.leaseUntil,
        output: '{"text":"I did not meet anyone."}',
        latencyMs: 1,
      });
    }
    const messages = await t.run((ctx) => ctx.db.query('petChatMessages').collect());
    expect(messages.find((m) => m.author === 'pet')!.text).toContain('shareable meeting record');
    expect(messages.find((m) => m.author === 'pet')!.text).not.toContain('did not meet');
    await t.finishAllScheduledFunctions(() => jest.runAllTimers());
  } finally {
    jest.useRealTimers();
  }
});

test('old wrong reports are suppressed without rewriting history; wrong assistant memory is excluded', async () => {
  jest.useFakeTimers().setSystemTime(new Date('2026-09-29T12:00:00Z'));
  try {
    const { t, user, trip, encounterId } = await socialAccuracyFixture();
    await t.run((ctx) =>
      ctx.db.patch(trip._id, {
        narrative: 'I met no other pets.',
        narrativeTitle: 'Alone',
        narrativeEncounterIds: [encounterId],
      }),
    );
    expect(
      (await user.query(api.petAdventure.getReport, { tripId: trip._id })).trip.narrative,
    ).toBeUndefined();
    const { sessionId } = await user.mutation(api.petAdventure.sendChatMessage, {
      tripId: trip._id,
      text: 'Hi',
      requestId: 'social-history-1',
    });
    const firstJob = (await t.run(async (ctx) =>
      (await ctx.db.query('petModelJobs').collect()).find(
        (j) => j.requestId === 'social-history-1',
      ),
    ))!;
    const firstClaim = (await t.mutation(internal.petAdventure.claimModelJob, {
      jobId: firstJob._id,
    }))!;
    await t.mutation(internal.petAdventure.finishModelJob, {
      jobId: firstJob._id,
      lease: firstClaim.leaseUntil,
      output: '{"text":"Hello!"}',
      latencyMs: 1,
    });
    await t.run((ctx) =>
      ctx.db.insert('petChatMessages', {
        ownerTokenIdentifier: identity.tokenIdentifier,
        sessionId,
        author: 'pet',
        text: 'Abu was a local NPC.',
        groundedMemoryIds: [],
        encounterIds: [encounterId],
        requestId: 'old-wrong-reply',
        createdAt: Date.now(),
      }),
    );
    await user.mutation(api.petAdventure.sendChatMessage, {
      sessionId,
      tripId: trip._id,
      text: 'Really?',
      requestId: 'social-history-2',
    });
    const job = (await t.run(async (ctx) =>
      (await ctx.db.query('petModelJobs').collect()).find(
        (j) => j.requestId === 'social-history-2',
      ),
    ))!;
    expect(job.context).not.toContain('Abu was a local NPC');
    expect(job.context).not.toContain('I met no other pets');
    expect((await t.run((ctx) => ctx.db.get(trip._id)))!.narrative).toBe('I met no other pets.');
    await t.finishAllScheduledFunctions(() => jest.runAllTimers());
  } finally {
    jest.useRealTimers();
  }
});

test('reloaded plan metadata rejects the old request before writes; mapped departure succeeds once', async () => {
  jest.useFakeTimers().setSystemTime(new Date('2026-10-08T15:02:18.168Z'));
  const previousStorage = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true,
    value: {
      getItem: () => JSON.stringify({
        ...emptyTripDraft(),
        version: 1,
        savedAt: Date.now(),
        instruction: 'Read quietly.',
        planRevision: 2,
      }),
    },
  });
  try {
    const { t, user, worldId } = await preparePersonalTrip();
    const draft = readTripDraft('restored-plan');
    expect(draft.planRevision).toBe(2);
    const request = {
      worldId,
      reportedPosition: { x: 38, y: 6 },
      requestId: 'restored-plan-departure',
    };
    // Match the frontend's ID conversion without dropping the stale metadata.
    const keepsakeAcquisitionId = draft.keepsakeAcquisitionId as
      | Id<'petItemAcquisitions'>
      | undefined;
    await expect(
      user.mutation(api.petAdventure.startTrip, { ...request, ...draft, keepsakeAcquisitionId }),
    ).rejects.toThrow('Unexpected field `planRevision`');
    expect(await t.run((ctx) => ctx.db.query('petTrips').collect())).toHaveLength(0);
    expect(await t.run((ctx) => ctx.db.query('petRequests').collect())).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ requestId: request.requestId })]),
    );
    const departure = {
      ...request,
      ...tripDepartureFields(draft),
      keepsakeAcquisitionId,
    };
    const trip = await user.mutation(api.petAdventure.startTrip, departure);
    expect(trip.dueAt - trip.startedAt).toBe(8 * 3600_000);
    expect((await t.run((ctx) => ctx.db.get(trip._id)))?.instruction).toBe(draft.instruction);
    expect((await user.mutation(api.petAdventure.startTrip, departure))._id).toBe(trip._id);
    expect(await t.run((ctx) => ctx.db.query('petTrips').collect())).toHaveLength(1);
    jest.setSystemTime(trip.dueAt);
    await t.mutation(internal.petAdventure.finalizeTrip, { tripId: trip._id });
    await t.finishAllScheduledFunctions(() => jest.runAllTimers());
  } finally {
    if (previousStorage) Object.defineProperty(globalThis, 'sessionStorage', previousStorage);
    else Reflect.deleteProperty(globalThis, 'sessionStorage');
    jest.useRealTimers();
  }
});

test.each([
  ['2026-09-27T19:59:59+08:00', false],
  ['2026-09-27T20:00:00+08:00', true],
  ['2026-09-27T23:59:59+08:00', true],
  ['2026-09-28T00:00:00+08:00', false],
] as const)('server revalidates normal departure at %s', async (time, allowed) => {
  jest.useFakeTimers().setSystemTime(new Date(time));
  try {
    const { t, user, worldId } = await preparePersonalTrip();
    const home = await user.query(api.petAdventure.getHome, {});
    expect(home.enabled && home.departureAvailability.canDepart).toBe(allowed);
    const request = {
      worldId,
      reportedPosition: { x: 38, y: 6 },
      instruction: '  Read quietly.  ',
      spendCap: 0,
      packedSupplyItemIds: [],
      requestId: 'boundary',
    };
    if (allowed) {
      const trip = await user.mutation(api.petAdventure.startTrip, request);
      expect(trip.dueAt - trip.startedAt).toBe(8 * 3600_000);
      const saved = await t.run((ctx) => ctx.db.get(trip._id));
      expect(saved?.instruction).toBe('Read quietly.');
      expect(saved?.publicEncounters).toBe(false);
      await t.mutation(internal.petAdventure.runTripStep, { tripId: trip._id, step: 0 });
      const job = await t.run((ctx) => ctx.db.query('petModelJobs').first());
      expect(JSON.parse(job!.context).instructions).toBe('Read quietly.');
      // Idempotent retries remain valid even after the departure window closes.
      jest.setSystemTime(new Date('2026-09-28T00:00:00+08:00'));
      expect((await user.mutation(api.petAdventure.startTrip, request))._id).toBe(trip._id);
      jest.setSystemTime(trip.dueAt);
      await t.mutation(internal.petAdventure.finalizeTrip, { tripId: trip._id });
      await t.finishAllScheduledFunctions(() => jest.runAllTimers());
    } else {
      await expect(user.mutation(api.petAdventure.startTrip, request)).rejects.toThrow('20:00');
      expect(await t.run((ctx) => ctx.db.query('petTrips').collect())).toHaveLength(0);
      const after = await user.query(api.petAdventure.getHome, {});
      expect(after.enabled && after.owner?.reservedCoins).toBe(0);
    }
  } finally {
    jest.useRealTimers();
  }
});

test.each([
  { instruction: '' },
  { instruction: ' \n\t ' },
  { instruction: '🐾'.repeat(301) },
  { packedSupplyItemIds: ['wdk-rice-ball'] },
  { spendCap: 7 },
  { spendCap: 20 },
])('invalid departure makes no reservations: %j', async (override) => {
  jest.useFakeTimers().setSystemTime(new Date('2026-09-27T12:00:00Z'));
  try {
    const { t, user, worldId } = await preparePersonalTrip();
    await t.run(async (ctx) => {
      const owner = (await ctx.db.query('petOwners').first())!;
      await ctx.db.patch(owner._id, { coins: 10 });
    });
    await expect(
      user.mutation(api.petAdventure.startTrip, {
        worldId,
        reportedPosition: { x: 38, y: 6 },
        instruction: 'Explore.',
        spendCap: 0,
        packedSupplyItemIds: [],
        requestId: 'invalid',
        ...override,
      }),
    ).rejects.toThrow();
    expect(await t.run((ctx) => ctx.db.query('petTrips').collect())).toHaveLength(0);
    const home = await user.query(api.petAdventure.getHome, {});
    expect(home.enabled && home.owner?.reservedCoins).toBe(0);
    expect(home.enabled && home.inventory.every((entry) => entry.packedQuantity === 0)).toBe(true);
  } finally {
    jest.useRealTimers();
  }
});

test.each(['packed', 'exchanged', 'other-owner'] as const)(
  'unavailable keepsake %s rejects without reservations',
  async (status) => {
    jest.useFakeTimers().setSystemTime(new Date('2026-09-27T12:00:00Z'));
    try {
      const { t, user, worldId } = await preparePersonalTrip();
      const keepsakeAcquisitionId = await t.run((ctx) =>
        ctx.db.insert('petItemAcquisitions', {
          itemId: 'wdk-idea-napkin',
          ownerTokenIdentifier: status === 'other-owner' ? 'other' : identity.tokenIdentifier,
          status: status === 'other-owner' ? 'available' : status,
          acquiredAt: Date.now(),
        }),
      );
      await expect(
        user.mutation(api.petAdventure.startTrip, {
          worldId,
          reportedPosition: { x: 38, y: 6 },
          instruction: 'Explore.',
          spendCap: 5,
          packedSupplyItemIds: [],
          keepsakeAcquisitionId,
          requestId: 'unavailable',
        }),
      ).rejects.toThrow('not available');
      const home = await user.query(api.petAdventure.getHome, {});
      expect(home.enabled && home.owner?.reservedCoins).toBe(0);
    } finally {
      jest.useRealTimers();
    }
  },
);

test('300 Unicode characters and a valid keepsake survive departure and return', async () => {
  jest.useFakeTimers().setSystemTime(new Date('2026-09-27T12:00:00Z'));
  try {
    const { t, user, worldId } = await preparePersonalTrip();
    await t.run((ctx) =>
      ctx.db.insert('petInventories', {
        ownerTokenIdentifier: identity.tokenIdentifier,
        itemId: 'wdk-idea-napkin',
        availableQuantity: 1,
        packedQuantity: 0,
        totalAcquired: 1,
        updatedAt: Date.now(),
      }),
    );
    const keepsakeAcquisitionId = await t.run((ctx) =>
      ctx.db.insert('petItemAcquisitions', {
        itemId: 'wdk-idea-napkin',
        ownerTokenIdentifier: identity.tokenIdentifier,
        status: 'available',
        acquiredAt: Date.now(),
      }),
    );
    const trip = await user.mutation(api.petAdventure.startTrip, {
      worldId,
      reportedPosition: { x: 38, y: 6 },
      instruction: '🐾'.repeat(300),
      spendCap: 0,
      packedSupplyItemIds: [],
      keepsakeAcquisitionId,
      requestId: 'unicode',
      publicEncounters: true,
    });
    expect((await t.run((ctx) => ctx.db.get(trip._id)))?.instruction).toBe('🐾'.repeat(300));
    expect((await t.run((ctx) => ctx.db.get(keepsakeAcquisitionId)))?.status).toBe('packed');
    jest.setSystemTime(trip.dueAt);
    await t.mutation(internal.petAdventure.finalizeTrip, { tripId: trip._id });
    expect((await t.run((ctx) => ctx.db.get(keepsakeAcquisitionId)))?.status).toBe('available');
    await t.finishAllScheduledFunctions(() => jest.runAllTimers());
  } finally {
    jest.useRealTimers();
  }
});

test('legacy packed trip keeps its twelve-hour offsets and returns unused stock once', async () => {
  jest.useFakeTimers().setSystemTime(new Date('2026-09-27T12:00:00Z'));
  try {
    const { t, user, trip } = await startPersonalTrip();
    // Seed a pre-upgrade persisted record, not a new packing request.
    const dueAt = trip.startedAt + 12 * 3600_000;
    await t.run(async (ctx) => {
      const row = (await ctx.db.query('petInventories').collect()).find(
        (entry) => entry.itemId === 'wdk-rice-ball',
      )!;
      await ctx.db.patch(row._id, { availableQuantity: 0, packedQuantity: 2 });
      await ctx.db.patch(trip._id, {
        dueAt,
        stepOffsetsMs: undefined,
        timingProfile: undefined,
        packedSupplies: [{ itemId: 'wdk-rice-ball', quantity: 2 }],
      });
    });
    jest.setSystemTime(trip.startedAt + 5 * 3600_000);
    await t.mutation(internal.petAdventure.runTripStep, { tripId: trip._id, step: 0 });
    expect((await t.run((ctx) => ctx.db.query('petModelJobs').first()))?.step).toBe(2);
    jest.setSystemTime(dueAt);
    await t.mutation(internal.petAdventure.finalizeTrip, { tripId: trip._id });
    await t.mutation(internal.petAdventure.finalizeTrip, { tripId: trip._id });
    const home = await user.query(api.petAdventure.getHome, {});
    expect(
      home.enabled && home.inventory.find((entry) => entry.itemId === 'wdk-rice-ball'),
    ).toMatchObject({ availableQuantity: 2, packedQuantity: 0 });
    expect((await t.run((ctx) => ctx.db.get(trip._id)))?.dueAt).toBe(dueAt);
    await t.finishAllScheduledFunctions(() => jest.runAllTimers());
  } finally {
    jest.useRealTimers();
  }
});

test.each(['null', '[]', '42', '"hello"', '{"actionId":"invent-coins"}', 'not-json'])(
  'invalid provider output %s exhausts its bounded retry and records only quiet rest',
  async (output) => {
    jest.useFakeTimers().setSystemTime(new Date('2026-09-23T12:00:00Z'));
    try {
      const { t, trip } = await startPersonalTrip();
      await t.mutation(internal.petAdventure.runTripStep, { tripId: trip._id, step: 0 });
      const job = (await t.run((ctx) => ctx.db.query('petModelJobs').collect()))[0];
      for (let attempt = 0; attempt < 2; attempt++) {
        const claim = await t.mutation(internal.petAdventure.claimModelJob, { jobId: job._id });
        expect(claim).not.toBeNull();
        await t.mutation(internal.petAdventure.recordModelAttempt, {
          jobId: job._id,
          lease: claim!.leaseUntil,
        });
        await t.mutation(internal.petAdventure.finishModelJob, {
          jobId: job._id,
          lease: claim!.leaseUntil,
          output,
          latencyMs: 10,
        });
      }
      const result = await t.run(async (ctx) => ({
        job: await ctx.db.get(job._id),
        events: await ctx.db.query('petTripEvents').collect(),
      }));
      expect(result.job).toMatchObject({
        status: 'failed',
        attempts: 2,
        context: '',
        latencyMs: 20,
      });
      expect(result.events).toHaveLength(1);
      expect(result.events[0]).toMatchObject({ coinReward: 0, coinCost: 0, itemCandidateIds: [] });
      expect(await t.mutation(internal.petAdventure.claimModelJob, { jobId: job._id })).toBeNull();
      jest.setSystemTime(trip.dueAt);
      await t.mutation(internal.petAdventure.finalizeTrip, { tripId: trip._id });
      await t.finishAllScheduledFunctions(() => jest.runAllTimers());
    } finally {
      jest.useRealTimers();
    }
  },
);

test('bookshop clue persists into a later trip and advances exactly one chapter per trip', async () => {
  jest.useFakeTimers().setSystemTime(new Date('2026-09-23T12:00:00Z'));
  try {
    const { t, user, trip: first, worldId } = await startPersonalTrip();
    const commitChapter = async (tripId: typeof first._id, chapter: number) => {
      await t.mutation(internal.petAdventure.runTripStep, { tripId, step: 0 });
      const job = await t.run(async (ctx) => {
        const trip = (await ctx.db.get(tripId))!;
        const job = (await ctx.db.get(trip.decisionJobId!))!;
        // Select a real legal story choice explicitly; provider choice quality is a separate check.
        const choice = legalPetOpportunities({
          now: Date.now(),
          seed: trip.rngSeed,
          step: 0,
          energy: trip.currentEnergy,
          budget: 0,
          coinPaid: false,
          chapters: { night: chapter - 1 },
          storyAdvanced: undefined,
          previousActions: [],
          owned: [],
          abilities: { knowledge: 10, charm: 10, creativity: 10 },
        }).find((c) => c.id === `story:night:${chapter}`)!;
        expect(choice).toBeDefined();
        await ctx.db.patch(job._id, { choicesJson: JSON.stringify([choice]) });
        return job;
      });
      const claim = await t.mutation(internal.petAdventure.claimModelJob, { jobId: job._id });
      await t.mutation(internal.petAdventure.finishModelJob, {
        jobId: job._id,
        lease: claim!.leaseUntil,
        output: JSON.stringify({ actionId: `story:night:${chapter}` }),
        latencyMs: 1,
      });
      const saved = await t.run((ctx) => ctx.db.get(tripId));
      jest.setSystemTime(saved!.dueAt);
      await t.mutation(internal.petAdventure.finalizeTrip, { tripId });
    };
    await commitChapter(first._id, 1);
    expect(
      (await user.query(api.petAdventure.getReport, { tripId: first._id })).trip.lootGrantedItemIds,
    ).toContain('wdk-mysterious-note');
    jest.setSystemTime(first.startedAt + 24 * 3600_000);
    const second = await user.mutation(api.petAdventure.startTrip, {
      worldId,
      reportedPosition: { x: 38, y: 6 },
      instruction: 'Continue the bookshop clue.',
      spendCap: 0,
      packedSupplyItemIds: [],
      requestId: 'trip-story-two',
    });
    await commitChapter(second._id, 2);
    const home = await user.query(api.petAdventure.getHome, {});
    expect(home.enabled && home.stories.find((s) => s.storyId === 'night')?.chapter).toBe(2);
    const report = await user.query(api.petAdventure.getReport, { tripId: second._id });
    expect(report.events).toHaveLength(1);
    expect(report.trip.lootGrantedItemIds).toContain('wdk-rain-graffiti-map');
    await t.finishAllScheduledFunctions(() => jest.runAllTimers());
  } finally {
    jest.useRealTimers();
  }
});

test('chat history pages newest first without leaking owner tokens or losing old messages', async () => {
  const { t, user } = await makeTest();
  const pet = await user.mutation(api.petAdventure.openEgg, { requestId: 'history-egg' });
  await fundTestWallet(t);
  const sessionId = await t.run(async (ctx) => {
    const id = await ctx.db.insert('petChatSessions', {
      ownerTokenIdentifier: identity.tokenIdentifier,
      petId: pet._id,
      title: 'Test',
      createdAt: 1,
      updatedAt: 40,
    });
    for (let i = 0; i < 40; i++)
      await ctx.db.insert('petChatMessages', {
        ownerTokenIdentifier: identity.tokenIdentifier,
        sessionId: id,
        author: 'pet',
        text: `Message ${i}`,
        groundedMemoryIds: [],
        requestId: `history-${i}`,
        createdAt: i,
      });
    return id;
  });
  const first = await user.query(api.petAdventure.listChatMessages, {
    sessionId,
    paginationOpts: { numItems: 30, cursor: null },
  });
  expect(first.page).toHaveLength(30);
  expect(first.page[0].text).toBe('Message 39');
  expect(first.page[0]).not.toHaveProperty('ownerTokenIdentifier');
  const second = await user.query(api.petAdventure.listChatMessages, {
    sessionId,
    paginationOpts: { numItems: 30, cursor: first.continueCursor },
  });
  expect(second.page).toHaveLength(10);
  expect(second.page.at(-1)?.text).toBe('Message 0');
  expect(second.isDone).toBe(true);
});

test.each(['overlap', 'opt-out', 'expired-window', 'block', 'different-venue'] as const)(
  'public encounters require mutual consent and actual overlap: %s',
  async (scenario) => {
    jest.useFakeTimers().setSystemTime(new Date('2026-09-23T12:00:00Z'));
    try {
      const { t, user, pet, trip, worldId } = await startPersonalTrip(true);
      const otherIdentity = {
        ...identity,
        subject: 'other-pet',
        tokenIdentifier: 'https://pet.test|other-pet',
      };
      const other = t.withIdentity(otherIdentity);
      await admitTestIdentity(t, otherIdentity.tokenIdentifier);
      await other.mutation(api.petAdventure.openEgg, { requestId: 'other-egg' });
      await fundTestWallet(t, otherIdentity.tokenIdentifier);
      await other.mutation(api.petAdventure.finishNaming, {
        name: 'Momo',
        requestId: 'other-name',
      });
      await t.run(async (ctx) => {
        const profile = (await ctx.db.query('studentProfiles').first())!;
        const { _id, _creationTime, ...fields } = profile;
        await ctx.db.insert('studentProfiles', {
          ...fields,
          tokenIdentifier: otherIdentity.tokenIdentifier,
        });
        for (const row of await ctx.db.query('pets').collect())
          await ctx.db.patch(row._id, { publicEncounters: true });
      });
      const second = await other.mutation(api.petAdventure.startTrip, {
        worldId,
        reportedPosition: { x: 38, y: 6 },
        instruction: 'Private never-share note.',
        spendCap: 0,
        packedSupplyItemIds: [],
        requestId: 'other-trip',
        publicEncounters: true,
      });
      const rest = async (tripId: typeof trip._id) => {
        await t.mutation(internal.petAdventure.runTripStep, { tripId, step: 0 });
        const job = await t.run(async (ctx) =>
          ctx.db.get((await ctx.db.get(tripId))!.decisionJobId!),
        );
        const choice = JSON.parse(job!.choicesJson!).find(
          (c: { id: string }) => c.id === 'rest_by_warm_stall',
        );
        const claim = await t.mutation(internal.petAdventure.claimModelJob, { jobId: job!._id });
        await t.mutation(internal.petAdventure.finishModelJob, {
          jobId: job!._id,
          lease: claim!.leaseUntil,
          output: JSON.stringify({ actionId: choice.id }),
          latencyMs: 1,
        });
      };
      await rest(trip._id);
      await t.run(async (ctx) => {
        if (scenario === 'different-venue') {
          const event = (await ctx.db.query('petTripEvents').first())!;
          await ctx.db.patch(event._id, {
            venue: event.venue === 'bookshop' ? 'cafe' : 'bookshop',
          });
        }
        if (scenario === 'opt-out') await ctx.db.patch(pet._id, { publicEncounters: false });
        if (scenario === 'expired-window') {
          const event = (await ctx.db.query('petTripEvents').first())!;
          await ctx.db.patch(event._id, { windowEndsAt: Date.now() });
        }
        if (scenario === 'block')
          await ctx.db.insert('campusSocialBlocks', {
            universityId: 'thu_town',
            allianceId: 'test',
            blockerTokenIdentifier: identity.tokenIdentifier,
            blockedTokenIdentifier: otherIdentity.tokenIdentifier,
            createdAt: Date.now(),
          });
      });
      await rest(second._id);
      const encounters = await t.run((ctx) => ctx.db.query('petEncounters').collect());
      const pair = await t.run((ctx) => ctx.db.query('petTripEvents').collect());
      const shouldMeet =
        scenario === 'overlap' && passesPetEncounterRoll('night_market', pair[0]._id, pair[1]._id);
      expect(encounters).toHaveLength(shouldMeet ? 1 : 0);
      if (shouldMeet) {
        const firstView = await user.query(api.petAdventure.getReport, { tripId: trip._id });
        const secondView = await other.query(api.petAdventure.getReport, { tripId: second._id });
        expect(firstView.encounters).toEqual(secondView.encounters);
        expect(firstView.encounters[0]).not.toHaveProperty('ownerTokenIdentifier');
        const jobs = await t.run((ctx) => ctx.db.query('petModelJobs').collect());
        const encounterJob = jobs.find((job) => job.kind === 'encounter')!;
        expect(encounterJob.context).not.toContain('Private never-share note');
        expect(JSON.parse(encounterJob.context).species).toHaveLength(2);
        const sessionId = await t.run(async (ctx) => {
          await ctx.db.patch(trip._id, {
            narrative: 'I met Momo.',
            narrativeTitle: 'A friend',
            narrativeEncounterIds: [encounters[0]._id],
          });
          const id = await ctx.db.insert('petChatSessions', {
            ownerTokenIdentifier: identity.tokenIdentifier,
            petId: pet._id,
            tripId: trip._id,
            title: 'Trip',
            createdAt: Date.now(),
            updatedAt: Date.now(),
          });
          await ctx.db.insert('petChatMessages', {
            ownerTokenIdentifier: identity.tokenIdentifier,
            sessionId: id,
            author: 'pet',
            text: 'I met Momo.',
            groundedMemoryIds: [],
            encounterIds: [encounters[0]._id],
            requestId: 'privacy-reply',
            createdAt: Date.now(),
          });
          return id;
        });
        expect(
          (await user.query(api.petAdventure.getReport, { tripId: trip._id })).trip.narrative,
        ).toBe('I met Momo.');
        // Consent changed while the provider was running must suppress its late dialogue.
        const claim = await t.mutation(internal.petAdventure.claimModelJob, {
          jobId: encounterJob._id,
        });
        await t.run((ctx) => ctx.db.patch(pet._id, { publicEncounters: false }));
        expect(
          (await user.query(api.petAdventure.getReport, { tripId: trip._id })).trip.narrative,
        ).toBeUndefined();
        expect(
          (
            await user.query(api.petAdventure.listChatMessages, {
              sessionId,
              tripId: trip._id,
              paginationOpts: { cursor: null, numItems: 10 },
            })
          ).page,
        ).toEqual([]);
        await t.mutation(internal.petAdventure.finishModelJob, {
          jobId: encounterJob._id,
          lease: claim!.leaseUntil,
          output: '{"lines":["Hello!"]}',
          latencyMs: 1,
        });
        expect((await t.run((ctx) => ctx.db.get(encounters[0]._id)))?.dialogue).toEqual([]);
      }
      jest.setSystemTime(trip.dueAt);
      await t.mutation(internal.petAdventure.finalizeTrip, { tripId: trip._id });
      await t.mutation(internal.petAdventure.finalizeTrip, { tripId: second._id });
      await t.finishAllScheduledFunctions(() => jest.runAllTimers());
    } finally {
      jest.useRealTimers();
    }
  },
);

test.each([undefined, { x: 0, y: 0 }])(
  'personal departure rejects missing or distant arrival %j',
  async (reportedPosition) => {
    jest.useFakeTimers().setSystemTime(new Date('2026-09-27T12:00:00Z'));
    try {
      const { t, user, worldId } = await preparePersonalTrip();
      await expect(
        user.mutation(api.petAdventure.startTrip, {
          worldId,
          reportedPosition,
          instruction: 'Explore.',
          spendCap: 5,
          packedSupplyItemIds: [],
          requestId: 'bad-arrival',
        }),
      ).rejects.toThrow('Walk closer');
      expect(await t.run((ctx) => ctx.db.query('petTrips').collect())).toHaveLength(0);
      const home = await user.query(api.petAdventure.getHome, {});
      expect(home.enabled && home.owner?.reservedCoins).toBe(0);
    } finally {
      jest.useRealTimers();
    }
  },
);

test('personal campus starts without a shared player and settles missed windows without invented rewards', async () => {
  jest.useFakeTimers().setSystemTime(new Date('2026-09-23T12:00:00Z'));
  try {
    const { t, user, pet, trip } = await startPersonalTrip();
    expect(trip.packedSupplies).toEqual([]);
    await t.mutation(internal.petAdventure.finalizeTrip, { tripId: trip._id });
    expect(
      (await user.query(api.petAdventure.getObserver, { tripId: trip._id })).trip?.status,
    ).toBe('running');
    // The real clock cannot be changed by an API. This is isolated fake-time testing.
    jest.setSystemTime(trip.dueAt + 3600_000);
    await t.mutation(internal.petAdventure.finalizeTrip, { tripId: trip._id });
    await t.mutation(internal.petAdventure.finalizeTrip, { tripId: trip._id });
    const report = await user.query(api.petAdventure.getReport, { tripId: trip._id });
    expect(report.events).toEqual([]);
    expect(report.trip).toMatchObject({
      status: 'settled',
      lootGrantedItemIds: [],
      eventCoinReward: 0,
      spentCoins: 0,
    });
    expect(report.trip).not.toHaveProperty('rngSeed');
    const state = await user.query(api.petAdventure.getHome, {});
    if (!state.enabled || !state.pet) throw new Error('Missing pet');
    expect(state.pet.activeTripId).toBeUndefined();
    expect(state.pet.growthPoints).toBe(pet.growthPoints);
    expect(state.owner).toMatchObject({ coins: 100, reservedCoins: 0 });
    expect(state.inventory.find((i) => i.itemId === 'wdk-rice-ball')?.availableQuantity).toBe(2);
    expect(state.pet).not.toHaveProperty('ownerTokenIdentifier');
    await t.finishAllScheduledFunctions(() => jest.runAllTimers());
  } finally {
    jest.useRealTimers();
  }
});

test('early steps and stale model results cannot alter a settled trip', async () => {
  jest.useFakeTimers().setSystemTime(new Date('2026-09-23T12:00:00Z'));
  try {
    const { t, user, trip } = await startPersonalTrip();
    await t.mutation(internal.petAdventure.runTripStep, { tripId: trip._id, step: 5 });
    expect(await t.run((ctx) => ctx.db.query('petModelJobs').collect())).toHaveLength(0);
    await t.mutation(internal.petAdventure.runTripStep, { tripId: trip._id, step: 0 });
    const job = (await t.run((ctx) => ctx.db.query('petModelJobs').collect()))[0];
    const claimed = await t.mutation(internal.petAdventure.claimModelJob, { jobId: job._id });
    const choice = JSON.parse(job.choicesJson!)[0];
    jest.setSystemTime(trip.dueAt);
    await t.mutation(internal.petAdventure.finalizeTrip, { tripId: trip._id });
    await t.mutation(internal.petAdventure.finishModelJob, {
      jobId: job._id,
      lease: claimed!.leaseUntil,
      output: JSON.stringify({ actionId: choice.id }),
      latencyMs: 1,
    });
    expect((await user.query(api.petAdventure.getReport, { tripId: trip._id })).events).toEqual([]);
    const stranger = t.withIdentity({
      ...identity,
      subject: 'other',
      tokenIdentifier: 'https://pet.test|other',
    });
    await admitTestIdentity(t, 'https://pet.test|other');
    await expect(stranger.query(api.petAdventure.getReport, { tripId: trip._id })).rejects.toThrow(
      'not found',
    );
    await t.finishAllScheduledFunctions(() => jest.runAllTimers());
  } finally {
    jest.useRealTimers();
  }
});

test('a missed window is skipped rather than backfilled', async () => {
  jest.useFakeTimers().setSystemTime(new Date('2026-09-23T12:00:00Z'));
  try {
    const { t, trip } = await startPersonalTrip();
    jest.setSystemTime(trip.startedAt + 5 * 3600_000);
    await t.mutation(internal.petAdventure.runTripStep, { tripId: trip._id, step: 0 });
    const jobs = await t.run((ctx) => ctx.db.query('petModelJobs').collect());
    expect(jobs).toHaveLength(1);
    expect(jobs[0].step).toBe(3);
    jest.setSystemTime(trip.dueAt);
    await t.mutation(internal.petAdventure.finalizeTrip, { tripId: trip._id });
    await t.finishAllScheduledFunctions(() => jest.runAllTimers());
  } finally {
    jest.useRealTimers();
  }
});

test('five-minute trips snapshot timing, skip expired windows and settle once after a config change', async () => {
  jest.useFakeTimers().setSystemTime(new Date('2026-09-23T12:00:00Z'));
  try {
    process.env.TTOWN_PET_TIMING_PROFILE = 'local-5m';
    process.env.TTOWN_LOCAL_PET_QA = 'true';
    const { t, user, trip } = await startPersonalTrip();
    expect(trip.dueAt - trip.startedAt).toBe(300_000);
    const stored = await t.run((ctx) => ctx.db.get(trip._id));
    expect(stored?.stepOffsetsMs).toEqual([0, 50_000, 100_000, 150_000, 200_000, 250_000]);
    expect(stored?.publicEncounters).toBe(false);
    delete process.env.TTOWN_PET_TIMING_PROFILE;
    delete process.env.TTOWN_LOCAL_PET_QA;
    jest.setSystemTime(trip.startedAt + 125_000);
    await t.mutation(internal.petAdventure.runTripStep, { tripId: trip._id, step: 0 });
    const jobs = await t.run((ctx) => ctx.db.query('petModelJobs').collect());
    expect(jobs).toHaveLength(1);
    expect(jobs[0].step).toBe(2);
    await t.mutation(internal.petAdventure.finalizeTrip, { tripId: trip._id });
    expect((await user.query(api.petAdventure.getReport, { tripId: trip._id })).trip.status).toBe(
      'running',
    );
    jest.setSystemTime(trip.dueAt);
    await t.mutation(internal.petAdventure.finalizeTrip, { tripId: trip._id });
    await t.mutation(internal.petAdventure.finalizeTrip, { tripId: trip._id });
    const home = await user.query(api.petAdventure.getHome, {});
    expect(home.enabled && home.owner).toMatchObject({ coins: 100, reservedCoins: 0 });
    expect(
      home.enabled &&
        home.inventory.find((row) => row.itemId === 'wdk-rice-ball')?.availableQuantity,
    ).toBe(2);
    expect((await user.query(api.petAdventure.getReport, { tripId: trip._id })).trip.status).toBe(
      'settled',
    );
    await t.finishAllScheduledFunctions(() => jest.runAllTimers());
  } finally {
    jest.useRealTimers();
  }
});

test('server feature flag defaults closed and allows exact true only', async () => {
  const { user } = await makeTest();
  delete process.env.TTOWN_PET_ADVENTURE_ENABLED;
  await expect(user.mutation(api.petAdventure.openEgg, { requestId: 'egg-1' })).rejects.toThrow(
    'not enabled',
  );
  process.env.TTOWN_PET_ADVENTURE_ENABLED = 'TRUE';
  await expect(user.mutation(api.petAdventure.openEgg, { requestId: 'egg-2' })).rejects.toThrow(
    'not enabled',
  );
});

test('egg, starter wallet, and starter supplies are granted once', async () => {
  const { t, user } = await makeTest();
  const first = await user.mutation(api.petAdventure.openEgg, { requestId: 'egg-once' });
  const second = await user.mutation(api.petAdventure.openEgg, { requestId: 'egg-again' });
  expect(second._id).toBe(first._id);
  expect(['cat', 'dog', 'fox', 'capybara']).toContain(first.species);

  const state = await user.query(api.petAdventure.getHome, {});
  expect(state).toMatchObject({
    enabled: true,
    owner: { coins: 0, reservedCoins: 0, availableCoins: 0 },
    collection: { discovered: 0, available: 74, totalCatalog: 76 },
  });
  if (!state.inventory) throw new Error('Expected enabled state');
  expect(state.inventory.map((entry) => [entry.itemId, entry.availableQuantity]).sort()).toEqual(
    [
      ['wdk-hot-coffee', 1],
      ['wdk-rice-ball', 2],
      ['wdk-small-cake', 1],
    ].sort(),
  );
  expect(await t.run((ctx) => ctx.db.query('petOwners').collect())).toHaveLength(1);
  expect(await t.run((ctx) => ctx.db.query('pets').collect())).toHaveLength(1);
});

test('registered owners can choose a species without replacing an existing companion or granting another starter kit', async () => {
  const { t, user } = await makeTest();
  const chosen = await user.mutation(api.petAdventure.openEgg, {
    species: 'fox',
    requestId: 'intro-choice',
  });
  expect(chosen.species).toBe('fox');
  expect(chosen.adoptionStatus).toBe('revealed');
  const retry = await user.mutation(api.petAdventure.openEgg, {
    species: 'cat',
    requestId: 'intro-retry',
  });
  expect(retry._id).toBe(chosen._id);
  expect(retry.species).toBe('fox');
  expect(await t.run((ctx) => ctx.db.query('pets').collect())).toHaveLength(1);
  expect(await t.run((ctx) => ctx.db.query('petCoinLedger').collect())).toHaveLength(0);
  await expect(
    t.mutation(api.petAdventure.openEgg, { species: 'cat', requestId: 'anonymous-choice' }),
  ).rejects.toThrow();
});

test('naming, purchases, and home supply use are idempotent and bounded', async () => {
  const { t, user } = await makeTest();
  const pet = await user.mutation(api.petAdventure.openEgg, { requestId: 'egg-flow' });
  await fundTestWallet(t);
  await user.mutation(api.petAdventure.finishNaming, {
    name: '  星星🐾  ',
    personality: '喜欢安静地观察。',
    requestId: 'name-flow',
  });
  await user.mutation(api.petAdventure.buySupply, {
    itemId: 'wdk-hot-soup',
    quantity: 2,
    requestId: 'buy-soup',
  });
  await user.mutation(api.petAdventure.buySupply, {
    itemId: 'wdk-hot-soup',
    quantity: 2,
    requestId: 'buy-soup',
  });
  await t.run((ctx) =>
    ctx.db.patch(pet._id, { energy: 60, mood: 60, lastRecoveredAt: Date.now() }),
  );
  await user.mutation(api.petAdventure.useSupplyAtHome, {
    itemId: 'wdk-hot-soup',
    requestId: 'use-soup',
  });
  await user.mutation(api.petAdventure.useSupplyAtHome, {
    itemId: 'wdk-hot-soup',
    requestId: 'use-soup',
  });
  const state = await user.query(api.petAdventure.getHome, {});
  if (!('pet' in state) || !state.pet || !('inventory' in state) || !state.owner) {
    throw new Error('Expected adopted state');
  }
  expect(state.pet.name).toBe('星星🐾');
  expect(state.pet.energy).toBeCloseTo(70, 0);
  expect(state.pet.mood).toBeCloseTo(65, 0);
  expect(state.owner.coins).toBe(90);
  expect(state.inventory.find((entry) => entry.itemId === 'wdk-hot-soup')).toMatchObject({
    availableQuantity: 1,
    totalAcquired: 2,
  });
});

test.each([
  ['wdk-rice-ball', 20, 0],
  ['wdk-hot-coffee', 10, 0],
  ['wdk-small-cake', 0, 15],
  ['wdk-hot-soup', 10, 5],
  ['wdk-research-workbook', 20, 10],
  ['wdk-creative-practice-card', 0, 30],
] as const)(
  'home recovery %s never buys growth, caps recovery, and consumes once',
  async (itemId, energy, mood) => {
    jest.useFakeTimers().setSystemTime(new Date('2026-09-27T12:00:00Z'));
    try {
      const { t, user } = await makeTest();
      const pet = await user.mutation(api.petAdventure.openEgg, { requestId: 'recovery-egg' });
      await fundTestWallet(t);
      await user.mutation(api.petAdventure.finishNaming, {
        name: 'Kapi',
        requestId: 'recovery-name',
      });
      await user.mutation(api.petAdventure.buySupply, {
        itemId,
        quantity: 2,
        requestId: 'recovery-buy',
      });
      await t.run((ctx) =>
        ctx.db.patch(pet._id, { energy: 50, mood: 50, lastRecoveredAt: Date.now() }),
      );
      const before = await t.run((ctx) => ctx.db.get(pet._id));
      const request = { itemId, requestId: 'recovery-use' };
      await user.mutation(api.petAdventure.useSupplyAtHome, request);
      await user.mutation(api.petAdventure.useSupplyAtHome, request);
      const after = await t.run((ctx) => ctx.db.get(pet._id));
      expect(after).toMatchObject({
        energy: 50 + energy,
        mood: 50 + mood,
        growthPoints: before!.growthPoints,
        level: before!.level,
        knowledge: before!.knowledge,
        charm: before!.charm,
        creativity: before!.creativity,
      });
      await t.run((ctx) =>
        ctx.db.patch(pet._id, { energy: 99, mood: 99, lastRecoveredAt: Date.now() }),
      );
      await user.mutation(api.petAdventure.useSupplyAtHome, { itemId, requestId: 'recovery-cap' });
      const capped = await t.run((ctx) => ctx.db.get(pet._id));
      expect(capped?.energy).toBe(energy ? 100 : 99);
      expect(capped?.mood).toBe(mood ? 100 : 99);
      await t.run((ctx) =>
        ctx.db.patch(pet._id, { energy: 100, mood: 100, lastRecoveredAt: Date.now() }),
      );
      await user.mutation(api.petAdventure.buySupply, {
        itemId,
        quantity: 1,
        requestId: 'recovery-restock',
      });
      const stock = await t.run((ctx) =>
        ctx.db
          .query('petInventories')
          .withIndex('byOwnerItem', (q) =>
            q.eq('ownerTokenIdentifier', identity.tokenIdentifier).eq('itemId', itemId),
          )
          .unique(),
      );
      await expect(
        user.mutation(api.petAdventure.useSupplyAtHome, {
          itemId,
          requestId: 'recovery-no-effect',
        }),
      ).rejects.toThrow('no effect');
      expect(await t.run((ctx) => ctx.db.get(stock!._id))).toMatchObject({
        availableQuantity: stock!.availableQuantity,
      });
    } finally {
      jest.useRealTimers();
    }
  },
);

test('selected-moment chat is owned, persistent, grounded, and separate from general chat', async () => {
  jest.useFakeTimers().setSystemTime(new Date('2026-09-27T12:00:00Z'));
  try {
    const { t, user, trip } = await startPersonalTrip();
    for (let step = 0; step <= 6; step++) {
      await jest.advanceTimersByTimeAsync(step === 0 ? 1 : 80 * 60_000);
      await t.finishInProgressScheduledFunctions();
      await jest.advanceTimersByTimeAsync(2);
      await t.finishInProgressScheduledFunctions();
    }
    const report = await user.query(api.petAdventure.getReport, { tripId: trip._id });
    const eventId = report.events[0]._id;
    const request = {
      tripId: trip._id,
      eventId,
      text: 'What happened here?',
      requestId: 'focused-chat',
    };
    const sent = await user.mutation(api.petAdventure.sendChatMessage, request);
    expect(await user.mutation(api.petAdventure.sendChatMessage, request)).toEqual(sent);
    const session = await t.run((ctx) => ctx.db.get(sent.sessionId));
    expect(session).toMatchObject({ tripId: trip._id, eventId });
    const jobs = await t.run((ctx) => ctx.db.query('petModelJobs').collect());
    const context = JSON.parse(jobs.find((job) => job.requestId === 'focused-chat')!.context);
    expect(context.selectedMoment).toMatchObject({
      id: eventId,
      venue: report.events[0].venue,
      finds: report.events[0].grantedItemIds,
    });
    const page = await user.query(api.petAdventure.listChatMessages, {
      tripId: trip._id,
      eventId,
      paginationOpts: { numItems: 20, cursor: null },
    });
    expect(page.page).toHaveLength(1);
    expect(
      (
        await user.query(api.petAdventure.listChatMessages, {
          paginationOpts: { numItems: 20, cursor: null },
        })
      ).page,
    ).toHaveLength(0);
    const stranger = t.withIdentity({
      ...identity,
      subject: 'stranger',
      tokenIdentifier: 'stranger',
    });
    await admitTestIdentity(t, 'stranger');
    await expect(
      stranger.mutation(api.petAdventure.sendChatMessage, {
        ...request,
        requestId: 'foreign-chat',
      }),
    ).rejects.toThrow('Trip not found');
    await expect(
      user.mutation(api.petAdventure.sendChatMessage, {
        eventId,
        text: 'Hello',
        requestId: 'orphan-event',
      }),
    ).rejects.toThrow('Moment not found');
    await t.finishAllScheduledFunctions(() => jest.runAllTimers());
    await expect(
      user.mutation(api.petAdventure.sendChatMessage, {
        sessionId: sent.sessionId,
        text: 'Hello',
        requestId: 'wrong-context',
      }),
    ).rejects.toThrow('another moment');
  } finally {
    jest.useRealTimers();
  }
});

test.each([
  [9, 2],
  [89, 10],
  [100, 10],
])('travel growth from %i grants level %i once', async (points, level) => {
  jest.useFakeTimers().setSystemTime(new Date('2026-09-27T12:00:00Z'));
  try {
    const { t, user, pet, trip } = await startPersonalTrip();
    await t.run(async (ctx) => {
      await ctx.db.patch(pet._id, { growthPoints: points });
      await ctx.db.patch(trip._id, { growth: { knowledge: 2, charm: 0, creativity: 0 } });
    });
    jest.setSystemTime(trip.dueAt);
    await t.mutation(internal.petAdventure.finalizeTrip, { tripId: trip._id });
    await t.mutation(internal.petAdventure.finalizeTrip, { tripId: trip._id });
    const home = await user.query(api.petAdventure.getHome, {});
    expect(home.enabled && home.pet).toMatchObject({ growthPoints: points + 2, level });
    const report = await user.query(api.petAdventure.getReport, { tripId: trip._id });
    await user.mutation(api.petAdventure.markReportRead, {
      tripId: trip._id,
      requestId: 'read-once',
    });
    expect(
      (await user.query(api.petAdventure.getReport, { tripId: trip._id })).trip.settledAt,
    ).toBe(report.trip.settledAt);
    expect(
      (await t.run((ctx) => ctx.db.query('petMemories').collect())).filter(
        (m) => m.kind === 'trip',
      ),
    ).toHaveLength(1);
    await t.finishAllScheduledFunctions(() => jest.runAllTimers());
  } finally {
    jest.useRealTimers();
  }
});

test('journal pagination includes old trips without changing active state or settlement', async () => {
  jest.useFakeTimers().setSystemTime(new Date('2026-09-27T12:00:00Z'));
  try {
    const { t, user, pet, trip } = await startPersonalTrip();
    const ids = await t.run(async (ctx) => {
      const source = (await ctx.db.get(trip._id))!;
      const { _id, _creationTime, ...fields } = source;
      const ids = [];
      for (let i = 0; i < 21; i++)
        ids.push(
          await ctx.db.insert('petTrips', {
            ...fields,
            status: 'settled',
            startedAt: source.startedAt - (i + 1) * 86400000,
            dueAt: source.startedAt - i * 86400000,
            settledAt: source.startedAt - i * 86400000,
            requestId: `history-${i}`,
            scheduledStepId: undefined,
            scheduledFinalizeId: undefined,
          }),
        );
      return ids;
    });
    const first = await user.query(api.petAdventure.listJournal, {
      paginationOpts: { numItems: 10, cursor: null },
    });
    const second = await user.query(api.petAdventure.listJournal, {
      paginationOpts: { numItems: 10, cursor: first.continueCursor },
    });
    expect(first.page).toHaveLength(10);
    expect(second.page).toHaveLength(10);
    expect(new Set([...first.page, ...second.page].map((t) => t!._id)).size).toBe(20);
    await user.query(api.petAdventure.getReport, { tripId: ids[20] });
    expect(await t.run((ctx) => ctx.db.get(pet._id))).toMatchObject({ activeTripId: trip._id });
    expect(await t.run((ctx) => ctx.db.query('petMemories').collect())).toHaveLength(0);
    jest.setSystemTime(trip.dueAt);
    await t.mutation(internal.petAdventure.finalizeTrip, { tripId: trip._id });
    await t.finishAllScheduledFunctions(() => jest.runAllTimers());
  } finally {
    jest.useRealTimers();
  }
});

test('only an available surplus copy from the allowlist can become coins', async () => {
  const { t, user } = await makeTest();
  await user.mutation(api.petAdventure.openEgg, { requestId: 'egg-exchange' });
  const [first, second] = await t.run(async (ctx) => {
    const now = Date.now();
    const firstId = await ctx.db.insert('petItemAcquisitions', {
      ownerTokenIdentifier: identity.tokenIdentifier,
      itemId: 'wdk-arcade-ticket',
      status: 'available',
      acquiredAt: now - 1,
    });
    const secondId = await ctx.db.insert('petItemAcquisitions', {
      ownerTokenIdentifier: identity.tokenIdentifier,
      itemId: 'wdk-arcade-ticket',
      status: 'available',
      acquiredAt: now,
    });
    await ctx.db.insert('petInventories', {
      ownerTokenIdentifier: identity.tokenIdentifier,
      itemId: 'wdk-arcade-ticket',
      availableQuantity: 2,
      packedQuantity: 0,
      totalAcquired: 2,
      updatedAt: now,
    });
    return [firstId, secondId] as const;
  });
  await expect(
    user.mutation(api.petAdventure.exchangeSurplus, {
      acquisitionId: first,
      requestId: 'protect-original-before-exchange',
    }),
  ).rejects.toThrow('first copy');
  await user.mutation(api.petAdventure.exchangeSurplus, {
    acquisitionId: second,
    requestId: 'exchange-ticket',
  });
  await user.mutation(api.petAdventure.exchangeSurplus, {
    acquisitionId: second,
    requestId: 'exchange-ticket',
  });
  await expect(
    user.mutation(api.petAdventure.exchangeSurplus, {
      acquisitionId: first,
      requestId: 'exchange-first-copy',
    }),
  ).rejects.toThrow('first copy');
  const state = await user.query(api.petAdventure.getHome, {});
  if (!('owner' in state) || !state.owner) throw new Error('Expected wallet');
  expect(state.owner.coins).toBe(2);
});

test('a full scheduled trip records six moments, respects the spend cap, and settles home', async () => {
  jest.useFakeTimers().setSystemTime(new Date('2026-09-23T12:00:00Z'));
  try {
    const { t, user } = await makeTest();
    await user.mutation(api.petAdventure.openEgg, { requestId: 'egg-trip' });
    await fundTestWallet(t);
    await user.mutation(api.petAdventure.finishNaming, {
      name: 'Pebble',
      requestId: 'name-trip',
    });
    const worldId = await t.run(async (ctx) => {
      const engineId = await ctx.db.insert('engines', {
        running: true,
        generationNumber: 0,
      });
      const id = await ctx.db.insert('worlds', {
        nextId: 1,
        agents: [],
        conversations: [],
        players: [
          {
            id: 'p:0',
            human: identity.tokenIdentifier,
            lastInput: Date.now(),
            position: { x: 38, y: 6 },
            facing: { dx: 0, dy: 1 },
            speed: 0,
          },
        ],
      });
      await ctx.db.insert('worldStatus', {
        worldId: id,
        engineId,
        universityId: 'thu_town',
        isDefault: true,
        lastViewed: Date.now(),
        status: 'running',
      });
      return id;
    });

    const trip = await user.mutation(api.petAdventure.startTrip, {
      worldId,
      instruction: 'Take it easy and look for music.',
      spendCap: 5,
      packedSupplyItemIds: [],
      requestId: 'trip-full-loop',
    });
    const duplicateTrip = await user.mutation(api.petAdventure.startTrip, {
      worldId,
      instruction: 'Take it easy and look for music.',
      spendCap: 5,
      packedSupplyItemIds: [],
      requestId: 'trip-full-loop',
    });
    expect(trip).toMatchObject({ status: 'running', spendCap: 5 });
    expect(trip).not.toHaveProperty('rngSeed');
    expect(trip).not.toHaveProperty('lootTargetCount');
    expect(duplicateTrip._id).toBe(trip._id);

    await expect(
      user.mutation(api.petAdventure.startTrip, {
        worldId,
        instruction: '',
        spendCap: 0,
        packedSupplyItemIds: [],
        requestId: 'trip-full-loop',
      }),
    ).rejects.toThrow('different details');
    for (let step = 0; step <= 6; step++) {
      await jest.advanceTimersByTimeAsync(step === 0 ? 1 : 80 * 60_000);
      await t.finishInProgressScheduledFunctions();
      await jest.advanceTimersByTimeAsync(2);
      await t.finishInProgressScheduledFunctions();
    }
    const state = await user.query(api.petAdventure.getHome, {});
    if (!('pet' in state) || !state.pet || !state.owner || !state.recentTrips?.[0]) {
      throw new Error('Expected a settled trip state');
    }
    const settled = state.recentTrips[0]!;
    expect(state.activeTrip).toBeNull();
    expect(state.pet.activeTripId).toBeUndefined();
    expect(settled.status).toBe('settled');
    expect(settled.spentCoins).toBeLessThanOrEqual(5);
    expect([0, 5, 10]).toContain(settled.eventCoinReward);
    expect(state.owner.reservedCoins).toBe(0);
    expect(state.owner.coins).toBe(100 - settled.spentCoins + settled.eventCoinReward);

    const report = await user.query(api.petAdventure.getReport, { tripId: trip._id });
    expect(report.events).toHaveLength(6);
    expect(report.events.filter((event) => event.coinReward > 0)).toHaveLength(
      settled.eventCoinReward > 0 ? 1 : 0,
    );
    expect(report.events.reduce((sum, event) => sum + event.coinCost, 0)).toBe(settled.spentCoins);
    const reportJobs = await t.run((ctx) =>
      ctx.db
        .query('petModelJobs')
        .filter((q) => q.eq(q.field('kind'), 'report'))
        .collect(),
    );
    expect(reportJobs).toHaveLength(1);
    expect(report.trip.narrativeStatus).toBe('ready');
    expect(report.trip.narrativeTitle).toBe('Back home');
    expect(reportJobs[0].context).toBe(''); // Sensitive job payload cleared after processing.
    await t.mutation(internal.petAdventure.finalizeTrip, { tripId: trip._id });
    expect((await user.query(api.petAdventure.getHome, {})).owner?.coins).toBe(state.owner.coins);
  } finally {
    jest.useRealTimers();
  }
});

test.each(['valid', 'invalid', 'legacy'] as const)(
  'saved homecoming report is grounded, optional, and immutable: %s',
  async (kind) => {
    jest.useFakeTimers().setSystemTime(new Date('2026-09-23T12:00:00Z'));
    try {
      const { t, user, trip } = await startPersonalTrip();
      if (kind === 'legacy')
        await t.run((ctx) => ctx.db.patch(trip._id, { contentVersion: 'pet-adventure-v2' }));
      jest.setSystemTime(trip.dueAt + 1);
      await t.mutation(internal.petAdventure.finalizeTrip, { tripId: trip._id });
      const job = await t.run((ctx) =>
        ctx.db
          .query('petModelJobs')
          .filter((q) => q.eq(q.field('kind'), 'report'))
          .first(),
      );
      const context = JSON.parse(job!.context);
      expect(context.moments).toEqual([]);
      expect(context.reportFormat).toBe(kind === 'legacy' ? undefined : 'homecoming-v1');
      await t.run((ctx) => ctx.db.patch(job!._id, { maxAttempts: 1 }));
      const claim = await t.mutation(internal.petAdventure.claimModelJob, { jobId: job!._id });
      await t.mutation(internal.petAdventure.finishModelJob, {
        jobId: job!._id,
        lease: claim!.leaseUntil,
        output:
          kind === 'invalid'
            ? '{"title":"oops","text":"invented","eventIds":["missing"]}'
            : JSON.stringify({
                title: 'Home again',
                text: 'I am home. No activities were recorded.',
                eventIds: [],
              }),
        latencyMs: 1,
      });
      const first = await user.query(api.petAdventure.getReport, { tripId: trip._id });
      expect(first.trip.status).toBe('settled');
      expect(first.trip.narrativeStatus).toBe(kind === 'invalid' ? 'failed' : 'ready');
      expect(first.trip.narrative).toBe(
        kind === 'invalid' ? undefined : 'I am home. No activities were recorded.',
      );
      await t.mutation(internal.petAdventure.finishModelJob, {
        jobId: job!._id,
        lease: claim!.leaseUntil,
        output: '{"title":"Changed","text":"Changed","eventIds":[]}',
        latencyMs: 1,
      });
      expect((await user.query(api.petAdventure.getReport, { tripId: trip._id })).trip).toEqual(
        first.trip,
      );
      const home = await user.query(api.petAdventure.getHome, {});
      expect(home.activeTrip).toBeNull();
      expect(home.owner?.reservedCoins).toBe(0);
    } finally {
      jest.useRealTimers();
    }
  },
);

test('invalid homecoming citations receive bounded repair guidance without re-settling rewards', async () => {
  jest.useFakeTimers().setSystemTime(new Date('2026-09-23T12:00:00Z'));
  try {
    const { t, user, trip } = await startPersonalTrip();
    jest.setSystemTime(trip.dueAt + 1);
    await t.mutation(internal.petAdventure.finalizeTrip, { tripId: trip._id });
    const before = await user.query(api.petAdventure.getHome, {});
    const job = await t.run((ctx) =>
      ctx.db
        .query('petModelJobs')
        .filter((q) => q.eq(q.field('kind'), 'report'))
        .first(),
    );
    let claim = await t.mutation(internal.petAdventure.claimModelJob, { jobId: job!._id });
    await t.mutation(internal.petAdventure.recordModelAttempt, {
      jobId: job!._id,
      lease: claim!.leaseUntil,
    });
    await t.mutation(internal.petAdventure.finishModelJob, {
      jobId: job!._id,
      lease: claim!.leaseUntil,
      output: JSON.stringify({
        title: 'Afternoon',
        text: 'I explored in the afternoon.',
        eventIds: ['not-a-saved-moment'],
      }),
      latencyMs: 1,
    });
    const pending = await t.run((ctx) => ctx.db.get(job!._id));
    expect(pending!.status).toBe('pending');
    expect(pending!.attempts).toBe(1);
    const correction = JSON.parse(pending!.context).correction;
    expect(correction).toContain('never encounters');
    expect(correction).toContain('UTC+8');
    claim = await t.mutation(internal.petAdventure.claimModelJob, { jobId: job!._id });
    await t.mutation(internal.petAdventure.recordModelAttempt, {
      jobId: job!._id,
      lease: claim!.leaseUntil,
    });
    await t.mutation(internal.petAdventure.finishModelJob, {
      jobId: job!._id,
      lease: claim!.leaseUntil,
      output: JSON.stringify({
        title: 'Home again',
        text: 'I am home. No activities were recorded.',
        eventIds: [],
      }),
      latencyMs: 1,
    });
    const after = await user.query(api.petAdventure.getReport, { tripId: trip._id });
    expect(after.trip.narrativeStatus).toBe('ready');
    expect((await user.query(api.petAdventure.getHome, {})).owner).toEqual(before.owner);
    expect((await t.run((ctx) => ctx.db.get(job!._id)))!.attempts).toBe(2);
  } finally {
    jest.useRealTimers();
  }
});

// Record a real catalog action through the decision transaction, then generate its report.
async function catalogOutcomeReportFixture(
  actionId: string,
  outcome: 'failed' | 'success',
  withEncounter = false,
) {
  const fixture = withEncounter ? await socialAccuracyFixture() : await startPersonalTrip();
  const { t, user, trip } = fixture;
  const candidate = Array.from({ length: 100 }, (_, i) => `report-outcome-${i}`)
    .map((seed) => ({
      seed,
      action: legalPetOpportunities({
        contentVersion: POSTCARD_CONTENT_VERSION,
        now: Date.now(),
        seed,
        step: 0,
        energy: 100,
        budget: 5,
        coinPaid: false,
        chapters: {},
        previousActions: [],
        owned: [],
      }).find((choice) => choice.id === actionId),
    }))
    .find(
      ({ seed, action }) =>
        action &&
        (action.outcome ?? 'success') === outcome &&
        (actionId !== 'try_arcade_challenge' ||
          deterministicUnit(seed, 'postcard:mishap-budget') >= 0.3),
    )!;
  expect(candidate).toBeDefined();
  await t.run((ctx) => ctx.db.patch(trip._id, { rngSeed: candidate.seed }));
  await t.mutation(internal.petAdventure.runTripStep, { tripId: trip._id, step: 0 });
  const decision = (await t.run(async (ctx) =>
    ctx.db.get((await ctx.db.get(trip._id))!.decisionJobId!),
  ))!;
  await t.run((ctx) =>
    ctx.db.patch(decision._id, { choicesJson: JSON.stringify([candidate.action]) }),
  );
  const decisionClaim = (await t.mutation(internal.petAdventure.claimModelJob, {
    jobId: decision._id,
  }))!;
  expect(
    await t.mutation(internal.petAdventure.recordModelAttempt, {
      jobId: decision._id,
      lease: decisionClaim.leaseUntil,
    }),
  ).toBe(true);
  await t.mutation(internal.petAdventure.finishModelJob, {
    jobId: decision._id,
    lease: decisionClaim.leaseUntil,
    output: JSON.stringify({ actionId: candidate.action!.id }),
    latencyMs: 1,
  });
  const [event] = (await user.query(api.petAdventure.getReport, { tripId: trip._id })).events;
  expect(event).toMatchObject({ actionId, outcome });
  jest.setSystemTime(trip.dueAt + 1);
  await t.mutation(internal.petAdventure.finalizeTrip, { tripId: trip._id });
  const job = (await t.run(async (ctx) =>
    (await ctx.db.query('petModelJobs').collect()).find(
      (modelJob) => modelJob.kind === 'report' && modelJob.tripId === trip._id,
    ),
  ))!;
  const context = JSON.parse(job.context);
  expect(context.selectedMoment).toMatchObject({
    id: event._id,
    actionId: event.actionId,
    outcome,
  });
  expect(context.moments).toEqual([
    expect.objectContaining({ id: event._id, actionId: event.actionId, outcome }),
  ]);
  return { ...fixture, event, job };
}

const gameOutcomeReportFixture = (outcome: 'failed' | 'success', withEncounter = false) =>
  catalogOutcomeReportFixture('activity:wdk-paper-crown', outcome, withEncounter);

async function finishOutcomeReportAttempt(
  fixture: Awaited<ReturnType<typeof gameOutcomeReportFixture>>,
  output: { title: string; text: string; eventIds: string[] },
) {
  const { t, job } = fixture;
  const claim = (await t.mutation(internal.petAdventure.claimModelJob, { jobId: job._id }))!;
  expect(claim).not.toBeNull();
  expect(
    await t.mutation(internal.petAdventure.recordModelAttempt, {
      jobId: job._id,
      lease: claim.leaseUntil,
    }),
  ).toBe(true);
  const args = {
    jobId: job._id,
    lease: claim.leaseUntil,
    output: JSON.stringify(output),
    latencyMs: 1,
  };
  await t.mutation(internal.petAdventure.finishModelJob, args);
  await t.mutation(internal.petAdventure.finishModelJob, args);
  return (await t.run((ctx) => ctx.db.get(job._id)))!;
}

test.each([
  {
    field: 'title',
    title: 'Solo Victory at the Cafe',
    text: 'I finished a game challenge. Trying felt good.',
    corrected: 'I did not win the game challenge. I still enjoyed trying.',
  },
  {
    field: 'text',
    title: 'A Game Attempt',
    text: 'I stuck with the game challenge and won. I enjoyed trying.',
    corrected: 'I nearly won the game challenge. I enjoyed trying even though I lost.',
  },
])(
  'failed saved game rejects $field victory, then accepts its corrected outcome',
  async (example) => {
    jest.useFakeTimers().setSystemTime(new Date('2026-09-29T12:00:00Z'));
    try {
      const fixture = await gameOutcomeReportFixture('failed');
      const { t, user, trip, job, event } = fixture;
      const wallet = (await user.query(api.petAdventure.getHome, {})).owner;
      const settled = (await t.run((ctx) => ctx.db.get(trip._id)))!;
      const pending = await finishOutcomeReportAttempt(fixture, {
        title: example.title,
        text: example.text,
        eventIds: [event._id],
      });
      expect(pending).toMatchObject({ status: 'pending', attempts: 1 });
      const correction = JSON.parse(pending.context).correction;
      expect(correction).toContain('saved');
      expect(correction).toContain('Do not claim victory');
      expect(correction).toContain('title or text');
      expect(correction).toContain('feelings and humor are allowed');
      const rejected = await user.query(api.petAdventure.getReport, { tripId: trip._id });
      expect(rejected.trip.narrativeStatus).toBe('pending');
      expect(rejected.trip.narrative).toBeUndefined();
      expect(rejected.trip.narrativeTitle).toBeUndefined();
      expect(await t.run((ctx) => ctx.db.get(event._id))).toMatchObject({ outcome: 'failed' });

      const completed = await finishOutcomeReportAttempt(fixture, {
        title: 'A Game Attempt',
        text: example.corrected,
        eventIds: [event._id],
      });
      expect(completed).toMatchObject({ status: 'completed', attempts: 2, context: '' });
      const accepted = await user.query(api.petAdventure.getReport, { tripId: trip._id });
      expect(accepted.trip).toMatchObject({
        status: 'settled',
        narrativeStatus: 'ready',
        narrativeTitle: 'A Game Attempt',
        narrative: example.corrected,
        settledAt: settled.settledAt,
      });
      expect(await t.run((ctx) => ctx.db.get(trip._id))).toMatchObject({
        narrativeEventIds: [event._id],
        growth: settled.growth,
        lootGrantedItemIds: settled.lootGrantedItemIds,
      });
      expect((await user.query(api.petAdventure.getHome, {})).owner).toEqual(wallet);
      expect((await t.run((ctx) => ctx.db.get(job._id)))!.attempts).toBe(2);
    } finally {
      jest.useRealTimers();
    }
  },
);

test('exhausted failed-game reports cannot publish victory or a social fallback', async () => {
  jest.useFakeTimers().setSystemTime(new Date('2026-09-29T12:00:00Z'));
  try {
    const fixture = await gameOutcomeReportFixture('failed', true);
    const { t, user, trip, job, event } = fixture;
    expect(JSON.parse(job.context).socialFacts.visibleEncounterCount).toBe(1);
    const wallet = (await user.query(api.petAdventure.getHome, {})).owner;
    for (let attempt = 0; attempt < job.maxAttempts; attempt++) {
      const state = await finishOutcomeReportAttempt(fixture, {
        title: 'Victory!',
        text: 'I did not meet any other pets. I won the game challenge.',
        eventIds: [event._id],
      });
      expect(state.attempts).toBe(attempt + 1);
      expect(state.status).toBe(attempt === job.maxAttempts - 1 ? 'failed' : 'pending');
    }
    const report = await user.query(api.petAdventure.getReport, { tripId: trip._id });
    expect(report.trip).toMatchObject({ status: 'settled', narrativeStatus: 'failed' });
    expect(report.trip.narrative).toBeUndefined();
    expect(report.trip.narrativeTitle).toBeUndefined();
    expect(await t.run((ctx) => ctx.db.get(trip._id))).toMatchObject({
      narrativeStatus: 'failed',
    });
    expect((await t.run((ctx) => ctx.db.get(trip._id)))!.narrative).toBeUndefined();
    expect((await t.run((ctx) => ctx.db.get(job._id)))!.context).toBe('');
    expect((await user.query(api.petAdventure.getHome, {})).owner).toEqual(wallet);
  } finally {
    jest.useRealTimers();
  }
});

test.each([false, true])(
  'read-side guard hides an older winning report over a failed game, saved citations=%s',
  async (hasCitations) => {
    jest.useFakeTimers().setSystemTime(new Date('2026-09-29T12:00:00Z'));
    try {
      const { t, user, trip, event } = await gameOutcomeReportFixture('failed');
      const oldText = 'I finished the challenge and won. It felt wonderful.';
      await t.run((ctx) =>
        ctx.db.patch(trip._id, {
          narrativeStatus: 'ready',
          narrativeTitle: 'Solo Victory at the Cafe',
          narrative: oldText,
          narrativeEventIds: hasCitations ? [event._id] : undefined,
        }),
      );
      const stored = (await t.run((ctx) => ctx.db.get(trip._id)))!;
      const report = await user.query(api.petAdventure.getReport, { tripId: trip._id });
      expect(report.trip.narrative).toBeUndefined();
      expect(report.trip.narrativeTitle).toBeUndefined();
      expect(report.events[0]).toMatchObject({ _id: event._id, outcome: 'failed' });
      expect(await t.run((ctx) => ctx.db.get(trip._id))).toEqual(stored);
      expect(stored.narrative).toBe(oldText);
    } finally {
      jest.useRealTimers();
    }
  },
);

test('cited actual successful game outcome is accepted and remains visible', async () => {
  jest.useFakeTimers().setSystemTime(new Date('2026-09-29T12:00:00Z'));
  try {
    const fixture = await gameOutcomeReportFixture('success');
    const { t, user, trip, event } = fixture;
    const result = await finishOutcomeReportAttempt(fixture, {
      title: 'Solo Victory at the Cafe',
      text: 'I won the game challenge. I felt proud of trying.',
      eventIds: [event._id],
    });
    expect(result).toMatchObject({ status: 'completed', attempts: 1 });
    const report = await user.query(api.petAdventure.getReport, { tripId: trip._id });
    expect(report.trip).toMatchObject({
      narrativeStatus: 'ready',
      narrativeTitle: 'Solo Victory at the Cafe',
      narrative: 'I won the game challenge. I felt proud of trying.',
    });
    expect(await t.run((ctx) => ctx.db.get(trip._id))).toMatchObject({
      narrativeEventIds: [event._id],
    });
    expect(report.events[0].outcome).toBe('success');
  } finally {
    jest.useRealTimers();
  }
});

test('older winning report with a missing legacy game outcome remains compatible', async () => {
  jest.useFakeTimers().setSystemTime(new Date('2026-09-29T12:00:00Z'));
  try {
    const { t, user, trip, event } = await gameOutcomeReportFixture('failed');
    await t.run(async (ctx) => {
      await ctx.db.patch(event._id, { outcome: undefined });
      await ctx.db.patch(trip._id, {
        contentVersion: 'pet-adventure-v2',
        narrativeStatus: 'ready',
        narrativeTitle: 'Solo Victory at the Cafe',
        narrative: 'I won the game challenge. I enjoyed the trip.',
        narrativeEventIds: undefined,
      });
    });
    const report = await user.query(api.petAdventure.getReport, { tripId: trip._id });
    expect(report.trip.narrative).toBe('I won the game challenge. I enjoyed the trip.');
    expect(report.trip.narrativeTitle).toBe('Solo Victory at the Cafe');
    expect(report.events[0].outcome).toBeUndefined();
  } finally {
    jest.useRealTimers();
  }
});

const factualReportCases = [
  {
    kind: 'played-only racing success',
    actionId: 'try_arcade_challenge',
    title: 'Racing Wins and Wonky Cats',
    text: 'I zoomed through a solo racing round. Trying felt fun.',
    correctedTitle: 'A Racing Round',
    correctedText: 'I played a solo racing round. Trying felt fun.',
    correction: /victory|win/i,
  },
  {
    kind: 'folded dumpling without eating',
    actionId: 'activity:wdk-crooked-dumpling-model',
    title: '歪饺子的快乐',
    text: '我包出了歪歪的饺子，虽然卖相奇特但味道不错。尝试的过程很开心。',
    correctedTitle: '歪饺子的快乐',
    correctedText: '我在包饺子体验里包出了歪歪的饺子。尝试的过程很开心。',
    correction: /eating|tasting|taste/i,
  },
];

test.each(factualReportCases)(
  '$kind rejects the new factual claim and accepts a grounded bounded repair',
  async (example) => {
    jest.useFakeTimers().setSystemTime(new Date('2026-09-29T12:00:00Z'));
    try {
      const fixture = await catalogOutcomeReportFixture(example.actionId, 'success');
      const { t, user, trip, event, job } = fixture;
      const facts = (await t.run((ctx) => ctx.db.get(event._id)))!;
      if (example.actionId === 'try_arcade_challenge') {
        expect(facts).toMatchObject({
          sceneKey: 'internet-cafe-game',
          description: 'I played a solo racing game on a computer at the internet café.',
          outcome: 'success',
          coinReward: 0,
          grantedItemIds: [],
        });
        expect(JSON.parse(job.context).selectedMoment.sceneKey).toBe('internet-cafe-game');
      } else {
        expect(facts).toMatchObject({
          description: 'Folded a lopsided dumpling at the cooking workshop.',
          descriptionZh: '在包饺子体验里包出了歪歪的饺子。',
          outcome: 'success',
        });
      }
      const wallet = (await user.query(api.petAdventure.getHome, {})).owner;
      const pending = await finishOutcomeReportAttempt(fixture, {
        title: example.title,
        text: example.text,
        eventIds: [event._id],
      });
      expect(pending).toMatchObject({ status: 'pending', attempts: 1 });
      const correction = JSON.parse(pending.context).correction;
      expect(correction).toMatch(example.correction);
      // Both records succeeded at their recorded activity. A repair must not invent a failure.
      expect(correction).not.toContain('saved game challenge failed');
      const rejected = await user.query(api.petAdventure.getReport, { tripId: trip._id });
      expect(rejected.trip.narrativeStatus).toBe('pending');
      expect(rejected.trip.narrative).toBeUndefined();
      expect(rejected.trip.narrativeTitle).toBeUndefined();
      expect(await t.run((ctx) => ctx.db.get(event._id))).toEqual(facts);
      const completed = await finishOutcomeReportAttempt(fixture, {
        title: example.correctedTitle,
        text: example.correctedText,
        eventIds: [event._id],
      });
      expect(completed).toMatchObject({ status: 'completed', attempts: 2, context: '' });
      const repaired = await user.query(api.petAdventure.getReport, { tripId: trip._id });
      expect(repaired.trip).toMatchObject({
        narrativeStatus: 'ready',
        narrativeTitle: example.correctedTitle,
        narrative: example.correctedText,
      });
      expect((await user.query(api.petAdventure.getHome, {})).owner).toEqual(wallet);
    } finally {
      jest.useRealTimers();
    }
  },
);

test.each(factualReportCases)(
  '$kind exhausts narrative retries without publishing a social fallback',
  async (example) => {
    jest.useFakeTimers().setSystemTime(new Date('2026-09-29T12:00:00Z'));
    try {
      const fixture = await catalogOutcomeReportFixture(example.actionId, 'success', true);
      const { t, user, trip, job, event } = fixture;
      expect(JSON.parse(job.context).socialFacts.visibleEncounterCount).toBe(1);
      const wallet = (await user.query(api.petAdventure.getHome, {})).owner;
      for (let attempt = 0; attempt < job.maxAttempts; attempt++) {
        const state = await finishOutcomeReportAttempt(fixture, {
          title: example.title,
          text: `I did not meet any other pets. ${example.text}`,
          eventIds: [event._id],
        });
        expect(state.status).toBe(attempt === job.maxAttempts - 1 ? 'failed' : 'pending');
        expect(state.attempts).toBe(attempt + 1);
      }
      const report = await user.query(api.petAdventure.getReport, { tripId: trip._id });
      expect(report.trip).toMatchObject({ status: 'settled', narrativeStatus: 'failed' });
      expect(report.trip.narrative).toBeUndefined();
      expect(report.trip.narrativeTitle).toBeUndefined();
      expect((await t.run((ctx) => ctx.db.get(trip._id)))!.narrative).toBeUndefined();
      expect((await t.run((ctx) => ctx.db.get(job._id)))!.context).toBe('');
      expect((await user.query(api.petAdventure.getHome, {})).owner).toEqual(wallet);
    } finally {
      jest.useRealTimers();
    }
  },
);

test.each(
  factualReportCases.flatMap((example) =>
    [true, false].map((hasCitations) => ({ ...example, hasCitations })),
  ),
)('read-side guard hides old $kind prose, saved citations=$hasCitations', async (example) => {
  jest.useFakeTimers().setSystemTime(new Date('2026-09-29T12:00:00Z'));
  try {
    const { t, user, trip, event } = await catalogOutcomeReportFixture(example.actionId, 'success');
    await t.run((ctx) =>
      ctx.db.patch(trip._id, {
        narrativeStatus: 'ready',
        narrativeTitle: example.title,
        narrative: example.text,
        narrativeEventIds: example.hasCitations ? [event._id] : undefined,
      }),
    );
    const stored = (await t.run((ctx) => ctx.db.get(trip._id)))!;
    const report = await user.query(api.petAdventure.getReport, { tripId: trip._id });
    expect(report.trip.narrative).toBeUndefined();
    expect(report.trip.narrativeTitle).toBeUndefined();
    expect(report.events[0]).toMatchObject({ _id: event._id, outcome: 'success' });
    expect(await t.run((ctx) => ctx.db.get(trip._id))).toEqual(stored);
    expect(stored.narrative).toBe(example.text);
  } finally {
    jest.useRealTimers();
  }
});

async function acceptanceReportFixture(actionId = 'try_arcade_challenge') {
  const fixture = await catalogOutcomeReportFixture(actionId, 'success');
  const { t, trip } = fixture;
  const sourceOwner = 'demo:acceptance:local-ready-pet-fox-en-1@mails.tsinghua.edu.cn';
  const owner = 'demo:acceptance:local-ready-report-fixture-test@mails.tsinghua.edu.cn';
  const targetIdentity = {
    ...identity,
    subject: 'local-ready-report-fixture-test',
    tokenIdentifier: owner,
    email: 'local-ready-report-fixture-test@mails.tsinghua.edu.cn',
  };
  const worldId = await t.run(async (ctx) => {
    for (const table of [
      'pets',
      'petOwners',
      'petTrips',
      'petTripEvents',
      'petModelJobs',
      'petMemories',
      'petInventories',
      'petCoinLedger',
      'petItemLedger',
      'petItemAcquisitions',
      'petRequests',
    ] as const) {
      for (const row of await ctx.db.query(table).collect()) {
        if (row.ownerTokenIdentifier === identity.tokenIdentifier)
          await ctx.db.patch(row._id, { ownerTokenIdentifier: sourceOwner });
      }
    }
    const profile = (await ctx.db.query('studentProfiles').first())!;
    await ctx.db.patch(profile._id, { tokenIdentifier: sourceOwner });
    const { _id, _creationTime, ...profileFields } = profile;
    await ctx.db.insert('studentProfiles', {
      ...profileFields,
      tokenIdentifier: owner,
      verifiedEmail: targetIdentity.email,
    });
    const admission = (await ctx.db.query('accountAdmissions').first())!;
    await ctx.db.patch(admission._id, { tokenIdentifier: sourceOwner });
    const { _id: _admissionId, _creationTime: _admissionCreatedAt, ...admissionFields } = admission;
    await ctx.db.insert('accountAdmissions', {
      ...admissionFields,
      tokenIdentifier: owner,
      verifiedEmail: targetIdentity.email,
    });
    const engineId = await ctx.db.insert('engines', { running: true, generationNumber: 0 });
    const newWorld = await ctx.db.insert('worlds', {
      nextId: 1,
      agents: [],
      conversations: [],
      players: [],
    });
    await ctx.db.insert('worldStatus', {
      worldId: newWorld,
      engineId,
      universityId: 'thu_town',
      isDefault: false,
      lastViewed: Date.now(),
      status: 'running',
    });
    return newWorld;
  });
  const source = (await t.run((ctx) => ctx.db.get(trip._id)))!;
  const sourcePet = (await t.run((ctx) => ctx.db.get(source.petId)))!;
  const user = t.withIdentity(targetIdentity);
  const pet = await user.mutation(api.petAdventure.openEgg, {
    species: sourcePet.species,
    requestId: 'report-fixture-egg',
  });
  await user.mutation(api.petAdventure.finishNaming, {
    name: source.launchName ?? sourcePet.name,
    requestId: 'report-fixture-name',
  });
  process.env.TTOWN_LOCAL_PET_QA = 'true';
  process.env.TTOWN_LOCAL_LLM_EVALUATION = 'true';
  return {
    ...fixture,
    source,
    sourceOwner,
    user,
    pet,
    owner,
    worldId,
    args: { sourceTripId: source._id, owner, worldId },
  };
}

test('acceptance report clones saved facts into one fresh owner and enqueues only the canonical report', async () => {
  jest.useFakeTimers().setSystemTime(new Date('2026-09-29T12:00:00Z'));
  try {
    const { t, source, sourceOwner, owner, pet, worldId, args, user } =
      await acceptanceReportFixture();
    const before = await t.run(async (ctx) => ({
      source: await ctx.db.get(source._id),
      sourceEvents: await ctx.db
        .query('petTripEvents')
        .withIndex('byTripStep', (q) => q.eq('tripId', source._id))
        .collect(),
      sourceJobs: await ctx.db
        .query('petModelJobs')
        .withIndex('byOwner', (q) => q.eq('ownerTokenIdentifier', sourceOwner))
        .collect(),
      owners: await ctx.db.query('petOwners').collect(),
      pets: await ctx.db.query('pets').collect(),
      coins: await ctx.db.query('petCoinLedger').collect(),
      items: await ctx.db.query('petItemLedger').collect(),
      inventory: await ctx.db.query('petInventories').collect(),
      finds: await ctx.db.query('petItemAcquisitions').collect(),
      memories: await ctx.db.query('petMemories').collect(),
    }));
    const result = await t.mutation(internal.petAdventure.seedAcceptanceReport, args);
    const after = await t.run(async (ctx) => ({
      trip: await ctx.db.get(result.tripId),
      job: await ctx.db.get(result.jobId),
      source: await ctx.db.get(source._id),
      sourceEvents: await ctx.db
        .query('petTripEvents')
        .withIndex('byTripStep', (q) => q.eq('tripId', source._id))
        .collect(),
      sourceJobs: await ctx.db
        .query('petModelJobs')
        .withIndex('byOwner', (q) => q.eq('ownerTokenIdentifier', sourceOwner))
        .collect(),
      owners: await ctx.db.query('petOwners').collect(),
      pets: await ctx.db.query('pets').collect(),
      coins: await ctx.db.query('petCoinLedger').collect(),
      items: await ctx.db.query('petItemLedger').collect(),
      inventory: await ctx.db.query('petInventories').collect(),
      finds: await ctx.db.query('petItemAcquisitions').collect(),
      memories: await ctx.db.query('petMemories').collect(),
      events: await ctx.db
        .query('petTripEvents')
        .withIndex('byTripStep', (q) => q.eq('tripId', result.tripId))
        .collect(),
      schedules: await ctx.db.system.query('_scheduled_functions').collect(),
    }));
    for (const key of [
      'source',
      'sourceEvents',
      'sourceJobs',
      'owners',
      'pets',
      'coins',
      'items',
      'inventory',
      'finds',
      'memories',
    ] as const)
      expect(after[key]).toEqual(before[key]);
    expect(after.trip).toMatchObject({
      status: 'settled',
      narrativeStatus: 'pending',
      ownerTokenIdentifier: owner,
      petId: pet._id,
      worldId,
      startedAt: source.startedAt,
      dueAt: source.dueAt,
      settledAt: source.settledAt,
      contentVersion: source.contentVersion,
      rngSeed: source.rngSeed,
      instruction: source.instruction,
      launchName: source.launchName,
      launchSpecies: source.launchSpecies,
      spentCoins: source.spentCoins,
      eventCoinReward: source.eventCoinReward,
      lootGrantedItemIds: source.lootGrantedItemIds,
    });
    for (const key of [
      'narrative',
      'narrativeTitle',
      'narrativeEventIds',
      'narrativeEncounterIds',
      'decisionJobId',
      'scheduledStepId',
      'scheduledFinalizeId',
      'keepsakeAcquisitionId',
      'reportReadAt',
    ] as const)
      expect(after.trip![key]).toBeUndefined();
    expect(result.eventMapping).toHaveLength(before.sourceEvents.length);
    for (const mapping of result.eventMapping) {
      const original = before.sourceEvents.find((event) => event._id === mapping.sourceEventId)!;
      const cloned = after.events.find((event) => event._id === mapping.eventId)!;
      const { _id, _creationTime, ...facts } = original;
      const { _id: _clonedId, _creationTime: _clonedTime, ...copiedFacts } = cloned;
      expect(copiedFacts).toEqual({ ...facts, tripId: result.tripId, ownerTokenIdentifier: owner });
    }
    const selected = result.eventMapping.find(
      (mapping) => mapping.sourceEventId === source.postcard!.eventId,
    )!;
    expect(after.trip!.postcard).toEqual({ ...source.postcard, eventId: selected.eventId });
    expect(after.job).toMatchObject({
      ownerTokenIdentifier: owner,
      petId: pet._id,
      tripId: result.tripId,
      kind: 'report',
      status: 'pending',
      maxAttempts: 3,
      attempts: 0,
      leaseUntil: 0,
    });
    const context = JSON.parse(after.job!.context);
    expect(context.clock).toEqual({ startedAt: source.startedAt, dueAt: source.dueAt });
    expect(context.selectedMoment).toMatchObject({
      id: selected.eventId,
      actionId: 'try_arcade_challenge',
      outcome: 'success',
    });
    expect(context.moments.map((moment: { id: string }) => moment.id)).toEqual(
      after.events.map((event) => event._id),
    );
    expect(context.encounters).toEqual([]);
    expect(context.encounterIds).toEqual([]);
    expect(
      after.schedules.filter((scheduled) => scheduled.args[0]?.jobId === result.jobId),
    ).toEqual([expect.objectContaining({ name: 'petAdventure/ai:run' })]);
    expect(
      (await user.query(api.petAdventure.getReport, { tripId: result.tripId })).events,
    ).toHaveLength(after.events.length);
    await expect(t.mutation(internal.petAdventure.seedAcceptanceReport, args)).rejects.toThrow(
      'fresh named THU pet',
    );
  } finally {
    jest.useRealTimers();
  }
});

test.each([
  ['TTOWN_ENV', 'production'],
  ['TTOWN_ENV', 'preview'],
  ['TTOWN_LOCAL_PET_QA', 'false'],
  ['TTOWN_LOCAL_LLM_EVALUATION', 'false'],
] as const)(
  'acceptance report rejects %s=%s without creating a new trip or job',
  async (key, value) => {
    jest.useFakeTimers().setSystemTime(new Date('2026-09-29T12:00:00Z'));
    try {
      const { t, args } = await acceptanceReportFixture();
      const before = await t.run(async (ctx) => ({
        trips: await ctx.db.query('petTrips').collect(),
        jobs: await ctx.db.query('petModelJobs').collect(),
      }));
      process.env[key] = value;
      await expect(t.mutation(internal.petAdventure.seedAcceptanceReport, args)).rejects.toThrow(
        'Disposable local evaluation',
      );
      expect(
        await t.run(async (ctx) => ({
          trips: await ctx.db.query('petTrips').collect(),
          jobs: await ctx.db.query('petModelJobs').collect(),
        })),
      ).toEqual(before);
    } finally {
      jest.useRealTimers();
    }
  },
);

test.each([
  'source-owner',
  'target-owner',
  'running',
  'too-many-events',
  'foreign-event',
  'unnamed-target',
  'existing-target-trip',
  'different-species',
  'wrong-world',
] as const)('acceptance report rejects invalid fixture scope: %s', async (invalid) => {
  jest.useFakeTimers().setSystemTime(new Date('2026-09-29T12:00:00Z'));
  try {
    const { t, source, args, pet, owner, worldId } = await acceptanceReportFixture();
    await t.run(async (ctx) => {
      if (invalid === 'source-owner')
        await ctx.db.patch(source._id, { ownerTokenIdentifier: identity.tokenIdentifier });
      if (invalid === 'running') await ctx.db.patch(source._id, { status: 'running' });
      if (invalid === 'unnamed-target') await ctx.db.patch(pet._id, { adoptionStatus: 'revealed' });
      if (invalid === 'different-species')
        await ctx.db.patch(pet._id, { species: pet.species === 'fox' ? 'cat' : 'fox' });
      if (invalid === 'wrong-world') {
        const status = (await ctx.db
          .query('worldStatus')
          .withIndex('worldId', (q) => q.eq('worldId', worldId))
          .unique())!;
        await ctx.db.patch(status._id, { universityId: 'pku_town' });
      }
      if (invalid === 'existing-target-trip') {
        const { _id, _creationTime, ...data } = source;
        await ctx.db.insert('petTrips', { ...data, petId: pet._id, ownerTokenIdentifier: owner });
      }
      if (invalid === 'too-many-events' || invalid === 'foreign-event') {
        const event = (await ctx.db
          .query('petTripEvents')
          .withIndex('byTripStep', (q) => q.eq('tripId', source._id))
          .first())!;
        if (invalid === 'foreign-event')
          await ctx.db.patch(event._id, { ownerTokenIdentifier: 'another-student' });
        else {
          const { _id, _creationTime, ...data } = event;
          for (let step = 1; step <= 12; step++)
            await ctx.db.insert('petTripEvents', { ...data, step });
        }
      }
    });
    const before = await t.run(async (ctx) => ({
      trips: await ctx.db.query('petTrips').collect(),
      events: await ctx.db.query('petTripEvents').collect(),
      jobs: await ctx.db.query('petModelJobs').collect(),
    }));
    await expect(
      t.mutation(
        internal.petAdventure.seedAcceptanceReport,
        invalid === 'target-owner' ? { ...args, owner: identity.tokenIdentifier } : args,
      ),
    ).rejects.toThrow();
    expect(
      await t.run(async (ctx) => ({
        trips: await ctx.db.query('petTrips').collect(),
        events: await ctx.db.query('petTripEvents').collect(),
        jobs: await ctx.db.query('petModelJobs').collect(),
      })),
    ).toEqual(before);
  } finally {
    jest.useRealTimers();
  }
});

test.each(['own', 'guest'] as const)(
  'acceptance report rejects %s real-player encounter records even after deletion',
  async (side) => {
    jest.useFakeTimers().setSystemTime(new Date('2026-09-29T12:00:00Z'));
    try {
      const { t, source, sourceOwner, args } = await acceptanceReportFixture();
      await t.run(async (ctx) => {
        const { _id, _creationTime, ...data } = source;
        const otherTripId = await ctx.db.insert('petTrips', {
          ...data,
          ownerTokenIdentifier: 'private-counterparty',
        });
        await ctx.db.insert('petEncounters', {
          tripId: side === 'own' ? source._id : otherTripId,
          counterpartTripId: side === 'own' ? otherTripId : source._id,
          ownerTokenIdentifier: side === 'own' ? sourceOwner : 'private-counterparty',
          counterpartOwnerTokenIdentifier: side === 'own' ? 'private-counterparty' : sourceOwner,
          venue: 'arcade',
          participantPetNames: ['Private pet', 'Abu'],
          dialogue: ['Private encounter'],
          occurredAt: Date.now(),
          counterpartDeleted: true,
          createdAt: Date.now(),
        });
      });
      await expect(t.mutation(internal.petAdventure.seedAcceptanceReport, args)).rejects.toThrow(
        'without any real-player encounters',
      );
      expect(
        await t.run((ctx) =>
          ctx.db
            .query('petTrips')
            .withIndex('byOwnerStarted', (q) => q.eq('ownerTokenIdentifier', args.owner))
            .collect(),
        ),
      ).toHaveLength(0);
    } finally {
      jest.useRealTimers();
    }
  },
);

test.each(factualReportCases)(
  'acceptance report uses actual cloned facts to reject $kind and accept a bounded correction',
  async (example) => {
    jest.useFakeTimers().setSystemTime(new Date('2026-09-29T12:00:00Z'));
    try {
      const { t, args, user, source } = await acceptanceReportFixture(example.actionId);
      const result = await t.mutation(internal.petAdventure.seedAcceptanceReport, args);
      const eventIds = result.eventMapping.map((mapping) => mapping.eventId);
      const claim = (await t.mutation(internal.petAdventure.claimModelJob, {
        jobId: result.jobId,
      }))!;
      await t.mutation(internal.petAdventure.recordModelAttempt, {
        jobId: result.jobId,
        lease: claim.leaseUntil,
      });
      await t.mutation(internal.petAdventure.finishModelJob, {
        jobId: result.jobId,
        lease: claim.leaseUntil,
        latencyMs: 1,
        output: JSON.stringify({ title: example.title, text: example.text, eventIds }),
      });
      const retry = (await t.run((ctx) => ctx.db.get(result.jobId)))!;
      expect(retry).toMatchObject({ status: 'pending', attempts: 1, maxAttempts: 3 });
      expect(JSON.parse(retry.context).correction).toMatch(example.correction);
      expect(
        (await user.query(api.petAdventure.getReport, { tripId: result.tripId })).trip
          .narrativeStatus,
      ).toBe('pending');
      const correctedClaim = (await t.mutation(internal.petAdventure.claimModelJob, {
        jobId: result.jobId,
      }))!;
      await t.mutation(internal.petAdventure.recordModelAttempt, {
        jobId: result.jobId,
        lease: correctedClaim.leaseUntil,
      });
      await t.mutation(internal.petAdventure.finishModelJob, {
        jobId: result.jobId,
        lease: correctedClaim.leaseUntil,
        latencyMs: 1,
        output: JSON.stringify({
          title: example.correctedTitle,
          text: example.correctedText,
          eventIds,
        }),
      });
      expect(
        (await user.query(api.petAdventure.getReport, { tripId: result.tripId })).trip,
      ).toMatchObject({
        narrativeStatus: 'ready',
        narrativeTitle: example.correctedTitle,
        narrative: example.correctedText,
      });
      expect(await t.run((ctx) => ctx.db.get(source._id))).toEqual(source);
    } finally {
      jest.useRealTimers();
    }
  },
);

test.each(factualReportCases)(
  'acceptance report exhausts $kind after three physical attempts without rewards or invented fallback',
  async (example) => {
    jest.useFakeTimers().setSystemTime(new Date('2026-09-29T12:00:00Z'));
    try {
      const { t, args, user, source } = await acceptanceReportFixture(example.actionId);
      const wallet = (await user.query(api.petAdventure.getHome, {})).owner;
      const result = await t.mutation(internal.petAdventure.seedAcceptanceReport, args);
      for (let attempt = 1; attempt <= 3; attempt++) {
        const claim = (await t.mutation(internal.petAdventure.claimModelJob, {
          jobId: result.jobId,
        }))!;
        expect(
          await t.mutation(internal.petAdventure.recordModelAttempt, {
            jobId: result.jobId,
            lease: claim.leaseUntil,
          }),
        ).toBe(true);
        await t.mutation(internal.petAdventure.finishModelJob, {
          jobId: result.jobId,
          lease: claim.leaseUntil,
          latencyMs: 1,
          output: JSON.stringify({
            title: example.title,
            text: example.text,
            eventIds: result.eventMapping.map((mapping) => mapping.eventId),
          }),
        });
        expect((await t.run((ctx) => ctx.db.get(result.jobId)))!).toMatchObject({
          attempts: attempt,
          maxAttempts: 3,
          status: attempt === 3 ? 'failed' : 'pending',
        });
      }
      expect(
        await t.mutation(internal.petAdventure.claimModelJob, { jobId: result.jobId }),
      ).toBeNull();
      const report = await user.query(api.petAdventure.getReport, { tripId: result.tripId });
      expect(report.trip.narrativeStatus).toBe('failed');
      expect(report.trip.narrative).toBeUndefined();
      expect(report.trip.narrativeTitle).toBeUndefined();
      expect((await user.query(api.petAdventure.getHome, {})).owner).toEqual(wallet);
      expect(await t.run((ctx) => ctx.db.get(source._id))).toEqual(source);
    } finally {
      jest.useRealTimers();
    }
  },
);
