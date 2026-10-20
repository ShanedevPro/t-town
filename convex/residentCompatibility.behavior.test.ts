import { convexTest } from 'convex-test';
import schema from './schema';
import { internal } from './_generated/api';
const modules = {
  './_generated/server.js': () => import('./_generated/server.js'),
  './campusNpcChats.ts': () => import('./campusNpcChats'),
  './aiTown/agentQueries.ts': () => import('./aiTown/agentQueries'),
};

test('a retired private session rejects sends and late replies without overwriting its history', async () => {
  const t = convexTest(schema, modules);
  const { sessionId, turnId } = await t.run(async (ctx) => {
    const worldId = await ctx.db.insert('worlds', {
      nextId: 100,
      agents: [],
      players: [],
      conversations: [],
    });
    const sessionId = await ctx.db.insert('campusNpcChatSessions', {
      worldId,
      universityId: 'thu_town',
      studentToken: 'alice',
      npcRole: 'President',
      targetPlayerId: 'p:0',
      status: 'active',
      createdAt: 1,
      updatedAt: 1,
    });
    await ctx.db.insert('campusNpcChatMessages', {
      sessionId,
      worldId,
      universityId: 'thu_town',
      author: 'npc',
      authorName: 'Historical President',
      text: 'Historical fact',
      createdAt: 1,
    });
    const turnId = await ctx.db.insert('campusNpcChatTurns', {
      sessionId,
      worldId,
      universityId: 'thu_town',
      studentToken: 'alice',
      requestId: 'old',
      studentText: 'hello',
      status: 'pending',
      createdAt: 2,
      updatedAt: 2,
    });
    return { sessionId, turnId };
  });
  await expect(
    t.mutation(internal.campusNpcChats.prepareStudentTurn, {
      sessionId,
      studentToken: 'alice',
      universityId: 'thu_town',
      requestId: 'new',
      text: 'hi',
    }),
  ).rejects.toThrow('CHARACTER_RETIRED');
  await expect(
    t.mutation(internal.campusNpcChats.completeStudentTurn, {
      turnId,
      studentToken: 'alice',
      universityId: 'thu_town',
      text: 'late reply',
      endConversation: false,
    }),
  ).rejects.toThrow('CHARACTER_RETIRED');
  const rows = await t.run((ctx) => ctx.db.query('campusNpcChatMessages').collect());
  expect(rows).toHaveLength(1);
  expect(rows[0].authorName).toBe('Historical President');
  expect(await t.run((ctx) => ctx.db.query('campusUserDailyQuotas').collect())).toEqual([]);
});

test('retired map agents cannot append a late model response', async () => {
  const t = convexTest(schema, modules);
  const worldId = await t.run((ctx) =>
    ctx.db.insert('worlds', { nextId: 100, agents: [], players: [], conversations: [] }),
  );
  await t.mutation(internal.aiTown.agentQueries.agentSendMessage, {
    worldId,
    conversationId: 'c:1',
    agentId: 'a:1',
    playerId: 'p:1',
    text: 'late',
    messageUuid: 'old',
    leaveConversation: false,
    operationId: 'op:1',
  });
  expect(await t.run((ctx) => ctx.db.query('messages').collect())).toEqual([]);
  expect(await t.run((ctx) => ctx.db.query('inputs').collect())).toEqual([]);
});
