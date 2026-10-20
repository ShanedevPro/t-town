import { adjustCoins, changeInventory, ensurePetWallet } from './petAdventure/wallet';
import { ensureQuestRecord, recordQuestFact } from './campus/goldieQuests';
import { makeFunctionReference, paginationOptsValidator } from 'convex/server';
import { petInterestScore } from '../data/petAdventure/interests';
import { ConvexError, v, type PropertyValidators, type ObjectType } from 'convex/values';
import type { Doc, Id } from './_generated/dataModel';
import {
  internalMutation,
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from './_generated/server';
import {
  DISCOVERABLE_PET_COLLECTIBLES,
  PET_COLLECTIBLES,
  PET_EXCHANGE_VALUES,
  PET_ITEM_BY_ID,
  PET_SUPPLIES,
  LEGACY_PACKED_SUPPLIES,
} from '../data/petAdventure/catalog';
import {
  PET_ADVENTURE_CONTENT_VERSION,
  PET_CHAT_DAILY_LIMIT,
  PET_MIN_DEPARTURE_ENERGY,
  PET_PRESETS,
  deterministicIndex,
  deterministicUnit,
  isNearMetro,
  isPetAdventureEnabled,
  normalizePetText,
  petSpecies,
  recoverPetAtHome,
  rollLootCount,
  unicodeLength,
  utc8DayKey,
  type PetSpecies,
} from '../data/petAdventure/game';
import {
  petDepartureAvailability,
  petTiming,
  tripOffsets,
  tripProgress,
  tripStepAt,
  tripWindowEnd,
} from '../data/petAdventure/timing';
import { applyPetAction, selectTripLoot } from '../data/petAdventure/simulation';
import { THU_UNIVERSITY_ID } from './campus/config';
import {
  campusIdentityArgValidators,
  requireInvitedCampusActor,
  type CampusIdentityArgs,
} from './campus/identity';
import { requirePetAdventureEnabled } from './petAdventure/config';
import { petSpeciesValidator } from './petAdventure/schema';
import { isPersonalCampusEnabled, requirePersonalCampusProfile } from './campus/personalMode';
import {
  legalPetOpportunities,
  choosePetFallback,
  PET_STORIES,
  type PetOpportunity,
  type StoryId,
} from '../data/petAdventure/opportunities';
import { petActionSummary } from '../data/petAdventure/copy';
import {
  isHomecomingContent,
  passesPetEncounterRoll,
  validateHomecomingOutput,
  homecomingHighlight,
  homecomingTimeIsGrounded,
} from '../data/petAdventure/homecoming';
import { petVenueLabel } from '../data/petAdventure/simulation';
import {
  isPostcardContent,
  POSTCARD_ORDINARY_ACTIONS,
  RECONCILE_ACTION,
  resolvePostcardActivity,
} from '../data/petAdventure/postcardScenes';
import { selectPostcard } from '../data/petAdventure/postcards';
import {
  buildPetSocialFacts,
  contradictsPetSocialFacts,
  petSocialFallback,
} from '../data/petAdventure/socialFacts';
import {
  reportContradictsFailedGameOutcome,
  reportAddsUnrecordedDumplingDetail,
} from './petAdventure/reportOutcome';

const runModelRef = makeFunctionReference<'action', { jobId: Id<'petModelJobs'> }, null>(
  'petAdventure/ai:run',
);

const runTripStepRef = makeFunctionReference<
  'mutation',
  { tripId: Id<'petTrips'>; step: number },
  null
>('petAdventure:runTripStep');

const finalizeTripRef = makeFunctionReference<'mutation', { tripId: Id<'petTrips'> }, null>(
  'petAdventure:finalizeTrip',
);

const requestIdValidator = v.string();
const identityArgs = campusIdentityArgValidators;

type PetActor = Awaited<ReturnType<typeof requireInvitedCampusActor>>;
type PetContext = QueryCtx | MutationCtx;

async function requirePetActor(ctx: PetContext, args: CampusIdentityArgs): Promise<PetActor> {
  requirePetAdventureEnabled();
  const actor = await requireInvitedCampusActor(ctx, args);
  if (actor.townId !== 'ttown') {
    throw new ConvexError('Pet Adventure requires T-Town admission.');
  }
  return actor;
}

function petMutation<Args extends PropertyValidators, Result>(
  operation: string,
  definition: {
    args: Args;
    handler: (ctx: MutationCtx, args: ObjectType<Args>) => Promise<Result>;
  },
) {
  return mutation({
    args: v.object(definition.args),
    handler: async (ctx, args): Promise<Result> => {
      const input = args as ObjectType<Args> & CampusIdentityArgs & { requestId: string };
      const actor = await requirePetActor(ctx, input);
      const requestId = validateRequestId(input.requestId);
      const fingerprint = JSON.stringify(
        Object.keys(args)
          .sort()
          .map((key) => [key, args[key]]),
      );
      const receipt = await ctx.db
        .query('petRequests')
        .withIndex('byOwnerRequest', (q) =>
          q.eq('ownerTokenIdentifier', actor.tokenIdentifier).eq('requestId', requestId),
        )
        .unique();
      if (receipt) {
        if (receipt.operation !== operation || receipt.fingerprint !== fingerprint)
          throw new ConvexError('That request ID was already used with different details.');
        return receipt.result as Result;
      }
      const result = await definition.handler(ctx, args);
      await ctx.db.insert('petRequests', {
        townId: 'ttown',
        ownerTokenIdentifier: actor.tokenIdentifier,
        requestId,
        operation,
        fingerprint,
        result,
        createdAt: Date.now(),
      });
      return result;
    },
  });
}

function validateRequestId(requestId: string) {
  const normalized = requestId.trim();
  if (!normalized || normalized.length > 120) {
    throw new ConvexError('A valid request ID is required.');
  }
  return normalized;
}

function assertInteger(value: number, label: string, min = 0, max = Number.MAX_SAFE_INTEGER) {
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new ConvexError(`${label} is invalid.`);
  }
}

async function getOwner(ctx: PetContext, ownerTokenIdentifier: string) {
  return await ctx.db
    .query('petOwners')
    .withIndex('byOwner', (q) => q.eq('ownerTokenIdentifier', ownerTokenIdentifier))
    .unique();
}

async function getPet(ctx: PetContext, ownerTokenIdentifier: string) {
  return await ctx.db
    .query('pets')
    .withIndex('byOwner', (q) => q.eq('ownerTokenIdentifier', ownerTokenIdentifier))
    .unique();
}

async function requireOwnerAndPet(ctx: PetContext, ownerTokenIdentifier: string) {
  const [owner, pet] = await Promise.all([
    getOwner(ctx, ownerTokenIdentifier),
    getPet(ctx, ownerTokenIdentifier),
  ]);
  if (!owner || !pet) throw new ConvexError('Adopt a pet first.');
  return { owner, pet };
}

async function arePetOwnersBlocked(ctx: PetContext, first: string, second: string) {
  const [forward, reverse] = await Promise.all([
    ctx.db
      .query('campusSocialBlocks')
      .withIndex('byBlockerBlocked', (q) =>
        q.eq('blockerTokenIdentifier', first).eq('blockedTokenIdentifier', second),
      )
      .first(),
    ctx.db
      .query('campusSocialBlocks')
      .withIndex('byBlockerBlocked', (q) =>
        q.eq('blockerTokenIdentifier', second).eq('blockedTokenIdentifier', first),
      )
      .first(),
  ]);
  return Boolean(forward || reverse);
}

function hydratedPetState(pet: Doc<'pets'>, now: number) {
  if (pet.activeTripId)
    return { energy: pet.energy, mood: pet.mood, recoveredAt: pet.lastRecoveredAt };
  return recoverPetAtHome(pet.energy, pet.mood, pet.lastRecoveredAt, now);
}

async function persistHomeRecovery(ctx: MutationCtx, pet: Doc<'pets'>, now: number) {
  if (pet.activeTripId) return pet;
  const recovered = hydratedPetState(pet, now);
  await ctx.db.patch(pet._id, {
    energy: recovered.energy,
    mood: recovered.mood,
    lastRecoveredAt: recovered.recoveredAt,
    updatedAt: now,
    ...(pet.temporaryPenalty && pet.temporaryPenalty.expiresAt <= now
      ? { temporaryPenalty: undefined }
      : {}),
  });
  return { ...pet, ...recovered, lastRecoveredAt: recovered.recoveredAt, updatedAt: now };
}

function serializeTrip(trip: Doc<'petTrips'> | null | undefined, now: number) {
  if (!trip) return null;
  return {
    _id: trip._id,
    petId: trip.petId,
    status: trip.status,
    narrativeStatus: trip.narrativeStatus,
    startedAt: trip.startedAt,
    dueAt: trip.dueAt,
    settledAt: trip.settledAt,
    reportReadAt: trip.reportReadAt,
    currentEnergy: trip.currentEnergy,
    currentMood: trip.currentMood,
    startEnergy: trip.startEnergy,
    startMood: trip.startMood,
    spentCoins: trip.spentCoins,
    eventCoinReward: trip.eventCoinReward,
    spendCap: trip.spendCap,
    packedSupplies: trip.packedSupplies,
    lootGrantedItemIds: trip.lootGrantedItemIds,
    storyAdvanced: trip.storyAdvanced,
    narrative: undefined as string | undefined,
    narrativeTitle: undefined as string | undefined,
    contentVersion: trip.contentVersion,
    postcard: trip.postcard,
    growth: trip.growth,
    timingProfile: trip.timingProfile ?? 'normal',
    publicEncounters: trip.publicEncounters ?? false,
    progress: tripProgress(trip, now),
    remainingMs: Math.max(0, trip.dueAt - now),
  };
}

function serializePet(pet: Doc<'pets'>, now: number) {
  const recovered = hydratedPetState(pet, now);
  const penalty =
    pet.temporaryPenalty && pet.temporaryPenalty.expiresAt > now ? pet.temporaryPenalty : undefined;
  return {
    _id: pet._id,
    species: pet.species,
    name: pet.name,
    personality: pet.personality,
    adoptionStatus: pet.adoptionStatus,
    energy: recovered.energy,
    mood: recovered.mood,
    knowledge: pet.knowledge,
    charm: pet.charm,
    creativity: pet.creativity,
    level: pet.level,
    growthPoints: pet.growthPoints,
    publicEncounters: pet.publicEncounters,
    activeTripId: pet.activeTripId,
    temporaryPenalty: penalty,
  };
}

function serializeAcquisition(entry: Doc<'petItemAcquisitions'>) {
  return {
    _id: entry._id,
    itemId: entry.itemId,
    status: entry.status,
    tripId: entry.tripId,
    sourceEventId: entry.sourceEventId,
    acquiredAt: entry.acquiredAt,
  };
}

function serializeEvent(event: Doc<'petTripEvents'>) {
  return {
    _id: event._id,
    step: event.step,
    venue: event.venue,
    actionId: event.actionId,
    description: event.description,
    descriptionZh: event.descriptionZh,
    outcome: event.outcome,
    energyDelta: event.energyDelta,
    moodDelta: event.moodDelta,
    coinReward: event.coinReward,
    coinCost: event.coinCost,
    supplyUsedItemId: event.supplyUsedItemId,
    grantedItemIds: event.grantedItemIds,
    storyId: event.storyId,
    chapter: event.chapter,
    isMajorSetback: event.isMajorSetback,
    sceneKey: event.sceneKey,
    smallMishap: event.smallMishap,
    occurredAt: event.occurredAt,
  };
}

export const listJournal = query({
  args: { paginationOpts: paginationOptsValidator, ...identityArgs },
  handler: async (ctx, args) => {
    const actor = await requirePetActor(ctx, args);
    const page = await ctx.db
      .query('petTrips')
      .withIndex('byOwnerStarted', (q) => q.eq('ownerTokenIdentifier', actor.tokenIdentifier))
      .order('desc')
      .paginate({ ...args.paginationOpts, numItems: Math.min(20, args.paginationOpts.numItems) });
    return { ...page, page: page.page.map((trip) => serializeTrip(trip, Date.now())!) };
  },
});

export const listAcquisitions = query({
  args: { paginationOpts: paginationOptsValidator, itemId: v.string(), ...identityArgs },
  handler: async (ctx, args) => {
    const actor = await requirePetActor(ctx, args);
    const page = await ctx.db
      .query('petItemAcquisitions')
      .withIndex('byOwnerItemAcquired', (q) =>
        q.eq('ownerTokenIdentifier', actor.tokenIdentifier).eq('itemId', args.itemId),
      )
      .order('desc')
      .paginate({ ...args.paginationOpts, numItems: Math.min(20, args.paginationOpts.numItems) });
    return { ...page, page: page.page.map(serializeAcquisition) };
  },
});

