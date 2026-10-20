import { complexModelCandidates, complexModelSettings } from './util/billingPlan';
import { routeModelFallback } from './util/modelFallback';
import { parseLlmJsonObject } from './util/llmJson';
import { ProviderRequestError } from './util/providerError';
import { llmTaskSettings } from './util/llmTaskSettings';
import { getChatModel } from './util/llm';
import { prepareTownPaper } from './campus/townDailyTitleRepair';
import { belongsToTtown } from './schoolRegistry/town';
import { makeFunctionReference, paginationOptsValidator } from 'convex/server';
import { ConvexError, v } from 'convex/values';
import { internalAction, internalMutation, mutation, query } from './_generated/server';
import type { Id } from './_generated/dataModel';
import { campusIdentityArgValidators as identity, requireAdminActor } from './campus/identity';
import { townDailyActor, disclosureFor } from './campus/townDailyAccess';
import { TOWN_DAILY_DISCLOSURE_VERSION, type TownDailyEditionResult } from '../shared/townDaily';
import {
  enabled,
  automaticDailyEnabled,
  dateKey,
  cutoffForDate,
  publicView,
} from './campus/townDailyValidation';
import {
  editionSafe,
  withdrawEdition,
  cleanupSourceBatch,
  cleanupLineageBatch,
} from './campus/townDailyPrivacy';
import {
  audit,
  startEdition,
  resumeEdition,
  claimStage,
  fencedRun,
  reserveDailyRequest,
  saveStage,
  failStage,
  advanceRef,
} from './campus/townDailyPipeline';
import { chatCompletion } from './util/llm';
import {
  classifyTownDailyFailure,
  townDailyFailureCode,
  type TownDailyFailureCode,
} from './campus/townDailyFailures';
import { openCampusUniversityIds } from './campus/config';
export { getPublishedTownContext } from './campus/townDailyContext';
export { invalidateTownSource, deleteTownDailyAccountBatch } from './campus/townDailyPrivacy';
export { assertTownChatDisclosure } from './campus/townDailyAccess';

