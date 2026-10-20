import { makeFunctionReference } from 'convex/server';
import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx } from '../_generated/server';
import { campusResidents } from '../../data/campusResidents';
import { isUniversityOpenForEntry } from './config';
import {
  assertNoPrivateQuotation,
  collectSources,
  sourceStudentNicknames,
  sourcesValid,
} from './townDailySources';
import { assertTownAgency } from './townDailyAgency';
import { assertTownDailyFactualReview } from './townDailyFactualReview';
import { loadTownDailyFactualLedger, type TownDailyFactualLedger } from './townDailyFactualChecks';
import {
  currentComplexAttempts,
  incrementComplexAttempt,
  canReviseRejectedDaily,
  townDailyContentSignature,
  appendRejectedDailySignature,
  emptyComplexStageAttempts,
} from './townDailyAttemptLedger';
import { assertEnglishDailyText, translationNames } from './townDailyTranslationNames';
import { editionSafe, withdrawEdition } from './townDailyPrivacy';
import { buildTownPrompt, townDailyModelOverride } from './townDailyPrompts';
import { complexModelCandidates } from '../util/billingPlan';
import type { TownDailyFailureCode } from './townDailyFailures';
import {
  cutoffForDate,
  DAY_MS,
  enabled,
  LEASE_MS,
  MAX_MESSAGES,
  parseContribution,
  parseOutput,
  parsePaperZh,
  parseStory,
  parseTranslation,
  parseEnglishTranslation,
  validateCast,
} from './townDailyValidation';
export const advanceRef = makeFunctionReference<
  'action',
  { editionId: Id<'townDailyEditions'> },
  null
>('townDaily:advance');
function isDailyComplexStage(stage: Doc<'townDailyEditions'>['stage']) {
  return ['story', 'editor', 'translate', 'verify'].includes(stage);
}
export function usesDailyFallback(run: Pick<Doc<'townDailyEditions'>, 'stage'>) {
  return (
    isDailyComplexStage(run.stage) &&
    !townDailyModelOverride(run.stage) &&
    complexModelCandidates('default').length > 1
  );
}
export function dailyProviderAttempts(run: Doc<'townDailyEditions'>) {
  // Legacy retries each already spent at most one request. Count conservatively.
  if (run.complexStageAttempts && isDailyComplexStage(run.stage))
    return currentComplexAttempts(run.stage, run.complexStageAttempts)!;
  return Math.max(run.providerAttempts ?? 0, run.retries);
}
export function dailyTitleAttempts(run: Doc<'townDailyEditions'>) {
  if (run.complexStageAttempts) return run.complexStageAttempts.titleRepair;
  return run.titleRepairAttempts ?? (run.stage === 'editor' && run.retries > 0 ? 1 : 0);
}
function dailyStageCap(stage: Doc<'townDailyEditions'>['stage']): 3 | 4 {
  return townDailyModelOverride(stage) ? 3 : 4;
}
export async function reserveDailyRequest(
  ctx: MutationCtx,
  editionId: Id<'townDailyEditions'>,
  fence: number,
  kind: 'primary' | 'title',
) {
  const run = await fencedRun(ctx, editionId, fence);
  if (!run) return false;
  if (kind === 'title') {
    if (run.stage !== 'editor' || dailyTitleAttempts(run) >= 1) return false;
    const ledger =
      run.complexStageAttempts && incrementComplexAttempt('titleRepair', run.complexStageAttempts);
    if (run.complexStageAttempts && !ledger) return false;
    await ctx.db.patch(run._id, {
      titleRepairAttempts: dailyTitleAttempts(run) + 1,
      ...(ledger ? { complexStageAttempts: ledger } : {}),
    });
  } else if (run.complexStageAttempts && isDailyComplexStage(run.stage)) {
    const ledger = incrementComplexAttempt(
      run.stage,
      run.complexStageAttempts,
      dailyStageCap(run.stage),
    );
    if (!ledger) return false;
    await ctx.db.patch(run._id, {
      complexStageAttempts: ledger,
      providerAttempts: currentComplexAttempts(run.stage, ledger),
    });
  } else if (isDailyComplexStage(run.stage)) {
    const count = dailyProviderAttempts(run);
    if (count >= dailyStageCap(run.stage)) return false;
    await ctx.db.patch(run._id, { providerAttempts: count + 1 });
  }
  return true;
}

