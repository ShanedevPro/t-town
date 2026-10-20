import { seedAdmission } from '../tests/helpers/admission';
import { jest } from '@jest/globals';
import { convexTest } from 'convex-test';
import schema from './schema';
import { api, internal } from './_generated/api';
import type { Doc } from './_generated/dataModel';
import { NPC_CONVERSATION_MESSAGE_LIMIT } from './messages';
import { getGovernanceNpcDescriptionsForUniversity } from './campus/npcs';
import {
  AUTONOMOUS_AGENT_QUOTA_ROW_KEY,
  AUTONOMOUS_AGENT_QUOTA_TOKEN,
  autonomousAgentQuotaDateStamp,
} from './aiTown/autonomousAgentQuota';

const modules = {
  './_generated/server.js': () => import('./_generated/server.js'),
  './messages.ts': () => import('./messages'),
  './aiTown/agentQueries.ts': () => import('./aiTown/agentQueries'),
};
const previousEnv = process.env.TTOWN_ENV;
beforeEach(() => {
  process.env.TTOWN_ENV = 'development';
  jest.useFakeTimers().setSystemTime(new Date('2026-09-08T08:00:00Z'));
});
afterEach(() => jest.useRealTimers());
afterAll(() => {
  if (previousEnv === undefined) delete process.env.TTOWN_ENV;
  else process.env.TTOWN_ENV = previousEnv;
});

async function fixture(messageCount = 4) {
  const t = convexTest(schema, modules);
  const seeded = await t.run(async (ctx) => {
    await seedAdmission(ctx.db, 'test|spectator', 'spectator@mails.tsinghua.edu.cn');
    const engineId = await ctx.db.insert('engines', { running: false, generationNumber: 0 });
    const conversation: Doc<'worlds'>['conversations'][number] = {
      id: 'c:10',
      creator: 'p:0',
      created: Date.now(),
      numMessages: messageCount,
      isTyping: { playerId: 'p:1', messageUuid: 'pending', since: Date.now() },
      participants: [0, 1].map((i) => ({
        playerId: `p:${i}`,
        invited: Date.now(),
        status: { kind: 'participating' as const, started: Date.now() },
      })),
    };
    const worldId = await ctx.db.insert('worlds', {
      nextId: 20,
      players: [0, 1, 2].map((i) => ({
        id: `p:${i}`,
        position: { x: i, y: 1 },
        facing: { dx: 1, dy: 0 },
        speed: 0,
        lastInput: 0,
      })),
      agents: [0, 1].map((i) => ({ id: `a:${i}`, playerId: `p:${i}` })),
      conversations: [conversation],
    });
    const statusId = await ctx.db.insert('worldStatus', {
      worldId,
      engineId,
      universityId: 'thu_town',
      isDefault: true,
      status: 'inactive',
      lastViewed: Date.now(),
    });
    const descriptions = getGovernanceNpcDescriptionsForUniversity('thu_town').slice(0, 2);
    for (const [i, npc] of descriptions.entries()) {
      await ctx.db.insert('playerDescriptions', {
        worldId,
        playerId: `p:${i}`,
        name: npc.name,
        character: npc.character,
        description: npc.description,
        governanceRole: npc.role,
        universityId: 'thu_town',
      });
    }
    for (let i = 0; i < messageCount; i++) {
      jest.advanceTimersByTime(1);
      await ctx.db.insert('messages', {
        worldId,
        conversationId: conversation.id,
        author: `p:${i % 2}`,
        text: `Public line ${i}`,
        messageUuid: `line-${i}`,
      });
    }
    return { worldId, statusId, conversation };
  });
  const reader = t.withIdentity({
    subject: 'spectator',
    tokenIdentifier: 'test|spectator',
    email: 'spectator@mails.tsinghua.edu.cn',
    emailVerified: true,
  });
  const args = { worldId: seeded.worldId, conversationId: seeded.conversation.id };
  return { t, reader, args, ...seeded };
}

