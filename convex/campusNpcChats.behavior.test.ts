import { campusResidents } from '../data/campusResidents';
import { convexTest } from 'convex-test';
import type { MutationCtx } from './_generated/server';
import schema from './schema';
import { internal } from './_generated/api';
import { reactivateReusableEndedEmptySession } from './campusNpcChats';

const modules = {
  './_generated/server.js': () => import('./_generated/server.js'),
  './campusNpcChats.ts': () => import('./campusNpcChats'),
};

describe('private NPC session lifecycle', () => {
  test.each(campusResidents.map((resident) => resident.key))(
    'commits emotion for %s, retaining legacy records and deduplicating retries',
    async (role) => {
      const t = convexTest(schema, modules);
      const worldId = await insertWorld(t);
      const { sessionId, turnId } = await t.run(async (ctx) => {
        const sessionId = await ctx.db.insert('campusNpcChatSessions', {
          townId: 'ttown',
          worldId,
          universityId: 'thu_town',
          studentToken: 'user:student',
          npcRole: role,
          targetPlayerId: 'p:npc',
          status: 'active',
          createdAt: 1000,
          updatedAt: 1000,
        });
        await ctx.db.insert('campusNpcChatMessages', {
          sessionId,
          worldId,
          universityId: 'thu_town',
          author: 'npc',
          authorName: '嘉豪',
          text: 'Hi',
          createdAt: 1000,
        });
        const turnId = await ctx.db.insert('campusNpcChatTurns', {
          townId: 'ttown',
          sessionId,
          worldId,
          universityId: 'thu_town',
          studentToken: 'user:student',
          requestId: 'emotion-reply',
          studentText: 'Well done',
          status: 'pending',
          createdAt: 1001,
          updatedAt: 1001,
        });
        return { sessionId, turnId };
      });
      const args = {
        turnId,
        studentToken: 'user:student',
        universityId: 'thu_town',
        text: '当然！',
        emotion: 'proud' as const,
        endConversation: false,
      };
      await t.mutation(internal.campusNpcChats.completeStudentTurn, args);
      await t.mutation(internal.campusNpcChats.completeStudentTurn, { ...args, emotion: 'happy' });
      const messages = await t.run((ctx) =>
        ctx.db
          .query('campusNpcChatMessages')
          .withIndex('session', (q) => q.eq('sessionId', sessionId))
          .collect(),
      );
      expect(messages).toHaveLength(2);
      expect(messages[0].emotion).toBeUndefined();
      expect(messages[1]).toMatchObject({ emotion: 'proud', author: 'npc', text: '当然！' });
    },
  );

  test('reuses one ended empty session across repeated start and end cycles', async () => {
    const t = convexTest(schema, modules);
    const worldId = await insertWorld(t);
    const sessionId = await t.run((ctx) =>
      ctx.db.insert('campusNpcChatSessions', {
        worldId,
        universityId: 'thu_town',
        studentToken: 'user:student',
        npcRole: 'President',
        targetPlayerId: 'p:npc',
        status: 'ended',
        createdAt: 1_000,
        updatedAt: 1_100,
        endedAt: 1_100,
      }),
    );

    for (const now of [2_000, 3_000, 4_000]) {
      const reused = await t.run((ctx) =>
        reactivateReusableEndedEmptySession(ctx as Pick<MutationCtx, 'db'>, {
          worldId,
          universityId: 'thu_town',
          studentToken: 'user:student',
          npcRole: 'President',
          targetPlayerId: 'p:npc',
          preferredLanguage: 'zh',
          now,
        }),
      );
      expect(reused).toBe(sessionId);
      await t.run((ctx) =>
        ctx.db.patch(sessionId, {
          status: 'ended',
          endedAt: now + 1,
          updatedAt: now + 1,
        }),
      );
    }

    const sessions = await t.run((ctx) => ctx.db.query('campusNpcChatSessions').collect());
    expect(sessions).toHaveLength(1);
    expect(sessions[0]).toMatchObject({
      _id: sessionId,
      status: 'ended',
      preferredLanguage: 'zh',
    });
  });

  test.each(['turn', 'message', 'issue'] as const)(
    'preserves an ended session that has a %s reference',
    async (referenceKind) => {
      const t = convexTest(schema, modules);
      const worldId = await insertWorld(t);
      const sessionId = await t.run(async (ctx) => {
        const id = await ctx.db.insert('campusNpcChatSessions', {
          worldId,
          universityId: 'thu_town',
          studentToken: 'user:student',
          npcRole: 'President',
          targetPlayerId: 'p:npc',
          status: 'ended',
          createdAt: 1_000,
          updatedAt: 1_100,
          endedAt: 1_100,
        });
        if (referenceKind === 'turn') {
          await ctx.db.insert('campusNpcChatTurns', {
            sessionId: id,
            worldId,
            universityId: 'thu_town',
            studentToken: 'user:student',
            requestId: 'request-1',
            studentText: 'Hello',
            status: 'completed',
            reply: 'Hi',
            ended: true,
            createdAt: 1_010,
            updatedAt: 1_020,
            completedAt: 1_020,
          });
        } else if (referenceKind === 'message') {
          await ctx.db.insert('campusNpcChatMessages', {
            sessionId: id,
            worldId,
            universityId: 'thu_town',
            author: 'student',
            authorName: 'Student',
            text: 'Hello',
            createdAt: 1_010,
          });
        } else {
          await ctx.db.insert('campusIssues', {
            universityId: 'thu_town',
            title: 'Referenced issue',
            description: 'Preserve its source session.',
            category: 'student_life',
            authorNickname: 'Student',
            authorSchoolOrDepartment: 'School',
            authorResidentialCollege: '',
            authorDisciplineFaction: 'science',
            sourceSessionId: id,
            supportCount: 0,
            opposeCount: 0,
            status: 'active',
            createdAt: 1_010,
            updatedAt: 1_010,
          });
        }
        return id;
      });

      const reused = await t.run((ctx) =>
        reactivateReusableEndedEmptySession(ctx as Pick<MutationCtx, 'db'>, {
          worldId,
          universityId: 'thu_town',
          studentToken: 'user:student',
          npcRole: 'President',
          targetPlayerId: 'p:npc',
          now: 2_000,
        }),
      );

      expect(reused).toBeNull();
      await expect(t.run((ctx) => ctx.db.get(sessionId))).resolves.toMatchObject({
        status: 'ended',
        endedAt: 1_100,
      });
    },
  );
});

