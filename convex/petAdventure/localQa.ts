import { v } from 'convex/values';
import { internalAction, internalMutation, internalQuery } from '../_generated/server';
import { makeFunctionReference } from 'convex/server';
import { fetchEmbedding, chatCompletion } from '../util/llm';
import { searchMemories } from '../agent/memory';
import { GameId } from '../aiTown/ids';
import { petTiming } from '../../data/petAdventure/timing';
import { PET_PRESETS, petSpecies } from '../../data/petAdventure/game';
import { DISCOVERABLE_PET_COLLECTIBLES } from '../../data/petAdventure/catalog';

/** A single bounded artwork fixture, in an explicitly isolated accelerated save only. */
export const preparationKeepsake = internalMutation({
  args: {},
  handler: async (ctx) => {
    if (petTiming().timingProfile !== 'local-5m' || process.env.TTOWN_LOCAL_PET_QA !== 'true')
      throw new Error('Only isolated local QA may create fixtures.');
    const ownerTokenIdentifier = 'demo:pet-acceptance-7@mails.tsinghua.edu.cn';
    const itemId = 'wdk-idea-napkin';
    const existing = await ctx.db
      .query('petItemAcquisitions')
      .withIndex('byOwnerItem', (q) =>
        q.eq('ownerTokenIdentifier', ownerTokenIdentifier).eq('itemId', itemId),
      )
      .first();
    if (existing) return existing._id;
    const pet = await ctx.db
      .query('pets')
      .withIndex('byOwner', (q) => q.eq('ownerTokenIdentifier', ownerTokenIdentifier))
      .unique();
    if (!pet || pet.activeTripId) throw new Error('Prepare the visual QA pet first.');
    const acquiredAt = Date.now();
    const acquisitionId = await ctx.db.insert('petItemAcquisitions', {
      ownerTokenIdentifier,
      itemId,
      status: 'available',
      acquiredAt,
    });
    await ctx.db.insert('petInventories', {
      ownerTokenIdentifier,
      itemId,
      availableQuantity: 1,
      packedQuantity: 0,
      totalAcquired: 1,
      updatedAt: acquiredAt,
    });
    await ctx.db.insert('petItemLedger', {
      ownerTokenIdentifier,
      itemId,
      availableDelta: 1,
      packedDelta: 0,
      reason: 'starter_grant',
      requestId: 'reference-qa-keepsake',
      acquisitionId,
      createdAt: acquiredAt,
    });
    return acquisitionId;
  },
});

export const preparationEvidence = internalQuery({
  args: {},
  handler: async (ctx) => {
    if (petTiming().timingProfile !== 'local-5m' || process.env.TTOWN_LOCAL_PET_QA !== 'true')
      throw new Error('Only isolated local QA may inspect fixtures.');
    const ownerTokenIdentifier = 'demo:pet-acceptance-6@mails.tsinghua.edu.cn';
    const trip = await ctx.db
      .query('petTrips')
      .withIndex('byOwnerStarted', (q) => q.eq('ownerTokenIdentifier', ownerTokenIdentifier))
      .order('desc')
      .first();
    const ledger = await ctx.db
      .query('petCoinLedger')
      .withIndex('byOwner', (q) => q.eq('ownerTokenIdentifier', ownerTokenIdentifier))
      .collect();
    const jobs = await ctx.db
      .query('petModelJobs')
      .withIndex('byOwner', (q) => q.eq('ownerTokenIdentifier', ownerTokenIdentifier))
      .collect();
    return {
      trip,
      ledger,
      decisions: jobs
        .filter((job) => job.tripId === trip?._id && job.kind === 'decision')
        .map((job) => ({
          status: job.status,
          attempts: job.attempts,
          step: job.step,
          context: job.context,
        })),
    };
  },
});