export const getChatDisclosure = query({
  args: identity,
  handler: async (ctx, args) => {
    const actor = await townDailyActor(ctx, args),
      record = await disclosureFor(ctx.db, actor.tokenIdentifier, actor.universityId);
    return {
      enabled: enabled(),
      accepted: record?.version === TOWN_DAILY_DISCLOSURE_VERSION,
      version: TOWN_DAILY_DISCLOSURE_VERSION,
    };
  },
});
export const acknowledgeChatDisclosure = mutation({
  args: { ...identity, version: v.string() },
  handler: async (ctx, args) => {
    const actor = await townDailyActor(ctx, args);
    if (args.version !== TOWN_DAILY_DISCLOSURE_VERSION)
      throw new ConvexError({ code: 'TOWN_CHAT_DISCLOSURE_VERSION' });
    const record = await disclosureFor(ctx.db, actor.tokenIdentifier, actor.universityId);
    if (record?.version !== args.version) {
      const value = {
        universityId: actor.universityId,
        studentToken: actor.tokenIdentifier,
        version: args.version,
        acceptedAt: Date.now(),
      };
      if (record) await ctx.db.replace(record._id, value);
      else await ctx.db.insert('townDailyDisclosures', value);
    }
    return { enabled: enabled(), accepted: true, version: TOWN_DAILY_DISCLOSURE_VERSION };
  },
});
export const listEditions = query({
  args: { ...identity, paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    const actor = await townDailyActor(ctx, args);
    const result = await ctx.db
      .query('townDailyEditions')
      .withIndex('byTownStatusDate', (q) => q.eq('townId', actor.townId).eq('status', 'published'))
      .order('desc')
      .paginate({
        ...args.paginationOpts,
        numItems: Math.max(1, Math.min(20, args.paginationOpts.numItems)),
      });
    const page: { id: string; dateKey: string }[] = [];
    for (const row of result.page)
      if (!row.historical && row.content && (await editionSafe(ctx.db, row)))
        page.push({ id: row._id, dateKey: row.dateKey });
    return { ...result, page };
  },
});
export const getEdition = query({
  args: { ...identity, editionId: v.optional(v.id('townDailyEditions')) },
  handler: async (ctx, args): Promise<TownDailyEditionResult> => {
    const actor = await townDailyActor(ctx, args);
    const result: TownDailyEditionResult = { enabled: enabled(), edition: null, status: 'empty' };
    if (args.editionId) {
      const row = await ctx.db.get(args.editionId);
      if (
        !row ||
        !belongsToTtown(row) ||
        row.status === 'hidden' ||
        !(await editionSafe(ctx.db, row))
      )
        return result;
      result.edition = publicView(row);
      result.status = result.edition ? 'ready' : row.status === 'failed' ? 'failed' : 'generating';
      return result;
    }
    const published = await ctx.db
      .query('townDailyEditions')
      .withIndex('byTownStatusDate', (q) => q.eq('townId', actor.townId).eq('status', 'published'))
      .order('desc')
      .take(10);
    for (const row of published)
      if (!row.historical && (await editionSafe(ctx.db, row))) {
        result.edition = publicView(row);
        if (result.edition) return { ...result, status: 'ready' };
      }
    const latest = await ctx.db
      .query('townDailyEditions')
      .withIndex('byCampusDate', (q) => q.eq('universityId', actor.universityId))
      .order('desc')
      .first();
    if (latest?.status === 'generating') result.status = 'generating';
    else if (latest?.status === 'failed') result.status = 'failed';
    return result;
  },
});
const editionArg = { editionId: v.id('townDailyEditions') };
export const generate = internalMutation({
  args: { universityId: v.string(), dateKey: v.string() },
  handler: (ctx, args) => startEdition(ctx, args.universityId, args.dateKey),
});
export const resume = internalMutation({
  args: editionArg,
  handler: (ctx, args) => resumeEdition(ctx, args.editionId),
});
export const hide = internalMutation({
  args: editionArg,
  handler: async (ctx, args) => {
    const run = await ctx.db.get(args.editionId);
    if (!run) return;
    await withdrawEdition(ctx, run);
    await audit(ctx, run.universityId, 'hide', run._id);
  },
});
export const adminGenerate = mutation({
  args: { ...identity, dateKey: v.string() },
  handler: async (ctx, args) => {
    const actor = await requireAdminActor(ctx, args);
    return startEdition(ctx, actor.universityId, args.dateKey, actor.tokenIdentifier);
  },
});
export const adminResume = mutation({
  args: { ...identity, ...editionArg },
  handler: async (ctx, args) => {
    const actor = await requireAdminActor(ctx, args),
      run = await ctx.db.get(args.editionId);
    if (!run || !belongsToTtown(run)) throw new ConvexError({ code: 'TOWN_DAILY_ACCESS' });
    return resumeEdition(ctx, run._id, actor.tokenIdentifier);
  },
});
export const adminHide = mutation({
  args: { ...identity, ...editionArg },
  handler: async (ctx, args) => {
    const actor = await requireAdminActor(ctx, args),
      run = await ctx.db.get(args.editionId);
    if (!run || !belongsToTtown(run)) throw new ConvexError({ code: 'TOWN_DAILY_ACCESS' });
    await withdrawEdition(ctx, run);
    await audit(ctx, run.universityId, 'hide', run._id, actor.tokenIdentifier);
  },
});
export const claim = internalMutation({
  args: editionArg,
  handler: (ctx, args) => claimStage(ctx, args.editionId),
});
const fencedArgs = { ...editionArg, fence: v.number() };
export const verifyLease = internalMutation({
  args: fencedArgs,
  handler: async (ctx, args) => !!(await fencedRun(ctx, args.editionId, args.fence)),
});
export const reserveRequest = internalMutation({
  args: { ...fencedArgs, kind: v.union(v.literal('primary'), v.literal('title')) },
  handler: (ctx, args) => reserveDailyRequest(ctx, args.editionId, args.fence, args.kind),
});
export const checkpoint = internalMutation({
  args: { ...fencedArgs, raw: v.string() },
  handler: async (ctx, args) => {
    const run = await fencedRun(ctx, args.editionId, args.fence);
    if (!run) return false;
    await saveStage(ctx, run, args.raw);
    return true;
  },
});
export const fail = internalMutation({
  args: {
    ...fencedArgs,
    errorCode: v.optional(townDailyFailureCode),
    terminal: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const run = await fencedRun(ctx, args.editionId, args.fence);
    if (run) await failStage(ctx, run, args.errorCode ?? 'provider', args.terminal);
  },
});
// Publication runs atomically inside claim. If that transaction aborts, account for the
// failure in a separate mutation; never catch a partially written publication transaction.
export const failPublication = internalMutation({
  args: { ...editionArg, errorCode: v.optional(townDailyFailureCode) },
  handler: async (ctx, args) => {
    if (!enabled()) return true;
    const run = await ctx.db.get(args.editionId);
    if (!run || run.status !== 'generating') return true;
    if (run.stage !== 'publish') return false;
    if (run.leaseUntil <= Date.now() && !run.requestStarted)
      await failStage(ctx, run, args.errorCode ?? 'invalid_output');
    return true;
  },
});
const failPublicationRef = makeFunctionReference<
  'mutation',
  { editionId: Id<'townDailyEditions'>; errorCode?: TownDailyFailureCode },
  boolean
>('townDaily:failPublication');
const claimRef = makeFunctionReference<
  'mutation',
  { editionId: Id<'townDailyEditions'> },
  Awaited<ReturnType<typeof claimStage>>
>('townDaily:claim');
const reserveRef = makeFunctionReference<
  'mutation',
  { editionId: Id<'townDailyEditions'>; fence: number; kind: 'primary' | 'title' },
  boolean
>('townDaily:reserveRequest');
const checkpointRef = makeFunctionReference<
  'mutation',
  { editionId: Id<'townDailyEditions'>; fence: number; raw: string },
  boolean
