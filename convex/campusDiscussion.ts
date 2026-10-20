import { isGovernanceRetired, assertGovernanceActive } from './campus/governanceRetirement';
import { paginationOptsValidator } from 'convex/server';
import { ConvexError, v } from 'convex/values';
import { mutation, query, type MutationCtx, type QueryCtx } from './_generated/server';
import type { Doc, Id } from './_generated/dataModel';
import {
  campusIdentityArgValidators,
  requireAdminActor,
  requireInvitedCampusActor,
  type CampusActor,
} from './campus/identity';
import { isVisibleIssue } from './campus/issues';

const DAY = 86_400_000;
const reasons = v.union(
  v.literal('harassment'),
  v.literal('spam'),
  v.literal('privacy'),
  v.literal('other'),
);

async function requireIssue(
  ctx: Pick<QueryCtx, 'db'>,
  issueId: Id<'campusIssues'>,
  actor: CampusActor,
) {
  const issue = await ctx.db.get(issueId);
  if (!issue || issue.universityId !== actor.universityId || !isVisibleIssue(issue)) {
    throw new ConvexError('Issue not found.');
  }
  return issue;
}

function commentView(comment: Doc<'campusIssueComments'>, actor: CampusActor) {
  return {
    _id: comment._id,
    issueId: comment.issueId,
    authorNickname: comment.authorNickname,
    avatar: comment.avatar,
    portraitId: comment.portraitId,
    text: comment.visibility === 'visible' ? comment.text : '',
    visibility: comment.visibility,
    rootCommentId: comment.rootCommentId,
    createdAt: comment.createdAt,
    isMine: comment.authorTokenIdentifier === actor.tokenIdentifier,
    canModerate: actor.isAdmin,
  };
}

export const listComments = query({
  args: {
    issueId: v.id('campusIssues'),
    paginationOpts: paginationOptsValidator,
    ...campusIdentityArgValidators,
  },
  handler: async (ctx, args) => {
    if (isGovernanceRetired()) {
      await requireInvitedCampusActor(ctx, args);
      return { page: [], isDone: true, continueCursor: '' };
    }
    const actor = await requireInvitedCampusActor(ctx, args);
    await requireIssue(ctx, args.issueId, actor);
    const result = await ctx.db
      .query('campusIssueComments')
      .withIndex('byIssue', (q) => q.eq('issueId', args.issueId))
      .order('asc')
      .paginate({ ...args.paginationOpts, numItems: Math.min(args.paginationOpts.numItems, 40) });
    return {
      ...result,
      page: await Promise.all(
        result.page.map(async (comment) => ({
          ...commentView(comment, actor),
          replyToNickname: comment.replyToCommentId
            ? (await ctx.db.get(comment.replyToCommentId))?.authorNickname
            : undefined,
        })),
      ),
    };
  },
});

