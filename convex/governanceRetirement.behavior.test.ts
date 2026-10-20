import { jest } from '@jest/globals';
import { convexTest } from 'convex-test';
import schema from './schema';
import { internal } from './_generated/api';
import { defaultCampusMetrics } from './campus/config';
const modules = {
  './_generated/server.js': () => import('./_generated/server.js'),
  './campusCouncil.ts': () => import('./campusCouncil'),
  './campus/councilRuntime.ts': () => import('./campus/councilRuntime'),
};
test('scheduled/manual/retry entry points stop before model calls', async () => {
  const t = convexTest(schema, modules);
  const fetcher = jest
    .spyOn(globalThis, 'fetch')
    .mockRejectedValue(new Error('must not reach provider'));
  try {
    await expect(t.action(internal.campusCouncil.runDailyCouncilForTown, {})).rejects.toThrow(
      'FEATURE_RETIRED',
    );
    await expect(
      t.action(internal.campusCouncil.runDailyCouncilForAllBetaTowns, {}),
    ).rejects.toThrow('FEATURE_RETIRED');
    await expect(
      t.mutation(internal.campus.councilRuntime.openDailyCouncilDraft, {}),
    ).rejects.toThrow('FEATURE_RETIRED');
    expect(fetcher).not.toHaveBeenCalled();
  } finally {
    fetcher.mockRestore();
  }
});
test('in-flight outcomes cannot persist any council effects, metrics or news', async () => {
  const t = convexTest(schema, modules);
  const { councilId, issueId } = await t.run(async (ctx) => {
    const issueId = await ctx.db.insert('campusIssues', {
      universityId: 'thu_town',
      title: 'Legacy',
      description: 'Preserve',
      category: 'general',
      authorNickname: 'Owner',
      authorSchoolOrDepartment: '',
      authorResidentialCollege: '',
      authorDisciplineFaction: '',
      status: 'council',
      supportCount: 2,
      opposeCount: 0,
      createdAt: 1,
      updatedAt: 1,
    });
    const councilId = await ctx.db.insert('dailyCouncils', {
      universityId: 'thu_town',
      dateKey: '2026-09-27',
      issueIds: [issueId],
      status: 'assembling',
      createdAt: 1,
    });
    return { councilId, issueId };
  });
  await expect(
    t.mutation(internal.campus.councilRuntime.storeCouncilIssueOutcome, {
      councilId,
      issueId,
      issueOrder: 0,
      statements: [],
      decision: {
        policyName: 'Retired',
        adoptionType: 'pilot',
        reason: 'Old result',
        summary: 'Old result',
      },
      policyEffect: {
        beforeState: defaultCampusMetrics,
        delta: defaultCampusMetrics,
        afterState: defaultCampusMetrics,
      },
    }),
  ).rejects.toThrow('FEATURE_RETIRED');
  await expect(
    t.mutation(internal.campus.councilRuntime.completeDailyCouncil, { councilId }),
  ).rejects.toThrow('FEATURE_RETIRED');
  await expect(
    t.mutation(internal.campus.councilRuntime.recordDailyCouncilFailure, {
      councilId,
      universityId: 'thu_town',
      failureMessage: 'late',
    }),
  ).rejects.toThrow('FEATURE_RETIRED');
  expect(await t.run((ctx) => ctx.db.get(councilId))).toMatchObject({ status: 'assembling' });
  for (const table of [
    'policyEffects',
    'presidentDecisions',
    'campusNews',
    'campusStates',
    'npcStatements',
  ] as const)
    expect(await t.run((ctx) => ctx.db.query(table).collect())).toEqual([]);
});
test('cleanup cancels only pending council jobs, preserving unrelated jobs', async () => {
  jest.useFakeTimers();
  try {
    const t = convexTest(schema, modules);
    const [council, unrelated] = await t.run(async (ctx) => [
      await ctx.scheduler.runAfter(86400000, internal.campusCouncil.runDailyCouncilForTown, {}),
      await ctx.scheduler.runAfter(86400000, internal.campusInviteEmails.reconcile, {}),
    ]);
    const result = await t.mutation(internal.campusCouncil.cancelRetiredCouncilJobs, {});
    expect(result.cancelled).toBe(1);
    expect(await t.run((ctx) => ctx.db.system.get(council))).toMatchObject({
      state: { kind: 'canceled' },
    });
    expect(await t.run((ctx) => ctx.db.system.get(unrelated))).toMatchObject({
      state: { kind: 'pending' },
    });
  } finally {
    jest.useRealTimers();
  }
});
