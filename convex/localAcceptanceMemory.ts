import { v } from 'convex/values';
import { makeFunctionReference } from 'convex/server';
import { internalAction, internalMutation, internalQuery } from './_generated/server';
import { assertLocalAcceptance } from './localAcceptance';
import { memoryScopeKey, rememberConversation, searchMemories } from './agent/memory';
import { ambientChatCompletion } from './agent/conversation';
import { fetchEmbedding, EMBEDDING_DIMENSION } from './util/llm';
import type { GameId } from './aiTown/ids';
const player = 'p:0' as GameId<'players'>;
export const fixture = internalMutation({
  args: { index: v.number(), language: v.union(v.literal('zh'), v.literal('en')) },
  handler: async (ctx, { index, language }) => {
    assertLocalAcceptance();
    if (!Number.isInteger(index) || index < 0 || index > 5)
      throw new Error('Six bounded memory cases only.');
    const now = Date.now();
    const worldId = await ctx.db.insert('worlds', {
      nextId: 100,
      historicalLocations: [],
      conversations: [],
      players: [0, 1].map((i) => ({
        id: `p:${i}`,
        lastInput: now,
        position: { x: i, y: 1 },
        facing: { dx: 0, dy: 1 },
        speed: 0,
      })),
      agents: [],
    });
    for (let i = 0; i < 2; i++)
      await ctx.db.insert('playerDescriptions', {
        worldId,
        playerId: `p:${i}`,
        name: `QA memory ${index}-${i}`,
        description: 'Synthetic local acceptance resident',
        character: 'f1',
      });
    await ctx.db.insert('archivedConversations', {
      worldId,
      id: 'c:0',
      creator: player,
      created: now - 60000,
      ended: now,
      numMessages: 2,
      participants: [player, 'p:1'],
    });
    await ctx.db.insert('participatedTogether', {
      worldId,
      conversationId: 'c:0',
      player1: player,
      player2: 'p:1',
      ended: now,
    });
    const texts =
      language === 'zh'
        ? [
            '我把最喜欢的书签叫作 Copper Lantern。它是在旧书店找到的。',
            '下次我们可以安静地读书，不需要替任何人承诺参加。',
          ]
        : [
            'My favorite bookmark is called Copper Lantern. I found it in the bookshop.',
            'We can read quietly another time. We cannot promise attendance for anyone else.',
          ];
    for (const [i, text] of texts.entries())
      await ctx.db.insert('messages', {
        worldId,
        conversationId: 'c:0',
        messageUuid: `qa-memory-${index}-${i}`,
        author: `p:${i}`,
        text,
      });
    // Synthetic past records exercise the real importance threshold, not a bypass.
    for (let i = 0; i < 60; i++) {
      const embeddingId = await ctx.db.insert('memoryEmbeddings', {
        playerId: memoryScopeKey(worldId, player),
        embedding: Array.from({ length: EMBEDDING_DIMENSION }, (_, j) => (j === 0 ? 1 : 0)),
      });
      await ctx.db.insert('memories', {
        playerId: memoryScopeKey(worldId, player),
        embeddingId,
        description:
          language === 'zh'
            ? `记录 ${i + 1}：我喜欢安静读书、旧书店和拍摄窗边光影。朋友可以自己选择是否参加。`
            : `Record ${i + 1}: I enjoy quiet reading, bookshops, and photographing window light. Friends choose whether to join.`,
        importance: 9,
        lastAccess: now,
        data: { type: 'conversation', conversationId: 'c:0', playerIds: ['p:1'] },
      });
    }
    return { worldId, language };
  },
});
export const evidence = internalQuery({
  args: { worldId: v.id('worlds') },
  handler: async (ctx, { worldId }) => {
    assertLocalAcceptance();
    const description = await ctx.db
      .query('playerDescriptions')
      .withIndex('worldId', (q) => q.eq('worldId', worldId).eq('playerId', player))
      .first();
    if (!description?.name.startsWith('QA memory '))
      throw new Error('Synthetic memory world required.');
    return await ctx.db
      .query('memories')
      .withIndex('playerId', (q) => q.eq('playerId', memoryScopeKey(worldId, player)))
      .collect();
  },
});
export const run = internalAction({
  args: { worldId: v.id('worlds'), language: v.union(v.literal('zh'), v.literal('en')) },
  handler: async (ctx, { worldId, language }): Promise<unknown> => {
    assertLocalAcceptance();
    await ctx.runQuery(makeFunctionReference<'query'>('localAcceptanceMemory:evidence'), {
      worldId,
    });
    const ambient = await ambientChatCompletion(ctx, worldId, player, true, {
      messages: [
        {
          role: 'system',
          content:
            'You are a fictional campus resident who enjoys reading. Respect others choosing whether to join. Reply in ' +
            (language === 'zh' ? 'Chinese.' : 'English.'),
        },
        {
          role: 'user',
          content:
            language === 'zh'
              ? '我想去旧书店安静看看，你呢？'
              : 'I want to browse quietly at the bookshop. How about you?',
        },
      ],
      modelPurpose: 'fast',
      max_tokens: 300,
    });
    const summary = await rememberConversation(
      ctx,
      worldId,
      'a:0' as GameId<'agents'>,
      player,
      'c:0' as GameId<'conversations'>,
    );
    const { embedding } = await fetchEmbedding(
      'What is the favorite bookmark called and where was it found?',
    );
    const recalled = await searchMemories(ctx, worldId, player, embedding, 5);
    const foreign = await searchMemories(ctx, worldId, 'p:1' as GameId<'players'>, embedding, 5);
    const evidence = await ctx.runQuery(
      makeFunctionReference<'query'>('localAcceptanceMemory:evidence'),
      { worldId },
    );
    return {
      ambient: ambient.content,
      summary,
      dimensions: embedding.length,
      recalled: recalled.map((x) => x.description),
      foreignMemoryCount: foreign.length,
      evidence,
    };
  },
});
