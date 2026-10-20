import { makeFunctionReference } from 'convex/server';
import type { MutationCtx, QueryCtx } from '../_generated/server';
import type { Doc, Id } from '../_generated/dataModel';
import { sourcesValid } from './townDailySources';
const cleanupRef = makeFunctionReference<
  'mutation',
  { lineageId: Id<'townDailyLineages'>; cursor: string | null },
  null
>('townDaily:cleanupLineage');
const sourceCleanupRef = makeFunctionReference<
  'mutation',
  { sourceId: Id<'townDailySources'> },
  null
>('townDaily:cleanupSource');
export async function lineageValid(db: QueryCtx['db'], run: Doc<'townDailyEditions'>) {
  const lineage = await db.get(run.lineageId);
  return (
    !!lineage &&
    lineage.universityId === run.universityId &&
    (!lineage.withdrawnFrom || run.dateKey < lineage.withdrawnFrom)
  );
}
export async function editionSafe(db: QueryCtx['db'], run: Doc<'townDailyEditions'>) {
  return (await lineageValid(db, run)) && (await sourcesValid(db, run.sourceIds, run.universityId));
}
export async function purgeEdition(ctx: MutationCtx, run: Doc<'townDailyEditions'>) {
  await ctx.db.patch(run._id, {
    status: 'hidden',
    story: undefined,
    content: undefined,
    paperZh: undefined,
    messages: [],
    baseCommitments: [],
    sourceIds: [],
    nextSpeaker: undefined,
    baseEditionId: undefined,
    leaseFence: run.leaseFence + 1,
    leaseUntil: 0,
    requestStarted: false,
    lastError: 'source_withdrawn',
    updatedAt: Date.now(),
  });
  const events = await ctx.db
    .query('townDailyEvents')
    .withIndex('byEdition', (q) => q.eq('editionId', run._id))
    .take(3);
  for (const event of events) await ctx.db.delete(event._id);
  const uses = await ctx.db
    .query('townDailySourceUses')
    .withIndex('byEdition', (q) => q.eq('editionId', run._id))
    .take(48);
  for (const use of uses) await ctx.db.delete(use._id);
  const state = await ctx.db
    .query('townDailyStoryStates')
    .withIndex('byCampus', (q) => q.eq('universityId', run.universityId))
    .unique();
  if (state)
    await ctx.db.patch(state._id, {
      ...(state.activeEditionId === run._id ? { activeEditionId: undefined } : {}),
      ...(state.latestEditionId === run._id ? { latestEditionId: undefined, commitments: [] } : {}),
      updatedAt: Date.now(),
    });
}
/** One lineage barrier immediately blocks all descendants, even before batched physical cleanup. */
export async function withdrawEdition(ctx: MutationCtx, run: Doc<'townDailyEditions'>) {
  const lineage = await ctx.db.get(run.lineageId);
  if (lineage && (!lineage.withdrawnFrom || run.dateKey < lineage.withdrawnFrom)) {
    await ctx.db.patch(lineage._id, { withdrawnFrom: run.dateKey });
    await ctx.scheduler.runAfter(0, cleanupRef, { lineageId: lineage._id, cursor: null });
  }
  const state = await ctx.db
    .query('townDailyStoryStates')
    .withIndex('byCampus', (q) => q.eq('universityId', run.universityId))
    .unique();
  if (state) {
    const latest = state.latestEditionId ? await ctx.db.get(state.latestEditionId) : null;
    const active = state.activeEditionId ? await ctx.db.get(state.activeEditionId) : null;
    await ctx.db.patch(state._id, {
      ...(latest?.lineageId === run.lineageId && latest.dateKey >= run.dateKey
        ? { latestEditionId: undefined, commitments: [] }
        : {}),
      ...(active?.lineageId === run.lineageId && active.dateKey >= run.dateKey
        ? { activeEditionId: undefined }
        : {}),
      updatedAt: Date.now(),
    });
  }
  await purgeEdition(ctx, run);
}
async function invalidateSource(ctx: MutationCtx, source: Doc<'townDailySources'>) {
  await ctx.db.patch(source._id, { valid: false, material: '', snapshot: '' });
  const first = source.originEditionId
    ? null
    : await ctx.db
        .query('townDailySourceUses')
        .withIndex('bySource', (q) => q.eq('sourceId', source._id))
        .first();
  const rootId = source.originEditionId ?? first?.editionId;
  if (rootId) {
    const root = await ctx.db.get(rootId);
    if (root) {
      if (!source.originEditionId) await ctx.db.patch(source._id, { originEditionId: root._id });
      await withdrawEdition(ctx, root);
    }
  }
  await ctx.scheduler.runAfter(0, sourceCleanupRef, { sourceId: source._id });
}
/** Call in the SAME mutation as a source edit/delete/hide. No model calls. */
export async function invalidateTownSource(
  ctx: MutationCtx,
  type: 'forumPost' | 'forumReply' | 'privateMessage',
  id: string,
): Promise<void> {
  const direct = await ctx.db
    .query('townDailySources')
    .withIndex('bySource', (q) => q.eq('type', type).eq('sourceId', id))
    .collect();
  const related =
    type === 'forumPost'
      ? await ctx.db
          .query('townDailySources')
          .withIndex('byParent', (q) => q.eq('parentId', id))
          .collect()
      : type === 'privateMessage'
        ? await ctx.db
            .query('townDailySources')
            .withIndex('byPaired', (q) => q.eq('pairedId', id))
            .collect()
        : [];
  for (const source of new Map([...direct, ...related].map((s) => [s._id, s])).values())
    await invalidateSource(ctx, source);
}
/** Return true while work was performed. Call repeatedly before dropping core account data. */
export async function deleteTownDailyAccountBatch(
  ctx: MutationCtx,
  studentToken: string,
): Promise<boolean> {
  const disclosure = await ctx.db
    .query('townDailyDisclosures')
    .withIndex('byAccountCampus', (q) => q.eq('studentToken', studentToken))
    .first();
  if (disclosure) {
    await ctx.db.delete(disclosure._id);
    return true;
  }
  const source = await ctx.db
    .query('townDailySources')
    .withIndex('byAccount', (q) => q.eq('studentToken', studentToken))
    .first();
  if (source) {
    await invalidateSource(ctx, source);
    // Keep the source's owner/root link until every affected descendant is physically purged.
    // This also survives a preceding edit/delete that already hid the origin edition.
    await cleanupSourceBatch(ctx, source._id);
    return true;
  }
  const logs = await ctx.db
    .query('townDailyAudit')
    .withIndex('byActor', (q) => q.eq('actorToken', studentToken))
    .take(20);
  for (const log of logs) await ctx.db.patch(log._id, { actorToken: undefined });
  return logs.length > 0;
}
export async function cleanupSourceBatch(ctx: MutationCtx, sourceId: Id<'townDailySources'>) {
  const source = await ctx.db.get(sourceId);
  if (!source || source.valid) return;
  const root = source.originEditionId ? await ctx.db.get(source.originEditionId) : null;
  if (root) {
    const page = await ctx.db
      .query('townDailyEditions')
      .withIndex('byLineageDate', (q) =>
        q.eq('lineageId', root.lineageId).gte('dateKey', root.dateKey),
      )
      .paginate({ numItems: 5, cursor: source.cleanupCursor ?? null });
    for (const run of page.page) await purgeEdition(ctx, run);
    if (!page.isDone) {
      await ctx.db.patch(sourceId, { cleanupCursor: page.continueCursor });
      await ctx.scheduler.runAfter(0, sourceCleanupRef, { sourceId });
      return;
    }
  }
  await ctx.db.delete(sourceId);
}
export async function cleanupLineageBatch(
  ctx: MutationCtx,
  lineageId: Id<'townDailyLineages'>,
  cursor: string | null,
) {
  const lineage = await ctx.db.get(lineageId);
  if (!lineage?.withdrawnFrom) return;
  const page = await ctx.db
    .query('townDailyEditions')
    .withIndex('byLineageDate', (q) =>
      q.eq('lineageId', lineageId).gte('dateKey', lineage.withdrawnFrom!),
    )
    .paginate({ numItems: 5, cursor });
  for (const run of page.page) await purgeEdition(ctx, run);
  if (!page.isDone)
    await ctx.scheduler.runAfter(0, cleanupRef, { lineageId, cursor: page.continueCursor });
}