/** Read-only delivery proof, bounded to the eight newly created acceptance owners. */
export const deliveryEvidence = internalQuery({
  args: { caseIndex: v.number() },
  handler: async (ctx, { caseIndex }) => {
    if (
      petTiming().timingProfile !== 'local-5m' ||
      process.env.TTOWN_LOCAL_PET_QA !== 'true' ||
      !Number.isInteger(caseIndex) ||
      caseIndex < 8 ||
      caseIndex > 15
    )
      throw new Error('Only bounded isolated acceptance owners.');
    const owner = `demo:pet-acceptance-${caseIndex}@mails.tsinghua.edu.cn`;
    const trips = await ctx.db
      .query('petTrips')
      .withIndex('byOwnerStarted', (q) => q.eq('ownerTokenIdentifier', owner))
      .collect();
    const coins = await ctx.db
      .query('petCoinLedger')
      .withIndex('byOwner', (q) => q.eq('ownerTokenIdentifier', owner))
      .collect();
    const items = await ctx.db
      .query('petItemLedger')
      .withIndex('byOwner', (q) => q.eq('ownerTokenIdentifier', owner))
      .collect();
    const jobs = await ctx.db
      .query('petModelJobs')
      .withIndex('byOwner', (q) => q.eq('ownerTokenIdentifier', owner))
      .collect();
    return {
      trips,
      coins,
      items,
      decisions: jobs
        .filter((j) => trips.some((t) => t._id === j.tripId) && j.kind === 'decision')
        .map((j) => ({ tripId: j.tripId, status: j.status, step: j.step, context: j.context })),
    };
  },
});

/** Bounded failure/recovery fixture for the dedicated preparation QA owner only. */
export const largeCollection = internalMutation({
  args: {},
  handler: async (ctx) => {
    if (petTiming().timingProfile !== 'local-5m' || process.env.TTOWN_LOCAL_PET_QA !== 'true')
      throw new Error('Only isolated local QA may create fixtures.');
    const ownerTokenIdentifier = 'demo:pet-acceptance-13@mails.tsinghua.edu.cn';
    for (const item of DISCOVERABLE_PET_COLLECTIBLES.slice(0, 30)) {
      const existing = await ctx.db
        .query('petInventories')
        .withIndex('byOwnerItem', (q) =>
          q.eq('ownerTokenIdentifier', ownerTokenIdentifier).eq('itemId', item.id),
        )
        .unique();
      if (existing) continue;
      const now = Date.now();
      const acquisitionId = await ctx.db.insert('petItemAcquisitions', {
        ownerTokenIdentifier,
        itemId: item.id,
        status: 'available',
        acquiredAt: now,
      });
      await ctx.db.insert('petInventories', {
        ownerTokenIdentifier,
        itemId: item.id,
        availableQuantity: 1,
        packedQuantity: 0,
        totalAcquired: 1,
        updatedAt: now,
      });
      await ctx.db.insert('petItemLedger', {
        ownerTokenIdentifier,
        itemId: item.id,
        availableDelta: 1,
        packedDelta: 0,
        reason: 'starter_grant',
        requestId: `delivery-qa-large:${item.id}`,
        acquisitionId,
        createdAt: now,
      });
    }
    return {
      owner: ownerTokenIdentifier,
      purpose: 'Large collection visual fixture, not journey rewards.',
    };
  },
});

/** Bounded failure/recovery fixture for the dedicated preparation QA owner only. */
export const preparationFailureFixture = internalMutation({
  args: { restore: v.boolean() },
  handler: async (ctx, { restore }) => {
    if (petTiming().timingProfile !== 'local-5m' || process.env.TTOWN_LOCAL_PET_QA !== 'true')
      throw new Error('Only isolated local QA may create fixtures.');
    const pet = await ctx.db
      .query('pets')
      .withIndex('byOwner', (q) =>
        q.eq('ownerTokenIdentifier', 'demo:pet-acceptance-7@mails.tsinghua.edu.cn'),
      )
      .unique();
    if (!pet || pet.activeTripId) throw new Error('Only the idle visual QA pet can be changed.');
    await ctx.db.patch(pet._id, { energy: restore ? 100 : 19, lastRecoveredAt: Date.now() });
  },
});

