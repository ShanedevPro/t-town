import { jest } from '@jest/globals';
import { makeFunctionReference } from 'convex/server';
import { convexTest } from 'convex-test';
import type { ActionCtx, MutationCtx } from '../_generated/server';
import type { Id } from '../_generated/dataModel';
import type { GameId } from '../aiTown/ids';
import schema from '../schema';
import { latestMemoryOfType, memoryScopeKey, searchMemories } from './memory';

const modules = {
  './_generated/server.js': () => import('../_generated/server.js'),
  './agent/memory.ts': () => import('./memory'),
};

const rankAndTouchMemoriesRef = makeFunctionReference<
  'mutation',
  {
    worldId: Id<'worlds'>;
    playerId: string;
    candidates: Array<{ _id: Id<'memoryEmbeddings'>; _score: number }>;
    n: number;
  },
  Array<{ memory: { playerId: string; description: string }; overallScore: number }>
>('agent/memory:rankAndTouchMemories');

const deleteLegacyUnscopedMemoryRef = makeFunctionReference<
  'mutation',
  {
    phase: 'memories' | 'embeddings';
    cursor: number | null;
    scheduleNext?: boolean;
  },
  { phase: 'memories' | 'embeddings'; cursor: number | null; done: boolean }
>('agent/memory:deleteLegacyUnscopedMemory');

const collidingPlayerId = 'p:0' as GameId<'players'>;

