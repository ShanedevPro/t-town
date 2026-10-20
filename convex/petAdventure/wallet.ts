import { ConvexError } from 'convex/values';
import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx } from '../_generated/server';
export async function changeInventory(
  ctx: MutationCtx,
  args: {
    ownerTokenIdentifier: string;
    itemId: string;
    availableDelta: number;
    packedDelta: number;
    totalAcquiredDelta?: number;
    reason: Doc<'petItemLedger'>['reason'];
    requestId: string;
    tripId?: Id<'petTrips'>;
    acquisitionId?: Id<'petItemAcquisitions'>;
    now: number;
  },
) {
  const existingLedger = await ctx.db
    .query('petItemLedger')
    .withIndex('byOwnerRequest', (q) =>
      q.eq('ownerTokenIdentifier', args.ownerTokenIdentifier).eq('requestId', args.requestId),
    )
    .first();
  if (existingLedger) return;

  const inventory = await ctx.db
    .query('petInventories')
    .withIndex('byOwnerItem', (q) =>
      q.eq('ownerTokenIdentifier', args.ownerTokenIdentifier).eq('itemId', args.itemId),
    )
    .unique();
  const nextAvailable = (inventory?.availableQuantity ?? 0) + args.availableDelta;
  const nextPacked = (inventory?.packedQuantity ?? 0) + args.packedDelta;
  const nextTotal = (inventory?.totalAcquired ?? 0) + (args.totalAcquiredDelta ?? 0);
  if (nextAvailable < 0 || nextPacked < 0 || nextTotal < 0) {
    throw new ConvexError('Inventory changed while this action was being processed.');
  }
  if (inventory) {
    await ctx.db.patch(inventory._id, {
      availableQuantity: nextAvailable,
      packedQuantity: nextPacked,
      totalAcquired: nextTotal,
      updatedAt: args.now,
    });
  } else {
    await ctx.db.insert('petInventories', {
    townId: 'ttown',
      ownerTokenIdentifier: args.ownerTokenIdentifier,
      itemId: args.itemId,
      availableQuantity: nextAvailable,
      packedQuantity: nextPacked,
      totalAcquired: nextTotal,
      updatedAt: args.now,
    });
  }
  await ctx.db.insert('petItemLedger', {
    townId: 'ttown',
    ownerTokenIdentifier: args.ownerTokenIdentifier,
    itemId: args.itemId,
    availableDelta: args.availableDelta,
    packedDelta: args.packedDelta,
    reason: args.reason,
    requestId: args.requestId,
    tripId: args.tripId,
    acquisitionId: args.acquisitionId,
    createdAt: args.now,
  });
}

export async function adjustCoins(
  ctx: MutationCtx,
  ownerId: Id<'petOwners'>,
  args: {
    ownerTokenIdentifier: string;
    coinDelta: number;
    reservedDelta: number;
    reason: Doc<'petCoinLedger'>['reason'];
    requestId: string;
    tripId?: Id<'petTrips'>;
    now: number;
  },
) {
  const existing = await ctx.db
    .query('petCoinLedger')
    .withIndex('byOwnerRequest', (q) =>
      q.eq('ownerTokenIdentifier', args.ownerTokenIdentifier).eq('requestId', args.requestId),
    )
    .first();
  if (existing) return await ctx.db.get(ownerId);
  const owner = await ctx.db.get(ownerId);
  if (!owner) throw new ConvexError('Pet wallet was not found.');
  const coins = owner.coins + args.coinDelta;
  const reservedCoins = owner.reservedCoins + args.reservedDelta;
  if (coins < 0 || reservedCoins < 0 || reservedCoins > coins) {
    throw new ConvexError('Not enough available coins.');
  }
  await ctx.db.patch(ownerId, { coins, reservedCoins, updatedAt: args.now });
  await ctx.db.insert('petCoinLedger', {
    townId: 'ttown',
    ownerTokenIdentifier: args.ownerTokenIdentifier,
    coinDelta: args.coinDelta,
    reservedDelta: args.reservedDelta,
    balanceAfter: coins,
    reservedAfter: reservedCoins,
    reason: args.reason,
    requestId: args.requestId,
    tripId: args.tripId,
    createdAt: args.now,
  });
  return { ...owner, coins, reservedCoins };
}

export async function ensurePetWallet(ctx: MutationCtx, token: string, universityId: string) {
  const existing = await ctx.db
    .query('petOwners')
    .withIndex('byOwner', (q) => q.eq('ownerTokenIdentifier', token))
    .unique();
  if (existing) return existing;
  const now = Date.now();
  const id = await ctx.db.insert('petOwners', {
    townId: 'ttown',
    ownerTokenIdentifier: token,
    universityId,
    coins: 0,
    reservedCoins: 0,
    starterGranted: false,
    pityEmptyTrips: 0,
    createdAt: now,
    updatedAt: now,
  });
  return (await ctx.db.get(id))!;
}