/** Admin-only, accelerated-database-only fixtures. Never touch real/review owners. */
export const prepare = internalMutation({
  args: { caseIndex: v.number(), configurePet: v.optional(v.boolean()) },
  handler: async (ctx, { caseIndex, configurePet }) => {
    if (
      petTiming().timingProfile !== 'local-5m' ||
      process.env.TTOWN_ALLOW_SIMULATED_IDENTITY !== 'true'
    )
      throw new Error('Only isolated local QA may create fixtures.');
    if (
      !Number.isInteger(caseIndex) ||
      caseIndex < 0 ||
      (caseIndex > 21 && (caseIndex < 30 || caseIndex > 35) && (caseIndex < 40 || caseIndex > 43))
    )
      throw new Error('Unknown bounded QA case.');
    const email = `pet-acceptance-${caseIndex}@mails.tsinghua.edu.cn`;
    const owner = `demo:${email}`;
    const species =
      caseIndex >= 40
        ? (['capybara', 'cat', 'dog', 'fox'] as const)[caseIndex - 40]
        : caseIndex === 30 || caseIndex === 31
        ? 'capybara'
        : petSpecies[caseIndex >= 16 ? (caseIndex - 16) % 4 : Math.floor((caseIndex % 8) / 2)];
    const language = caseIndex % 2 ? 'zh' : 'en';
    const profile = await ctx.db
      .query('studentProfiles')
      .withIndex('byTokenIdentifierUniversityId', (q) =>
        q.eq('tokenIdentifier', owner).eq('universityId', 'thu_town'),
      )
      .unique();
    if (!profile)
      await ctx.db.insert('studentProfiles', {
        tokenIdentifier: owner,
        universityId: 'thu_town',
        nickname: `Pet QA ${caseIndex}`,
        avatar: 'f1',
        entryYear: 2026,
        studentStage: 'undergraduate',
        schoolOrDepartment: 'Computer Science',
        residentialCollege: '',
        disciplineFaction: 'engineering_information',
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });
    if (configurePet) {
      const pet = await ctx.db
        .query('pets')
        .withIndex('byOwner', (q) => q.eq('ownerTokenIdentifier', owner))
        .unique();
      const trip = await ctx.db
        .query('petTrips')
        .withIndex('byOwnerStarted', (q) => q.eq('ownerTokenIdentifier', owner))
        .first();
      if (!pet || pet.activeTripId || trip)
        throw new Error('Only fresh QA pets may receive a species fixture.');
      const preset = PET_PRESETS[species];
      await ctx.db.patch(pet._id, {
        species,
        name: language === 'zh' ? preset.defaultName : preset.defaultNameEn,
        personality: language === 'zh' ? preset.personality : preset.personalityEn,
        ...preset.stats,
      });
    }
    const status = await ctx.db
      .query('worldStatus')
      .withIndex('byUniversityId', (q) => q.eq('universityId', 'thu_town'))
      .first();
    if (!status || status.universityId !== 'thu_town')
      throw new Error('Initialize the local THU world first.');
    return { email, owner, species, language, worldId: status.worldId };
  },
});

/** Real embedding storage/retrieval probe, isolated from all actual player memories. */
export const verifyMemoryRoundTrip = internalAction({
  args: {},
  handler: async (
    ctx,
  ): Promise<{ dimensions: number; retrieved: boolean; isolated: boolean; reply: string }> => {
    if (petTiming().timingProfile !== 'local-5m' || process.env.TTOWN_LOCAL_PET_QA !== 'true')
      throw new Error('Only isolated local QA may run the memory check.');
    const fixture = await ctx.runMutation(
      makeFunctionReference<'mutation'>('petAdventure/localQa:prepare'),
      { caseIndex: 7 },
    );
    const playerId = 'p:900007' as GameId<'players'>;
    const description =
      'QA memory: My favorite bookmark is named Copper Lantern, and I found it in the bookshop.';
    const { embedding } = await fetchEmbedding(description);
    await ctx.runMutation(makeFunctionReference<'mutation'>('agent/memory:insertMemory'), {
      worldId: fixture.worldId,
      agentId: 'a:900007',
      playerId,
      description,
      importance: 5,
      lastAccess: Date.now(),
      data: { type: 'reflection', relatedMemoryIds: [] },
      embedding,
    });
    const { embedding: query } = await fetchEmbedding('What is the name of my favorite bookmark?');
    const memories = await searchMemories(ctx, fixture.worldId, playerId, query, 1);
    const other = await searchMemories(
      ctx,
      fixture.worldId,
      'p:900008' as GameId<'players'>,
      query,
      1,
    );
    if (!memories.some((m) => m.description === description) || other.length)
      throw new Error('Memory retrieval or player isolation failed.');
    const { content } = await chatCompletion({
      modelPurpose: 'fast',
      max_tokens: 100,
      timeoutMs: 30000,
      messages: [
        {
          role: 'system',
          content:
            'Answer briefly using only these recorded memories: ' +
            JSON.stringify(memories.map((m) => m.description)),
        },
        { role: 'user', content: 'What is my favorite bookmark called, and where did I find it?' },
      ],
    });
    if (!content.includes('Copper Lantern') || !/bookshop/i.test(content))
      throw new Error('Reply did not preserve the retrieved memory fact.');
    return { dimensions: embedding.length, retrieved: true, isolated: true, reply: content };
  },
});