export const getHome = query({
  args: { ...identityArgs },
  handler: async (ctx, args) => {
    if (!isPetAdventureEnabled()) return { enabled: false as const };
    const actor = await requirePetActor(ctx, args);
    const now = Date.now();
    const [owner, pet, inventory, acquisitions, stories, trips] = await Promise.all([
      getOwner(ctx, actor.tokenIdentifier),
      getPet(ctx, actor.tokenIdentifier),
      ctx.db
        .query('petInventories')
        .withIndex('byOwner', (q) => q.eq('ownerTokenIdentifier', actor.tokenIdentifier))
        .collect(),
      ctx.db
        .query('petItemAcquisitions')
        .withIndex('byOwner', (q) => q.eq('ownerTokenIdentifier', actor.tokenIdentifier))
        .order('desc')
        .take(200),
      ctx.db
        .query('petStoryProgress')
        .withIndex('byOwner', (q) => q.eq('ownerTokenIdentifier', actor.tokenIdentifier))
        .collect(),
      ctx.db
        .query('petTrips')
        .withIndex('byOwnerStarted', (q) => q.eq('ownerTokenIdentifier', actor.tokenIdentifier))
        .order('desc')
        .take(20),
    ]);
    const activeTrip = pet?.activeTripId ? await ctx.db.get(pet.activeTripId) : null;
    // Old keepsakes and exchangeable duplicates must remain usable beyond the recent-history page.
    const usableAcquisitions = (
      await Promise.all(
        PET_COLLECTIBLES.filter((item) => item.carryStoryline || PET_EXCHANGE_VALUES[item.id]).map(
          (item) =>
            ctx.db
              .query('petItemAcquisitions')
              .withIndex('byOwnerItem', (q) =>
                q
                  .eq('ownerTokenIdentifier', actor.tokenIdentifier)
                  .eq('itemId', item.id)
                  .eq('status', 'available'),
              )
              .order('desc')
              .take(2),
        ),
      )
    ).flat();
    const recovered = pet ? hydratedPetState(pet, now) : null;
    const discovered = new Set(
      inventory
        .filter(
          (entry) =>
            entry.totalAcquired > 0 && PET_ITEM_BY_ID.get(entry.itemId)?.kind === 'collectible',
        )
        .map((entry) => entry.itemId),
    );
    return {
      enabled: true as const,
      timing: petTiming(),
      departureAvailability: petDepartureAvailability(now, petTiming().timingProfile),
      owner: owner
        ? {
            coins: owner.coins,
            reservedCoins: owner.reservedCoins,
            availableCoins: Math.max(0, owner.coins - owner.reservedCoins),
          }
        : null,
      pet:
        pet && recovered
          ? {
              ...serializePet(pet, now),
              ...(activeTrip
                ? { energy: activeTrip.currentEnergy, mood: activeTrip.currentMood }
                : {}),
            }
          : null,
      activeTrip: serializeTrip(activeTrip, now),
      inventory: inventory.map((entry) => ({
        itemId: entry.itemId,
        availableQuantity: entry.availableQuantity,
        packedQuantity: entry.packedQuantity,
        totalAcquired: entry.totalAcquired,
      })),
      acquisitions: [
        ...new Map(
          [...acquisitions, ...usableAcquisitions].map((entry) => [entry._id, entry]),
        ).values(),
      ].map(serializeAcquisition),
      stories: stories.map((story) => ({
        storyId: story.storyId,
        chapter: story.chapter,
        completed: story.completed,
      })),
      recentTrips: trips.map((trip) => serializeTrip(trip, now)),
      collection: {
        discovered: [...discovered].filter((itemId) =>
          DISCOVERABLE_PET_COLLECTIBLES.some((item) => item.id === itemId),
        ).length,
        available: DISCOVERABLE_PET_COLLECTIBLES.length,
        totalCatalog: PET_COLLECTIBLES.length,
      },
      serverNow: now,
    };
  },
});

export const getCompanion = query({
  args: { ...identityArgs },
  handler: async (ctx, args) => {
    if (!isPetAdventureEnabled()) return { enabled: false as const };
    const actor = await requirePetActor(ctx, args);
    const pet = await getPet(ctx, actor.tokenIdentifier);
    const activeTrip = pet?.activeTripId ? await ctx.db.get(pet.activeTripId) : null;
    const latest = await ctx.db
      .query('petTrips')
      .withIndex('byOwnerStarted', (q) => q.eq('ownerTokenIdentifier', actor.tokenIdentifier))
      .order('desc')
      .first();
    return {
      enabled: true as const,
      pet: pet
        ? { species: pet.species, name: pet.name, adoptionStatus: pet.adoptionStatus }
        : null,
      activeTrip: activeTrip ? { _id: activeTrip._id, dueAt: activeTrip.dueAt } : null,
      unreadReturn: latest?.status === 'settled' && !latest.reportReadAt ? latest._id : null,
      timing: petTiming(),
      departureAvailability: petDepartureAvailability(Date.now(), petTiming().timingProfile),
    };
  },
});

export const getObserver = query({
  args: { tripId: v.id('petTrips'), ...identityArgs },
  handler: async (ctx, args) => {
    const actor = await requirePetActor(ctx, args);
    const trip = await ctx.db.get(args.tripId);
    if (!trip || trip.ownerTokenIdentifier !== actor.tokenIdentifier) {
      throw new ConvexError('Trip not found.');
    }
    const events = await ctx.db
      .query('petTripEvents')
      .withIndex('byTripStep', (q) => q.eq('tripId', trip._id))
      .collect();
    return {
      trip: serializeTrip(trip, Date.now()),
      events: events.map(serializeEvent),
      serverNow: Date.now(),
    };
  },
});

export const getReport = query({
  args: { tripId: v.id('petTrips'), ...identityArgs },
  handler: async (ctx, args) => {
    const actor = await requirePetActor(ctx, args);
    const trip = await ctx.db.get(args.tripId);
    if (!trip || trip.ownerTokenIdentifier !== actor.tokenIdentifier) {
      throw new ConvexError('Trip not found.');
    }
    const [events, visibleEncounters] = await Promise.all([
      ctx.db
        .query('petTripEvents')
        .withIndex('byTripStep', (q) => q.eq('tripId', trip._id))
        .collect(),
      visibleTripEncounters(ctx, trip),
    ]);
    const pet = await ctx.db.get(trip.petId);
    const testPhotoEvent =
      !isPostcardContent(trip.contentVersion) &&
      process.env.TTOWN_LOCAL_PET_QA === 'true' &&
      petTiming().timingProfile === 'local-5m' &&
      trip.ownerTokenIdentifier === 'demo:pet-acceptance-30@mails.tsinghua.edu.cn' &&
      pet?.species === 'capybara'
        ? events.find(
            (e) =>
              e.venue === 'cafe' &&
              ['rest_in_cafe_corner', 'activity:wdk-solo-window-photo'].includes(e.actionId),
          )
        : undefined;
    const highlight = testPhotoEvent ?? homecomingHighlight(events);
    return {
      trip: await safeNarrativeTrip(ctx, trip, visibleEncounters),
      events: events.map(serializeEvent),
      photoEventId: trip.postcard?.eventId ?? highlight?._id,
      postcard: trip.postcard,
      testPostcard: !!testPhotoEvent,
      encounters: visibleEncounters.map((encounter) => ({
        _id: encounter._id,
        venue: encounter.venue,
        participantPetNames: encounter.participantPetNames,
        dialogue: encounter.dialogue,
        occurredAt: encounter.occurredAt,
      })),
    };
  },
});

async function visibleTripEncounters(ctx: PetContext, trip: Doc<'petTrips'>) {
  const [own, guest] = await Promise.all([
    ctx.db
      .query('petEncounters')
      .withIndex('byTrip', (q) => q.eq('tripId', trip._id))
      .collect(),
    ctx.db
      .query('petEncounters')
      .withIndex('byCounterpartTrip', (q) => q.eq('counterpartTripId', trip._id))
      .collect(),
  ]);
  const visible: Doc<'petEncounters'>[] = [];
  const pet = await ctx.db.get(trip.petId);
  if (!pet?.publicEncounters || trip.publicEncounters === false) return visible;
  for (const encounter of [...own, ...guest]) {
    const otherTripId =
      encounter.tripId === trip._id ? encounter.counterpartTripId : encounter.tripId;
    const otherTrip = otherTripId ? await ctx.db.get(otherTripId) : null;
    const otherPet = otherTrip ? await ctx.db.get(otherTrip.petId) : null;
    if (
      !encounter.counterpartDeleted &&
      otherTrip &&
      otherPet?.publicEncounters &&
      otherTrip.publicEncounters !== false &&
      !(await arePetOwnersBlocked(ctx, trip.ownerTokenIdentifier, otherTrip.ownerTokenIdentifier))
    )
      visible.push(encounter);
  }
  return visible;
}

async function tripSocialFacts(
  ctx: PetContext,
  trip: Doc<'petTrips'> | null,
  pet: Doc<'pets'>,
  encounters: Doc<'petEncounters'>[],
  anonymous = false,
  language: 'en' | 'zh' = 'en',
) {
  const counterparts = [];
  for (const encounter of encounters) {
    const ownSide = encounter.tripId === trip?._id;
    const counterpartTripId = ownSide ? encounter.counterpartTripId : encounter.tripId;
    const counterpartTrip = counterpartTripId ? await ctx.db.get(counterpartTripId) : null;
    const counterpart = counterpartTrip ? await ctx.db.get(counterpartTrip.petId) : null;
    if (!counterpart || counterpart._id === pet._id) continue;
    counterparts.push({
      encounterId: encounter._id,
      venue: petVenueLabel(encounter.venue, language, trip?.contentVersion),
      // The recorder always stored its pet first; labels need not be unique.
      name: encounter.participantPetNames[ownSide ? 1 : 0] ?? safePublicPetName(counterpart.name),
      species: counterpart.species,
    });
  }
  return buildPetSocialFacts(
    { name: trip?.launchName ?? pet.name, species: pet.species },
    counterparts,
    anonymous,
  );
}

async function safeNarrativeTrip(
  ctx: PetContext,
  trip: Doc<'petTrips'>,
  encounters: Doc<'petEncounters'>[],
) {
  const serialized = serializeTrip(trip, Date.now())!;
  const hidden = trip.narrativeEncounterIds?.some((id) => !encounters.some((e) => e._id === id));
  const pet = await ctx.db.get(trip.petId);
  const facts = pet ? await tripSocialFacts(ctx, trip, pet, encounters) : null;
  const contradictory =
    facts &&
    contradictsPetSocialFacts(`${trip.narrativeTitle ?? ''}. ${trip.narrative ?? ''}`, facts);
  const moments = await ctx.db
    .query('petTripEvents')
    .withIndex('byTripStep', (q) => q.eq('tripId', trip._id))
    .collect();
  const incorrectOutcome = reportContradictsFailedGameOutcome(
    { title: trip.narrativeTitle, text: trip.narrative ?? '', eventIds: trip.narrativeEventIds },
    moments.map((e) => ({
      id: e._id,
      actionId: e.actionId,
      outcome: e.outcome,
      sceneKey: e.sceneKey,
    })),
  );
  const incorrectFood = reportAddsUnrecordedDumplingDetail(
    { title: trip.narrativeTitle, text: trip.narrative ?? '', eventIds: trip.narrativeEventIds },
    moments.map((e) => ({
      id: e._id,
      actionId: e.actionId,
      outcome: e.outcome,
      description: e.description,
      descriptionZh: e.descriptionZh,
    })),
  );
  return hidden || contradictory || incorrectOutcome || incorrectFood
    ? serialized
    : {
        ...serialized,
        narrative:
          !isHomecomingContent(trip.contentVersion) ||
          homecomingTimeIsGrounded(trip.narrative ?? '', trip.startedAt, trip.dueAt)
            ? trip.narrative
            : undefined,
        narrativeTitle:
          !isHomecomingContent(trip.contentVersion) ||
          homecomingTimeIsGrounded(trip.narrativeTitle ?? '', trip.startedAt, trip.dueAt)
            ? trip.narrativeTitle
            : undefined,
      };
}

export const listChatMessages = query({
  args: {
    sessionId: v.optional(v.id('petChatSessions')),
    tripId: v.optional(v.id('petTrips')),
    eventId: v.optional(v.id('petTripEvents')),
    paginationOpts: paginationOptsValidator,
    ...identityArgs,
  },
  handler: async (ctx, args) => {
    const actor = await requirePetActor(ctx, args);
    let session = args.sessionId ? await ctx.db.get(args.sessionId) : null;
    if (!session) {
      session = await ctx.db
        .query('petChatSessions')
        .withIndex('byOwnerContext', (q) =>
          q
            .eq('ownerTokenIdentifier', actor.tokenIdentifier)
            .eq('tripId', args.tripId)
            .eq('eventId', args.eventId),
        )
        .order('desc')
        .first();
    }
    if (!session || session.ownerTokenIdentifier !== actor.tokenIdentifier) {
      return { page: [], isDone: true, continueCursor: '' };
    }
    if (
      (args.tripId && session.tripId !== args.tripId) ||
      (args.eventId && session.eventId !== args.eventId)
    )
      throw new ConvexError('This chat belongs to another moment.');
    const sessionId = session._id;
    const contextTrip = session.tripId ? await ctx.db.get(session.tripId) : null;
    const visible = contextTrip ? await visibleTripEncounters(ctx, contextTrip) : [];
    const page = await ctx.db
      .query('petChatMessages')
      .withIndex('bySession', (q) => q.eq('sessionId', sessionId))
      .order('desc')
      .paginate({ ...args.paginationOpts, numItems: Math.min(30, args.paginationOpts.numItems) });
    return {
      ...page,
      page: page.page
        .filter(
          (message) => !message.encounterIds?.some((id) => !visible.some((e) => e._id === id)),
        )
        .map((message) => ({
          _id: message._id,
          sessionId,
          author: message.author,
          text: message.text,
          createdAt: message.createdAt,
        })),
    };
  },
});

