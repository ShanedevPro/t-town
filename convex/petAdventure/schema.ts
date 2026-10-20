import { defineTable } from 'convex/server';
import { v } from 'convex/values';

export const petSpeciesValidator = v.union(
  v.literal('cat'),
  v.literal('dog'),
  v.literal('fox'),
  v.literal('capybara'),
);

export const petTripStatusValidator = v.union(v.literal('running'), v.literal('settled'));

export const petNarrativeStatusValidator = v.union(
  v.literal('pending'),
  v.literal('ready'),
  v.literal('failed'),
);

export const petVenueValidator = v.union(
  v.literal('night_market'),
  v.literal('cafe'),
  v.literal('music_stage'),
  v.literal('arcade'),
  v.literal('bookshop'),
  v.literal('ai_community'),
);

const packedSupplyValidator = v.object({
  itemId: v.string(),
  quantity: v.number(),
});

export const petAdventureTables = {
  petModelJobs: defineTable({
    townId: v.optional(v.literal('ttown')),
    ownerTokenIdentifier: v.string(),
    petId: v.id('pets'),
    kind: v.union(
      v.literal('decision'),
      v.literal('chat'),
      v.literal('report'),
      v.literal('encounter'),
    ),
    tripId: v.optional(v.id('petTrips')),
    sessionId: v.optional(v.id('petChatSessions')),
    encounterId: v.optional(v.id('petEncounters')),
    step: v.optional(v.number()),
    requestId: v.string(),
    context: v.string(),
    choicesJson: v.optional(v.string()),
    status: v.union(
      v.literal('pending'),
      v.literal('running'),
      v.literal('completed'),
      v.literal('failed'),
    ),
    attempts: v.number(),
    runs: v.optional(v.number()),
    maxAttempts: v.number(),
    leaseUntil: v.number(),
    inputTokens: v.optional(v.number()),
    outputTokens: v.optional(v.number()),
    latencyMs: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('byOwner', ['ownerTokenIdentifier'])
    .index('byStatusUpdated', ['status', 'updatedAt'])
    .index('byRequest', ['ownerTokenIdentifier', 'requestId']),
  petRequests: defineTable({
    townId: v.optional(v.literal('ttown')),
    ownerTokenIdentifier: v.string(),
    requestId: v.string(),
    operation: v.string(),
    fingerprint: v.string(),
    result: v.any(),
    createdAt: v.number(),
  }).index('byOwnerRequest', ['ownerTokenIdentifier', 'requestId']),
  petOwners: defineTable({
    townId: v.optional(v.literal('ttown')),
    ownerTokenIdentifier: v.string(),
    universityId: v.string(),
    coins: v.number(),
    reservedCoins: v.number(),
    starterGranted: v.boolean(),
    pityEmptyTrips: v.number(),
    createdAt: v.number(),
    updatedAt: v.number(),
  }).index('byOwner', ['ownerTokenIdentifier']),

  pets: defineTable({
    townId: v.optional(v.literal('ttown')),
    ownerTokenIdentifier: v.string(),
    ownerId: v.id('petOwners'),
    universityId: v.string(),
    species: petSpeciesValidator,
    adoptionStatus: v.union(v.literal('revealed'), v.literal('named')),
    name: v.string(),
    personality: v.string(),
    energy: v.number(),
    mood: v.number(),
    knowledge: v.number(),
    charm: v.number(),
    creativity: v.number(),
    level: v.number(),
    growthPoints: v.number(),
    publicEncounters: v.boolean(),
    lastRecoveredAt: v.number(),
    activeTripId: v.optional(v.id('petTrips')),
    temporaryPenalty: v.optional(
      v.object({
        stat: v.union(v.literal('knowledge'), v.literal('charm'), v.literal('creativity')),
        amount: v.number(),
        expiresAt: v.number(),
      }),
    ),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('byOwner', ['ownerTokenIdentifier'])
    .index('byActiveTrip', ['activeTripId']),

  petInventories: defineTable({
    townId: v.optional(v.literal('ttown')),
    ownerTokenIdentifier: v.string(),
    itemId: v.string(),
    availableQuantity: v.number(),
    packedQuantity: v.number(),
    totalAcquired: v.number(),
    updatedAt: v.number(),
  })
    .index('byOwner', ['ownerTokenIdentifier'])
    .index('byOwnerItem', ['ownerTokenIdentifier', 'itemId']),

  petItemAcquisitions: defineTable({
    townId: v.optional(v.literal('ttown')),
    ownerTokenIdentifier: v.string(),
    itemId: v.string(),
    status: v.union(v.literal('available'), v.literal('packed'), v.literal('exchanged')),
    tripId: v.optional(v.id('petTrips')),
    sourceEventId: v.optional(v.id('petTripEvents')),
    acquiredAt: v.number(),
    exchangedAt: v.optional(v.number()),
  })
    .index('byOwner', ['ownerTokenIdentifier', 'acquiredAt'])
    .index('byOwnerItem', ['ownerTokenIdentifier', 'itemId', 'status'])
    .index('byOwnerItemAcquired', ['ownerTokenIdentifier', 'itemId', 'acquiredAt'])
    .index('byTrip', ['tripId']),

  petItemLedger: defineTable({
    townId: v.optional(v.literal('ttown')),
    ownerTokenIdentifier: v.string(),
    itemId: v.string(),
    availableDelta: v.number(),
    packedDelta: v.number(),
    reason: v.union(
      v.literal('starter_grant'),
      v.literal('quest_reward'),
      v.literal('trip_pack'),
      v.literal('trip_use'),
      v.literal('trip_return'),
      v.literal('trip_reward'),
      v.literal('purchase'),
      v.literal('home_use'),
      v.literal('exchange'),
    ),
    requestId: v.string(),
    tripId: v.optional(v.id('petTrips')),
    acquisitionId: v.optional(v.id('petItemAcquisitions')),
    createdAt: v.number(),
  })
    .index('byOwner', ['ownerTokenIdentifier', 'createdAt'])
    .index('byOwnerRequest', ['ownerTokenIdentifier', 'requestId']),

  petCoinLedger: defineTable({
    townId: v.optional(v.literal('ttown')),
    ownerTokenIdentifier: v.string(),
    coinDelta: v.number(),
    reservedDelta: v.number(),
    balanceAfter: v.number(),
    reservedAfter: v.number(),
    reason: v.union(
      v.literal('starter_grant'),
      v.literal('quest_reward'),
      v.literal('trip_reserve'),
      v.literal('trip_spend'),
      v.literal('trip_release'),
      v.literal('event_reward'),
      v.literal('purchase'),
      v.literal('item_exchange'),
    ),
    requestId: v.string(),
    tripId: v.optional(v.id('petTrips')),
    createdAt: v.number(),
  })
    .index('byOwner', ['ownerTokenIdentifier', 'createdAt'])
    .index('byOwnerRequest', ['ownerTokenIdentifier', 'requestId']),

  petTrips: defineTable({
    townId: v.optional(v.literal('ttown')),
    ownerTokenIdentifier: v.string(),
    requestId: v.string(),
    petId: v.id('pets'),
    universityId: v.string(),
    worldId: v.optional(v.id('worlds')),
    status: petTripStatusValidator,
    narrativeStatus: petNarrativeStatusValidator,
    contentVersion: v.string(),
    rngSeed: v.string(),
    launchPersonality: v.optional(v.string()),
    launchName: v.optional(v.string()),
    launchSpecies: v.optional(petSpeciesValidator),
    postcard: v.optional(
      v.object({
        selectionVersion: v.string(),
        mode: v.union(v.literal('illustration'), v.literal('map'), v.literal('none')),
        species: petSpeciesValidator,
        eventId: v.optional(v.id('petTripEvents')),
        sceneKey: v.optional(v.string()),
        assetId: v.optional(v.string()),
        assetVersion: v.optional(v.string()),
      }),
    ),
    launchAbilities: v.optional(
      v.object({ knowledge: v.number(), charm: v.number(), creativity: v.number() }),
    ),
    language: v.optional(v.union(v.literal('en'), v.literal('zh'))),
    narrative: v.optional(v.string()),
    narrativeTitle: v.optional(v.string()),
    narrativeEventIds: v.optional(v.array(v.string())),
    narrativeEncounterIds: v.optional(v.array(v.id('petEncounters'))),
    decisionJobId: v.optional(v.id('petModelJobs')),
    growth: v.optional(
      v.object({ knowledge: v.number(), charm: v.number(), creativity: v.number() }),
    ),
    instruction: v.string(),
    spendCap: v.number(),
    reservedCoins: v.number(),
    spentCoins: v.number(),
    eventCoinReward: v.number(),
    coinEventPaid: v.boolean(),
    packedSupplies: v.array(packedSupplyValidator),
    keepsakeAcquisitionId: v.optional(v.id('petItemAcquisitions')),
    startEnergy: v.number(),
    startMood: v.number(),
    currentEnergy: v.number(),
    currentMood: v.number(),
    lootTargetCount: v.number(),
    lootGrantedItemIds: v.array(v.string()),
    majorSetbackBudget: v.boolean(),
    majorSetbackUsed: v.boolean(),
    setbackPenalty: v.optional(
      v.object({
        stat: v.union(v.literal('knowledge'), v.literal('charm'), v.literal('creativity')),
        amount: v.number(),
      }),
    ),
    storyAdvanced: v.optional(v.string()),
    nextStep: v.number(),
    timingProfile: v.optional(v.union(v.literal('normal'), v.literal('local-5m'))),
    stepOffsetsMs: v.optional(v.array(v.number())),
    publicEncounters: v.optional(v.boolean()),
    startedAt: v.number(),
    dueAt: v.number(),
    settledAt: v.optional(v.number()),
    reportReadAt: v.optional(v.number()),
    scheduledStepId: v.optional(v.id('_scheduled_functions')),
    scheduledFinalizeId: v.optional(v.id('_scheduled_functions')),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('byOwnerStatus', ['ownerTokenIdentifier', 'status'])
    .index('byOwnerRequest', ['ownerTokenIdentifier', 'requestId'])
    .index('byOwnerStarted', ['ownerTokenIdentifier', 'startedAt'])
    .index('byStatusDue', ['status', 'dueAt'])
    .index('byPetStatus', ['petId', 'status']),

  petTripEvents: defineTable({
    townId: v.optional(v.literal('ttown')),
    tripId: v.id('petTrips'),
    ownerTokenIdentifier: v.string(),
    step: v.number(),
    templateId: v.string(),
    venue: petVenueValidator,
    actionId: v.string(),
    actionLabelKey: v.string(),
    summaryKey: v.string(),
    energyDelta: v.number(),
    moodDelta: v.number(),
    coinReward: v.number(),
    coinCost: v.number(),
    supplyUsedItemId: v.optional(v.string()),
    itemCandidateIds: v.array(v.string()),
    grantedItemIds: v.array(v.string()),
    storyId: v.optional(v.string()),
    isMajorSetback: v.boolean(),
    sceneKey: v.optional(v.string()),
    smallMishap: v.optional(v.boolean()),
    description: v.optional(v.string()),
    descriptionZh: v.optional(v.string()),
    outcome: v.optional(v.string()),
    participants: v.optional(v.array(v.string())),
    chapter: v.optional(v.number()),
    guaranteedItem: v.optional(v.string()),
    windowEndsAt: v.optional(v.number()),
    occurredAt: v.number(),
    createdAt: v.number(),
  })
    .index('byTripStep', ['tripId', 'step'])
    .index('byOwnerCreated', ['ownerTokenIdentifier', 'createdAt']),

  petEncounters: defineTable({
    townId: v.optional(v.literal('ttown')),
    tripId: v.id('petTrips'),
    counterpartTripId: v.id('petTrips'),
    ownerTokenIdentifier: v.string(),
    counterpartOwnerTokenIdentifier: v.optional(v.string()),
    venue: petVenueValidator,
    participantPetNames: v.array(v.string()),
    dialogue: v.array(v.string()),
    occurredAt: v.number(),
    counterpartDeleted: v.boolean(),
    createdAt: v.number(),
  })
    .index('byTrip', ['tripId', 'occurredAt'])
    .index('byCounterpartTrip', ['counterpartTripId', 'occurredAt'])
    .index('byOwner', ['ownerTokenIdentifier'])
    .index('byCounterpartOwner', ['counterpartOwnerTokenIdentifier']),

  petStoryProgress: defineTable({
    townId: v.optional(v.literal('ttown')),
    ownerTokenIdentifier: v.string(),
    storyId: v.string(),
    chapter: v.number(),
    completed: v.boolean(),
    lastTripId: v.id('petTrips'),
    updatedAt: v.number(),
  })
    .index('byOwner', ['ownerTokenIdentifier'])
    .index('byOwnerStory', ['ownerTokenIdentifier', 'storyId']),

  petMemories: defineTable({
    townId: v.optional(v.literal('ttown')),
    ownerTokenIdentifier: v.string(),
    petId: v.id('pets'),
    tripId: v.optional(v.id('petTrips')),
    kind: v.union(
      v.literal('trip'),
      v.literal('story'),
      v.literal('encounter'),
      v.literal('preference'),
    ),
    fact: v.string(),
    tags: v.array(v.string()),
    importance: v.number(),
    occurredAt: v.number(),
    createdAt: v.number(),
  })
    .index('byOwnerOccurred', ['ownerTokenIdentifier', 'occurredAt'])
    .index('byPetOccurred', ['petId', 'occurredAt']),

  petChatSessions: defineTable({
    townId: v.optional(v.literal('ttown')),
    ownerTokenIdentifier: v.string(),
    petId: v.id('pets'),
    title: v.string(),
    tripId: v.optional(v.id('petTrips')),
    eventId: v.optional(v.id('petTripEvents')),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('byOwnerUpdated', ['ownerTokenIdentifier', 'updatedAt'])
    .index('byOwnerContext', ['ownerTokenIdentifier', 'tripId', 'eventId', 'updatedAt']),

  petChatMessages: defineTable({
    townId: v.optional(v.literal('ttown')),
    ownerTokenIdentifier: v.string(),
    sessionId: v.id('petChatSessions'),
    author: v.union(v.literal('owner'), v.literal('pet')),
    text: v.string(),
    groundedMemoryIds: v.array(v.id('petMemories')),
    encounterIds: v.optional(v.array(v.id('petEncounters'))),
    requestId: v.string(),
    createdAt: v.number(),
  })
    .index('bySession', ['sessionId', 'createdAt'])
    .index('byOwnerRequest', ['ownerTokenIdentifier', 'requestId']),

  petChatTurns: defineTable({
    townId: v.optional(v.literal('ttown')),
    ownerTokenIdentifier: v.string(),
    sessionId: v.id('petChatSessions'),
    requestId: v.string(),
    dayKeyUtc8: v.string(),
    status: v.union(v.literal('pending'), v.literal('completed'), v.literal('failed')),
    createdAt: v.number(),
  })
    .index('byOwnerDay', ['ownerTokenIdentifier', 'dayKeyUtc8'])
    .index('byOwnerRequest', ['ownerTokenIdentifier', 'requestId'])
    .index('bySession', ['sessionId']),
};