async function insertWorld(t: ReturnType<typeof convexTest>) {
  return await t.run((ctx) =>
    ctx.db.insert('worlds', {
      nextId: 0,
      agents: [],
      players: [],
      conversations: [],
      historicalLocations: [],
    }),
  );
}

test('superseded private chat workers cannot consume quota, change phase, publish or fail the retry', async () => {
  const t = convexTest(schema, modules);
  const worldId = await insertWorld(t);
  const turnId = await t.run(async (ctx) => {
    const sessionId = await ctx.db.insert('campusNpcChatSessions', {
      worldId,
      universityId: 'thu_town',
      studentToken: 'user:student',
      npcRole: 'resident:jiahao',
      status: 'active',
      createdAt: 1,
      updatedAt: 1,
    });
    return ctx.db.insert('campusNpcChatTurns', {
      sessionId,
      worldId,
      universityId: 'thu_town',
      studentToken: 'user:student',
      requestId: 'raced',
      studentText: 'Hello',
      generation: 1,
      status: 'pending',
      phase: 'replying',
      createdAt: 1,
      updatedAt: 1,
    });
  });
  const workerA = { turnId, studentToken: 'user:student', universityId: 'thu_town', generation: 1 };
  await t.mutation(internal.campusNpcChats.authorizeStudentTurnAttempt, {
    ...workerA,
    consumeAdditionalQuota: false,
  });
  // A is held outside the database. B's durable retry fence supersedes it.
  await t.run((ctx) => ctx.db.patch(turnId, { generation: 2, phase: 'searching' }));
  await expect(
    t.mutation(internal.campusNpcChats.authorizeStudentTurnAttempt, {
      ...workerA,
      consumeAdditionalQuota: true,
    }),
  ).rejects.toThrow('superseded');
  await expect(
    t.mutation(internal.campusNpcChats.setStudentTurnPhase, { ...workerA, phase: 'replying' }),
  ).rejects.toThrow('superseded');
  await t.mutation(internal.campusNpcChats.completeStudentTurn, {
    ...workerA,
    text: 'Stale reply',
    endConversation: true,
  });
  await t.mutation(internal.campusNpcChats.failStudentTurn, { ...workerA, errorCode: 'ai_failed' });
  expect(await t.run((ctx) => ctx.db.get(turnId))).toMatchObject({
    generation: 2,
    status: 'pending',
    phase: 'searching',
  });
  expect(await t.run((ctx) => ctx.db.query('campusNpcChatMessages').collect())).toEqual([]);
  expect(await t.run((ctx) => ctx.db.query('campusUserDailyQuotas').collect())).toEqual([]);
  // Missing generation is only compatible with old unfenced records, never a new retry.
  await expect(
    t.mutation(internal.campusNpcChats.authorizeStudentTurnAttempt, {
      ...workerA,
      generation: undefined,
      consumeAdditionalQuota: false,
    }),
  ).rejects.toThrow('superseded');
  const workerB = { ...workerA, generation: 2 };
  await t.mutation(internal.campusNpcChats.authorizeStudentTurnAttempt, {
    ...workerB,
    consumeAdditionalQuota: false,
  });
  expect(await t.run((ctx) => ctx.db.query('campusUserDailyQuotas').collect())).toEqual([]);
  await t.mutation(internal.campusNpcChats.completeStudentTurn, {
    ...workerB,
    text: 'Current reply',
    endConversation: false,
  });
  expect(await t.run((ctx) => ctx.db.query('campusNpcChatMessages').collect())).toHaveLength(1);
});