export async function audit(
  ctx: MutationCtx,
  campus: string,
  action: string,
  editionId?: Id<'townDailyEditions'>,
  actorToken?: string,
) {
  await ctx.db.insert('townDailyAudit', {
    universityId: campus,
    editionId,
    actorToken,
    action,
    at: Date.now(),
  });
}
export async function startEdition(
  ctx: MutationCtx,
  campus: string,
  date: string,
  actorToken?: string,
): Promise<Id<'townDailyEditions'> | null> {
  if (!enabled()) return null;
  if (!isUniversityOpenForEntry(campus) || campus !== 'thu_town')
    throw new Error('TOWN_DAILY_CAMPUS');
  const cutoff = cutoffForDate(date);
  if (cutoff > Date.now()) throw new Error('TOWN_DAILY_FUTURE_DATE');
  const existing = await ctx.db
    .query('townDailyEditions')
    .withIndex('byCampusDate', (q) => q.eq('universityId', campus).eq('dateKey', date))
    .unique();
  if (existing) return existing._id;
  let state = await ctx.db
    .query('townDailyStoryStates')
    .withIndex('byCampus', (q) => q.eq('universityId', campus))
    .unique();
  if (!state) {
    const id = await ctx.db.insert('townDailyStoryStates', {
      universityId: campus,
      commitments: [],
      updatedAt: Date.now(),
    });
    state = (await ctx.db.get(id))!;
  }
  if (state.highWaterDate && date <= state.highWaterDate) throw new Error('TOWN_DAILY_STALE_DATE');
  if (state.activeEditionId) {
    const active = await ctx.db.get(state.activeEditionId);
    if (active?.status === 'generating' && (await editionSafe(ctx.db, active))) return null;
    if (active?.status === 'generating') await withdrawEdition(ctx, active);
  }
  const prior = state.latestEditionId ? await ctx.db.get(state.latestEditionId) : null;
  const base = prior?.status === 'published' && (await editionSafe(ctx.db, prior)) ? prior : null;
  if (prior && !base) {
    await withdrawEdition(ctx, prior);
    state = (await ctx.db.get(state._id))!;
  }
  // Each edition owns only its fresh sources. Earlier dependencies live in the shared
  // lineage barrier and remain addressable through their original source-use records.
  const fresh = await collectSources(ctx, campus, cutoff - DAY_MS, cutoff);
  const recent = await ctx.db
    .query('townDailyEditions')
    .withIndex('byCampusStatusDate', (q) => q.eq('universityId', campus).eq('status', 'published'))
    .order('desc')
    .take(7);
  const rotation = Math.floor(cutoff / DAY_MS) % campusResidents.length;
  const ranked = campusResidents
    .map((r, i) => ({
      key: r.key,
      score:
        fresh.reduce(
          (n, s) => n + (s.residentKey === r.key ? 8 : s.material.includes(r.name) ? 4 : 0),
          0,
        ) +
        (base?.story?.main.residents.includes(r.key) ? 3 : 0) -
        recent.filter((e) => e.participants.includes(r.key)).length,
      tie: (i + rotation) % campusResidents.length,
    }))
    .sort((a, b) => b.score - a.score || a.tie - b.tie);
  const participants = validateCast(ranked.slice(0, 4).map((r) => r.key));
  const sources = fresh.filter((s) => !s.residentKey || participants.includes(s.residentKey));
  for (const unused of fresh.filter((s) => !sources.includes(s))) await ctx.db.delete(unused._id);
  const sourceIds = sources.map((s) => s._id);
  const lineageId =
    base?.lineageId ?? (await ctx.db.insert('townDailyLineages', { universityId: campus }));
  const editionId = await ctx.db.insert('townDailyEditions', {
    townId: 'ttown',
    historical: false,
    universityId: campus,
    lineageId,
    dateKey: date,
    cutoff,
    periodStart: cutoff - DAY_MS,
    status: 'generating',
    stage: 'story',
    participants,
    sourceIds,
    baseEditionId: base?._id,
    baseCommitments: base?.story?.commitments ?? [],
    messages: [],
    leaseFence: 0,
    leaseUntil: 0,
    requestStarted: false,
    providerAttempts: 0,
    titleRepairAttempts: 0,
    complexStageAttempts: emptyComplexStageAttempts(),
    factualRevisions: 0,
    retries: 0,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  });
  for (const sourceId of sourceIds) {
    await ctx.db.insert('townDailySourceUses', { sourceId, editionId });
    await ctx.db.patch(sourceId, { originEditionId: editionId });
  }
  await ctx.db.patch(state._id, { activeEditionId: editionId, updatedAt: Date.now() });
  await audit(ctx, campus, 'generate', editionId, actorToken);
  await ctx.scheduler.runAfter(0, advanceRef, { editionId });
  return editionId;
}
export async function resumeEdition(
  ctx: MutationCtx,
  editionId: Id<'townDailyEditions'>,
  actorToken?: string,
) {
  if (!enabled()) return false;
  const run = await ctx.db.get(editionId);
  if (!run || run.status !== 'failed') return false;
  // A rejected fixed edition cannot be repeatedly judged until a model agrees.
  if (run.lastError === 'factual_mismatch') throw new Error('TOWN_DAILY_FACTUAL_REVIEW_REJECTED');
  const state = await ctx.db
    .query('townDailyStoryStates')
    .withIndex('byCampus', (q) => q.eq('universityId', run.universityId))
    .unique();
  if (!state || (state.highWaterDate && run.dateKey <= state.highWaterDate))
    throw new Error('TOWN_DAILY_STALE_DATE');
  if (state.activeEditionId && state.activeEditionId !== run._id)
    throw new Error('TOWN_DAILY_BUSY');
  // Do not resume a draft whose base is no longer the latest committed story.
  if (state.latestEditionId !== run.baseEditionId) throw new Error('TOWN_DAILY_STALE_BASE');
  if (!(await editionSafe(ctx.db, run))) {
    await withdrawEdition(ctx, run);
    return false;
  }
  if (isDailyComplexStage(run.stage) && dailyProviderAttempts(run) >= dailyStageCap(run.stage))
    throw new Error('TOWN_DAILY_REQUEST_LIMIT');
  await ctx.db.patch(run._id, {
    status: 'generating',
    providerAttempts:
      isDailyComplexStage(run.stage) || run.stage === 'publish' ? dailyProviderAttempts(run) : 0,
    titleRepairAttempts: dailyTitleAttempts(run),
    retries: 0,
    leaseUntil: 0,
    requestStarted: false,
    leaseFence: run.leaseFence + 1,
    updatedAt: Date.now(),
  });
  await ctx.db.patch(state._id, { activeEditionId: run._id, updatedAt: Date.now() });
  await audit(ctx, run.universityId, 'resume', run._id, actorToken);
  await ctx.scheduler.runAfter(0, advanceRef, { editionId });
  return true;
}
export async function failStage(
  ctx: MutationCtx,
  run: Doc<'townDailyEditions'>,
  code: TownDailyFailureCode = 'provider',
  terminal = false,
) {
  if (
    !terminal &&
    code === 'factual_mismatch' &&
    run.content &&
    canReviseRejectedDaily(run, {
      editor: dailyStageCap('editor'),
      translate: dailyStageCap('translate'),
      verify: dailyStageCap('verify'),
    })
  ) {
    const signature = townDailyContentSignature(run.content);
    const rejected = appendRejectedDailySignature(run.rejectedContentSignatures, signature);
    if (!rejected) return failStage(ctx, run, code, true);
    await ctx.db.patch(run._id, {
      stage: 'editor',
      status: 'generating',
      factualRevisions: (run.factualRevisions ?? 0) + 1,
      rejectedContentSignatures: rejected,
      factualReviewPassed: undefined,
      paperZh: undefined,
      content: undefined,
      providerAttempts: run.complexStageAttempts!.editor,
      titleRepairAttempts: run.complexStageAttempts!.titleRepair,
      retries: 0,
      leaseFence: run.leaseFence + 1,
      leaseUntil: 0,
      requestStarted: false,
      lastError: code,
      updatedAt: Date.now(),
    });
    await audit(ctx, run.universityId, 'revise_factual_content', run._id);
    await ctx.scheduler.runAfter(0, advanceRef, { editionId: run._id });
    return;
  }
  const exhausted =
    terminal ||
    code === 'factual_mismatch' ||
    run.retries >= 2 ||
    (isDailyComplexStage(run.stage) && dailyProviderAttempts(run) >= dailyStageCap(run.stage));
  await ctx.db.patch(run._id, {
    status: exhausted ? 'failed' : 'generating',
    retries: exhausted ? run.retries : run.retries + 1,
    leaseFence: run.leaseFence + 1,
    leaseUntil: exhausted ? 0 : Date.now() + 30_000,
    requestStarted: false,
    lastError: code,
    updatedAt: Date.now(),
  });
  if (exhausted) {
    const state = await ctx.db
      .query('townDailyStoryStates')
      .withIndex('byCampus', (q) => q.eq('universityId', run.universityId))
      .unique();
    if (state?.activeEditionId === run._id)
      await ctx.db.patch(state._id, { activeEditionId: undefined });
    await audit(ctx, run.universityId, 'stage_failed', run._id);
  } else await ctx.scheduler.runAfter(30_000, advanceRef, { editionId: run._id });
}
export async function claimStage(ctx: MutationCtx, editionId: Id<'townDailyEditions'>) {
  if (!enabled()) return null;
  const run = await ctx.db.get(editionId);
  if (!run || run.status !== 'generating' || run.leaseUntil > Date.now()) return null;
  if (!(await editionSafe(ctx.db, run))) {
    await withdrawEdition(ctx, run);
    return null;
  }
  const state = await ctx.db
    .query('townDailyStoryStates')
    .withIndex('byCampus', (q) => q.eq('universityId', run.universityId))
    .unique();
  if (
    !state ||
    state.activeEditionId !== run._id ||
    (state.highWaterDate && run.dateKey <= state.highWaterDate) ||
    state.latestEditionId !== run.baseEditionId
  ) {
    await withdrawEdition(ctx, run);
    return null;
  }
  // A dead action that had already claimed this stage consumes a retry.
  if (run.requestStarted) {
    await failStage(ctx, run, 'timeout');
    return null;
  }
  // Upgrade unpublished checkpoints from the previous editorial format, not historical editions.
  if ((run.stage === 'translate' || run.stage === 'publish') && run.paperZh) {
    try {
      parsePaperZh(run.paperZh, run.story?.minor.length ?? 0);
    } catch (error) {
      if (!(error instanceof Error) || !error.message.startsWith('TOWN_DAILY_CHAPTER_TITLE'))
        throw error;
      // An old checkpoint has no trustworthy balance for its earlier editor stage.
      // Keep it private instead of granting fresh editorial or title-repair requests.
      if (!run.complexStageAttempts) {
        await failStage(ctx, run, 'invalid_output', true);
        return null;
      }
      await ctx.db.patch(run._id, {
        stage: 'editor',
        paperZh: undefined,
        content: undefined,
        retries: 0,
        providerAttempts: run.complexStageAttempts?.editor ?? 0,
        titleRepairAttempts: run.complexStageAttempts?.titleRepair ?? 0,
      });
      run.stage = 'editor';
      run.paperZh = undefined;
      run.content = undefined;
      run.providerAttempts = run.complexStageAttempts?.editor ?? 0;
      run.titleRepairAttempts = run.complexStageAttempts?.titleRepair ?? 0;
    }
  }
  if (run.stage === 'publish' && run.content && run.factualReviewPassed !== true) {
    // Additive migration for unpublished old checkpoints; historical publications stay readable.
    await ctx.db.patch(run._id, {
      stage: 'verify',
      retries: 0,
      providerAttempts: run.complexStageAttempts?.verify ?? 0,
    });
    run.stage = 'verify';
    run.retries = 0;
    run.providerAttempts = run.complexStageAttempts?.verify ?? 0;
  }
  if (run.stage === 'publish') {
    await publishEdition(ctx, run);
    return null;
  }
  if (
    run.stage === 'verify' &&
    run.content &&
    run.rejectedContentSignatures?.includes(townDailyContentSignature(run.content))
  ) {
    // A revision that reproduces rejected content cannot spend another verdict request.
    await failStage(ctx, run, 'factual_mismatch');
    return null;
  }
  if (isDailyComplexStage(run.stage) && dailyProviderAttempts(run) >= dailyStageCap(run.stage)) {
    await failStage(ctx, run, 'provider', true);
    return null;
  }
  let factualChecks: TownDailyFactualLedger | undefined;
  if (run.stage === 'verify') {
    try {
      factualChecks = await loadTownDailyFactualLedger(ctx.db, run);
    } catch (error) {
      if (!(error instanceof Error) || error.message !== 'TOWN_DAILY_FACTUAL_REVIEW_REJECTED')
        throw error;
      // Overflow is an unsupported edition, not a provider request or a new lease.
      await failStage(ctx, run, 'factual_mismatch');
      return null;
    }
  }
  const fence = run.leaseFence + 1;
  await ctx.db.patch(run._id, {
    leaseFence: fence,
    leaseUntil: Date.now() + LEASE_MS,
    requestStarted: true,
    updatedAt: Date.now(),
  });
  return {
    fence,
    stage: run.stage,
    providerAttempts: isDailyComplexStage(run.stage) ? dailyProviderAttempts(run) : 0,
    prompt: await buildTownPrompt(ctx.db, run, factualChecks),
  };
}
export async function fencedRun(
  ctx: MutationCtx,
  editionId: Id<'townDailyEditions'>,
  fence: number,
) {
  const run = await ctx.db.get(editionId);
  if (
    !enabled() ||
    !run ||
    run.status !== 'generating' ||
    run.leaseFence !== fence ||
    run.leaseUntil <= Date.now() ||
    !run.requestStarted
  )
    return null;
  if (!(await editionSafe(ctx.db, run))) {
    await withdrawEdition(ctx, run);
    return null;
  }
  return run;
}
export async function saveStage(ctx: MutationCtx, run: Doc<'townDailyEditions'>, raw: string) {
  const input = parseOutput(raw);
  if (run.stage !== 'verify') {
    assertTownAgency(input, await sourceStudentNicknames(ctx.db, run));
    await assertNoPrivateQuotation(ctx.db, run.sourceIds, raw);
  }
  const common = {
    retries: 0,
    providerAttempts: 0,
    titleRepairAttempts: run.complexStageAttempts ? dailyTitleAttempts(run) : 0,
    lastError: undefined,
    leaseUntil: 0,
    requestStarted: false,
    updatedAt: Date.now(),
  };
  if (run.stage === 'story')
    await ctx.db.patch(run._id, {
      ...common,
      story: parseStory(input, run.participants),
      stage: 'chat',
    });
  else if (run.stage === 'chat') {
    const contribution = parseContribution(input, run.participants);
    const messages = [
      ...run.messages,
      { residentKey: run.nextSpeaker ?? run.participants[0], text: contribution.text },
    ];
    if (messages.length > MAX_MESSAGES) throw new Error('TOWN_DAILY_MESSAGE_LIMIT');
    const done = messages.length === MAX_MESSAGES || (messages.length >= 10 && contribution.end);
    // Give each selected guest/resident an opening contribution, then let the model
    // choose the flow. Otherwise two speakers can monopolize all 15 turns.
    const unheard = run.participants.filter((key) => !messages.some((m) => m.residentKey === key));
    const repeats =
      messages.slice(-2).length === 2 &&
      messages.slice(-2).every((m) => m.residentKey === contribution.nextSpeaker);
    const nextSpeaker = unheard.length
      ? unheard.includes(contribution.nextSpeaker)
        ? contribution.nextSpeaker
        : unheard[0]
      : repeats
        ? run.participants.find((key) => key !== contribution.nextSpeaker)!
        : contribution.nextSpeaker;
    await ctx.db.patch(run._id, {
      ...common,
      messages,
      nextSpeaker,
      stage: done ? 'editor' : 'chat',
    });
  } else if (run.stage === 'editor') {
    const paperZh = parsePaperZh(input, run.story!.minor.length);
    await ctx.db.patch(run._id, {
      ...common,
      paperZh,
      stage: 'translate',
    });
  } else if (run.stage === 'translate') {
    const names = await sourceStudentNicknames(ctx.db, run);
    const content = parseTranslation(
      translationNames(names).restorePairs(parseEnglishTranslation(input, run)),
      run,
    );
    assertEnglishDailyText(content, names);
    assertTownAgency(content, names);
    await assertNoPrivateQuotation(ctx.db, run.sourceIds, JSON.stringify(content));
    await ctx.db.patch(run._id, {
      ...common,
      content,
      factualReviewPassed: undefined,
      stage: 'verify',
    });
  } else if (run.stage === 'verify') {
    assertTownDailyFactualReview(raw, await loadTownDailyFactualLedger(ctx.db, run));
    await ctx.db.patch(run._id, { ...common, factualReviewPassed: true, stage: 'publish' });
  } else throw new Error('TOWN_DAILY_STAGE');
  await ctx.scheduler.runAfter(0, advanceRef, { editionId: run._id });
}
async function publishEdition(ctx: MutationCtx, run: Doc<'townDailyEditions'>) {
  if (
    !enabled() ||
    !run.content ||
    !run.story ||
    !run.paperZh ||
    run.factualReviewPassed !== true ||
    run.messages.length < 10 ||
    run.messages.length > MAX_MESSAGES
  )
    throw new Error('TOWN_DAILY_INCOMPLETE');
  validateCast(run.participants);
  parseStory(run.story, run.participants);
  parsePaperZh(run.paperZh, run.story.minor.length);
  parseTranslation(run.content, run);
  assertTownAgency(run.content, await sourceStudentNicknames(ctx.db, run));
  await assertNoPrivateQuotation(ctx.db, run.sourceIds, JSON.stringify(run.content));
  if (!(await sourcesValid(ctx.db, run.sourceIds, run.universityId))) {
    await withdrawEdition(ctx, run);
    return;
  }
  const state = await ctx.db
    .query('townDailyStoryStates')
    .withIndex('byCampus', (q) => q.eq('universityId', run.universityId))
    .unique();
  if (
    !state ||
    state.activeEditionId !== run._id ||
    (state.highWaterDate && state.highWaterDate >= run.dateKey) ||
    state.latestEditionId !== run.baseEditionId
  )
    throw new Error('TOWN_DAILY_STALE_DATE');
  const now = Date.now();
  // Events, continuity and public content become visible in this single transaction.
  for (const [i, event] of [run.story.main, ...run.story.minor].entries())
    await ctx.db.insert('townDailyEvents', {
      universityId: run.universityId,
      editionId: run._id,
      dateKey: run.dateKey,
      kind: i === 0 ? 'main' : 'minor',
      ...event,
    });
  await ctx.db.patch(state._id, {
    activeEditionId: undefined,
    latestEditionId: run._id,
    highWaterDate: run.dateKey,
    commitments: run.story.commitments,
    updatedAt: now,
  });
  await ctx.db.patch(run._id, {
    status: 'published',
    publishedAt: now,
    leaseUntil: 0,
    requestStarted: false,
    updatedAt: now,
  });
  await audit(ctx, run.universityId, 'published', run._id);
}