>('townDaily:checkpoint');
const failRef = makeFunctionReference<
  'mutation',
  {
    editionId: Id<'townDailyEditions'>;
    fence: number;
    errorCode?: TownDailyFailureCode;
    terminal?: boolean;
  },
  null
>('townDaily:fail');
export const advance = internalAction({
  args: editionArg,
  handler: async (ctx, args): Promise<null> => {
    let claim: Awaited<ReturnType<typeof claimStage>>;
    try {
      claim = await ctx.runMutation(claimRef, args);
    } catch (error) {
      if (
        !(await ctx.runMutation(failPublicationRef, {
          ...args,
          errorCode: classifyTownDailyFailure(error),
        }))
      )
        throw error;
      return null;
    }
    if (!claim) return null;
    const { prompt, stage, providerAttempts } = claim;
    const lease = { ...args, fence: claim.fence };
    let attempted = false;
    let blocked = false;
    const candidates =
      prompt.purpose === 'complex' && !prompt.model
        ? complexModelCandidates(getChatModel('complex'))
        : [];
    const fallback = candidates.length > 1;
    const sampling = llmTaskSettings(
      stage === 'story'
        ? 'dailyStory'
        : stage === 'editor'
          ? 'dailyEditor'
          : stage === 'translate' || stage === 'verify'
            ? 'dailyTranslation'
            : 'nightChat',
      prompt.model ?? getChatModel(prompt.purpose),
    );
    try {
      const generate = async (model: string, deadline: number) => {
        const response = await chatCompletion({
          model,
          ...sampling,
          ...(prompt.purpose === 'complex'
            ? complexModelSettings(model, stage === 'verify' ? 1800 : 6500, sampling)
            : { enable_thinking: false, ...sampling, max_tokens: 800 }),
          stream: false,
          timeoutMs: Math.max(1, deadline - Date.now()),
          maxRequestAttempts: 1,
          messages: [
            { role: 'system', content: prompt.system },
            { role: 'user', content: prompt.user },
          ],
          response_format: { type: 'json_object' },
          beforeRequestAttempt: async () => {
            if (
              (!fallback && attempted) ||
              !(await ctx.runMutation(reserveRef, { ...lease, kind: 'primary' }))
            ) {
              blocked = true;
              throw new Error('TOWN_DAILY_REQUEST_FENCED');
            }
            attempted = true;
          },
        });
        parseLlmJsonObject(response.content);
        return { outcome: response };
      };
      const response = fallback
        ? await routeModelFallback({
            candidates: candidates.slice(providerAttempts, 4),
            budgetMs: 75_000,
            // A full bilingual edition needs more than the small-task 20s cap.
            // Keep the shared 75s deadline, Flash reserve and durable four-call ceiling.
            candidateBudgetMs:
              stage === 'translate'
                ? (model) => (model === candidates[0] ? 35_000 : undefined)
                : undefined,
            shouldStop: () => blocked,
            generate,
          })
        : (await generate(prompt.model ?? getChatModel(prompt.purpose), Date.now() + 75_000))
            .outcome;
      let raw = response.content;
      if (stage === 'editor') {
        raw = await prepareTownPaper(raw, prompt.user);
      }
      await ctx.runMutation(checkpointRef, { ...lease, raw });
    } catch (error) {
      // Do not persist provider errors, prompts or private data in audit/error fields.
      await ctx.runMutation(failRef, {
        ...lease,
        errorCode: classifyTownDailyFailure(error),
        terminal: error instanceof ProviderRequestError && error.failure === 'auth',
      });
    }
    return null;
  },
});
export const dailyTrigger = internalMutation({
  args: {},
  handler: async (ctx) => {
    if (!automaticDailyEnabled()) return;
    const date = dateKey(Date.now());
    if (Date.now() < cutoffForDate(date)) return;
    for (const campus of openCampusUniversityIds)
      if (campus === 'thu_town') await startEdition(ctx, campus, date);
  },
});
export const recover = internalMutation({
  args: {},
  handler: async (ctx) => {
    if (!enabled()) return;
    const runs = await ctx.db
      .query('townDailyEditions')
      .withIndex('byStatusLease', (q) => q.eq('status', 'generating').lte('leaseUntil', Date.now()))
      .take(10);
    for (const run of runs) await ctx.scheduler.runAfter(0, advanceRef, { editionId: run._id });
    const date = dateKey(Date.now());
    if (automaticDailyEnabled() && Date.now() >= cutoffForDate(date))
      for (const campus of openCampusUniversityIds)
        if (campus === 'thu_town') await startEdition(ctx, campus, date);
  },
});
export const cleanupLineage = internalMutation({
  args: { lineageId: v.id('townDailyLineages'), cursor: v.union(v.string(), v.null()) },
  handler: async (ctx, args) => {
    await cleanupLineageBatch(ctx, args.lineageId, args.cursor);
    return null;
  },
});
export const cleanupSource = internalMutation({
  args: { sourceId: v.id('townDailySources') },
  handler: async (ctx, args) => {
    await cleanupSourceBatch(ctx, args.sourceId);
    return null;
  },
});