describe('read-only NPC conversations', () => {
  test('a student without a server avatar can watch both NPCs without changing data', async () => {
    const { t, reader, args } = await fixture();
    const before = await t.run((ctx) => ctx.db.get(args.worldId));
    const view = await reader.query(api.messages.npcConversation, args);
    expect(view?.status).toBe('active');
    expect(view?.participants.map((p) => p.name)).toEqual(['Tessa Hua', 'Theo Han']);
    expect(view?.messages.map((m) => m.text)).toEqual([
      'Public line 0',
      'Public line 1',
      'Public line 2',
      'Public line 3',
    ]);
    expect(view?.typingPlayerId).toBe('p:1');
    expect(await t.run((ctx) => ctx.db.get(args.worldId))).toEqual(before);
    expect(await t.run((ctx) => ctx.db.query('campusNpcChatSessions').collect())).toEqual([]);
    expect(await t.run((ctx) => ctx.db.query('campusUserDailyQuotas').collect())).toEqual([]);
    await expect(reader.query(api.messages.listMessages, args)).rejects.toThrow('not a member');
  });

  test('the same selection remains readable after the engine archives the conversation', async () => {
    const { t, reader, args, conversation } = await fixture();
    const before = await reader.query(api.messages.npcConversation, args);
    await t.run(async (ctx) => {
      await ctx.db.patch(args.worldId, { conversations: [] });
      await ctx.db.insert('archivedConversations', {
        worldId: args.worldId,
        id: conversation.id,
        creator: conversation.creator,
        created: conversation.created,
        ended: Date.now(),
        numMessages: conversation.numMessages,
        participants: conversation.participants.map((p) => p.playerId),
      });
    });
    const after = await reader.query(api.messages.npcConversation, args);
    expect(after?.status).toBe('ended');
    expect(after?.messages).toEqual(before?.messages);
    expect(after?.typingPlayerId).toBeNull();
  });

  test('requires authentication and rejects another campus world', async () => {
    const { t, reader, args, statusId } = await fixture();
    await expect(t.query(api.messages.npcConversation, args)).rejects.toThrow('Sign in');
    await t.run((ctx) => ctx.db.patch(statusId, { universityId: 'pku_town' }));
    await expect(reader.query(api.messages.npcConversation, args)).rejects.toThrow(
      'another university',
    );
  });

  test.each(['active', 'archived'])(
    'never exposes a human-containing %s conversation',
    async (kind) => {
      const { t, reader, args, conversation } = await fixture();
      await t.run(async (ctx) => {
        const world = (await ctx.db.get(args.worldId))!;
        await ctx.db.patch(args.worldId, {
          players: world.players.map((p) =>
            p.id === 'p:1' ? { ...p, human: 'private-student' } : p,
          ),
          ...(kind === 'archived' ? { conversations: [] } : {}),
        });
        if (kind === 'archived')
          await ctx.db.insert('archivedConversations', {
            worldId: args.worldId,
            id: conversation.id,
            creator: 'p:0',
            created: 1,
            ended: 2,
            numMessages: 4,
            participants: ['p:0', 'p:1'],
          });
      });
      expect(await reader.query(api.messages.npcConversation, args)).toBeNull();
    },
  );

  test('rejects unexpected message authors and foreign NPC descriptions', async () => {
    const { t, reader, args } = await fixture();
    const badMessage = await t.run((ctx) =>
      ctx.db.insert('messages', {
        ...args,
        author: 'p:2',
        text: 'Private student content',
        messageUuid: 'wrong-author',
      }),
    );
    expect(await reader.query(api.messages.npcConversation, args)).toBeNull();
    await t.run(async (ctx) => {
      await ctx.db.delete(badMessage);
      const description = await ctx.db.query('playerDescriptions').first();
      await ctx.db.patch(description!._id, { universityId: 'pku_town' });
    });
    expect(await reader.query(api.messages.npcConversation, args)).toBeNull();
  });

  test('bounds old transcripts and suppresses typing once the matching message arrives', async () => {
    const { t, reader, args } = await fixture(NPC_CONVERSATION_MESSAGE_LIMIT + 5);
    let view = await reader.query(api.messages.npcConversation, args);
    expect(view?.messages).toHaveLength(NPC_CONVERSATION_MESSAGE_LIMIT);
    expect(view?.messages[0].text).toBe('Public line 5');
    await t.run((ctx) =>
      ctx.db.insert('messages', {
        ...args,
        author: 'p:1',
        text: 'Finished typing',
        messageUuid: 'pending',
      }),
    );
    view = await reader.query(api.messages.npcConversation, args);
    expect(view?.typingPlayerId).toBeNull();
  });

  test('an exhausted budget stops partner selection and resets the next campus day', async () => {
    const { t, args } = await fixture();
    await t.run((ctx) =>
      ctx.db.insert('campusUserDailyQuotas', {
        universityId: 'thu_town',
        tokenIdentifier: AUTONOMOUS_AGENT_QUOTA_TOKEN,
        dateKey: AUTONOMOUS_AGENT_QUOTA_ROW_KEY,
        issuePublishAttempts: 200,
        issueDraftAttempts: 0,
        chatMessageAttempts: 0,
        lastChatMessageAt: autonomousAgentQuotaDateStamp(),
        createdAt: Date.now(),
        updatedAt: Date.now(),
      }),
    );
    const world = (await t.run((ctx) => ctx.db.get(args.worldId)))!;
    const candidateArgs = {
      worldId: args.worldId,
      now: Date.now(),
      player: world.players[0],
      otherFreePlayers: [world.players[1]],
    };
    expect(
      await t.query(internal.aiTown.agentQueries.findConversationCandidate, candidateArgs),
    ).toBeNull();
    expect(
      await t.query(internal.aiTown.agentQueries.findConversationCandidate, {
        ...candidateArgs,
        now: Date.now() + 86400_000,
      }),
    ).toBe('p:1');
  });
});
