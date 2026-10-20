import { assertGovernanceActive } from './campus/governanceRetirement';
import { v } from 'convex/values';
import { internalAction, internalMutation } from './_generated/server';
import { internal } from './_generated/api';
import { Doc } from './_generated/dataModel';
import { defaultCampusMetrics, openCampusUniversityIds, type CampusMetrics } from './campus/config';
import {
  buildPolicyEffect,
  generateCouncilOutcome,
  getCouncilAssemblyRolesForIssues,
  getCouncilSpeakersForIssueCategory,
  type CouncilIssueSource,
} from './campus/council';
import { normalizeCampusMetrics } from './campus/metrics';
import { getCampusDateKey } from './campus/quotas';
import { resolveUniversityId } from './campus/universityRegistry';
import { sleep } from './util/sleep';

type RunDailyCouncilResult = {
  universityId: string;
  dateKey: string;
  councilId: string;
  status: string;
  issueCount: number;
};

const COUNCIL_ASSEMBLY_DELAY_MS = 1500;
const COUNCIL_ACTIVITY_DURATION_MS = 90_000;

export function getPendingCouncilIssueEntries<T extends { status: string }>(issues: readonly T[]) {
  return issues.flatMap((issue, issueOrder) =>
    issue.status === 'resolved' ? [] : [{ issue, issueOrder }],
  );
}

export const runDailyCouncilForTown = internalAction({
  args: {
    universityId: v.optional(v.string()),
    dateKey: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<RunDailyCouncilResult> => {
    assertGovernanceActive();
    const universityId = resolveUniversityId(args.universityId);
    return await runDailyCouncilForResolvedTown(ctx, universityId, args.dateKey);
  },
});

export const runDailyCouncilForAllBetaTowns = internalAction({
  args: {},
  handler: async (ctx) => {
    assertGovernanceActive();
    const results = [];
    for (const universityId of openCampusUniversityIds) {
      try {
        results.push(await runDailyCouncilForResolvedTown(ctx, universityId));
      } catch (error) {
        results.push({
          universityId,
          status: 'failed',
          error: toCouncilFailureCode(error),
        });
      }
    }
    return results;
  },
});

async function runDailyCouncilForResolvedTown(
  ctx: any,
  universityId: string,
  requestedDateKey?: string,
): Promise<RunDailyCouncilResult> {
  const dateKey = requestedDateKey ?? getCampusDateKey(Date.now());
  let councilDraft: any;
  try {
    councilDraft = await ctx.runMutation(internal.campus.councilRuntime.openDailyCouncilDraft, {
      universityId,
      dateKey,
    });

    if (councilDraft.council.status === 'completed') {
      return {
        universityId,
        dateKey,
        councilId: councilDraft.council._id,
        status: councilDraft.council.status,
        issueCount: councilDraft.council.issueIds.length,
      };
    }

    const townName =
      councilDraft.town?.shortName ?? councilDraft.town?.displayName ?? 'Default University Town';
    let currentState = normalizeCampusMetrics(councilDraft.campusState ?? defaultCampusMetrics);
    const issues = councilDraft.issues as Array<Doc<'campusIssues'>>;
    const pendingIssueEntries = getPendingCouncilIssueEntries(issues);
    await summonCouncilSpeakers(
      ctx,
      universityId,
      getCouncilAssemblyRolesForIssues(pendingIssueEntries.map(({ issue }) => issue)),
    );

    for (const { issue, issueOrder } of pendingIssueEntries) {
      const issueSource = toCouncilIssueSource(issue);
      const speakers = getCouncilSpeakersForIssueCategory(issue.category, universityId);
      const outcome = await generateCouncilOutcome(issueSource, speakers, townName, currentState);
      const policyEffect = buildPolicyEffect(
        currentState,
        issue.category,
        outcome.decision.adoptionType,
      );

      currentState = (await ctx.runMutation(
        internal.campus.councilRuntime.storeCouncilIssueOutcome,
        {
          councilId: councilDraft.council._id,
          issueId: issue._id,
          issueOrder,
          statements: outcome.statements,
          decision: outcome.decision,
          policyEffect,
        },
      )) as CampusMetrics;
    }

    const completedCouncil: any = await ctx.runMutation(
      internal.campus.councilRuntime.completeDailyCouncil,
      {
        councilId: councilDraft.council._id,
      },
    );

    return {
      universityId,
      dateKey,
      councilId: councilDraft.council._id,
      status: completedCouncil?.status ?? 'completed',
      issueCount: issues.length,
    };
  } catch (error) {
    const failureCode = toCouncilFailureCode(error);
    console.error(`[campus-council:${universityId}] ${failureCode}`, error);
    await ctx.runMutation(internal.campus.councilRuntime.recordDailyCouncilFailure, {
      universityId,
      dateKey,
      councilId: councilDraft?.council?._id,
      failureStage: 'runDailyCouncilForTown',
      failureMessage: failureCode,
    });
    throw error;
  }
}

function toCouncilIssueSource(issue: Doc<'campusIssues'>): CouncilIssueSource {
  return {
    issueId: issue._id,
    title: issue.title,
    description: issue.description,
    category: issue.category,
    supportCount: issue.supportCount,
    opposeCount: issue.opposeCount,
    createdAt: issue.createdAt,
    language: issue.language,
  };
}

async function summonCouncilSpeakers(ctx: any, universityId: string, roles: string[]) {
  if (roles.length === 0) {
    return;
  }
  const worldStatus = await ctx.runQuery(internal.world.worldStatusForUniversityInternal, {
    universityId,
  });
  if (!worldStatus?.worldId) {
    return;
  }
  await ctx.runMutation(internal.aiTown.main.sendInput, {
    worldId: worldStatus.worldId,
    name: 'summonCouncilSpeakers',
    args: {
      roles,
      universityId,
      durationMs: COUNCIL_ACTIVITY_DURATION_MS,
    },
  });
  await sleep(COUNCIL_ASSEMBLY_DELAY_MS);
}

export function toCouncilFailureCode(error: unknown) {
  const message = error instanceof Error ? error.message.toLowerCase() : '';
  if (message.includes('timed out') || message.includes('abort')) {
    return 'COUNCIL_TIMEOUT';
  }
  if (
    message.includes('invalid json') ||
    message.includes('invalid response') ||
    message.includes('duplicate') ||
    message.includes('incomplete')
  ) {
    return 'COUNCIL_INVALID_RESPONSE';
  }
  if (
    message.includes('fetch') ||
    message.includes('network') ||
    message.includes('unavailable') ||
    message.includes('rate limit')
  ) {
    return 'COUNCIL_UNAVAILABLE';
  }
  return 'COUNCIL_FAILED';
}

/** Run in pages after deployment; never cancels unrelated scheduled work. */
export const cancelRetiredCouncilJobs = internalMutation({
  args: { cursor: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const page = await ctx.db.system.query('_scheduled_functions').paginate({
      cursor: args.cursor ?? null,
      numItems: 100,
    });
    const names = new Set([
      'campusCouncil:runDailyCouncilForTown',
      'campusCouncil:runDailyCouncilForAllBetaTowns',
    ]);
    let cancelled = 0;
    for (const job of page.page) {
      if (names.has(job.name) && job.state.kind === 'pending') {
        await ctx.scheduler.cancel(job._id);
        cancelled++;
      }
    }
    return { cancelled, isDone: page.isDone, cursor: page.continueCursor };
  },
});
