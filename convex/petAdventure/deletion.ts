import type { MutationCtx } from '../_generated/server';

const BATCH_SIZE = 24;

async function deleteRows(
  ctx: MutationCtx,
  rows: Array<{ _id: Parameters<typeof ctx.db.delete>[0] }>,
) {
  if (rows.length === 0) return false;
  for (const row of rows) await ctx.db.delete(row._id);
  return true;
}

export async function deletePetAdventureBatch(ctx: MutationCtx, ownerTokenIdentifier: string) {
  for (const table of [
    'goldieQuestReceipts',
    'goldieQuestProgress',
    'goldieTravelPlans',
  ] as const) {
    const rows = await ctx.db
      .query(table)
      .withIndex('byOwner', (q) => q.eq('ownerTokenIdentifier', ownerTokenIdentifier))
      .take(BATCH_SIZE);
    if (await deleteRows(ctx, rows)) return true;
  }
  const jobs = await ctx.db
    .query('petModelJobs')
    .withIndex('byOwner', (q) => q.eq('ownerTokenIdentifier', ownerTokenIdentifier))
    .take(BATCH_SIZE);
  if (await deleteRows(ctx, jobs)) return true;
  const receipts = await ctx.db
    .query('petRequests')
    .withIndex('byOwnerRequest', (q) => q.eq('ownerTokenIdentifier', ownerTokenIdentifier))
    .take(BATCH_SIZE);
  if (await deleteRows(ctx, receipts)) return true;
  const session = await ctx.db
    .query('petChatSessions')
    .withIndex('byOwnerUpdated', (q) => q.eq('ownerTokenIdentifier', ownerTokenIdentifier))
    .first();
  if (session) {
    const messages = await ctx.db
      .query('petChatMessages')
      .withIndex('bySession', (q) => q.eq('sessionId', session._id))
      .take(BATCH_SIZE);
    if (await deleteRows(ctx, messages)) return true;
    const turns = await ctx.db
      .query('petChatTurns')
      .withIndex('bySession', (q) => q.eq('sessionId', session._id))
      .take(BATCH_SIZE);
    if (await deleteRows(ctx, turns)) return true;
    await ctx.db.delete(session._id);
    return true;
  }

  const memories = await ctx.db
    .query('petMemories')
    .withIndex('byOwnerOccurred', (q) => q.eq('ownerTokenIdentifier', ownerTokenIdentifier))
    .take(BATCH_SIZE);
  if (await deleteRows(ctx, memories)) return true;

  const stories = await ctx.db
    .query('petStoryProgress')
    .withIndex('byOwner', (q) => q.eq('ownerTokenIdentifier', ownerTokenIdentifier))
    .take(BATCH_SIZE);
  if (await deleteRows(ctx, stories)) return true;

  const itemLedger = await ctx.db
    .query('petItemLedger')
    .withIndex('byOwner', (q) => q.eq('ownerTokenIdentifier', ownerTokenIdentifier))
    .take(BATCH_SIZE);
  if (await deleteRows(ctx, itemLedger)) return true;

  const coinLedger = await ctx.db
    .query('petCoinLedger')
    .withIndex('byOwner', (q) => q.eq('ownerTokenIdentifier', ownerTokenIdentifier))
    .take(BATCH_SIZE);
  if (await deleteRows(ctx, coinLedger)) return true;

  const acquisitions = await ctx.db
    .query('petItemAcquisitions')
    .withIndex('byOwner', (q) => q.eq('ownerTokenIdentifier', ownerTokenIdentifier))
    .take(BATCH_SIZE);
  if (await deleteRows(ctx, acquisitions)) return true;

  const inventory = await ctx.db
    .query('petInventories')
    .withIndex('byOwner', (q) => q.eq('ownerTokenIdentifier', ownerTokenIdentifier))
    .take(BATCH_SIZE);
  if (await deleteRows(ctx, inventory)) return true;

  const primaryEncounter = await ctx.db
    .query('petEncounters')
    .withIndex('byOwner', (q) => q.eq('ownerTokenIdentifier', ownerTokenIdentifier))
    .first();
  if (primaryEncounter) {
    await ctx.db.patch(primaryEncounter._id, {
      ownerTokenIdentifier: `deleted:${String(primaryEncounter._id)}`,
      participantPetNames: [
        'Former pet',
        primaryEncounter.participantPetNames[1] ?? 'A friendly pet',
      ],
      dialogue: ['Two pets shared a friendly moment.'],
      counterpartDeleted: true,
    });
    return true;
  }

  const counterpartEncounter = await ctx.db
    .query('petEncounters')
    .withIndex('byCounterpartOwner', (q) =>
      q.eq('counterpartOwnerTokenIdentifier', ownerTokenIdentifier),
    )
    .first();
  if (counterpartEncounter) {
    await ctx.db.patch(counterpartEncounter._id, {
      counterpartOwnerTokenIdentifier: undefined,
      participantPetNames: [
        counterpartEncounter.participantPetNames[0] ?? 'A friendly pet',
        'Former pet',
      ],
      dialogue: ['Two pets shared a friendly moment.'],
      counterpartDeleted: true,
    });
    return true;
  }

  const events = await ctx.db
    .query('petTripEvents')
    .withIndex('byOwnerCreated', (q) => q.eq('ownerTokenIdentifier', ownerTokenIdentifier))
    .take(BATCH_SIZE);
  if (await deleteRows(ctx, events)) return true;

  const trip = await ctx.db
    .query('petTrips')
    .withIndex('byOwnerStarted', (q) => q.eq('ownerTokenIdentifier', ownerTokenIdentifier))
    .first();
  if (trip) {
    if (trip.scheduledStepId) await ctx.scheduler.cancel(trip.scheduledStepId);
    if (trip.scheduledFinalizeId) await ctx.scheduler.cancel(trip.scheduledFinalizeId);
    await ctx.db.delete(trip._id);
    return true;
  }

  const pet = await ctx.db
    .query('pets')
    .withIndex('byOwner', (q) => q.eq('ownerTokenIdentifier', ownerTokenIdentifier))
    .first();
  if (pet) {
    await ctx.db.delete(pet._id);
    return true;
  }

  const owner = await ctx.db
    .query('petOwners')
    .withIndex('byOwner', (q) => q.eq('ownerTokenIdentifier', ownerTokenIdentifier))
    .first();
  if (owner) {
    await ctx.db.delete(owner._id);
    return true;
  }
  return false;
}
