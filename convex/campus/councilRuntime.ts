import { assertGovernanceActive } from './governanceRetirement';
import { ConvexError, v } from 'convex/values';
import { DatabaseReader, DatabaseWriter, internalMutation } from '../_generated/server';
import { Doc, Id } from '../_generated/dataModel';
import { DEFAULT_UNIVERSITY_ID, defaultCampusMetrics, type CampusMetrics } from './config';
import { buildCampusNewsDraft, type CouncilDecision } from './council';
import { normalizeCampusMetricDelta, normalizeCampusMetrics } from './metrics';
import { getCampusDateKey } from './quotas';
import { campusMetricFields } from './schema';
import { resolveUniversityId } from './universityRegistry';

const councilStanceValue = v.union(
  v.literal('strong_support'),
  v.literal('support'),
  v.literal('conditional_support'),
  v.literal('neutral'),
  v.literal('oppose'),
  v.literal('strong_oppose'),
);

const councilAdoptionValue = v.union(
  v.literal('full'),
  v.literal('partial'),
  v.literal('pilot'),
  v.literal('delayed'),
  v.literal('rejected'),
);

const councilStatementInput = v.object({
  speakerOrder: v.number(),
  role: v.string(),
  npcName: v.string(),
  stance: councilStanceValue,
  statement: v.string(),
  condition: v.string(),
  concern: v.string(),
});

const councilDecisionInput = v.object({
  policyName: v.string(),
  adoptionType: councilAdoptionValue,
  reason: v.string(),
  summary: v.string(),
});

const policyEffectInput = v.object({
  beforeState: v.object(campusMetricFields),
  delta: v.object(campusMetricFields),
  afterState: v.object(campusMetricFields),
});

export function sortIssuesForCouncil<
  T extends {
    supportCount: number;
    opposeCount: number;
    createdAt: number;
    visibility?: 'visible' | 'hidden';
  },
>(issues: readonly T[]) {
  return [...issues]
    .filter((issue) => issue.visibility !== 'hidden')
    .sort(
      (a, b) =>
        b.supportCount + b.opposeCount - (a.supportCount + a.opposeCount) ||
        b.createdAt - a.createdAt,
    )
    .slice(0, 3);
}

export const openDailyCouncilDraft = internalMutation({
  args: {
    universityId: v.optional(v.string()),
    dateKey: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    assertGovernanceActive();
    const universityId = resolveUniversityId(args.universityId);
    const now = Date.now();
    const dateKey = args.dateKey ?? getCampusDateKey(now);
    const town = await ctx.db
      .query('universityTowns')
      .withIndex('byUniversityId', (q) => q.eq('universityId', universityId))
      .unique();
    if (!town && universityId !== DEFAULT_UNIVERSITY_ID) {
      throw new ConvexError(`Unknown university town: ${universityId}`);
    }

    const campusState = await getOrCreateCampusState(
      ctx.db,
      universityId,
      normalizeCampusMetrics(town?.initialMetrics ?? defaultCampusMetrics),
      now,
    );
    const existingCouncil = await ctx.db
      .query('dailyCouncils')
      .withIndex('byUniversityIdDateKey', (q) =>
        q.eq('universityId', universityId).eq('dateKey', dateKey),
      )
      .unique();

    if (existingCouncil) {
      if (existingCouncil.status === 'draft' || existingCouncil.status === 'failed') {
        let issueIds = existingCouncil.issueIds;
        let issues = await loadCouncilIssues(ctx.db, issueIds);
        if (existingCouncil.status === 'failed' && issueIds.length === 0) {
          issues = await selectCouncilIssues(ctx.db, universityId);
          issueIds = issues.map((issue) => issue._id);
          for (const issue of issues) {
            await ctx.db.patch(issue._id, {
              status: 'council',
              updatedAt: now,
            });
          }
        }

        await ctx.db.patch(existingCouncil._id, {
          status: 'assembling',
          issueIds,
          ...(existingCouncil.status === 'failed'
            ? {
                retryCount: (existingCouncil.retryCount ?? 0) + 1,
                lastRetriedAt: now,
              }
            : {}),
        });
        const council = {
          ...existingCouncil,
          status: 'assembling' as const,
          issueIds,
          ...(existingCouncil.status === 'failed'
            ? {
                retryCount: (existingCouncil.retryCount ?? 0) + 1,
                lastRetriedAt: now,
              }
            : {}),
        };
        return {
          universityId,
          town,
          campusState,
          council,
          issues,
        };
      }
      return {
        universityId,
        town,
        campusState,
        council: existingCouncil,
        issues: await loadCouncilIssues(ctx.db, existingCouncil.issueIds),
      };
    }

    const selectedIssues = await selectCouncilIssues(ctx.db, universityId);
    const issueIds = selectedIssues.map((issue) => issue._id);
    const councilId = await ctx.db.insert('dailyCouncils', {
      universityId,
      dateKey,
      issueIds,
      status: 'assembling',
      createdAt: now,
    });
    for (const issue of selectedIssues) {
      await ctx.db.patch(issue._id, {
        status: 'council',
        updatedAt: now,
      });
    }

    const council = await ctx.db.get(councilId);
    if (!council) {
      throw new ConvexError('Daily council was not created.');
    }

    return {
      universityId,
      town,
      campusState,
      council,
      issues: selectedIssues,
    };
  },
});

