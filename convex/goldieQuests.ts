import { ConvexError, v } from 'convex/values';
import { mutation, query, type MutationCtx, type QueryCtx } from './_generated/server';
import type { Id } from './_generated/dataModel';
import {
  campusIdentityArgValidators,
  requireInvitedCampusActor,
  type CampusIdentityArgs,
} from './campus/identity';
import { isPersonalCampusEnabled, requirePersonalCampusProfile } from './campus/personalMode';
import {
  assertQuestAccountAvailable,
  ensureQuestRecord,
  readQuestState,
  recordQuestFact,
} from './campus/goldieQuests';
import {
  GOLDIE_QUESTS,
  coreComplete,
  questComplete,
  recommendedQuest,
  type QuestId,
  type QuestReceipt,
} from '../shared/goldieQuests';
import { ensurePetWallet, adjustCoins, changeInventory } from './petAdventure/wallet';
import { getGoldiePosition } from '../data/goldiePosition';
import { isNearMetro } from '../data/petAdventure/game';
import { PET_ITEM_BY_ID } from '../data/petAdventure/catalog';
import { TOWN_TODAY_PAVILION } from '../data/townTodayPavilion';
import { CONVERSATION_DISTANCE } from './constants';

const identity = campusIdentityArgValidators;
const position = v.object({ x: v.number(), y: v.number() });
const arrival = { worldId: v.id('worlds'), reportedPosition: position };
async function actor(ctx: QueryCtx | MutationCtx, args: CampusIdentityArgs) {
  const user = await requireInvitedCampusActor(ctx, args);
  if (user.universityId !== 'thu_town')
    throw new ConvexError('Quests are available in THU Town only.');
  await requirePersonalCampusProfile(ctx.db, user.tokenIdentifier, 'thu_town');
  await assertQuestAccountAvailable(ctx, user.tokenIdentifier);
  return user;
}
function requestKey(value: string) {
  if (!value.trim() || value.length > 120) throw new ConvexError('A valid request ID is required.');
  return value;
}
async function campusPosition(
  ctx: MutationCtx,
  token: string,
  args: { worldId: Id<'worlds'>; reportedPosition: { x: number; y: number } },
) {
  const status = await ctx.db
    .query('worldStatus')
    .withIndex('worldId', (q) => q.eq('worldId', args.worldId))
    .unique();
  const world = await ctx.db.get(args.worldId);
  const map = await ctx.db
    .query('maps')
    .withIndex('worldId', (q) => q.eq('worldId', args.worldId))
    .unique();
  if (
    !status ||
    status.universityId !== 'thu_town' ||
    status.status === 'stoppedByDeveloper' ||
    !world ||
    !map
  )
    throw new ConvexError('Enter the open THU campus first.');
  // Personal-campus movement runs locally. Shared worlds use only stored positions.
  const point = isPersonalCampusEnabled()
    ? args.reportedPosition
    : world.players.find((p) => p.human === token)?.position;
  if (
    !point ||
    !Number.isFinite(point.x) ||
    !Number.isFinite(point.y) ||
    point.x < 0 ||
    point.y < 0 ||
    point.x >= map.width ||
    point.y >= map.height
  )
    throw new ConvexError('A valid campus position is required.');
  return { point, map };
}
async function requireGoldie(
  ctx: MutationCtx,
  token: string,
  args: { worldId: Id<'worlds'>; reportedPosition: { x: number; y: number } },
) {
  const { point, map } = await campusPosition(ctx, token, args);
  const target = getGoldiePosition(map, 'thu_town');
  if (!target || Math.hypot(point.x - target.x, point.y - target.y) > CONVERSATION_DISTANCE)
    throw new ConvexError('Walk closer to Goldie to collect your rewards.');
}
export const getState = query({
  args: identity,
  handler: async (ctx, args) => readQuestState(ctx, (await actor(ctx, args)).tokenIdentifier),
});
export const setPreferences = mutation({
  args: { ...identity, tracked: v.optional(v.string()), paused: v.optional(v.boolean()) },
  handler: async (ctx, args) => {
    const user = await actor(ctx, args);
    if (args.tracked !== undefined && !GOLDIE_QUESTS.some((q) => q.id === args.tracked))
      throw new ConvexError('Unknown quest.');
    const state = await ensureQuestRecord(ctx, user.tokenIdentifier);
    await ctx.db.patch(state._id, {
      ...(args.tracked !== undefined ? { tracked: args.tracked } : {}),
      ...(args.paused !== undefined ? { paused: args.paused } : {}),
      updatedAt: Date.now(),
    });
  },
});
export const acknowledgeIntroduction = mutation({
  args: {
    ...identity,
    kind: v.union(v.literal('companion'), v.literal('goldie')),
    worldId: v.optional(v.id('worlds')),
    reportedPosition: v.optional(position),
  },
  handler: async (ctx, args) => {
    const user = await actor(ctx, args);
    const state = await readQuestState(ctx, user.tokenIdentifier);
    if (args.kind === 'companion') {
      if (!state.companion) throw new ConvexError('Name your companion first.');
    } else {
      if (!args.worldId || !args.reportedPosition) throw new ConvexError('Walk closer to Goldie.');
      await requireGoldie(ctx, user.tokenIdentifier, {
        worldId: args.worldId,
        reportedPosition: args.reportedPosition,
      });
    }
    const record = await ensureQuestRecord(ctx, user.tokenIdentifier);
    const field = args.kind === 'companion' ? 'companionWelcomeSeenAt' : 'goldieWelcomeSeenAt';
    if (!record[field])
      await ctx.db.patch(record._id, { [field]: Date.now(), updatedAt: Date.now() });
    return await readQuestState(ctx, user.tokenIdentifier);
  },
});
export const recordVisit = mutation({
  args: {
    ...identity,
    ...arrival,
    kind: v.union(
      v.literal('position'),
      v.literal('goldie'),
      v.literal('pavilion_read'),
      v.literal('forum_read'),
    ),
  },
  handler: async (ctx, args) => {
    const user = await actor(ctx, args);
    const { point } = await campusPosition(ctx, user.tokenIdentifier, args);
    const state = await ensureQuestRecord(ctx, user.tokenIdentifier);
    if (!state.facts.some((f) => f.key === 'moved')) {
      if (
        state.lastPosition?.worldId === args.worldId &&
        Math.hypot(point.x - state.lastPosition.x, point.y - state.lastPosition.y) > 0.25
      ) {
        await recordQuestFact(ctx, user.tokenIdentifier, 'moved', String(args.worldId));
      } else if (!state.lastPosition || state.lastPosition.worldId !== args.worldId)
        await ctx.db.patch(state._id, { lastPosition: { ...point, worldId: args.worldId } });
    }
    if (args.kind === 'goldie') {
      await requireGoldie(ctx, user.tokenIdentifier, args);
      await recordQuestFact(ctx, user.tokenIdentifier, 'goldie_met', String(args.worldId));
    }
    if (args.kind === 'pavilion_read') {
      const current = await readQuestState(ctx, user.tokenIdentifier);
      const target = TOWN_TODAY_PAVILION.readingTile;
      if (
        !current.facts.includes('pet_named') ||
        Math.hypot(point.x - target.x, point.y - target.y) > 1.2
      )
        throw new ConvexError('Visit the pavilion after meeting your companion.');
      await recordQuestFact(ctx, user.tokenIdentifier, 'pavilion_read', String(args.worldId));
    }
    if (args.kind === 'forum_read')
      await recordQuestFact(ctx, user.tokenIdentifier, 'forum_read', 'signal-station:forum');
    return readQuestState(ctx, user.tokenIdentifier);
  },
});
export const claimRewards = mutation({
  args: { ...identity, ...arrival, questIds: v.array(v.string()), requestId: v.string() },
  handler: async (ctx, args): Promise<QuestReceipt> => {
    const user = await actor(ctx, args);
    requestKey(args.requestId);
    const ids = [...new Set(args.questIds)].sort();
    if (
      !ids.length ||
      ids.length > GOLDIE_QUESTS.length ||
      ids.some((id) => !GOLDIE_QUESTS.some((q) => q.id === id))
    )
      throw new ConvexError('Select valid quests.');
    const fingerprint = JSON.stringify(ids);
    const previous = await ctx.db
      .query('goldieQuestReceipts')
      .withIndex('byRequest', (q) =>
        q.eq('ownerTokenIdentifier', user.tokenIdentifier).eq('requestId', args.requestId),
      )
      .unique();
    if (previous) {
      if (previous.fingerprint !== fingerprint)
        throw new ConvexError('This request was used for different rewards.');
      return previous.result as QuestReceipt;
    }
    await requireGoldie(ctx, user.tokenIdentifier, args);
    const state = await readQuestState(ctx, user.tokenIdentifier);
    const selected = GOLDIE_QUESTS.filter((q) => ids.includes(q.id));
    if (selected.some((q) => !questComplete(q, state.facts)))
      throw new ConvexError('Finish each selected quest before claiming.');
    const unclaimed = selected.filter((q) => !state.claimed.includes(q.id));
    const now = Date.now();
    const receipt: QuestReceipt = {
      requestId: args.requestId,
      questIds: unclaimed.map((q) => q.id),
      coins: unclaimed.length * 10,
      items: [],
      claimedAt: now,
    };
    const owner = await ensurePetWallet(ctx, user.tokenIdentifier, user.universityId);
    for (const quest of unclaimed) {
      // A stable lifetime claim key is independent of request retries and content versions.
      const key = `goldie:quest:${quest.id}`;
      await adjustCoins(ctx, owner._id, {
        ownerTokenIdentifier: user.tokenIdentifier,
        coinDelta: 10,
        reservedDelta: 0,
        reason: 'quest_reward',
        requestId: key,
        now,
      });
      if (quest.item) {
        await changeInventory(ctx, {
          ownerTokenIdentifier: user.tokenIdentifier,
          itemId: quest.item,
          availableDelta: 1,
          packedDelta: 0,
          totalAcquiredDelta: 1,
          reason: 'quest_reward',
          requestId: key,
          now,
        });
        const line = receipt.items.find((item) => item.itemId === quest.item);
        if (line) line.quantity++;
        else receipt.items.push({ itemId: quest.item, quantity: 1 });
      }
    }
    const record = await ensureQuestRecord(ctx, user.tokenIdentifier);
    const claimed = [...new Set([...record.claimed, ...receipt.questIds])] as QuestId[];
    const advance =
      GOLDIE_QUESTS.some((q) => q.core && q.id === state.tracked) &&
      claimed.includes(state.tracked);
    await ctx.db.patch(record._id, {
      claimed,
      ...(advance ? { tracked: recommendedQuest({ ...state, claimed }) } : {}),
      updatedAt: now,
    });
    await ctx.db.insert('goldieQuestReceipts', {
      ownerTokenIdentifier: user.tokenIdentifier,
      universityId: user.universityId,
      requestId: args.requestId,
      fingerprint,
      result: receipt,
    });
    return receipt;
  },
});
export const graduate = mutation({
  args: { ...identity, ...arrival },
  handler: async (ctx, args) => {
    const user = await actor(ctx, args);
    const state = await readQuestState(ctx, user.tokenIdentifier);
    if (!coreComplete(state))
      throw new ConvexError('Complete and collect the four reporting-in quests first.');
    if (state.graduatedAt) return state.graduatedAt;
    await requireGoldie(ctx, user.tokenIdentifier, args);
    const record = await ensureQuestRecord(ctx, user.tokenIdentifier);
    const at = Date.now();
    await ctx.db.patch(record._id, { graduatedAt: at, paused: true, updatedAt: at });
    return at;
  },
});
export const getTravelPlan = query({
  args: identity,
  handler: async (ctx, args) => {
    const user = await actor(ctx, args);
    return ctx.db
      .query('goldieTravelPlans')
      .withIndex('byOwner', (q) =>
        q.eq('ownerTokenIdentifier', user.tokenIdentifier).eq('universityId', user.universityId),
      )
      .unique();
  },
});
export const saveTravelPlan = mutation({
  args: {
    ...identity,
    ...arrival,
    requestId: v.string(),
    expectedRevision: v.number(),
    instruction: v.string(),
    spendCap: v.number(),
    publicEncounters: v.boolean(),
    keepsakeAcquisitionId: v.optional(v.id('petItemAcquisitions')),
  },
  handler: async (ctx, args) => {
    const user = await actor(ctx, args);
    requestKey(args.requestId);
    const instruction = args.instruction.trim();
    if (
      !instruction ||
      Array.from(instruction).length > 300 ||
      ![0, 5, 10, 20].includes(args.spendCap)
    )
      throw new ConvexError('Enter a travel idea of 1–300 characters and a valid budget.');
    const current = await ctx.db
      .query('goldieTravelPlans')
      .withIndex('byOwner', (q) =>
        q.eq('ownerTokenIdentifier', user.tokenIdentifier).eq('universityId', user.universityId),
      )
      .unique();
    const fields = {
      instruction,
      spendCap: args.spendCap,
      publicEncounters: args.publicEncounters,
      keepsakeAcquisitionId: args.keepsakeAcquisitionId,
    };
    if (current?.requestId === args.requestId) {
      if (
        Object.entries(fields).some(([key, value]) => current[key as keyof typeof fields] !== value)
      )
        throw new ConvexError('This request was used for a different travel plan.');
      return current;
    }
    if ((current?.revision ?? 0) !== args.expectedRevision)
      throw new ConvexError(
        'Your travel plan changed in another tab. Review it before saving again.',
      );
    const { point } = await campusPosition(ctx, user.tokenIdentifier, args);
    if (!isNearMetro(point)) throw new ConvexError('Visit the metro to save your travel plan.');
    if (!(await readQuestState(ctx, user.tokenIdentifier)).facts.includes('pet_named'))
      throw new ConvexError('Name your companion first.');
    if (args.keepsakeAcquisitionId) {
      const item = await ctx.db.get(args.keepsakeAcquisitionId);
      if (
        !item ||
        item.ownerTokenIdentifier !== user.tokenIdentifier ||
        item.status !== 'available' ||
        !PET_ITEM_BY_ID.get(item.itemId)?.carryStoryline
      )
        throw new ConvexError('That keepsake is unavailable.');
    }
    const data = {
      ...fields,
      revision: (current?.revision ?? 0) + 1,
      updatedAt: Date.now(),
      requestId: args.requestId,
    };
    const id =
      current?._id ??
      (await ctx.db.insert('goldieTravelPlans', {
        ...data,
        ownerTokenIdentifier: user.tokenIdentifier,
        universityId: user.universityId,
      }));
    if (current) await ctx.db.patch(id, data);
    await recordQuestFact(ctx, user.tokenIdentifier, 'plan_saved', String(id));
    return (await ctx.db.get(id))!;
  },
});
