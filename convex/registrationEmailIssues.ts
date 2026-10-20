import { paginationOptsValidator } from 'convex/server';
import { v } from 'convex/values';
import { internalMutation, mutation, query, type MutationCtx } from './_generated/server';
import { campusIdentityArgValidators, requireAdminActor } from './campus/identity';
import { normalizeEmailIssueInput } from '../shared/emailIssueReports';
import { emailIssueStatus } from './emailIssueSchema';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

export const submitInternal = internalMutation({
  args: { input: v.any(), sourceHash: v.string() },
  handler: async (ctx, { input, sourceHash }) => {
    const normalized = normalizeEmailIssueInput(input);
    if (!/^[a-f0-9]{64}$/.test(sourceHash)) throw new Error('invalid_report');
    const now = Date.now();
    const key = `${sourceHash}:${normalized.requestId}`;
    const receipt = await ctx.db
      .query('registrationEmailIssueReceipts')
      .withIndex('byKey', (q) => q.eq('key', key))
      .unique();
    if (receipt && receipt.expiresAt > now) {
      return { accepted: true, receiptId: receipt.reportId };
    }
    // Transactional quotas also cap storage if a client rotates request IDs or headers.
    await consumeLimit(ctx, `source:${sourceHash}:${Math.floor(now / HOUR)}`, 5, now + 2 * HOUR);
    await consumeLimit(ctx, `global:${Math.floor(now / DAY)}`, 200, now + 2 * DAY);
    const { requestId: _requestId, ...report } = normalized;
    const reportId = await ctx.db.insert('registrationEmailIssues', {
      ...report,
      status: 'pending',
      createdAt: now,
      updatedAt: now,
    });
    if (receipt) await ctx.db.delete(receipt._id);
    await ctx.db.insert('registrationEmailIssueReceipts', {
      key,
      reportId,
      expiresAt: now + 7 * DAY,
    });
    return { accepted: true, receiptId: reportId };
  },
});

async function consumeLimit(ctx: MutationCtx, key: string, max: number, expiresAt: number) {
  const bucket = await ctx.db
    .query('registrationEmailIssueLimits')
    .withIndex('byKey', (q) => q.eq('key', key))
    .unique();
  if (bucket && bucket.count >= max) throw new Error('rate_limited');
  if (bucket) await ctx.db.patch(bucket._id, { count: bucket.count + 1 });
  else await ctx.db.insert('registrationEmailIssueLimits', { key, count: 1, expiresAt });
}

// Technical registration corrections are a central product queue, not campus content.
// Only existing allowlisted administrators can read or review any school in this queue.
export const list = query({
  args: {
    status: v.optional(emailIssueStatus),
    paginationOpts: paginationOptsValidator,
    ...campusIdentityArgValidators,
  },
  handler: async (ctx, args) => {
    await requireAdminActor(ctx, args);
    const reports = args.status
      ? ctx.db
          .query('registrationEmailIssues')
          .withIndex('byStatus', (q) => q.eq('status', args.status!))
      : ctx.db.query('registrationEmailIssues').withIndex('byCreatedAt');
    const result = await reports
      .order('desc')
      .paginate({ ...args.paginationOpts, numItems: Math.min(args.paginationOpts.numItems, 50) });
    return { ...result, page: result.page.map(({ reviewedBy: _reviewedBy, ...report }) => report) };
  },
});

export const review = mutation({
  args: {
    reportId: v.id('registrationEmailIssues'),
    status: emailIssueStatus,
    ...campusIdentityArgValidators,
  },
  handler: async (ctx, args) => {
    const admin = await requireAdminActor(ctx, args);
    if (!(await ctx.db.get(args.reportId))) throw new Error('Report not found.');
    // Confirmation is a review label; it never edits admission configuration.
    await ctx.db.patch(args.reportId, {
      status: args.status,
      updatedAt: Date.now(),
      reviewedBy: admin.tokenIdentifier,
    });
  },
});

export const cleanup = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    for (const table of [
      'registrationEmailIssueReceipts',
      'registrationEmailIssueLimits',
    ] as const) {
      const expired = await ctx.db
        .query(table)
        .withIndex('byExpiry', (q) => q.lt('expiresAt', now))
        .take(250);
      for (const row of expired) await ctx.db.delete(row._id);
    }
  },
});