export const recordDailyCouncilFailure = internalMutation({
  args: {
    universityId: v.string(),
    dateKey: v.optional(v.string()),
    councilId: v.optional(v.id('dailyCouncils')),
    failureStage: v.optional(v.string()),
    failureMessage: v.string(),
  },
  handler: async (ctx, args) => {
    assertGovernanceActive();
    const now = Date.now();
    const dateKey = args.dateKey ?? getCampusDateKey(now);
    const existingCouncil = args.councilId
      ? await ctx.db.get(args.councilId)
      : await ctx.db
          .query('dailyCouncils')
          .withIndex('byUniversityIdDateKey', (q) =>
            q.eq('universityId', args.universityId).eq('dateKey', dateKey),
          )
          .unique();

    const patch = {
      status: 'failed' as const,
      failedAt: now,
      failureStage: args.failureStage,
      failureMessage: args.failureMessage.slice(0, 500),
    };

    if (existingCouncil) {
      await ctx.db.patch(existingCouncil._id, patch);
      return await ctx.db.get(existingCouncil._id);
    }

    const councilId = await ctx.db.insert('dailyCouncils', {
      universityId: args.universityId,
      dateKey,
      issueIds: [],
      ...patch,
      createdAt: now,
    });
    return await ctx.db.get(councilId);
  },
});

export const storeCouncilIssueOutcome = internalMutation({
  args: {
    councilId: v.id('dailyCouncils'),
    issueId: v.id('campusIssues'),
    issueOrder: v.number(),
    statements: v.array(councilStatementInput),
    decision: councilDecisionInput,
    policyEffect: policyEffectInput,
  },
  handler: async (ctx, args) => {
    assertGovernanceActive();
    const council = await ctx.db.get(args.councilId);
    if (!council) {
      throw new ConvexError('Daily council not found.');
    }
    const issue = await ctx.db.get(args.issueId);
    if (!issue) {
      throw new ConvexError('Council issue not found.');
    }

    const existingDecision = (
      await ctx.db
        .query('presidentDecisions')
        .withIndex('byCouncilId', (q) => q.eq('councilId', args.councilId))
        .collect()
    ).find((decision) => decision.issueId === args.issueId);
    const now = Date.now();
    let decisionId: Id<'presidentDecisions'>;
    let persistedDecision: CouncilDecision;

    if (existingDecision) {
      decisionId = existingDecision._id;
      persistedDecision = {
        policyName: existingDecision.policyName,
        adoptionType: existingDecision.adoptionType,
        reason: existingDecision.reason,
        summary: existingDecision.summary,
      };
    } else {
      for (const statement of args.statements) {
        await ctx.db.insert('npcStatements', {
          universityId: council.universityId,
          councilId: args.councilId,
          issueId: args.issueId,
          speakerOrder: statement.speakerOrder,
          npcRole: statement.role,
          npcName: statement.npcName,
          stance: statement.stance,
          statement: statement.statement,
          condition: statement.condition,
          concern: statement.concern,
          createdAt: now,
        });
      }
      decisionId = await ctx.db.insert('presidentDecisions', {
        universityId: council.universityId,
        councilId: args.councilId,
        issueId: args.issueId,
        issueOrder: args.issueOrder,
        policyName: args.decision.policyName,
        adoptionType: args.decision.adoptionType,
        reason: args.decision.reason,
        summary: args.decision.summary,
        createdAt: now,
      });
      persistedDecision = args.decision;
    }

    const existingEffect = await ctx.db
      .query('policyEffects')
      .withIndex('byDecisionId', (q) => q.eq('decisionId', decisionId))
      .first();
    const policyEffect = {
      beforeState: normalizeCampusMetrics(args.policyEffect.beforeState),
      delta: normalizeCampusMetricDelta(args.policyEffect.delta),
      afterState: normalizeCampusMetrics(args.policyEffect.afterState),
    };
    const afterState = normalizeCampusMetrics(
      existingEffect?.afterState ?? policyEffect.afterState,
    );

    if (!existingEffect) {
      await ctx.db.insert('policyEffects', {
        universityId: council.universityId,
        councilId: args.councilId,
        decisionId,
        issueId: args.issueId,
        issueOrder: args.issueOrder,
        beforeState: policyEffect.beforeState,
        delta: policyEffect.delta,
        afterState: policyEffect.afterState,
        createdAt: now,
      });
    }

    const existingNews = await ctx.db
      .query('campusNews')
      .withIndex('byDecisionId', (q) => q.eq('decisionId', decisionId))
      .first();
    if (!existingNews) {
      const news = buildCampusNewsDraft({
        universityId: council.universityId,
        councilId: args.councilId,
        issueId: args.issueId,
        decisionId,
        issueOrder: args.issueOrder,
        issueTitle: issue.title,
        language: issue.language,
        decision: persistedDecision,
        effect: policyEffect,
        createdAt: now,
      });
      await ctx.db.insert('campusNews', {
        universityId: news.universityId,
        councilId: args.councilId,
        issueId: args.issueId,
        decisionId,
        issueOrder: news.issueOrder,
        title: news.title,
        body: news.body,
        language: news.language,
        createdAt: news.createdAt,
      });
    }

    await upsertCampusState(ctx.db, council.universityId, afterState, now);
    await ctx.db.patch(args.issueId, {
      status: 'resolved',
      updatedAt: now,
    });

    return afterState;
  },
});