export const addComment = mutation({
  args: {
    issueId: v.id('campusIssues'),
    text: v.string(),
    requestId: v.string(),
    replyToCommentId: v.optional(v.id('campusIssueComments')),
    ...campusIdentityArgValidators,
  },
  handler: async (ctx, args) => {
    assertGovernanceActive();
    const actor = await requireInvitedCampusActor(ctx, args);
    const issue = await requireIssue(ctx, args.issueId, actor);
    const text = args.text.trim();
    if (!text || Array.from(text).length > 600)
      throw new ConvexError('Write a comment between 1 and 600 characters.');
    if (!args.requestId.trim() || args.requestId.length > 128)
      throw new ConvexError('Invalid comment request.');
    const existing = await ctx.db
      .query('campusIssueComments')
      .withIndex('byAuthorRequest', (q) =>
        q.eq('authorTokenIdentifier', actor.tokenIdentifier).eq('requestId', args.requestId),
      )
      .unique();
    if (existing) {
      if (
        existing.issueId !== args.issueId ||
        existing.text !== text ||
        existing.replyToCommentId !== args.replyToCommentId
      )
        throw new ConvexError('This comment request was already used.');
      return existing._id;
    }
    const profile = await ctx.db
      .query('studentProfiles')
      .withIndex('byTokenIdentifierUniversityId', (q) =>
        q.eq('tokenIdentifier', actor.tokenIdentifier).eq('universityId', actor.universityId),
      )
      .unique();
    if (!profile) throw new ConvexError('Create a student profile before commenting.');
    const now = Date.now();
    const recent = await ctx.db
      .query('campusIssueComments')
      .withIndex('byAuthorCreatedAt', (q) =>
        q.eq('authorTokenIdentifier', actor.tokenIdentifier).gte('createdAt', now - DAY),
      )
      .order('desc')
      .take(60);
    if (recent.length >= 60) throw new ConvexError('Daily comment limit reached.');
    if (recent[0] && now - recent[0].createdAt < 3_000)
      throw new ConvexError('Please wait a moment before commenting again.');
    const parent = args.replyToCommentId ? await ctx.db.get(args.replyToCommentId) : null;
    if (
      args.replyToCommentId &&
      (!parent ||
        parent.issueId !== issue._id ||
        parent.universityId !== actor.universityId ||
        parent.visibility !== 'visible')
    )
      throw new ConvexError('This comment is no longer available to reply to.');
    const commentId = await ctx.db.insert('campusIssueComments', {
      universityId: actor.universityId,
      issueId: issue._id,
      authorTokenIdentifier: actor.tokenIdentifier,
      authorNickname: profile.nickname,
      avatar: profile.avatar,
      portraitId: profile.portraitId,
      text,
      requestId: args.requestId,
      visibility: 'visible',
      createdAt: now,
      updatedAt: now,
      ...(parent
        ? { rootCommentId: parent.rootCommentId ?? parent._id, replyToCommentId: parent._id }
        : {}),
    });
    await ctx.db.patch(issue._id, { commentCount: (issue.commentCount ?? 0) + 1 });
    const recipientToken =
      parent?.authorTokenIdentifier ?? (!parent ? issue.authorTokenIdentifier : undefined);
    if (recipientToken && recipientToken !== actor.tokenIdentifier)
      await ctx.db.insert('campusIssueReplyNotices', {
        universityId: actor.universityId,
        recipientToken,
        issueId: issue._id,
        commentId,
        createdAt: now,
      });
    return commentId;
  },
});

async function hideComment(
  ctx: MutationCtx,
  comment: Doc<'campusIssueComments'>,
  visibility: 'deleted' | 'hidden',
) {
  if (comment.visibility !== 'visible') return;
  // Keep a tombstone so replies retain their place, but never return hidden text to readers.
  await ctx.db.patch(comment._id, {
    visibility,
    ...(visibility === 'deleted' ? { text: '' } : {}),
    updatedAt: Date.now(),
  });
  const issue = await ctx.db.get(comment.issueId);
  if (issue)
    await ctx.db.patch(issue._id, { commentCount: Math.max(0, (issue.commentCount ?? 0) - 1) });
  for (const notice of await ctx.db
    .query('campusIssueReplyNotices')
    .withIndex('byComment', (q) => q.eq('commentId', comment._id))
    .collect())
    await ctx.db.delete(notice._id);
}

export const deleteComment = mutation({
  args: { commentId: v.id('campusIssueComments'), ...campusIdentityArgValidators },
  handler: async (ctx, args) => {
    const actor = await requireInvitedCampusActor(ctx, args);
    const comment = await ctx.db.get(args.commentId);
    if (
      !comment ||
      comment.universityId !== actor.universityId ||
      comment.authorTokenIdentifier !== actor.tokenIdentifier
    )
      throw new ConvexError('Comment not found.');
    await hideComment(ctx, comment, 'deleted');
  },
});

export const reportComment = mutation({
  args: { commentId: v.id('campusIssueComments'), reason: reasons, ...campusIdentityArgValidators },
  handler: async (ctx, args) => {
    const actor = await requireInvitedCampusActor(ctx, args);
    const comment = await ctx.db.get(args.commentId);
    if (!comment || comment.universityId !== actor.universityId || comment.visibility !== 'visible')
      throw new ConvexError('Comment not found.');
    await requireIssue(ctx, comment.issueId, actor);
    if (comment.authorTokenIdentifier === actor.tokenIdentifier)
      throw new ConvexError('You can delete your own comment.');
    const existing = await ctx.db
      .query('campusIssueCommentReports')
      .withIndex('byReporterComment', (q) =>
        q.eq('reporterToken', actor.tokenIdentifier).eq('commentId', comment._id),
      )
      .first();
    if (existing) return;
    const recent = await ctx.db
      .query('campusIssueCommentReports')
      .withIndex('byReporterCreatedAt', (q) =>
        q.eq('reporterToken', actor.tokenIdentifier).gte('createdAt', Date.now() - DAY),
      )
      .take(10);
    if (recent.length >= 10) throw new ConvexError('Daily report limit reached.');
    await ctx.db.insert('campusIssueCommentReports', {
      universityId: actor.universityId,
      issueId: comment.issueId,
      commentId: comment._id,
      reporterToken: actor.tokenIdentifier,
      reason: args.reason,
      status: 'pending',
      createdAt: Date.now(),
    });
  },
});