describe('agent memory world isolation', () => {
  test('filters vector search by both world and colliding player ID', async () => {
    const worldId = 'world-a' as Id<'worlds'>;
    const eq = jest.fn().mockReturnThis();
    const vectorSearch = jest.fn(async (...args: unknown[]) => {
      const options = args[2] as {
        filter: (query: { eq: typeof eq }) => unknown;
      };
      options.filter({ eq });
      return [];
    });
    const runMutation = jest.fn(async () => []);

    await searchMemories(
      { vectorSearch, runMutation } as unknown as ActionCtx,
      worldId,
      collidingPlayerId,
      [0.1, 0.2],
      3,
    );

    expect(eq).toHaveBeenCalledWith('playerId', memoryScopeKey(worldId, collidingPlayerId));
    expect(runMutation).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ worldId, playerId: collidingPlayerId }),
    );
  });

  test('cannot rank or load memories from another world with the same player ID', async () => {
    const t = convexTest(schema, modules);
    const seeded = await t.run(async (ctx) => {
      const worldA = await insertWorld(ctx);
      const worldB = await insertWorld(ctx);
      const embeddingA = await ctx.db.insert('memoryEmbeddings', {
        playerId: memoryScopeKey(worldA, collidingPlayerId),
        embedding: [1, 0],
      });
      const embeddingA2 = await ctx.db.insert('memoryEmbeddings', {
        playerId: memoryScopeKey(worldA, collidingPlayerId),
        embedding: [0.9, 0.1],
      });
      const embeddingB = await ctx.db.insert('memoryEmbeddings', {
        playerId: memoryScopeKey(worldB, collidingPlayerId),
        embedding: [1, 0],
      });
      await insertConversationMemory(ctx, worldA, embeddingA, 'world-a memory', 1);
      await insertConversationMemory(ctx, worldA, embeddingA2, 'world-a recent memory', 2);
      await insertConversationMemory(ctx, worldB, embeddingB, 'world-b private memory', 9);
      return { worldA, worldB, embeddingA, embeddingA2, embeddingB };
    });

    const ranked = await t.mutation(rankAndTouchMemoriesRef, {
      worldId: seeded.worldA,
      playerId: collidingPlayerId,
      candidates: [
        { _id: seeded.embeddingB, _score: 1 },
        { _id: seeded.embeddingA, _score: 0.9 },
        { _id: seeded.embeddingA2, _score: 0.8 },
      ],
      n: 3,
    });
    expect(ranked.map(({ memory }) => memory.description)).toEqual(
      expect.arrayContaining(['world-a memory', 'world-a recent memory']),
    );
    expect(ranked.map(({ memory }) => memory.description)).not.toContain('world-b private memory');

    const latest = await t.run((ctx) =>
      latestMemoryOfType(ctx.db, seeded.worldA, collidingPlayerId, 'conversation'),
    );
    expect(latest?.playerId).toBe(memoryScopeKey(seeded.worldA, collidingPlayerId));
    expect(latest?.description).toBe('world-a recent memory');
  });

  test('deletes legacy rows in resumable bounded pages and is safe to rerun', async () => {
    const t = convexTest(schema, modules);
    const seeded = await t.run(async (ctx) => {
      const worldId = await insertWorld(ctx);
      const scopedEmbedding = await ctx.db.insert('memoryEmbeddings', {
        playerId: memoryScopeKey(worldId, collidingPlayerId),
        embedding: [1, 0],
      });
      await insertConversationMemory(ctx, worldId, scopedEmbedding, 'scoped', 1);
      for (let index = 0; index < 101; index += 1) {
        const legacyEmbedding = await ctx.db.insert('memoryEmbeddings', {
          playerId: collidingPlayerId,
          embedding: [0, index],
        });
        await ctx.db.insert('memories', {
          playerId: collidingPlayerId,
          embeddingId: legacyEmbedding,
          description: `legacy unscoped ${index}`,
          importance: 1,
          lastAccess: 1,
          data: { type: 'conversation', conversationId: 'c:0', playerIds: [] },
        });
      }
      return { worldId };
    });

    const firstMemoryPage = await t.mutation(deleteLegacyUnscopedMemoryRef, {
      phase: 'memories',
      cursor: null,
      scheduleNext: false,
    });
    expect(firstMemoryPage).toMatchObject({ phase: 'memories', done: false });
    const finalMemoryPage = await t.mutation(deleteLegacyUnscopedMemoryRef, {
      phase: firstMemoryPage.phase,
      cursor: firstMemoryPage.cursor,
      scheduleNext: false,
    });
    expect(finalMemoryPage).toMatchObject({ phase: 'embeddings', cursor: null, done: false });

    const firstEmbeddingPage = await t.mutation(deleteLegacyUnscopedMemoryRef, {
      phase: 'embeddings',
      cursor: null,
      scheduleNext: false,
    });
    expect(firstEmbeddingPage).toMatchObject({ phase: 'embeddings', done: false });
    await expect(
      t.mutation(deleteLegacyUnscopedMemoryRef, {
        phase: firstEmbeddingPage.phase,
        cursor: firstEmbeddingPage.cursor,
        scheduleNext: false,
      }),
    ).resolves.toMatchObject({ phase: 'embeddings', done: true });
    await expect(
      t.mutation(deleteLegacyUnscopedMemoryRef, {
        phase: 'memories',
        cursor: null,
        scheduleNext: false,
      }),
    ).resolves.toMatchObject({ phase: 'embeddings', done: false });

    const rows = await t.run(async (ctx) => ({
      memories: await ctx.db.query('memories').collect(),
      embeddings: await ctx.db.query('memoryEmbeddings').collect(),
    }));
    expect(rows.memories).toHaveLength(1);
    expect(rows.embeddings).toHaveLength(1);
    expect(rows.memories[0]).toMatchObject({
      playerId: memoryScopeKey(seeded.worldId, collidingPlayerId),
      description: 'scoped',
    });
    expect(rows.embeddings[0].playerId).toBe(memoryScopeKey(seeded.worldId, collidingPlayerId));
  });
});

async function insertWorld(ctx: Pick<MutationCtx, 'db'>) {
  return await ctx.db.insert('worlds', {
    nextId: 0,
    agents: [],
    players: [],
    conversations: [],
    historicalLocations: [],
  });
}

async function insertConversationMemory(
  ctx: Pick<MutationCtx, 'db'>,
  worldId: Id<'worlds'>,
  embeddingId: Id<'memoryEmbeddings'>,
  description: string,
  lastAccess: number,
) {
  await ctx.db.insert('memories', {
    playerId: memoryScopeKey(worldId, collidingPlayerId),
    embeddingId,
    description,
    importance: 1,
    lastAccess,
    data: { type: 'conversation', conversationId: 'c:0', playerIds: [] },
  });
}