export const openEgg = petMutation('openEgg', {
  args: {
    requestId: requestIdValidator,
    species: v.optional(petSpeciesValidator),
    ...identityArgs,
  },
  handler: async (ctx, args) => {
    const actor = await requirePetActor(ctx, args);
    const requestId = validateRequestId(args.requestId);
    const existingPet = await getPet(ctx, actor.tokenIdentifier);
    if (existingPet) return existingPet;

    const now = Date.now();
    const owner = await ensurePetWallet(ctx, actor.tokenIdentifier, actor.universityId);
    if (!owner.starterGranted) {
      await ctx.db.patch(owner._id, { starterGranted: true, updatedAt: now });
      const starterSupplies = [
        ['wdk-rice-ball', 2],
        ['wdk-hot-coffee', 1],
        ['wdk-small-cake', 1],
      ] as const;
      for (const [itemId, quantity] of starterSupplies) {
        await changeInventory(ctx, {
          ownerTokenIdentifier: actor.tokenIdentifier,
          itemId,
          availableDelta: quantity,
          packedDelta: 0,
          totalAcquiredDelta: quantity,
          reason: 'starter_grant',
          requestId: `${requestId}:starter:${itemId}`,
          now,
        });
      }
    }

    const species =
      args.species ??
      (petSpecies[
        deterministicIndex(`${actor.tokenIdentifier}:${now}`, requestId, petSpecies.length)
      ] as PetSpecies);
    const preset = PET_PRESETS[species];
    const petId = await ctx.db.insert('pets', {
      townId: 'ttown',
      ownerTokenIdentifier: actor.tokenIdentifier,
      ownerId: owner._id,
      universityId: actor.universityId,
      species,
      adoptionStatus: 'revealed',
      name: preset.defaultName,
      personality: preset.personality,
      energy: 100,
      mood: 70,
      knowledge: preset.stats.knowledge,
      charm: preset.stats.charm,
      creativity: preset.stats.creativity,
      level: 1,
      growthPoints: 0,
      publicEncounters: false,
      lastRecoveredAt: now,
      createdAt: now,
      updatedAt: now,
    });
    return (await ctx.db.get(petId))!;
  },
});

export const finishNaming = petMutation('finishNaming', {
  args: {
    name: v.string(),
    personality: v.optional(v.string()),
    requestId: requestIdValidator,
    ...identityArgs,
  },
  handler: async (ctx, args) => {
    const actor = await requirePetActor(ctx, args);
    validateRequestId(args.requestId);
    const pet = await getPet(ctx, actor.tokenIdentifier);
    if (!pet) throw new ConvexError('Open your egg first.');
    const name = normalizePetText(args.name, 20);
    if (!name || unicodeLength(name) > 20)
      throw new ConvexError('Pet names must be 1–20 characters.');
    const personality = normalizePetText(args.personality ?? pet.personality, 500);
    // Migrate prior progress before naming, so a newly named pet still gets its welcome.
    await ensureQuestRecord(ctx, actor.tokenIdentifier);
    const now = Date.now();
    await ctx.db.patch(pet._id, {
      name,
      personality,
      adoptionStatus: 'named',
      updatedAt: now,
    });
    await recordQuestFact(ctx, actor.tokenIdentifier, 'pet_named', String(pet._id));
    return { ...pet, name, personality, adoptionStatus: 'named' as const, updatedAt: now };
  },
});

export const renamePet = petMutation('renamePet', {
  args: { name: v.string(), requestId: requestIdValidator, ...identityArgs },
  handler: async (ctx, args) => {
    const actor = await requirePetActor(ctx, args);
    validateRequestId(args.requestId);
    const { pet } = await requireOwnerAndPet(ctx, actor.tokenIdentifier);
    const name = normalizePetText(args.name, 20);
    if (!name) throw new ConvexError('Pet names must be 1–20 characters.');
    await ctx.db.patch(pet._id, { name, updatedAt: Date.now() });
    return { name };
  },
});

export const updatePersonality = petMutation('updatePersonality', {
  args: {
    personality: v.optional(v.string()),
    reset: v.optional(v.boolean()),
    requestId: requestIdValidator,
    language: v.optional(v.union(v.literal('en'), v.literal('zh'))),
    ...identityArgs,
  },
  handler: async (ctx, args) => {
    const actor = await requirePetActor(ctx, args);
    validateRequestId(args.requestId);
    const { pet } = await requireOwnerAndPet(ctx, actor.tokenIdentifier);
    const personality = args.reset
      ? args.language === 'en'
        ? PET_PRESETS[pet.species].personalityEn
        : PET_PRESETS[pet.species].personality
      : normalizePetText(args.personality ?? '', 500);
    await ctx.db.patch(pet._id, { personality, updatedAt: Date.now() });
    return { personality };
  },
});

export const togglePublicEncounters = petMutation('togglePublicEncounters', {
  args: { enabled: v.boolean(), requestId: requestIdValidator, ...identityArgs },
  handler: async (ctx, args) => {
    const actor = await requirePetActor(ctx, args);
    validateRequestId(args.requestId);
    const { pet } = await requireOwnerAndPet(ctx, actor.tokenIdentifier);
    if (args.enabled && pet.activeTripId) {
      throw new ConvexError(
        'Choose encounters before departure. During a trip you can only turn them off.',
      );
    }
    if (!args.enabled && pet.activeTripId) {
      await ctx.db.patch(pet.activeTripId, { publicEncounters: false, updatedAt: Date.now() });
    }
    await ctx.db.patch(pet._id, { publicEncounters: args.enabled, updatedAt: Date.now() });
    return { enabled: args.enabled };
  },
});

export const buySupply = petMutation('buySupply', {
  args: {
    itemId: v.string(),
    quantity: v.number(),
    requestId: requestIdValidator,
    ...identityArgs,
  },
  handler: async (ctx, args) => {
    const actor = await requirePetActor(ctx, args);
    const requestId = validateRequestId(args.requestId);
    assertInteger(args.quantity, 'Quantity', 1, 9);
    const item = PET_ITEM_BY_ID.get(args.itemId);
    if (!item || item.kind !== 'consumable' || !item.priceCoins) {
      throw new ConvexError('That supply is not available.');
    }
    const { owner } = await requireOwnerAndPet(ctx, actor.tokenIdentifier);
    const total = item.priceCoins * args.quantity;
    if (owner.coins - owner.reservedCoins < total)
      throw new ConvexError('Not enough available coins.');
    const now = Date.now();
    const duplicate = await ctx.db
      .query('petCoinLedger')
      .withIndex('byOwnerRequest', (q) =>
        q.eq('ownerTokenIdentifier', actor.tokenIdentifier).eq('requestId', `${requestId}:coins`),
      )
      .first();
    if (duplicate) return { purchased: true };
    await adjustCoins(ctx, owner._id, {
      ownerTokenIdentifier: actor.tokenIdentifier,
      coinDelta: -total,
      reservedDelta: 0,
      reason: 'purchase',
      requestId: `${requestId}:coins`,
      now,
    });
    await changeInventory(ctx, {
      ownerTokenIdentifier: actor.tokenIdentifier,
      itemId: item.id,
      availableDelta: args.quantity,
      packedDelta: 0,
      totalAcquiredDelta: args.quantity,
      reason: 'purchase',
      requestId: `${requestId}:items`,
      now,
    });
    return { purchased: true };
  },
});

export const useSupplyAtHome = petMutation('useSupplyAtHome', {
  args: { itemId: v.string(), requestId: requestIdValidator, ...identityArgs },
  handler: async (ctx, args) => {
    const actor = await requirePetActor(ctx, args);
    const requestId = validateRequestId(args.requestId);
    const existingUse = await ctx.db
      .query('petItemLedger')
      .withIndex('byOwnerRequest', (q) =>
        q.eq('ownerTokenIdentifier', actor.tokenIdentifier).eq('requestId', requestId),
      )
      .first();
    if (existingUse) {
      if (existingUse.reason !== 'home_use' || existingUse.itemId !== args.itemId) {
        throw new ConvexError('That request ID was already used for another pet action.');
      }
      const existingPet = await getPet(ctx, actor.tokenIdentifier);
      if (!existingPet) throw new ConvexError('Adopt a pet first.');
      return { energy: existingPet.energy, mood: existingPet.mood };
    }
    const item = PET_ITEM_BY_ID.get(args.itemId);
    if (!item || item.kind !== 'consumable' || !item.useEffect) {
      throw new ConvexError('This supply is for a trip activity.');
    }
    const { pet: storedPet } = await requireOwnerAndPet(ctx, actor.tokenIdentifier);
    if (storedPet.activeTripId) throw new ConvexError('Your pet is currently exploring.');
    const now = Date.now();
    const pet = await persistHomeRecovery(ctx, storedPet, now);
    const inventory = await ctx.db
      .query('petInventories')
      .withIndex('byOwnerItem', (q) =>
        q.eq('ownerTokenIdentifier', actor.tokenIdentifier).eq('itemId', item.id),
      )
      .unique();
    if (!inventory || inventory.availableQuantity < 1)
      throw new ConvexError('You do not have this supply.');
    const energy = Math.min(100, pet.energy + (item.useEffect.energy ?? 0));
    const mood = Math.min(100, pet.mood + (item.useEffect.mood ?? 0));
    if (energy === pet.energy && mood === pet.mood)
      throw new ConvexError('This supply would have no effect.');
    await changeInventory(ctx, {
      ownerTokenIdentifier: actor.tokenIdentifier,
      itemId: item.id,
      availableDelta: -1,
      packedDelta: 0,
      reason: 'home_use',
      requestId,
      now,
    });
    await ctx.db.patch(pet._id, { energy, mood, updatedAt: now, lastRecoveredAt: now });
    await recordQuestFact(ctx, actor.tokenIdentifier, 'pet_cared', requestId);
    return { energy, mood };
  },
});

export const exchangeSurplus = petMutation('exchangeSurplus', {
  args: {
    acquisitionId: v.id('petItemAcquisitions'),
    requestId: requestIdValidator,
    ...identityArgs,
  },
  handler: async (ctx, args) => {
    const actor = await requirePetActor(ctx, args);
    const requestId = validateRequestId(args.requestId);
    const duplicate = await ctx.db
      .query('petCoinLedger')
      .withIndex('byOwnerRequest', (q) =>
        q.eq('ownerTokenIdentifier', actor.tokenIdentifier).eq('requestId', requestId),
      )
      .first();
    if (duplicate) return { exchanged: true, coins: duplicate.coinDelta };
    const acquisition = await ctx.db.get(args.acquisitionId);
    if (
      !acquisition ||
      acquisition.ownerTokenIdentifier !== actor.tokenIdentifier ||
      acquisition.status !== 'available'
    ) {
      throw new ConvexError('That item is not available to exchange.');
    }
    const value = PET_EXCHANGE_VALUES[acquisition.itemId];
    if (!value) throw new ConvexError('This keepsake cannot be exchanged.');
    const copies = await ctx.db
      .query('petItemAcquisitions')
      .withIndex('byOwnerItem', (q) =>
        q
          .eq('ownerTokenIdentifier', actor.tokenIdentifier)
          .eq('itemId', acquisition.itemId)
          .eq('status', 'available'),
      )
      .take(2);
    if (copies.length <= 1 || copies[0]._id === acquisition._id)
      throw new ConvexError('Keep your first copy; only surplus copies can be exchanged.');
    const { owner } = await requireOwnerAndPet(ctx, actor.tokenIdentifier);
    const now = Date.now();
    await ctx.db.patch(acquisition._id, { status: 'exchanged', exchangedAt: now });
    await changeInventory(ctx, {
      ownerTokenIdentifier: actor.tokenIdentifier,
      itemId: acquisition.itemId,
      availableDelta: -1,
      packedDelta: 0,
      reason: 'exchange',
      requestId: `${requestId}:item`,
      acquisitionId: acquisition._id,
      now,
    });
    await adjustCoins(ctx, owner._id, {
      ownerTokenIdentifier: actor.tokenIdentifier,
      coinDelta: value,
      reservedDelta: 0,
      reason: 'item_exchange',
      requestId,
      now,
    });
    return { exchanged: true, coins: value };
  },
});

