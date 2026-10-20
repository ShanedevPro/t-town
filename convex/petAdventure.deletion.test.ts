import { convexTest } from 'convex-test';
import schema from './schema';
import { deletePetAdventureBatch } from './petAdventure/deletion';

const token = 'https://pet.test|user_delete_pet';

test('account deletion removes private pet data and anonymizes a shared encounter', async () => {
  const t = convexTest(schema, {
    './_generated/server.js': () => import('./_generated/server.js'),
  });
  const encounterId = await t.run(async (ctx) => {
    const now = 1_790_000_000_000;
    const ownerId = await ctx.db.insert('petOwners', {
      ownerTokenIdentifier: token,
      universityId: 'thu_town',
      coins: 100,
      reservedCoins: 0,
      starterGranted: true,
      pityEmptyTrips: 0,
      createdAt: now,
      updatedAt: now,
    });
    const petId = await ctx.db.insert('pets', {
      ownerTokenIdentifier: token,
      ownerId,
      universityId: 'thu_town',
      species: 'cat',
      adoptionStatus: 'named',
      name: 'Private Name',
      personality: 'Private preference',
      energy: 90,
      mood: 70,
      knowledge: 9,
      charm: 9,
      creativity: 12,
      level: 1,
      growthPoints: 0,
      publicEncounters: true,
      lastRecoveredAt: now,
      createdAt: now,
      updatedAt: now,
    });
    const tripId = await ctx.db.insert('petTrips', {
      ownerTokenIdentifier: token,
      requestId: 'delete-trip',
      petId,
      universityId: 'thu_town',
      status: 'settled',
      narrativeStatus: 'ready',
      contentVersion: 'pet-adventure-v1',
      rngSeed: 'delete-seed',
      instruction: 'Private trip note',
      spendCap: 0,
      reservedCoins: 0,
      spentCoins: 0,
      eventCoinReward: 0,
      coinEventPaid: false,
      packedSupplies: [],
      startEnergy: 100,
      startMood: 70,
      currentEnergy: 90,
      currentMood: 72,
      lootTargetCount: 0,
      lootGrantedItemIds: [],
      majorSetbackBudget: false,
      majorSetbackUsed: false,
      nextStep: 6,
      startedAt: now - 12 * 60 * 60 * 1000,
      dueAt: now,
      settledAt: now,
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.insert('petTripEvents', {
      tripId,
      ownerTokenIdentifier: token,
      step: 0,
      templateId: 'market_lantern_walk',
      venue: 'night_market',
      actionId: 'notice_market_lanterns',
      actionLabelKey: 'pet.actions.notice_market_lanterns',
      summaryKey: 'pet.summaries.notice_market_lanterns',
      energyDelta: -6,
      moodDelta: 2,
      coinReward: 0,
      coinCost: 0,
      itemCandidateIds: [],
      grantedItemIds: [],
      isMajorSetback: false,
      occurredAt: now,
      createdAt: now,
    });
    await ctx.db.insert('petInventories', {
      ownerTokenIdentifier: token,
      itemId: 'wdk-rice-ball',
      availableQuantity: 1,
      packedQuantity: 0,
      totalAcquired: 1,
      updatedAt: now,
    });
    await ctx.db.insert('petCoinLedger', {
      ownerTokenIdentifier: token,
      coinDelta: 100,
      reservedDelta: 0,
      balanceAfter: 100,
      reservedAfter: 0,
      reason: 'starter_grant',
      requestId: 'delete-coins',
      createdAt: now,
    });
    await ctx.db.insert('petMemories', {
      ownerTokenIdentifier: token,
      petId,
      tripId,
      kind: 'trip',
      fact: 'Private memory',
      tags: ['night_market'],
      importance: 5,
      occurredAt: now,
      createdAt: now,
    });
    const sessionId = await ctx.db.insert('petChatSessions', {
      ownerTokenIdentifier: token,
      petId,
      title: 'Private chat',
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.insert('petChatMessages', {
      ownerTokenIdentifier: token,
      sessionId,
      author: 'owner',
      text: 'Private message',
      groundedMemoryIds: [],
      requestId: 'delete-message',
      createdAt: now,
    });
    await ctx.db.insert('petChatTurns', {
      ownerTokenIdentifier: token,
      sessionId,
      requestId: 'delete-message',
      dayKeyUtc8: '2026-09-23',
      status: 'completed',
      createdAt: now,
    });
    await ctx.db.insert('petModelJobs', {
      ownerTokenIdentifier: token,
      petId,
      sessionId,
      kind: 'chat',
      requestId: 'pending-private',
      context: 'Private prompt and memories',
      status: 'running',
      attempts: 1,
      maxAttempts: 2,
      leaseUntil: now + 90_000,
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.insert('petRequests', {
      ownerTokenIdentifier: token,
      requestId: 'private-receipt',
      operation: 'sendChatMessage',
      fingerprint: 'Private message',
      result: { sessionId },
      createdAt: now,
    });
    return await ctx.db.insert('petEncounters', {
      tripId,
      counterpartTripId: tripId,
      ownerTokenIdentifier: token,
      counterpartOwnerTokenIdentifier: 'other-user',
      venue: 'night_market',
      participantPetNames: ['Private Name', 'Buddy'],
      dialogue: ['Private Name waved hello.'],
      occurredAt: now,
      counterpartDeleted: false,
      createdAt: now,
    });
  });

  for (let pass = 0; pass < 40; pass += 1) {
    const more = await t.run((ctx) => deletePetAdventureBatch(ctx, token));
    if (!more) break;
  }

  await t.run(async (ctx) => {
    for (const table of [
      'petOwners',
      'pets',
      'petInventories',
      'petTripEvents',
      'petTrips',
      'petMemories',
      'petChatSessions',
      'petChatMessages',
      'petChatTurns',
      'petCoinLedger',
      'petModelJobs',
      'petRequests',
    ] as const) {
      const rows = await ctx.db.query(table).collect();
      expect(
        rows.filter((row) => 'ownerTokenIdentifier' in row && row.ownerTokenIdentifier === token),
      ).toEqual([]);
    }
    expect(await ctx.db.get(encounterId)).toMatchObject({
      participantPetNames: ['Former pet', 'Buddy'],
      dialogue: ['Two pets shared a friendly moment.'],
      counterpartDeleted: true,
    });
  });
});