export const completeDailyCouncil = internalMutation({
  args: {
    councilId: v.id('dailyCouncils'),
  },
  handler: async (ctx, args) => {
    assertGovernanceActive();
    const council = await ctx.db.get(args.councilId);
    if (!council) {
      throw new ConvexError('Daily council not found.');
    }
    if (council.status === 'completed') {
      return council;
    }

    const now = Date.now();
    for (const issueId of council.issueIds) {
      const issue = await ctx.db.get(issueId);
      if (issue && issue.status === 'council') {
        await ctx.db.patch(issueId, {
          status: 'resolved',
          updatedAt: now,
        });
      }
    }
    await ctx.db.patch(args.councilId, {
      status: 'completed',
      completedAt: now,
    });

    return await ctx.db.get(args.councilId);
  },
});

async function loadCouncilIssues(
  db: DatabaseReader,
  issueIds: Array<Id<'campusIssues'>>,
): Promise<Array<Doc<'campusIssues'>>> {
  const issues = [];
  for (const issueId of issueIds) {
    const issue = await db.get(issueId);
    if (issue) {
      issues.push(issue);
    }
  }
  return issues;
}

async function selectCouncilIssues(db: DatabaseReader, universityId: string) {
  const activeIssues = await db
    .query('campusIssues')
    .withIndex('byUniversityIdStatus', (q) =>
      q.eq('universityId', universityId).eq('status', 'active'),
    )
    .collect();
  return sortIssuesForCouncil(activeIssues);
}

async function getOrCreateCampusState(
  db: DatabaseWriter,
  universityId: string,
  initialMetrics: CampusMetrics,
  now: number,
) {
  const existing = await db
    .query('campusStates')
    .withIndex('byUniversityId', (q) => q.eq('universityId', universityId))
    .unique();
  if (existing) {
    return existing;
  }

  const campusStateId = await db.insert('campusStates', {
    universityId,
    ...initialMetrics,
    updatedAt: now,
  });
  const campusState = await db.get(campusStateId);
  if (!campusState) {
    throw new ConvexError('Campus state was not created.');
  }
  return campusState;
}

async function upsertCampusState(
  db: DatabaseWriter,
  universityId: string,
  metrics: CampusMetrics,
  now: number,
) {
  const existing = await db
    .query('campusStates')
    .withIndex('byUniversityId', (q) => q.eq('universityId', universityId))
    .unique();
  if (existing) {
    await db.patch(existing._id, {
      ...metrics,
      updatedAt: now,
    });
    return;
  }

  await db.insert('campusStates', {
    universityId,
    ...metrics,
    updatedAt: now,
  });
}