export const startTrip = petMutation('startTrip', {
  args: {
    worldId: v.id('worlds'),
    reportedPosition: v.optional(v.object({ x: v.number(), y: v.number() })),
    instruction: v.string(),
    spendCap: v.number(),
    packedSupplyItemIds: v.array(v.string()),
    publicEncounters: v.optional(v.boolean()),
    keepsakeAcquisitionId: v.optional(v.id('petItemAcquisitions')),
    requestId: requestIdValidator,
    language: v.optional(v.union(v.literal('en'), v.literal('zh'))),
    ...identityArgs,
  },
  handler: async (ctx, args) => {
    const actor = await requirePetActor(ctx, args);
    const requestId = validateRequestId(args.requestId);
    const duplicate = await ctx.db
      .query('petTrips')
      .withIndex('byOwnerRequest', (q) =>
        q.eq('ownerTokenIdentifier', actor.tokenIdentifier).eq('requestId', requestId),
      )
      .unique();
    if (duplicate) return serializeTrip(duplicate, Date.now())!;
    assertInteger(args.spendCap, 'Spend cap', 0, 10_000);
    if (args.packedSupplyItemIds.length)
      throw new ConvexError('Supplies are for use at home, not for packing.');
    const instruction = args.instruction.trim();
    if (!instruction) throw new ConvexError('Write tonight’s mission before departure.');
    if (Array.from(instruction).length > 300)
      throw new ConvexError('The mission must be at most 300 characters.');
    if (![0, 5, 10, 20].includes(args.spendCap))
      throw new ConvexError('Choose a spend cap of 0, 5, 10, or 20 coins.');
    const timing = petTiming();
    if (!petDepartureAvailability(Date.now(), timing.timingProfile).canDepart)
      throw new ConvexError('Departures open at 20:00 UTC+8 and close at midnight.');
    const { owner, pet: storedPet } = await requireOwnerAndPet(ctx, actor.tokenIdentifier);
    if (storedPet.adoptionStatus !== 'named')
      throw new ConvexError('Name your pet before traveling.');
    if (storedPet.activeTripId) throw new ConvexError('Your pet is already exploring.');
    const now = Date.now();
    const pet = await persistHomeRecovery(ctx, storedPet, now);
    if (pet.energy < PET_MIN_DEPARTURE_ENERGY) {
      throw new ConvexError('Your pet needs at least 20 energy before departure.');
    }
    if (owner.coins - owner.reservedCoins < args.spendCap) {
      throw new ConvexError('The spend cap is higher than your available coins.');
    }

    const worldStatus = await ctx.db
      .query('worldStatus')
      .withIndex('worldId', (q) => q.eq('worldId', args.worldId))
      .unique();
    const world = await ctx.db.get(args.worldId);
    if (
      !worldStatus ||
      worldStatus.universityId !== THU_UNIVERSITY_ID ||
      !world ||
      worldStatus.status === 'stoppedByDeveloper'
    ) {
      throw new ConvexError('Enter the open THU campus before traveling.');
    }
    if (isPersonalCampusEnabled()) {
      await requirePersonalCampusProfile(ctx.db, actor.tokenIdentifier, THU_UNIVERSITY_ID);
      // Personal movement is local: validate the reported arrival, not a claim of
      // authoritative movement. Shared worlds always use their stored player below.
      if (!args.reportedPosition || !isNearMetro(args.reportedPosition))
        throw new ConvexError('Walk closer to the THU metro entrance to depart.');
    } else {
      const player = world.players.find((candidate) => candidate.human === actor.tokenIdentifier);
      if (!player || !isNearMetro(player.position))
        throw new ConvexError('Walk closer to the THU metro entrance to depart.');
    }

    const packedCounts = new Map<string, number>();
    for (const itemId of args.packedSupplyItemIds) {
      const item = PET_ITEM_BY_ID.get(itemId);
      if (!item || item.kind !== 'consumable')
        throw new ConvexError('Only supplies can be packed.');
      packedCounts.set(itemId, (packedCounts.get(itemId) ?? 0) + 1);
    }
    for (const [itemId, quantity] of packedCounts) {
      const inventory = await ctx.db
        .query('petInventories')
        .withIndex('byOwnerItem', (q) =>
          q.eq('ownerTokenIdentifier', actor.tokenIdentifier).eq('itemId', itemId),
        )
        .unique();
      if (!inventory || inventory.availableQuantity < quantity) {
        throw new ConvexError('A selected supply is no longer available.');
      }
    }

    let keepsake: Doc<'petItemAcquisitions'> | null = null;
    if (args.keepsakeAcquisitionId) {
      keepsake = await ctx.db.get(args.keepsakeAcquisitionId);
      if (
        !keepsake ||
        keepsake.ownerTokenIdentifier !== actor.tokenIdentifier ||
        keepsake.status !== 'available' ||
        !PET_ITEM_BY_ID.get(keepsake.itemId)?.carryStoryline
      ) {
        throw new ConvexError('That keepsake is not available.');
      }
    }

    const seed = `${actor.tokenIdentifier}:${requestId}:${now}`;
    const tripId = await ctx.db.insert('petTrips', {
      townId: 'ttown',
      ownerTokenIdentifier: actor.tokenIdentifier,
      requestId,
      petId: pet._id,
      universityId: actor.universityId,
      worldId: args.worldId,
      status: 'running',
      narrativeStatus: 'pending',
      contentVersion: PET_ADVENTURE_CONTENT_VERSION,
      launchSpecies: pet.species,
      rngSeed: seed,
      launchPersonality: pet.personality,
      launchName: pet.name,
      launchAbilities: { knowledge: pet.knowledge, charm: pet.charm, creativity: pet.creativity },
      language: args.language ?? (/[\u3400-\u9fff]/u.test(instruction) ? 'zh' : 'en'),
      growth: { knowledge: 0, charm: 0, creativity: 0 },
      instruction,
      spendCap: args.spendCap,
      reservedCoins: args.spendCap,
      spentCoins: 0,
      eventCoinReward: 0,
      coinEventPaid: false,
      packedSupplies: [...packedCounts].map(([itemId, quantity]) => ({ itemId, quantity })),
      keepsakeAcquisitionId: keepsake?._id,
      startEnergy: pet.energy,
      startMood: pet.mood,
      currentEnergy: pet.energy,
      currentMood: pet.mood,
      lootTargetCount: rollLootCount(seed, owner.pityEmptyTrips),
      lootGrantedItemIds: [],
      majorSetbackBudget: deterministicUnit(seed, 'major-setback-budget') < 0.2,
      majorSetbackUsed: false,
      nextStep: 0,
      timingProfile: timing.timingProfile,
      stepOffsetsMs: timing.stepOffsetsMs,
      publicEncounters: args.publicEncounters === true,
      startedAt: now,
      dueAt: now + timing.durationMs,
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.patch(pet._id, {
      activeTripId: tripId,
      publicEncounters: args.publicEncounters === true,
      updatedAt: now,
    });
    if (args.spendCap > 0) {
      await adjustCoins(ctx, owner._id, {
        ownerTokenIdentifier: actor.tokenIdentifier,
        coinDelta: 0,
        reservedDelta: args.spendCap,
        reason: 'trip_reserve',
        requestId: `${requestId}:reserve`,
        tripId,
        now,
      });
    }
    for (const [itemId, quantity] of packedCounts) {
      await changeInventory(ctx, {
        ownerTokenIdentifier: actor.tokenIdentifier,
        itemId,
        availableDelta: -quantity,
        packedDelta: quantity,
        reason: 'trip_pack',
        requestId: `${requestId}:pack:${itemId}`,
        tripId,
        now,
      });
    }
    if (keepsake) {
      // Keep its original acquisition trip; the current trip owns the reservation.
      await ctx.db.patch(keepsake._id, { status: 'packed' });
      await changeInventory(ctx, {
        ownerTokenIdentifier: actor.tokenIdentifier,
        itemId: keepsake.itemId,
        availableDelta: -1,
        packedDelta: 1,
        reason: 'trip_pack',
        requestId: `${requestId}:keepsake`,
        tripId,
        acquisitionId: keepsake._id,
        now,
      });
    }
    const scheduledStepId = await ctx.scheduler.runAfter(0, runTripStepRef, { tripId, step: 0 });
    const scheduledFinalizeId = await ctx.scheduler.runAt(
      now + timing.durationMs,
      finalizeTripRef,
      {
        tripId,
      },
    );
    await ctx.db.patch(tripId, { scheduledStepId, scheduledFinalizeId });
    await recordQuestFact(ctx, actor.tokenIdentifier, 'trip_started', String(tripId));
    await recordQuestFact(ctx, actor.tokenIdentifier, 'plan_saved', String(tripId));
    return serializeTrip((await ctx.db.get(tripId))!, now)!;
  },
});

async function scheduleNextTripStep(ctx: MutationCtx, trip: Doc<'petTrips'>, nextStep: number) {
  if (nextStep >= tripOffsets(trip).length || trip.status !== 'running') return;
  const scheduledAt = trip.startedAt + tripOffsets(trip)[nextStep];
  const scheduledStepId = await ctx.scheduler.runAt(scheduledAt, runTripStepRef, {
    tripId: trip._id,
    step: nextStep,
  });
  await ctx.db.patch(trip._id, { scheduledStepId, updatedAt: Date.now() });
}

function findUsablePackedSupply(trip: Doc<'petTrips'>, actionSupplyTag?: string) {
  if (!actionSupplyTag && trip.currentEnergy >= 25 && trip.currentMood >= 35) return null;
  for (const packed of trip.packedSupplies) {
    if (packed.quantity <= 0) continue;
    const item = LEGACY_PACKED_SUPPLIES.get(packed.itemId);
    if (!item || item.kind !== 'consumable') continue;
    if ((item.useEffect?.energy ?? 0) > 0 && trip.currentEnergy < 25) return item;
    if ((item.useEffect?.mood ?? 0) > 0 && trip.currentMood < 35) return item;
    if (actionSupplyTag === 'research' && item.id === 'wdk-research-workbook') return item;
    if (actionSupplyTag === 'creative' && item.id === 'wdk-creative-practice-card') return item;
  }
  return null;
}

async function maybeCreateEncounter(
  ctx: MutationCtx,
  trip: Doc<'petTrips'>,
  pet: Doc<'pets'>,
  event: Doc<'petTripEvents'>,
) {
  if (!pet.publicEncounters || trip.publicEncounters === false) return;
  const [ownedEncounters, counterpartEncounters] = await Promise.all([
    ctx.db
      .query('petEncounters')
      .withIndex('byTrip', (q) => q.eq('tripId', trip._id))
      .collect(),
    ctx.db
      .query('petEncounters')
      .withIndex('byCounterpartTrip', (q) => q.eq('counterpartTripId', trip._id))
      .collect(),
  ]);
  const existingCount = ownedEncounters.length + counterpartEncounters.length;
  if (existingCount >= 2) return;
  const activeTrips = await ctx.db
    .query('petTrips')
    .withIndex('byStatusDue', (q) => q.eq('status', 'running'))
    .take(40);
  for (const otherTrip of activeTrips) {
    if (otherTrip._id === trip._id || otherTrip.ownerTokenIdentifier === trip.ownerTokenIdentifier)
      continue;
    const otherEvent = await ctx.db
      .query('petTripEvents')
      .withIndex('byTripStep', (q) => q.eq('tripId', otherTrip._id))
      .order('desc')
      .first();
    if (!otherEvent || otherEvent.venue !== event.venue) continue;
    const now = Date.now();
    if (
      !event.windowEndsAt ||
      !otherEvent.windowEndsAt ||
      now >= event.windowEndsAt ||
      now >= otherEvent.windowEndsAt ||
      now >= otherTrip.dueAt
    )
      continue;
    const otherOwned = await ctx.db
      .query('petEncounters')
      .withIndex('byTrip', (q) => q.eq('tripId', otherTrip._id))
      .take(2);
    const otherGuest = await ctx.db
      .query('petEncounters')
      .withIndex('byCounterpartTrip', (q) => q.eq('counterpartTripId', otherTrip._id))
      .take(2);
    if (otherOwned.length + otherGuest.length >= 2) continue;
    const otherPet = await ctx.db.get(otherTrip.petId);
    if (!otherPet?.publicEncounters || otherTrip.publicEncounters === false) continue;
    if (await arePetOwnersBlocked(ctx, trip.ownerTokenIdentifier, otherTrip.ownerTokenIdentifier)) {
      continue;
    }
    const already =
      ownedEncounters.some((encounter) => encounter.counterpartTripId === otherTrip._id) ||
      counterpartEncounters.some((encounter) => encounter.tripId === otherTrip._id);
    if (already) continue;
    // Do not mix old music/arcade semantics with a new nightclub/internet-cafe visit.
    if (
      ['music_stage', 'arcade'].includes(event.venue) &&
      isHomecomingContent(trip.contentVersion) !== isHomecomingContent(otherTrip.contentVersion)
    )
      continue;
    if (
      (isHomecomingContent(trip.contentVersion) || isHomecomingContent(otherTrip.contentVersion)) &&
      !passesPetEncounterRoll(event.venue, event._id, otherEvent._id)
    )
      continue;
    const names = [safePublicPetName(pet.name), safePublicPetName(otherPet.name)];
    const encounterId = await ctx.db.insert('petEncounters', {
      townId: 'ttown',
      tripId: trip._id,
      counterpartTripId: otherTrip._id,
      ownerTokenIdentifier: trip.ownerTokenIdentifier,
      counterpartOwnerTokenIdentifier: otherTrip.ownerTokenIdentifier,
      venue: event.venue,
      participantPetNames: names,
      dialogue: [],
      occurredAt: Math.max(event.occurredAt, otherEvent.occurredAt),
      counterpartDeleted: false,
      createdAt: Date.now(),
    });
    await enqueueModel(ctx, {
      ownerTokenIdentifier: trip.ownerTokenIdentifier,
      petId: pet._id,
      kind: 'encounter',
      tripId: trip._id,
      encounterId,
      requestId: 'encounter:' + encounterId,
      maxAttempts: 1,
      context: JSON.stringify({
        task: 'encounter',
        language: trip.language ?? 'en',
        participants: names,
        species: [pet.species, otherPet.species],
        venue: petVenueLabel(event.venue, trip.language ?? 'en', trip.contentVersion),
        facts:
          'These pets have just met here. Write only a short greeting, prefixing each line with its speaker name. Respect their species and avoid animal sound effects. No private memories, rewards, past meetings or new achievements.',
      }),
    });
    return;
  }
}

function safePublicPetName(name: string) {
  const normalized = normalizePetText(name.replace(/[<>]/gu, ''), 20);
  return normalized || 'A friendly pet';
}

async function enqueueModel(
  ctx: MutationCtx,
  job: {
    ownerTokenIdentifier: string;
    petId: Id<'pets'>;
    kind: Doc<'petModelJobs'>['kind'];
    tripId?: Id<'petTrips'>;
    sessionId?: Id<'petChatSessions'>;
    encounterId?: Id<'petEncounters'>;
    step?: number;
    requestId: string;
    context: string;
    choicesJson?: string;
    maxAttempts: number;
  },
) {
  const jobId = await ctx.db.insert('petModelJobs', {
    townId: 'ttown',
    ...job,
    status: 'pending',
    attempts: 0,
    leaseUntil: 0,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  });
  await ctx.scheduler.runAfter(0, runModelRef, { jobId });
  return jobId;
}

export const runTripStep = internalMutation({
  args: { tripId: v.id('petTrips'), step: v.number() },
  handler: async (ctx, args) => {
    assertInteger(args.step, 'Trip step', 0, 5);
    const trip = await ctx.db.get(args.tripId);
    const now = Date.now();
    if (!trip || trip.status !== 'running') return null;
    if (now >= trip.dueAt) {
      await settleTrip(ctx, trip, now);
      return null;
    }
    if (now < trip.startedAt + tripOffsets(trip)[args.step]) return null;
    const step = Math.max(args.step, tripStepAt(trip, now));
    if (step < trip.nextStep || step > 5) return null;
    const pending = trip.decisionJobId ? await ctx.db.get(trip.decisionJobId) : null;
    if (pending && pending.step === step && ['pending', 'running'].includes(pending.status)) {
      if (pending.leaseUntil < now)
        await ctx.scheduler.runAfter(0, runModelRef, { jobId: pending._id });
      return null;
    }
    const pet = await ctx.db.get(trip.petId);
    if (!pet) return null;
    const [history, stories, inventory, memories] = await Promise.all([
      ctx.db
        .query('petTripEvents')
        .withIndex('byTripStep', (q) => q.eq('tripId', trip._id))
        .collect(),
      ctx.db
        .query('petStoryProgress')
        .withIndex('byOwner', (q) => q.eq('ownerTokenIdentifier', trip.ownerTokenIdentifier))
        .collect(),
      ctx.db
        .query('petInventories')
        .withIndex('byOwner', (q) => q.eq('ownerTokenIdentifier', trip.ownerTokenIdentifier))
        .collect(),
      ctx.db
        .query('petMemories')
        .withIndex('byOwnerOccurred', (q) =>
          q.eq('ownerTokenIdentifier', trip.ownerTokenIdentifier),
        )
        .order('desc')
        .take(12),
    ]);
    const chapters = Object.fromEntries(stories.map((s) => [s.storyId, s.chapter]));
    const abilities = {
      ...(trip.launchAbilities ?? {
        knowledge: pet.knowledge,
        charm: pet.charm,
        creativity: pet.creativity,
      }),
    };
    const penalty =
      trip.setbackPenalty ??
      (pet.temporaryPenalty && pet.temporaryPenalty.expiresAt > now
        ? pet.temporaryPenalty
        : undefined);
    if (penalty) abilities[penalty.stat] = Math.max(0, abilities[penalty.stat] - penalty.amount);
    const legal = legalPetOpportunities({
      contentVersion: trip.contentVersion,
      now,
      seed: trip.rngSeed,
      step,
      energy: trip.currentEnergy,
      budget: trip.reservedCoins - trip.spentCoins,
      coinPaid: trip.coinEventPaid,
      chapters,
      storyAdvanced: trip.storyAdvanced,
      previousActions: history.map((e) => e.actionId),
      previousScenes: history,
      owned: inventory.filter((i) => i.totalAcquired > 0).map((i) => i.itemId),
      abilities,
    });
    const keepsake = trip.keepsakeAcquisitionId
      ? await ctx.db.get(trip.keepsakeAcquisitionId)
      : null;
    const carriedStory = keepsake ? PET_ITEM_BY_ID.get(keepsake.itemId)?.carryStoryline : undefined;
    const score = (choice: PetOpportunity) =>
      deterministicUnit(trip.rngSeed, 'offer:' + step + ':' + choice.id) +
      petInterestScore(
        choice.venue,
        trip.instruction,
        trip.launchPersonality ?? pet.personality,
        trip.contentVersion,
        trip.publicEncounters ?? false,
      ) -
      Math.min(
        isPostcardContent(trip.contentVersion) ? 2 : Infinity,
        history.filter((event) => event.actionId === choice.id).length * 0.8,
      ) +
      (choice.storyId &&
      choice.storyId === (carriedStory === 'exploration' ? 'night' : carriedStory)
        ? 2
        : 0);
    const quiet = choosePetFallback(legal, trip.currentEnergy);
    const ranked = legal
      .slice()
      .sort(
        (a, b) =>
          score(b) +
          (b.id === RECONCILE_ACTION ? 1.5 : 0) -
          (score(a) + (a.id === RECONCILE_ACTION ? 1.5 : 0)),
      );
    // Preserve rewarding/story choices, but ordinary scenes and mission-matched rests
    // must be offered too. Previously only the first rest could ever reach the model.
    const ordinary = isPostcardContent(trip.contentVersion)
      ? ranked.filter((c) => POSTCARD_ORDINARY_ACTIONS.has(c.id)).slice(0, 2)
      : [];
    const offers = [
      ...ordinary,
      ...ranked.filter(
        (c) =>
          !ordinary.includes(c) && (isPostcardContent(trip.contentVersion) || c.energyDelta <= 0),
      ),
    ].slice(0, 7);
    if (quiet && !offers.some((c) => c.id === quiet.id)) offers.push(quiet);
    const jobId = await enqueueModel(ctx, {
      ownerTokenIdentifier: trip.ownerTokenIdentifier,
      petId: pet._id,
      kind: 'decision',
      tripId: trip._id,
      step,
      requestId: 'decision:' + trip._id + ':' + step,
      maxAttempts: 2,
      choicesJson: JSON.stringify(offers),
      context: JSON.stringify({
        task: 'decision',
        language: trip.language ?? 'en',
        pet: {
          name: trip.launchName ?? pet.name,
          species: pet.species,
          personality: trip.launchPersonality ?? pet.personality,
          energy: trip.currentEnergy,
          mood: trip.currentMood,
          ...abilities,
          temporaryPenalty: penalty,
        },
        instructions: trip.instruction,
        carriedStory,
        chapters,
        memories: memories.slice(0, 5).map((m) => m.fact),
        recent: history.slice(-3).map((e) => e.description ?? petActionSummary(e.actionId, 'en')),
        recentActions: history.slice(-3).map((e) => ({ actionId: e.actionId, venue: e.venue })),
        choiceGuidance:
          'Respect the owner and personality. Prefer a new legal activity over repeating a recent action; explore another venue when it fits, but do not abandon an explicit instruction to stay somewhere. Story progress is limited by the supplied choices. Never invent a choice.',
        choices: offers.map((c) => ({
          actionId: c.id,
          venue: petVenueLabel(c.venue, trip.language ?? 'en', trip.contentVersion),
          activity: c.description,
          energy: c.energyDelta,
          cost: c.coinCost ?? 0,
        })),
      }),
    });
    await ctx.db.patch(trip._id, { decisionJobId: jobId, nextStep: step, updatedAt: now });
    return null;
  },
});

async function commitPetDecision(
  ctx: MutationCtx,
  job: Doc<'petModelJobs'>,
  selected: PetOpportunity,
  safeFallback = false,
) {
  if (!job.tripId || job.step === undefined) return;
  const trip = await ctx.db.get(job.tripId);
  const now = Date.now();
  if (
    !trip ||
    trip.status !== 'running' ||
    trip.decisionJobId !== job._id ||
    trip.nextStep !== job.step ||
    now >= trip.dueAt ||
    now >= tripWindowEnd(trip, job.step)
  )
    return;
  const pet = await ctx.db.get(trip.petId);
  if (!pet) return;
  const previous = await ctx.db
    .query('petTripEvents')
    .withIndex('byTripStep', (q) => q.eq('tripId', trip._id).eq('step', job.step!))
    .unique();
  if (previous) return;
  const history = await ctx.db
    .query('petTripEvents')
    .withIndex('byTripStep', (q) => q.eq('tripId', trip._id))
    .collect();
  selected = resolvePostcardActivity(selected, {
    contentVersion: trip.contentVersion,
    seed: trip.rngSeed,
    step: job.step,
    history,
    safeFallback,
  });
  const coinReward = trip.coinEventPaid ? 0 : (selected.coinReward ?? 0);
  const coinCost = selected.coinCost ?? 0;
  if (coinCost > trip.reservedCoins - trip.spentCoins) return;
  const supply = findUsablePackedSupply(
    trip,
    selected.ability === 'knowledge'
      ? 'research'
      : selected.ability === 'creativity'
        ? 'creative'
        : undefined,
  );
  const canUse =
    supply &&
    history.filter((e) => e.supplyUsedItemId === supply.id).length < (supply.maxUsesPerTrip ?? 2);
  const used = canUse ? supply : null;
  const state = applyPetAction(
    { energy: trip.currentEnergy, mood: trip.currentMood },
    selected,
    used?.useEffect ?? undefined,
  );
  const growth = { ...(trip.growth ?? { knowledge: 0, charm: 0, creativity: 0 }) };
  if (selected.ability && selected.energyDelta < 0) {
    growth[selected.ability] = Math.min(
      2,
      growth[selected.ability] +
        1 +
        (used?.nextActivityBonus?.stat === selected.ability ? used.nextActivityBonus.bonus : 0),
    );
  }
  const setback =
    !isPostcardContent(trip.contentVersion) &&
    trip.majorSetbackBudget &&
    !trip.majorSetbackUsed &&
    selected.energyDelta < 0 &&
    !!selected.ability &&
    (selected.outcome === 'failed' || selected.family === 'arcade_skill_try') &&
    deterministicUnit(trip.rngSeed, 'setback:' + job.step) < 0.3;
  if (setback) state.mood = Math.max(0, state.mood - 5);
  const language = trip.language ?? 'en';
  const eventId = await ctx.db.insert('petTripEvents', {
    townId: 'ttown',
    tripId: trip._id,
    ownerTokenIdentifier: trip.ownerTokenIdentifier,
    step: job.step,
    templateId: selected.family,
    venue: selected.venue,
    actionId: selected.id,
    actionLabelKey: selected.labelKey,
    summaryKey: selected.summaryKey,
    description: selected.description,
    descriptionZh: selected.descriptionZh,
    outcome: selected.outcome ?? 'success',
    participants: selected.participants ?? [],
    chapter: selected.chapter,
    guaranteedItem: selected.guaranteedItem,
    windowEndsAt: tripWindowEnd(trip, job.step),
    energyDelta: state.energy - trip.currentEnergy,
    moodDelta: state.mood - trip.currentMood,
    coinReward,
    coinCost,
    supplyUsedItemId: used?.id,
    itemCandidateIds: selected.items,
    grantedItemIds: [],
    storyId: selected.storyId,
    isMajorSetback: setback,
    sceneKey: selected.sceneKey,
    smallMishap: selected.smallMishap,
    occurredAt: now,
    createdAt: now,
  });
  let packedSupplies = trip.packedSupplies;
  if (used) {
    packedSupplies = packedSupplies.map((p) =>
      p.itemId === used.id ? { ...p, quantity: p.quantity - 1 } : p,
    );
    await changeInventory(ctx, {
      ownerTokenIdentifier: trip.ownerTokenIdentifier,
      itemId: used.id,
      availableDelta: 0,
      packedDelta: -1,
      reason: 'trip_use',
      requestId: 'step-use:' + trip._id + ':' + job.step,
      tripId: trip._id,
      now,
    });
  }
  let storyAdvanced = trip.storyAdvanced;
  if (!storyAdvanced && selected.storyId && selected.chapter) {
    const story = selected.storyId as StoryId;
    const progress = await ctx.db
      .query('petStoryProgress')
      .withIndex('byOwnerStory', (q) =>
        q.eq('ownerTokenIdentifier', trip.ownerTokenIdentifier).eq('storyId', story),
      )
      .unique();
    if ((progress?.chapter ?? 0) + 1 === selected.chapter) {
      const data = {
        chapter: selected.chapter,
        completed: selected.chapter >= PET_STORIES[story].length,
        lastTripId: trip._id,
        updatedAt: now,
      };
      if (progress) await ctx.db.patch(progress._id, data);
      else
        await ctx.db.insert('petStoryProgress', {
          townId: 'ttown',
          ...data,
          ownerTokenIdentifier: trip.ownerTokenIdentifier,
          storyId: story,
        });
      storyAdvanced = story;
      await ctx.db.insert('petMemories', {
        townId: 'ttown',
        ownerTokenIdentifier: trip.ownerTokenIdentifier,
        petId: pet._id,
        tripId: trip._id,
        kind: 'story',
        fact: language === 'zh' ? selected.descriptionZh : selected.description,
        tags: [story, selected.venue],
        importance: 8,
        occurredAt: now,
        createdAt: now,
      });
    }
  }
  await ctx.db.patch(trip._id, {
    currentEnergy: state.energy,
    currentMood: state.mood,
    growth,
    packedSupplies,
    eventCoinReward: trip.eventCoinReward + coinReward,
    spentCoins: trip.spentCoins + coinCost,
    coinEventPaid: trip.coinEventPaid || coinReward > 0,
    majorSetbackUsed: trip.majorSetbackUsed || setback,
    setbackPenalty:
      setback && selected.ability ? { stat: selected.ability, amount: 2 } : trip.setbackPenalty,
    storyAdvanced,
    nextStep: job.step + 1,
    decisionJobId: undefined,
    updatedAt: now,
  });
  await maybeCreateEncounter(ctx, trip, pet, (await ctx.db.get(eventId))!);
  await scheduleNextTripStep(ctx, (await ctx.db.get(trip._id))!, job.step + 1);
}

export const claimModelJob = internalMutation({
  args: { jobId: v.id('petModelJobs') },
  handler: async (ctx, { jobId }) => {
    const job = await ctx.db.get(jobId);
    const now = Date.now();
    if (!job || job.status === 'completed' || job.status === 'failed' || job.leaseUntil > now)
      return null;
    if (!(await ctx.db.get(job.petId))) return null;
    if (job.kind === 'decision' && job.tripId) {
      const trip = await ctx.db.get(job.tripId);
      if (!trip || trip.status !== 'running' || now >= trip.dueAt || trip.decisionJobId !== jobId) {
        await ctx.db.patch(jobId, {
          status: 'failed',
          context: '',
          choicesJson: undefined,
          updatedAt: now,
        });
        return null;
      }
    }
    const trip = job.tripId ? await ctx.db.get(job.tripId) : null;
    const leaseUntil = now + (trip?.timingProfile === 'local-5m' ? 30_000 : 90_000);
    await ctx.db.patch(jobId, {
      status: 'running',
      leaseUntil,
      runs: (job.runs ?? 0) + 1,
      updatedAt: now,
    });
    return { context: job.context, leaseUntil };
  },
});

export const recordModelAttempt = internalMutation({
  args: { jobId: v.id('petModelJobs'), lease: v.number() },
  handler: async (ctx, { jobId, lease }) => {
    const job = await ctx.db.get(jobId);
    if (
      !job ||
      job.status !== 'running' ||
      job.leaseUntil !== lease ||
      job.attempts >= job.maxAttempts
    )
      return false;
    await ctx.db.patch(jobId, { attempts: job.attempts + 1, updatedAt: Date.now() });
    return true;
  },
});

export const finishModelJob = internalMutation({
  args: {
    jobId: v.id('petModelJobs'),
    lease: v.number(),
    output: v.string(),
    latencyMs: v.number(),
    inputTokens: v.optional(v.number()),
    outputTokens: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const job = await ctx.db.get(args.jobId);
    if (!job || job.status !== 'running' || job.leaseUntil !== args.lease) return null;
    let parsed: {
      actionId?: string;
      title?: string;
      text?: string;
      eventIds?: string[];
      lines?: string[];
    } = {};
    try {
      const value: unknown = JSON.parse(args.output);
      if (value && typeof value === 'object' && !Array.isArray(value)) parsed = value;
    } catch {
      /* retry or fallback */
    }
    const choices: PetOpportunity[] = job.choicesJson ? JSON.parse(job.choicesJson) : [];
    const chosen = choices.find((c) => c.id === parsed.actionId);
    const text = typeof parsed.text === 'string' ? normalizePetText(parsed.text, 1200) : '';
    const lines = Array.isArray(parsed.lines)
      ? parsed.lines
          .filter((line) => typeof line === 'string')
          .slice(0, 4)
          .map((line) => normalizePetText(line, 180))
      : [];
    const jobContext = JSON.parse(job.context);
    const homecoming =
      job.kind === 'report' && jobContext.reportFormat === 'homecoming-v1'
        ? validateHomecomingOutput(
            parsed,
            jobContext.moments.map((e: { id: string }) => e.id),
            jobContext.clock,
            jobContext.selectedMoment?.id,
          )
        : null;
    let valid =
      job.kind === 'report' && jobContext.reportFormat === 'homecoming-v1'
        ? !!homecoming
        : job.kind === 'decision'
          ? !!chosen
          : job.kind === 'encounter'
            ? lines.length > 0
            : !!text;
    const pet = await ctx.db.get(job.petId);
    if (!pet) {
      await ctx.db.delete(job._id);
      return null;
    }
    const session = job.sessionId ? await ctx.db.get(job.sessionId) : null;
    // General chat also snapshots its factual trip on the job, without changing session navigation.
    const contextTripId =
      job.kind === 'report' || job.kind === 'chat' ? (job.tripId ?? session?.tripId) : undefined;
    const contextTrip = contextTripId ? await ctx.db.get(contextTripId) : null;
    const visible = contextTrip ? await visibleTripEncounters(ctx, contextTrip) : [];
    const identityFacts = await tripSocialFacts(
      ctx,
      contextTrip,
      pet,
      visible,
      false,
      jobContext.language,
    );
    const socialFacts =
      job.kind === 'report'
        ? {
            ...identityFacts,
            otherPets: identityFacts.otherPets.map(({ encounterId, venue, kind }) => ({
              encounterId,
              venue,
              kind,
            })),
          }
        : identityFacts;
    const hiddenEncounter = (jobContext.encounterIds ?? []).some(
      (id: string) => !visible.some((e) => e._id === id),
    );
    const contradictory =
      (job.kind === 'report' || job.kind === 'chat') &&
      contradictsPetSocialFacts(`${parsed.title ?? ''}. ${text}`, identityFacts);
    const outcomeMoments =
      job.kind === 'report' && contextTrip
        ? await ctx.db
            .query('petTripEvents')
            .withIndex('byTripStep', (q) => q.eq('tripId', contextTrip._id))
            .collect()
        : [];
    const incorrectOutcome =
      job.kind === 'report' &&
      reportContradictsFailedGameOutcome(
        {
          title: homecoming?.title ?? parsed.title,
          text: homecoming?.text ?? text,
          eventIds: homecoming ? parsed.eventIds : undefined,
        },
        outcomeMoments.map((e) => ({
          id: e._id,
          actionId: e.actionId,
          outcome: e.outcome,
          sceneKey: e.sceneKey,
        })),
      );
    const incorrectFood =
      job.kind === 'report' &&
      reportAddsUnrecordedDumplingDetail(
        {
          title: homecoming?.title ?? parsed.title,
          text: homecoming?.text ?? text,
          eventIds: homecoming ? parsed.eventIds : undefined,
        },
        outcomeMoments.map((e) => ({
          id: e._id,
          actionId: e.actionId,
          outcome: e.outcome,
          description: e.description,
          descriptionZh: e.descriptionZh,
        })),
      );
    if (job.kind === 'report' || job.kind === 'chat')
      valid = valid && !contradictory && !hiddenEncounter && !incorrectOutcome && !incorrectFood;
    const now = Date.now();
    const usage = {
      latencyMs: (job.latencyMs ?? 0) + args.latencyMs,
      inputTokens: (job.inputTokens ?? 0) + (args.inputTokens ?? 0),
      outputTokens: (job.outputTokens ?? 0) + (args.outputTokens ?? 0),
    };
    if (
      !valid &&
      !hiddenEncounter &&
      job.attempts < job.maxAttempts &&
      (job.runs ?? 1) < job.maxAttempts
    ) {
      await ctx.db.patch(job._id, {
        status: 'pending',
        leaseUntil: 0,
        updatedAt: now,
        ...usage,
        ...(contradictory ||
        incorrectOutcome ||
        incorrectFood ||
        (job.kind === 'report' && jobContext.reportFormat === 'homecoming-v1' && !homecoming)
          ? {
              context: JSON.stringify({
                ...jobContext,
                socialFacts,
                encounterIds: visible.map((e) => e._id),
                correction: [
                  socialFacts.fact,
                  ...(incorrectOutcome
                    ? [
                        'The saved game record establishes no victory. A successful played-only activity is not winning a race. Do not claim victory, winning, or a win reward in the title or text. Report the saved attempt and its outcome; feelings and humor are allowed.',
                      ]
                    : []),
                  ...(job.kind === 'report' && !homecoming
                    ? [
                        'The last homecoming report did not match its saved records. Use eventIds ONLY from moments, never encounters; include selectedMoment.id. Keep title and text within their limits. Respect localTripStart and clock (UTC+8); omit unsupported time-of-day claims.',
                      ]
                    : []),
                  ...(incorrectFood
                    ? [
                        'The saved dumpling workshop records folding only, not eating or tasting. Do not invent a taste, a meal, preparation steps or a dumpling count. Report the folded model and your feelings; separately recorded eating remains allowed.',
                      ]
                    : []),
                ].join(' '),
              }),
            }
          : {}),
      });
      await ctx.scheduler.runAfter(1000, runModelRef, { jobId: job._id });
      return null;
    }
    if (job.kind === 'decision') {
      const choice = chosen ?? choosePetFallback(choices, 0);
      if (choice) await commitPetDecision(ctx, job, choice, !chosen);
    } else if (job.kind === 'report' && job.tripId) {
      const trip = await ctx.db.get(job.tripId);
      if (trip?.status === 'settled' && trip.narrativeStatus !== 'ready')
        await ctx.db.patch(trip._id, {
          narrative: valid
            ? (homecoming?.text ?? text)
            : contradictory && !hiddenEncounter && !incorrectOutcome && !incorrectFood
              ? petSocialFallback(socialFacts, jobContext.language)
              : undefined,
          narrativeTitle: valid ? homecoming?.title : undefined,
          narrativeEventIds: valid && homecoming ? parsed.eventIds : undefined,
          narrativeEncounterIds: hiddenEncounter
            ? []
            : contradictory
              ? visible.map((e) => e._id)
              : (jobContext.encounterIds ?? []),
          narrativeStatus: valid ? 'ready' : 'failed',
        });
    } else if (job.kind === 'chat' && job.sessionId) {
      if (session) {
        await ctx.db.insert('petChatMessages', {
          townId: 'ttown',
          ownerTokenIdentifier: job.ownerTokenIdentifier,
          sessionId: job.sessionId,
          author: 'pet',
          text:
            (valid && text) ||
            (contradictory && !hiddenEncounter
              ? petSocialFallback(socialFacts, jobContext.language)
              : jobContext.language === 'zh'
                ? '我暂时没能接上话。稍后再试试吧，你的记录都还在。'
                : 'I couldn’t answer just now. Please try again later; your saved moments are safe.'),
          groundedMemoryIds: [],
          encounterIds: hiddenEncounter
            ? []
            : contradictory
              ? visible.map((e) => e._id)
              : (jobContext.encounterIds ?? []),
          requestId: job.requestId + ':reply',
          createdAt: now,
        });
        const turn = await ctx.db
          .query('petChatTurns')
          .withIndex('byOwnerRequest', (q) =>
            q.eq('ownerTokenIdentifier', job.ownerTokenIdentifier).eq('requestId', job.requestId),
          )
          .unique();
        if (turn) await ctx.db.patch(turn._id, { status: valid ? 'completed' : 'failed' });
        await ctx.db.patch(session._id, { updatedAt: now });
      }
    } else if (job.kind === 'encounter' && job.encounterId) {
      const encounter = await ctx.db.get(job.encounterId);
      const counterpartTrip = encounter?.counterpartTripId
        ? await ctx.db.get(encounter.counterpartTripId)
        : null;
      const counterpart = counterpartTrip ? await ctx.db.get(counterpartTrip.petId) : null;
      const ownTrip = encounter ? await ctx.db.get(encounter.tripId) : null;
      if (
        encounter &&
        !encounter.counterpartDeleted &&
        encounter.counterpartOwnerTokenIdentifier &&
        pet.publicEncounters &&
        ownTrip?.publicEncounters !== false &&
        counterpart?.publicEncounters &&
        counterpartTrip?.publicEncounters !== false &&
        !(await arePetOwnersBlocked(
          ctx,
          encounter.ownerTokenIdentifier,
          encounter.counterpartOwnerTokenIdentifier,
        )) &&
        valid
      ) {
        await ctx.db.patch(encounter._id, { dialogue: lines });
      }
    }
    await ctx.db.patch(job._id, {
      status: valid ? 'completed' : 'failed',
      context: '',
      choicesJson: undefined,
      ...usage,
      updatedAt: now,
    });
    return null;
  },
});

async function grantTripLoot(
  ctx: MutationCtx,
  trip: Doc<'petTrips'>,
  events: Doc<'petTripEvents'>[],
  now: number,
) {
  if (trip.lootGrantedItemIds.length > 0 || events.length === 0) {
    return trip.lootGrantedItemIds;
  }
  const inventory = await ctx.db
    .query('petInventories')
    .withIndex('byOwner', (q) => q.eq('ownerTokenIdentifier', trip.ownerTokenIdentifier))
    .collect();
  const itemIds = selectTripLoot({
    seed: trip.rngSeed,
    count: trip.lootTargetCount,
    eventCandidateIds: events.flatMap((event) => event.itemCandidateIds),
    ownedItemIds: inventory.filter((entry) => entry.totalAcquired > 0).map((entry) => entry.itemId),
    guaranteedItemIds: events.flatMap((event) =>
      event.guaranteedItem ? [event.guaranteedItem] : [],
    ),
  });
  for (const [index, itemId] of itemIds.entries()) {
    const sourceEvent = events.find((event) => event.itemCandidateIds.includes(itemId));
    if (!sourceEvent) throw new Error('Collectible has no qualifying source event.');
    const acquisitionId = await ctx.db.insert('petItemAcquisitions', {
      townId: 'ttown',
      ownerTokenIdentifier: trip.ownerTokenIdentifier,
      itemId,
      status: 'available',
      tripId: trip._id,
      sourceEventId: sourceEvent?._id,
      acquiredAt: now,
    });
    await changeInventory(ctx, {
      ownerTokenIdentifier: trip.ownerTokenIdentifier,
      itemId,
      availableDelta: 1,
      packedDelta: 0,
      totalAcquiredDelta: 1,
      reason: 'trip_reward',
      requestId: `trip:${trip._id}:reward:${index}`,
      tripId: trip._id,
      acquisitionId,
      now,
    });
    if (sourceEvent) {
      await ctx.db.patch(sourceEvent._id, {
        grantedItemIds: [...((await ctx.db.get(sourceEvent._id))?.grantedItemIds ?? []), itemId],
      });
    }
  }
  return itemIds;
}

async function settleTrip(ctx: MutationCtx, trip: Doc<'petTrips'>, now: number) {
  if (trip.status === 'settled') return;
  const pet = await ctx.db.get(trip.petId);
  const owner = await getOwner(ctx, trip.ownerTokenIdentifier);
  if (!pet || !owner) return;
  let events = await ctx.db
    .query('petTripEvents')
    .withIndex('byTripStep', (q) => q.eq('tripId', trip._id))
    .collect();
  const lootIds = await grantTripLoot(ctx, trip, events, now);
  // Loot patches the supporting events. Select and report from the settled facts.
  events = await ctx.db
    .query('petTripEvents')
    .withIndex('byTripStep', (q) => q.eq('tripId', trip._id))
    .collect();
  const recent = isPostcardContent(trip.contentVersion)
    ? await ctx.db
        .query('petTrips')
        .withIndex('byPetStatus', (q) => q.eq('petId', pet._id).eq('status', 'settled'))
        .order('desc')
        .take(3)
    : [];
  const postcard =
    trip.postcard ??
    (isPostcardContent(trip.contentVersion)
      ? selectPostcard({
          species: trip.launchSpecies ?? pet.species,
          seed: trip.rngSeed,
          events,
          recentAssetIds: recent.flatMap((old) =>
            old.postcard?.assetId ? [old.postcard.assetId] : [],
          ),
        })
      : undefined);
  const selectedMoment = events.find((event) => event._id === postcard?.eventId);

  for (const packed of trip.packedSupplies) {
    if (packed.quantity <= 0) continue;
    await changeInventory(ctx, {
      ownerTokenIdentifier: trip.ownerTokenIdentifier,
      itemId: packed.itemId,
      availableDelta: packed.quantity,
      packedDelta: -packed.quantity,
      reason: 'trip_return',
      requestId: `trip:${trip._id}:return:${packed.itemId}`,
      tripId: trip._id,
      now,
    });
  }
  if (trip.keepsakeAcquisitionId) {
    const keepsake = await ctx.db.get(trip.keepsakeAcquisitionId);
    if (keepsake?.status === 'packed') {
      await ctx.db.patch(keepsake._id, { status: 'available' });
      await changeInventory(ctx, {
        ownerTokenIdentifier: trip.ownerTokenIdentifier,
        itemId: keepsake.itemId,
        availableDelta: 1,
        packedDelta: -1,
        reason: 'trip_return',
        requestId: `trip:${trip._id}:return:keepsake`,
        tripId: trip._id,
        acquisitionId: keepsake._id,
        now,
      });
    }
  }

  if (trip.spentCoins > 0) {
    await adjustCoins(ctx, owner._id, {
      ownerTokenIdentifier: trip.ownerTokenIdentifier,
      coinDelta: -trip.spentCoins,
      reservedDelta: -trip.spentCoins,
      reason: 'trip_spend',
      requestId: `trip:${trip._id}:spend`,
      tripId: trip._id,
      now,
    });
  }
  const unusedReservation = trip.reservedCoins - trip.spentCoins;
  if (unusedReservation > 0) {
    await adjustCoins(ctx, owner._id, {
      ownerTokenIdentifier: trip.ownerTokenIdentifier,
      coinDelta: 0,
      reservedDelta: -unusedReservation,
      reason: 'trip_release',
      requestId: `trip:${trip._id}:release`,
      tripId: trip._id,
      now,
    });
  }
  if (trip.eventCoinReward > 0) {
    await adjustCoins(ctx, owner._id, {
      ownerTokenIdentifier: trip.ownerTokenIdentifier,
      coinDelta: trip.eventCoinReward,
      reservedDelta: 0,
      reason: 'event_reward',
      requestId: `trip:${trip._id}:event-reward`,
      tripId: trip._id,
      now,
    });
  }

  const growth = trip.growth ?? { knowledge: 0, charm: 0, creativity: 0 };
  const growthPoints =
    pet.growthPoints + Object.values(growth).reduce((sum, value) => sum + value, 0);
  const level = Math.min(10, 1 + Math.floor(growthPoints / 10));
  await ctx.db.patch(pet._id, {
    activeTripId: undefined,
    energy: trip.currentEnergy,
    mood: trip.currentMood,
    growthPoints,
    knowledge: Math.min(100, pet.knowledge + growth.knowledge),
    charm: Math.min(100, pet.charm + growth.charm),
    creativity: Math.min(100, pet.creativity + growth.creativity),
    level,
    lastRecoveredAt: trip.dueAt,
    temporaryPenalty: trip.setbackPenalty
      ? { ...trip.setbackPenalty, expiresAt: trip.dueAt + 2 * 3600_000 }
      : undefined,
    updatedAt: now,
  });
  await ctx.db.patch(owner._id, {
    pityEmptyTrips: lootIds.length === 0 ? owner.pityEmptyTrips + 1 : 0,
    updatedAt: now,
  });
  await ctx.db.patch(trip._id, {
    status: 'settled',
    postcard,
    narrativeStatus: 'pending',
    lootGrantedItemIds: lootIds,
    settledAt: now,
    scheduledStepId: undefined,
    scheduledFinalizeId: undefined,
    updatedAt: now,
  });
  await ctx.db.insert('petMemories', {
    townId: 'ttown',
    ownerTokenIdentifier: trip.ownerTokenIdentifier,
    petId: pet._id,
    tripId: trip._id,
    kind: 'trip',
    fact: selectedMoment
      ? `${trip.language === 'zh' ? selectedMoment.descriptionZh : selectedMoment.description} (${lootIds.length} saved finds.)`
      : `Completed a Wudaokou trip with ${events.length} recorded moments and ${lootIds.length} finds.`,
    tags: [...new Set(events.map((event) => event.venue))],
    importance: Math.min(10, 4 + lootIds.length + (trip.storyAdvanced ? 2 : 0)),
    occurredAt: now,
    createdAt: now,
  });
  await enqueueTripReport(ctx, { ...trip, postcard }, pet, events, lootIds);
}

async function enqueueTripReport(
  ctx: MutationCtx,
  trip: Doc<'petTrips'>,
  pet: Doc<'pets'>,
  events: Doc<'petTripEvents'>[],
  lootIds = trip.lootGrantedItemIds,
) {
  const selectedMoment = events.find((event) => event._id === trip.postcard?.eventId);
  const reportEncounters = await visibleTripEncounters(ctx, trip);
  const socialFacts = await tripSocialFacts(ctx, trip, pet, reportEncounters, true, trip.language);
  return await enqueueModel(ctx, {
    ownerTokenIdentifier: trip.ownerTokenIdentifier,
    petId: pet._id,
    tripId: trip._id,
    kind: 'report',
    requestId: 'report:' + trip._id,
    maxAttempts: 3,
    context: JSON.stringify({
      task: 'report',
      socialFacts,
      encounterIds: reportEncounters.map((e) => e._id),
      ...(isHomecomingContent(trip.contentVersion)
        ? {
            reportFormat: 'homecoming-v1',
            clock: { startedAt: trip.startedAt, dueAt: trip.dueAt },
            selectedMoment: selectedMoment
              ? {
                  id: selectedMoment._id,
                  sceneKey: selectedMoment.sceneKey,
                  actionId: selectedMoment.actionId,
                  outcome: selectedMoment.outcome,
                  description:
                    trip.language === 'zh'
                      ? selectedMoment.descriptionZh
                      : selectedMoment.description,
                  participants: selectedMoment.participants ?? [],
                  participantNote: 'NPC IDs describe fictional local visitors, never real players.',
                }
              : undefined,
            mission: trip.instruction,
            growth: trip.growth ?? { knowledge: 0, charm: 0, creativity: 0 },
            encounters: reportEncounters.map((e) => ({
              id: e._id,
              venue: petVenueLabel(e.venue, trip.language ?? 'en', trip.contentVersion),
              participantCount: e.participantPetNames.length,
            })),
          }
        : {}),
      language: trip.language ?? 'en',
      localTripStart: new Date(trip.startedAt + 8 * 3600_000).toISOString().slice(0, 16) + ' UTC+8',
      name: trip.launchName ?? pet.name,
      personality: trip.launchPersonality ?? pet.personality,
      moments: isHomecomingContent(trip.contentVersion)
        ? events.map((e) => ({
            id: e._id,
            step: e.step,
            actionId: e.actionId,
            outcome: e.outcome,
            sceneKey: e.sceneKey,
            venue: petVenueLabel(e.venue, trip.language ?? 'en', trip.contentVersion),
            description:
              (trip.language === 'zh' ? e.descriptionZh : e.description) ??
              petActionSummary(e.actionId, trip.language ?? 'en'),
            finds: e.grantedItemIds,
          }))
        : events
            .slice(-3)
            .map((e) => e.description ?? petActionSummary(e.actionId, trip.language ?? 'en')),
      actualFinds: lootIds.map((id) => PET_ITEM_BY_ID.get(id)?.nameEn),
      earnedCoins: trip.eventCoinReward,
      note: isHomecomingContent(trip.contentVersion)
        ? 'Return {title,text,eventIds}. Moments are ordered by their zero-based step. Do not reverse chronology or transfer an outcome/cause from one moment to another. A crash at an earlier racing game does not establish that a later paper-crown challenge crashed. Prefer reporting one selected moment without linking unrelated events by before/after/because. outcome=failed takes precedence over a generic description saying finished; it establishes no victory. Folding records do not establish eating, taste or an unrecorded number of dumplings. Short title (max 60 Unicode characters), 2-3 warm first-person sentences (max 360 Unicode characters), and IDs of the supplied moments supporting them. When selectedMoment is supplied, describe that exact moment and a feeling or modest personal reflection; omit secondary events rather than forcing a travel sequence into two sentences. Include its ID in eventIds; the postcard already depicts this saved event. Its NPC participants are fictional local visitors, not other players. Respond to the mission only as the saved facts support it; unfulfilled intentions are not accomplishments. Do not quote the private mission verbatim. Mention real-player encounters only from the provided encounters list; do not name other players in the report. No new purchases, rewards, places or participants. No activity occurred for missed windows. No markdown.'
        : 'Write a single opening sentence grounded in these facts. No activity occurred for missed windows.',
    }),
  });
}

/** Report-only fixtures copy recorded synthetic journeys; they never settle or reward a trip. */
export const seedAcceptanceReport = internalMutation({
  args: { sourceTripId: v.id('petTrips'), owner: v.string(), worldId: v.id('worlds') },
  handler: async (ctx, { sourceTripId, owner, worldId }) => {
    if (
      process.env.TTOWN_ENV !== 'development' ||
      process.env.TTOWN_LOCAL_PET_QA !== 'true' ||
      process.env.TTOWN_LOCAL_LLM_EVALUATION !== 'true'
    ) {
      throw new Error('Disposable local evaluation runtime required.');
    }
    const source = await ctx.db.get(sourceTripId);
    if (
      !source ||
      source.status !== 'settled' ||
      source.universityId !== THU_UNIVERSITY_ID ||
      !/^demo:[^:\s]{1,120}:local-ready-pet-[a-z0-9-]+@mails\.tsinghua\.edu\.cn$/.test(
        source.ownerTokenIdentifier,
      )
    ) {
      throw new Error('A settled synthetic acceptance pet journey is required.');
    }
    if (
      !/^demo:[^:\s]{1,120}:local-ready-report-fixture-[a-z0-9-]+@mails\.tsinghua\.edu\.cn$/.test(
        owner,
      )
    ) {
      throw new Error('A fresh synthetic report fixture owner is required.');
    }
    const [
      events,
      ownEncounter,
      guestEncounter,
      existingTrip,
      existingJob,
      pet,
      targetOwner,
      profile,
      world,
    ] = await Promise.all([
      ctx.db
        .query('petTripEvents')
        .withIndex('byTripStep', (q) => q.eq('tripId', sourceTripId))
        .take(13),
      ctx.db
        .query('petEncounters')
        .withIndex('byTrip', (q) => q.eq('tripId', sourceTripId))
        .first(),
      ctx.db
        .query('petEncounters')
        .withIndex('byCounterpartTrip', (q) => q.eq('counterpartTripId', sourceTripId))
        .first(),
      ctx.db
        .query('petTrips')
        .withIndex('byOwnerStarted', (q) => q.eq('ownerTokenIdentifier', owner))
        .first(),
      ctx.db
        .query('petModelJobs')
        .withIndex('byOwner', (q) => q.eq('ownerTokenIdentifier', owner))
        .first(),
      getPet(ctx, owner),
      getOwner(ctx, owner),
      ctx.db
        .query('studentProfiles')
        .withIndex('byTokenIdentifier', (q) => q.eq('tokenIdentifier', owner))
        .unique(),
      ctx.db
        .query('worldStatus')
        .withIndex('worldId', (q) => q.eq('worldId', worldId))
        .unique(),
    ]);
    if (
      events.length < 1 ||
      events.length > 12 ||
      events.some((event) => event.ownerTokenIdentifier !== source.ownerTokenIdentifier) ||
      ownEncounter ||
      guestEncounter ||
      source.narrativeEncounterIds?.length
    ) {
      throw new Error('Bounded owned events without any real-player encounters are required.');
    }
    if (
      source.postcard?.eventId &&
      !events.some((event) => event._id === source.postcard?.eventId)
    ) {
      throw new Error('The saved postcard must reference a supplied source event.');
    }
    if (
      existingTrip ||
      existingJob ||
      !pet ||
      !targetOwner ||
      !profile ||
      pet.ownerId !== targetOwner._id ||
      pet.adoptionStatus !== 'named' ||
      !pet.name.trim() ||
      pet.activeTripId ||
      pet.universityId !== THU_UNIVERSITY_ID ||
      targetOwner.universityId !== THU_UNIVERSITY_ID ||
      profile.universityId !== THU_UNIVERSITY_ID ||
      world?.universityId !== THU_UNIVERSITY_ID
    ) {
      throw new Error('Register a fresh named THU pet with no trips or model jobs first.');
    }
    const sourcePet = await ctx.db.get(source.petId);
    if (
      !sourcePet ||
      sourcePet.ownerTokenIdentifier !== source.ownerTokenIdentifier ||
      pet.species !== (source.launchSpecies ?? sourcePet.species)
    ) {
      throw new Error(
        'Source ownership and the destination pet species must match the saved journey.',
      );
    }
    const { _id: _sourceId, _creationTime: _sourceCreatedAt, ...savedTrip } = source;
    const tripId = await ctx.db.insert('petTrips', {
      ...savedTrip,
      ownerTokenIdentifier: owner,
      petId: pet._id,
      worldId,
      requestId: `report-fixture:${sourceTripId}`,
      narrativeStatus: 'pending',
      narrative: undefined,
      narrativeTitle: undefined,
      narrativeEventIds: undefined,
      narrativeEncounterIds: undefined,
      postcard: undefined,
      decisionJobId: undefined,
      scheduledStepId: undefined,
      scheduledFinalizeId: undefined,
      keepsakeAcquisitionId: undefined,
      reportReadAt: undefined,
    });
    const eventMapping: { sourceEventId: Id<'petTripEvents'>; eventId: Id<'petTripEvents'> }[] = [];
    for (const event of events) {
      const { _id, _creationTime, ...savedEvent } = event;
      const eventId = await ctx.db.insert('petTripEvents', {
        ...savedEvent,
        tripId,
        ownerTokenIdentifier: owner,
      });
      eventMapping.push({ sourceEventId: _id, eventId });
    }
    if (source.postcard) {
      const eventId = eventMapping.find(
        (item) => item.sourceEventId === source.postcard?.eventId,
      )?.eventId;
      await ctx.db.patch(tripId, { postcard: { ...source.postcard, eventId } });
    }
    const clonedTrip = (await ctx.db.get(tripId))!;
    const clonedEvents = await ctx.db
      .query('petTripEvents')
      .withIndex('byTripStep', (q) => q.eq('tripId', tripId))
      .collect();
    const jobId = await enqueueTripReport(ctx, clonedTrip, pet, clonedEvents);
    return { sourceTripId, tripId, jobId, eventMapping };
  },
});

export const finalizeTrip = internalMutation({
  args: { tripId: v.id('petTrips') },
  handler: async (ctx, args) => {
    const trip = await ctx.db.get(args.tripId);
    if (!trip || trip.status !== 'running') return null;
    const now = Date.now();
    if (now < trip.dueAt) {
      const scheduledFinalizeId = await ctx.scheduler.runAt(trip.dueAt, finalizeTripRef, {
        tripId: trip._id,
      });
      await ctx.db.patch(trip._id, { scheduledFinalizeId, updatedAt: now });
      return null;
    }
    await settleTrip(ctx, trip, now);
    return null;
  },
});

export const recoverTrips = internalMutation({
  args: { cursor: v.optional(v.string()) },
  handler: async (ctx, args) => {
    if (!isPetAdventureEnabled()) return null;
    const now = Date.now();
    for (const status of args.cursor ? [] : (['pending', 'running'] as const)) {
      const jobs = await ctx.db
        .query('petModelJobs')
        .withIndex('byStatusUpdated', (q) =>
          q
            .eq('status', status)
            .lt('updatedAt', now - (petTiming().timingProfile === 'local-5m' ? 30_000 : 120_000)),
        )
        .take(30);
      for (const job of jobs) await ctx.scheduler.runAfter(0, runModelRef, { jobId: job._id });
    }
    const running = await ctx.db
      .query('petTrips')
      .withIndex('byStatusDue', (q) => q.eq('status', 'running'))
      .paginate({ numItems: 50, cursor: args.cursor ?? null });
    for (const trip of running.page) {
      if (trip.dueAt <= now) {
        await ctx.scheduler.runAfter(0, finalizeTripRef, { tripId: trip._id });
        continue;
      }
      const nextOffset = tripOffsets(trip)[trip.nextStep];
      const recoveryDelay = trip.timingProfile === 'local-5m' ? 10_000 : 5 * 60 * 1000;
      if (nextOffset !== undefined && trip.startedAt + nextOffset <= now - recoveryDelay) {
        await ctx.scheduler.runAfter(0, runTripStepRef, {
          tripId: trip._id,
          step: trip.nextStep,
        });
      }
    }
    if (!running.isDone) {
      await ctx.scheduler.runAfter(
        0,
        makeFunctionReference<'mutation'>('petAdventure:recoverTrips'),
        {
          cursor: running.continueCursor,
        },
      );
    }
    return null;
  },
});

export const recoverLocalQaTrips = internalMutation({
  args: {},
  handler: async (ctx) => {
    if (petTiming().timingProfile !== 'local-5m') return null;
    await ctx.scheduler.runAfter(
      0,
      makeFunctionReference<'mutation'>('petAdventure:recoverTrips'),
      {},
    );
    return null;
  },
});

export const markReportRead = petMutation('markReportRead', {
  args: { tripId: v.id('petTrips'), requestId: requestIdValidator, ...identityArgs },
  handler: async (ctx, args) => {
    const actor = await requirePetActor(ctx, args);
    validateRequestId(args.requestId);
    const trip = await ctx.db.get(args.tripId);
    if (!trip || trip.ownerTokenIdentifier !== actor.tokenIdentifier || trip.status !== 'settled') {
      throw new ConvexError('Report not found.');
    }
    if (!trip.reportReadAt) await ctx.db.patch(trip._id, { reportReadAt: Date.now() });
    await recordQuestFact(ctx, actor.tokenIdentifier, 'report_read', String(trip._id));
    return { read: true };
  },
});

export const sendChatMessage = petMutation('sendChatMessage', {
  args: {
    sessionId: v.optional(v.id('petChatSessions')),
    tripId: v.optional(v.id('petTrips')),
    eventId: v.optional(v.id('petTripEvents')),
    language: v.optional(v.union(v.literal('en'), v.literal('zh'))),
    text: v.string(),
    requestId: requestIdValidator,
    ...identityArgs,
  },
  handler: async (ctx, args) => {
    const actor = await requirePetActor(ctx, args);
    const requestId = validateRequestId(args.requestId);
    const text = normalizePetText(args.text, 800);
    if (!text) throw new ConvexError('Write a message first.');
    const selectedTrip = args.tripId ? await ctx.db.get(args.tripId) : null;
    if (
      args.tripId &&
      (!selectedTrip || selectedTrip.ownerTokenIdentifier !== actor.tokenIdentifier)
    )
      throw new ConvexError('Trip not found.');
    const selectedEvent = args.eventId ? await ctx.db.get(args.eventId) : null;
    if (
      args.eventId &&
      (!selectedEvent || !selectedTrip || selectedEvent.tripId !== selectedTrip._id)
    )
      throw new ConvexError('Moment not found.');
    const duplicate = await ctx.db
      .query('petChatMessages')
      .withIndex('byOwnerRequest', (q) =>
        q.eq('ownerTokenIdentifier', actor.tokenIdentifier).eq('requestId', requestId),
      )
      .first();
    if (duplicate) {
      const previousSession = await ctx.db.get(duplicate.sessionId);
      if (
        duplicate.text !== text ||
        previousSession?.tripId !== args.tripId ||
        previousSession?.eventId !== args.eventId
      )
        throw new ConvexError('Request ID already used for another message.');
      return { sessionId: duplicate.sessionId };
    }
    const { pet } = await requireOwnerAndPet(ctx, actor.tokenIdentifier);
    if (pet.adoptionStatus !== 'named') throw new ConvexError('Name your pet before chatting.');
    const now = Date.now();
    const dayKeyUtc8 = utc8DayKey(now);
    const turns = await ctx.db
      .query('petChatTurns')
      .withIndex('byOwnerDay', (q) =>
        q.eq('ownerTokenIdentifier', actor.tokenIdentifier).eq('dayKeyUtc8', dayKeyUtc8),
      )
      .collect();
    if (turns.length >= PET_CHAT_DAILY_LIMIT) {
      throw new ConvexError('Your pet is resting after today’s chats. Try again tomorrow.');
    }
    if (turns.some((turn) => turn.status === 'pending'))
      throw new ConvexError('Your pet is still answering. Please wait a moment.');
    let session = args.sessionId ? await ctx.db.get(args.sessionId) : null;
    if (session && session.ownerTokenIdentifier !== actor.tokenIdentifier) {
      throw new ConvexError('Chat not found.');
    }
    if (session && (session.tripId !== args.tripId || session.eventId !== args.eventId)) {
      throw new ConvexError('This chat belongs to another moment. Open the matching conversation.');
    }
    if (!session) {
      session = await ctx.db
        .query('petChatSessions')
        .withIndex('byOwnerContext', (q) =>
          q
            .eq('ownerTokenIdentifier', actor.tokenIdentifier)
            .eq('tripId', args.tripId)
            .eq('eventId', args.eventId),
        )
        .order('desc')
        .first();
    }
    if (!session) {
      const sessionId = await ctx.db.insert('petChatSessions', {
        townId: 'ttown',
        ownerTokenIdentifier: actor.tokenIdentifier,
        petId: pet._id,
        title: normalizePetText(text, 32),
        tripId: args.tripId,
        eventId: args.eventId,
        createdAt: now,
        updatedAt: now,
      });
      session = (await ctx.db.get(sessionId))!;
    }
    const memories = await ctx.db
      .query('petMemories')
      .withIndex('byOwnerOccurred', (q) => q.eq('ownerTokenIdentifier', actor.tokenIdentifier))
      .order('desc')
      .take(3);
    const latestTrip = args.tripId
      ? await ctx.db.get(args.tripId)
      : await ctx.db
          .query('petTrips')
          .withIndex('byOwnerStarted', (q) => q.eq('ownerTokenIdentifier', actor.tokenIdentifier))
          .order('desc')
          .first();
    if (latestTrip && latestTrip.ownerTokenIdentifier !== actor.tokenIdentifier)
      throw new ConvexError('Trip not found.');
    await ctx.db.insert('petChatMessages', {
      townId: 'ttown',
      ownerTokenIdentifier: actor.tokenIdentifier,
      sessionId: session._id,
      author: 'owner',
      text,
      groundedMemoryIds: [],
      requestId,
      createdAt: now,
    });
    const history = await ctx.db
      .query('petChatMessages')
      .withIndex('bySession', (q) => q.eq('sessionId', session!._id))
      .order('desc')
      .take(12);
    const facts = latestTrip
      ? await ctx.db
          .query('petTripEvents')
          .withIndex('byTripStep', (q) => q.eq('tripId', latestTrip._id))
          .collect()
      : [];
    const encounters = latestTrip ? await visibleTripEncounters(ctx, latestTrip) : [];
    const socialFacts = await tripSocialFacts(
      ctx,
      latestTrip,
      pet,
      encounters,
      false,
      args.language,
    );
    await enqueueModel(ctx, {
      ownerTokenIdentifier: actor.tokenIdentifier,
      petId: pet._id,
      sessionId: session._id,
      tripId: latestTrip?._id,
      kind: 'chat',
      requestId,
      maxAttempts: 2,
      context: JSON.stringify({
        task: 'chat',
        socialFacts,
        encounterIds: encounters.map((e) => e._id),
        encounters: encounters.map((e) => ({
          venue: petVenueLabel(e.venue, args.language ?? 'en', latestTrip?.contentVersion),
          participants: e.participantPetNames,
          dialogue: e.dialogue,
        })),
        selectedMoment: selectedEvent
          ? {
              id: selectedEvent._id,
              venue: selectedEvent.venue,
              occurredAt: selectedEvent.occurredAt,
              description:
                args.language === 'zh' ? selectedEvent.descriptionZh : selectedEvent.description,
              action: selectedEvent.actionId,
              sceneKey: selectedEvent.sceneKey,
              npcParticipants: selectedEvent.participants ?? [],
              participantNote: 'NPC IDs are fictional local visitors, not other players.',
              finds: selectedEvent.grantedItemIds,
            }
          : null,
        language: args.language ?? (/[\u3400-\u9fff]/u.test(text) ? 'zh' : 'en'),
        pet: {
          name: pet.name,
          species: pet.species,
          personality: pet.personality,
          energy: pet.energy,
          mood: pet.mood,
        },
        memories: memories
          .filter((m) => !args.tripId || m.tripId === args.tripId || m.kind === 'preference')
          .map((m) => m.fact),
        conversation: (latestTrip?.narrativeEncounterIds?.some(
          (id) => !encounters.some((e) => e._id === id),
        )
          ? []
          : history.reverse()
        )
          .filter((m) => !m.encounterIds?.some((id) => !encounters.some((e) => e._id === id)))
          .filter((m) => m.author !== 'pet' || !contradictsPetSocialFacts(m.text, socialFacts))
          .map((m) => ({ speaker: m.author, text: m.text })),
        trip: latestTrip
          ? {
              status: latestTrip.status,
              mission: latestTrip.instruction,
              story: latestTrip.storyAdvanced,
              finds: latestTrip.lootGrantedItemIds,
              moments: facts.map(
                (e) =>
                  (args.language === 'zh' ? e.descriptionZh : e.description) ??
                  petActionSummary(e.actionId, args.language ?? 'en'),
              ),
            }
          : null,
      }),
    });
    await ctx.db.insert('petChatTurns', {
      townId: 'ttown',
      ownerTokenIdentifier: actor.tokenIdentifier,
      sessionId: session._id,
      requestId,
      dayKeyUtc8,
      status: 'pending',
      createdAt: now,
    });
    await ctx.db.patch(session._id, { updatedAt: now });
    return { sessionId: session._id };
  },
});

export const previewSpecies = query({
  args: { species: petSpeciesValidator },
  handler: async (_ctx, args) => PET_PRESETS[args.species],
});

export const catalogSummary = query({
  args: {},
  handler: async () => ({
    enabled: isPetAdventureEnabled(),
    collectibles: PET_COLLECTIBLES.length,
    discoverableCollectibles: DISCOVERABLE_PET_COLLECTIBLES.length,
    supplies: PET_SUPPLIES.length,
  }),
});
