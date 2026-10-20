import { paginationOptsValidator } from 'convex/server';
import { ConvexError, v } from 'convex/values';
import {
  internalMutation,
  internalQuery,
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from './_generated/server';
import {
  campusIdentityArgValidators,
  requireInvitedCampusActor,
  requireAdminActor,
  type CampusIdentityArgs,
} from './campus/identity';
import { requirePersonalCampusProfile } from './campus/personalMode';
import { assertQuestAccountAvailable } from './campus/goldieQuests';
import { feedbackDescription, validFeedbackRequestId } from '../shared/gameFeedback';
import { feedbackKind, feedbackStatus, feedbackDiagnostics } from './gameFeedbackSchema';
const DAY = 86400000;
async function account(ctx: MutationCtx | QueryCtx, args: CampusIdentityArgs) {
  const actor = await requireInvitedCampusActor(ctx, args);
  if (actor.universityId !== 'thu_town') throw new ConvexError('campus_closed');
  await requirePersonalCampusProfile(ctx.db, actor.tokenIdentifier, 'thu_town');
  await assertQuestAccountAvailable(ctx, actor.tokenIdentifier);
  return actor;
}
function request(value: string) {
  if (!validFeedbackRequestId(value)) throw new ConvexError('invalid_request');
}
async function limit(ctx: MutationCtx, owner: string, field: 'reports' | 'uploads') {
  const now = Date.now(),
    day = Math.floor(now / DAY);
  const row = await ctx.db
    .query('gameFeedbackLimits')
    .withIndex('byOwnerDay', (q) => q.eq('owner', owner).eq('day', day))
    .unique();
  const count = row?.[field] ?? 0;
  if (count >= (field === 'reports' ? 5 : 20)) throw new ConvexError('rate_limited');
  if (row) await ctx.db.patch(row._id, { [field]: count + 1 });
  else
    await ctx.db.insert('gameFeedbackLimits', {
      owner,
      day,
      reports: field === 'reports' ? 1 : 0,
      uploads: field === 'uploads' ? 1 : 0,
      expiresAt: (day + 2) * DAY,
    });
}
export const beginUpload = internalMutation({
  args: { ...campusIdentityArgValidators, requestId: v.string() },
  handler: async (ctx, args) => {
    const actor = await account(ctx, args);
    request(args.requestId);
    let row = await ctx.db
      .query('gameFeedbackUploads')
      .withIndex('byOwnerRequest', (q) =>
        q.eq('owner', actor.tokenIdentifier).eq('requestId', args.requestId),
      )
      .unique();
    if (row && (row.reportId || row.expiresAt > Date.now())) {
      if (!row.storageId) await limit(ctx, actor.tokenIdentifier, 'uploads');
      return row;
    }
    await limit(ctx, actor.tokenIdentifier, 'uploads');
    if (row) {
      if (row.storageId) await ctx.storage.delete(row.storageId);
      await ctx.db.delete(row._id);
      row = null;
    }
    const id = await ctx.db.insert('gameFeedbackUploads', {
      owner: actor.tokenIdentifier,
      universityId: actor.universityId,
      requestId: args.requestId,
      expiresAt: Date.now() + DAY,
    });
    return (await ctx.db.get(id))!;
  },
});
export const finishUpload = internalMutation({
  args: {
    ...campusIdentityArgValidators,
    uploadId: v.id('gameFeedbackUploads'),
    storageId: v.id('_storage'),
  },
  handler: async (ctx, args) => {
    const actor = await account(ctx, args),
      row = await ctx.db.get(args.uploadId);
    if (!row || row.owner !== actor.tokenIdentifier || row.expiresAt <= Date.now())
      throw new ConvexError('upload_expired');
    if (row.storageId) {
      if (row.storageId !== args.storageId) await ctx.storage.delete(args.storageId);
      return row._id;
    }
    const meta = await ctx.db.system.get(args.storageId);
    if (
      !meta ||
      (meta.contentType !== undefined && meta.contentType !== 'image/png') ||
      meta.size > 2 * 1024 * 1024
    )
      throw new ConvexError('invalid_image');
    await ctx.db.patch(row._id, { storageId: args.storageId });
    return row._id;
  },
});
export const submit = mutation({
  args: {
    ...campusIdentityArgValidators,
    requestId: v.string(),
    kind: feedbackKind,
    description: v.string(),
    diagnostics: feedbackDiagnostics,
    screenshotId: v.optional(v.id('gameFeedbackUploads')),
  },
  handler: async (ctx, args) => {
    const actor = await account(ctx, args);
    request(args.requestId);
    const existing = await ctx.db
      .query('gameFeedback')
      .withIndex('byOwnerRequest', (q) =>
        q.eq('owner', actor.tokenIdentifier).eq('requestId', args.requestId),
      )
      .unique();
    if (existing) return { reportId: existing._id };
    let description: string;
    try {
      description = feedbackDescription(args.description);
    } catch {
      throw new ConvexError('invalid_description');
    }
    const { diagnostics: d } = args;
    if (
      d.release.length > 100 ||
      !/^[a-zA-Z0-9_.-]{1,60}$/.test(d.screen) ||
      (d.quest?.length ?? 0) > 60
    )
      throw new ConvexError('invalid_diagnostics');
    const upload = args.screenshotId ? await ctx.db.get(args.screenshotId) : null;
    if (
      args.screenshotId &&
      (!upload?.storageId ||
        upload.owner !== actor.tokenIdentifier ||
        upload.universityId !== actor.universityId ||
        upload.reportId ||
        upload.expiresAt <= Date.now())
    )
      throw new ConvexError('invalid_attachment');
    await limit(ctx, actor.tokenIdentifier, 'reports');
    const now = Date.now();
    const reportId = await ctx.db.insert('gameFeedback', {
      owner: actor.tokenIdentifier,
      universityId: actor.universityId,
      requestId: args.requestId,
      kind: args.kind,
      description,
      diagnostics: d,
      status: 'pending',
      screenshotId: args.screenshotId,
      createdAt: now,
      updatedAt: now,
      revision: 0,
    });
    if (upload) await ctx.db.patch(upload._id, { reportId, expiresAt: Number.MAX_SAFE_INTEGER });
    return { reportId };
  },
});
export const list = query({
  args: {
    ...campusIdentityArgValidators,
    status: v.optional(feedbackStatus),
    kind: v.optional(feedbackKind),
    paginationOpts: paginationOptsValidator,
  },
  handler: async (ctx, args) => {
    const admin = await requireAdminActor(ctx, args);
    let rows = args.status
      ? ctx.db
          .query('gameFeedback')
          .withIndex('byCampusStatus', (q) =>
            q.eq('universityId', admin.universityId).eq('status', args.status!),
          )
      : ctx.db
          .query('gameFeedback')
          .withIndex('byCampusCreated', (q) => q.eq('universityId', admin.universityId));
    if (args.kind) rows = rows.filter((q) => q.eq(q.field('kind'), args.kind));
    const result = await rows.order('desc').paginate({
      ...args.paginationOpts,
      numItems: Math.max(1, Math.min(args.paginationOpts.numItems, 25)),
    });
    return {
      ...result,
      page: result.page.map(({ owner: _owner, reviewedBy: _reviewedBy, screenshotId, ...row }) => ({
        ...row,
        hasScreenshot: Boolean(screenshotId),
      })),
    };
  },
});
export const review = mutation({
  args: {
    ...campusIdentityArgValidators,
    reportId: v.id('gameFeedback'),
    status: feedbackStatus,
    note: v.string(),
    expectedRevision: v.number(),
  },
  handler: async (ctx, args) => {
    const admin = await requireAdminActor(ctx, args),
      row = await ctx.db.get(args.reportId);
    if (!row || row.universityId !== admin.universityId)
      throw new ConvexError('report_unavailable');
    if (row.revision !== args.expectedRevision) throw new ConvexError('review_conflict');
    if (args.note.length > 2000) throw new ConvexError('invalid_note');
    await ctx.db.patch(row._id, {
      status: args.status,
      adminNote: args.note.trim(),
      reviewedBy: admin.tokenIdentifier,
      updatedAt: Date.now(),
      revision: row.revision + 1,
    });
    await ctx.db.insert('campusAdminAuditLogs', {
      universityId: admin.universityId,
      adminTokenIdentifier: admin.tokenIdentifier,
      adminEmail: admin.verifiedEmail,
      action: 'review_game_feedback',
      targetTable: 'gameFeedback',
      targetId: String(row._id),
      createdAt: Date.now(),
    });
  },
});
export const screenshot = internalQuery({
  args: { ...campusIdentityArgValidators, reportId: v.id('gameFeedback') },
  handler: async (ctx, args) => {
    const admin = await requireAdminActor(ctx, args),
      row = await ctx.db.get(args.reportId);
    if (!row || row.universityId !== admin.universityId)
      throw new ConvexError('report_unavailable');
    const upload = row.screenshotId ? await ctx.db.get(row.screenshotId) : null;
    return upload?.storageId ?? null;
  },
});
export async function deleteFeedbackBatch(ctx: MutationCtx, owner: string) {
  const uploads = await ctx.db
    .query('gameFeedbackUploads')
    .withIndex('byOwner', (q) => q.eq('owner', owner))
    .take(24);
  if (uploads.length) {
    for (const row of uploads) {
      if (row.storageId) await ctx.storage.delete(row.storageId);
      await ctx.db.delete(row._id);
    }
    return true;
  }
  for (const table of ['gameFeedback', 'gameFeedbackLimits'] as const) {
    const rows = await ctx.db
      .query(table)
      .withIndex('byOwner', (q) => q.eq('owner', owner))
      .take(24);
    if (rows.length) {
      for (const row of rows) await ctx.db.delete(row._id);
      return true;
    }
  }
  return false;
}
export const cleanup = internalMutation({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db
      .query('gameFeedbackUploads')
      .withIndex('byExpiry', (q) => q.lt('expiresAt', Date.now()))
      .take(100);
    for (const row of rows) {
      if (row.storageId) await ctx.storage.delete(row.storageId);
      await ctx.db.delete(row._id);
    }
    const limits = await ctx.db
      .query('gameFeedbackLimits')
      .withIndex('byExpiry', (q) => q.lt('expiresAt', Date.now()))
      .take(100);
    for (const row of limits) await ctx.db.delete(row._id);
  },
});