export const unreadReplies = query({
  args: campusIdentityArgValidators,
  handler: async (ctx, args) => {
    if (isGovernanceRetired()) {
      await requireInvitedCampusActor(ctx, args);
      return [];
    }
    const actor = await requireInvitedCampusActor(ctx, args);
    const notices = await ctx.db
      .query('campusIssueReplyNotices')
      .withIndex('byRecipientRead', (q) =>
        q.eq('recipientToken', actor.tokenIdentifier).eq('readAt', undefined),
      )
      .order('desc')
      .take(200);
    const issueIds = new Set<Id<'campusIssues'>>();
    for (const notice of notices) {
      const issue = await ctx.db.get(notice.issueId);
      if (issue && issue.universityId === actor.universityId && isVisibleIssue(issue))
        issueIds.add(issue._id);
    }
    return [...issueIds];
  },
});

export const markRepliesRead = mutation({
  args: {
    issueId: v.id('campusIssues'),
    commentIds: v.array(v.id('campusIssueComments')),
    ...campusIdentityArgValidators,
  },
  handler: async (ctx, args) => {
    const actor = await requireInvitedCampusActor(ctx, args);
    if (args.commentIds.length > 200) throw new ConvexError('Too many comments.');
    const displayed = new Set(args.commentIds);
    await requireIssue(ctx, args.issueId, actor);
    for (const commentId of displayed) {
      const notice = await ctx.db
        .query('campusIssueReplyNotices')
        .withIndex('byComment', (q) => q.eq('commentId', commentId))
        .first();
      if (
        notice &&
        notice.recipientToken === actor.tokenIdentifier &&
        notice.issueId === args.issueId &&
        notice.readAt === undefined
      ) {
        await ctx.db.patch(notice._id, { readAt: Date.now() });
      }
    }
  },
});

export const listReports = query({
  args: campusIdentityArgValidators,
  handler: async (ctx, args) => {
    const actor = await requireAdminActor(ctx, args);
    const reports = await ctx.db
      .query('campusIssueCommentReports')
      .withIndex('byCampusStatus', (q) =>
        q.eq('universityId', actor.universityId).eq('status', 'pending'),
      )
      .order('asc')
      .take(50);
    return Promise.all(
      reports.map(async (report) => {
        const comment = await ctx.db.get(report.commentId);
        const issue = await ctx.db.get(report.issueId);
        return {
          _id: report._id,
          commentId: report.commentId,
          reason: report.reason,
          createdAt: report.createdAt,
          issueTitle: issue?.title ?? '',
          text: comment?.text ?? '',
          authorNickname: comment?.authorNickname ?? '',
          visibility: comment?.visibility,
        };
      }),
    );
  },
});

export const resolveReport = mutation({
  args: {
    reportId: v.id('campusIssueCommentReports'),
    hide: v.boolean(),
    ...campusIdentityArgValidators,
  },
  handler: async (ctx, args) => {
    const actor = await requireAdminActor(ctx, args);
    const report = await ctx.db.get(args.reportId);
    if (!report || report.universityId !== actor.universityId)
      throw new ConvexError('Report not found.');
    const comment = await ctx.db.get(report.commentId);
    if (args.hide && comment) await hideComment(ctx, comment, 'hidden');
    const reports = await ctx.db
      .query('campusIssueCommentReports')
      .withIndex('byComment', (q) => q.eq('commentId', report.commentId))
      .collect();
    for (const related of reports) await ctx.db.patch(related._id, { status: 'resolved' });
  },
});
