import { forumDisplaySchedule, forumDisplayAt } from './productionStarter/forumDisplay';
import { displayPage, ordinaryDisplayRange, requireOriginalForumCursor } from './productionStarter/forumPagination';
import { belongsToTtown, townProfile } from './schoolRegistry/town';
import { invalidateTownSource } from './campus/townDailyPrivacy';
import { paginationOptsValidator } from 'convex/server';
import { ConvexError, v } from 'convex/values';
import { query, mutation, type QueryCtx, type MutationCtx } from './_generated/server';
import type { Doc, Id } from './_generated/dataModel';
import {
  campusIdentityArgValidators as identity,
  requireInvitedCampusActor,
  requireAdminActor,
  type CampusIdentityArgs,
} from './campus/identity';
const DAY = 86400000;
const pageArgs = { paginationOpts: paginationOptsValidator };
const targetArgs = { postId: v.id('forumPosts'), replyId: v.optional(v.id('forumReplies')) };
function fail(code: string): never {
  throw new ConvexError({ code: `FORUM_${code}` });
}
function text(value: string, max: number) {
  const result = value.trim();
  if (!result || Array.from(result).length > max) fail('LENGTH');
  return result;
}
function request(value: string) {
  if (!value.trim() || value.length > 128) fail('REQUEST');
}
async function actor(ctx: QueryCtx | MutationCtx, args: CampusIdentityArgs) {
  const user = await requireInvitedCampusActor(ctx, args);
  if (user.townId !== 'ttown') fail('ACCESS');
  const profile = await townProfile(ctx.db, user.tokenIdentifier);
  const deletion = await ctx.db
    .query('campusAccountDeletionJobs')
    .withIndex('byTokenIdentifier', (q) => q.eq('tokenIdentifier', user.tokenIdentifier))
    .first();
  if (!profile || (deletion && ['processing', 'failed'].includes(deletion.status)))
    fail('ACCESS');
  return { ...user, profile };
}
async function postFor(ctx: QueryCtx | MutationCtx, postId: Id<'forumPosts'>, campus: string) {
  const post = await ctx.db.get(postId);
  if (!post || !belongsToTtown(post) || post.visibility !== 'visible') fail('UNAVAILABLE');
  return post;
}
function view<T extends Doc<'forumPosts'> | Doc<'forumReplies'>>(row: T, token: string, times: ReadonlyMap<string, number>) {
  const { authorToken, requestId, ...publicFields } = row;
  return {
    ...publicFields,
    displayAt: forumDisplayAt(row, times),
    text: row.visibility === 'visible' ? row.text : '',
    isMine: authorToken === token,
  };
}
async function limit(
  ctx: MutationCtx,
  token: string,
  kind: 'forumPosts' | 'forumReplies',
  now: number,
) {
  const cap = kind === 'forumPosts' ? 5 : 60;
  const recent = await ctx.db
    .query(kind)
    .withIndex('byAuthor', (q) => q.eq('authorToken', token).gte('createdAt', now - DAY))
    .order('desc')
    .take(cap);
  if (recent.length >= cap) fail('DAILY_LIMIT');
  if (recent[0] && now - recent[0].createdAt < (kind === 'forumPosts' ? 30000 : 3000))
    fail('COOLDOWN');
}
export const listPosts = query({
  args: { ...identity, ...pageArgs, mine: v.optional(v.boolean()) },
  handler: async (ctx, args) => {
    const user = await actor(ctx, args);
    const q = args.mine
      ? ctx.db
          .query('forumPosts')
          .withIndex('byAuthorVisibility', (q) =>
            q.eq('authorToken', user.tokenIdentifier).eq('visibility', 'visible'),
          )
      : ctx.db
          .query('forumPosts')
          .withIndex('byTownVisibility', (q) => q.eq('townId', user.townId).eq('visibility', 'visible'));
    const schedule = await forumDisplaySchedule(ctx.db);
    let result;
    if (schedule.scope && !args.mine) {
      const scheduled = schedule.posts.filter(p => belongsToTtown(p) && p.visibility === 'visible');
      result = await displayPage(async (start, end, count, excluded) => ctx.db.query('forumPosts')
        .withIndex('byTownVisibility', q => {
          const range = q.eq('townId', user.townId).eq('visibility', 'visible');
          const floor = end ? range.gte('createdAt', end.at) : range;
          return start ? floor.lte('createdAt', start.at) : floor;
        }).filter(f => ordinaryDisplayRange(f, start, end, true, excluded)).order('desc').take(count),
      scheduled, schedule.times, `${schedule.scope}:posts`, true, args.paginationOpts, 30);
    } else {
      requireOriginalForumCursor(args.paginationOpts.cursor);
      requireOriginalForumCursor(args.paginationOpts.endCursor ?? null);
      result = await q.order('desc').paginate({ ...args.paginationOpts, numItems: Math.min(args.paginationOpts.numItems, 30) });
    }
    return {
      ...result,
      page: result.page
        .filter((p) => belongsToTtown(p))
        .map((p) => ({
          ...view(p, user.tokenIdentifier, schedule.times),
          text: Array.from(p.text).slice(0, 120).join(''),
        })),
    };
  },
});
export const getPost = query({
  args: { ...identity, postId: v.id('forumPosts') },
  handler: async (ctx, args) => {
    const user = await actor(ctx, args);
    const post = await ctx.db.get(args.postId);
    const schedule = await forumDisplaySchedule(ctx.db);
    return post && belongsToTtown(post) && post.visibility === 'visible'
      ? view(post, user.tokenIdentifier, schedule.times)
      : null;
  },
});
export const createPost = mutation({
  args: { ...identity, title: v.string(), text: v.string(), requestId: v.string() },
  handler: async (ctx, args) => {
    const user = await actor(ctx, args);
    const title = text(args.title, 80),
      body = text(args.text, 2000);
    request(args.requestId);
    const existing = await ctx.db
      .query('forumPosts')
      .withIndex('byRequest', (q) =>
        q.eq('authorToken', user.tokenIdentifier).eq('requestId', args.requestId),
      )
      .unique();
    if (existing) {
      if (!belongsToTtown(existing)) fail('REQUEST');
      return existing._id;
    }
    const now = Date.now();
    await limit(ctx, user.tokenIdentifier, 'forumPosts', now);
    return await ctx.db.insert('forumPosts', {
      universityId: user.universityId,
      townId: user.townId,
      homeUniversityId: user.homeUniversityId,
      authorToken: user.tokenIdentifier,
      nickname: user.profile.nickname,
      avatar: user.profile.avatar,
      portraitPresetId: user.profile.portraitPresetId,
      portraitUrl: user.profile.portraitUrl,
      title,
      text: body,
      replyCount: 0,
      requestId: args.requestId,
      visibility: 'visible',
      edited: false,
      createdAt: now,
      updatedAt: now,
    });
  },
});
export const listReplies = query({
  args: { ...identity, ...pageArgs, postId: v.id('forumPosts') },
  handler: async (ctx, args) => {
    const user = await actor(ctx, args);
    const post = await ctx.db.get(args.postId);
    if (!post || !belongsToTtown(post) || post.visibility !== 'visible')
      return { page: [], isDone: true, continueCursor: '' };
    const schedule = await forumDisplaySchedule(ctx.db);
    let result;
    if (schedule.scope && schedule.times.has(post._id)) {
      const scheduled = schedule.replies.filter(r => r.postId === post._id);
      result = await displayPage(async (start, end, count, excluded) => ctx.db.query('forumReplies')
        .withIndex('byPost', q => {
          const range = q.eq('postId', args.postId);
          const floor = start ? range.gte('createdAt', start.at) : range;
          return end ? floor.lte('createdAt', end.at) : floor;
        }).filter(f => ordinaryDisplayRange(f, start, end, false, excluded)).order('asc').take(count),
      scheduled, schedule.times, `${schedule.scope}:replies:${post._id}`, false, args.paginationOpts, 40);
    } else {
      requireOriginalForumCursor(args.paginationOpts.cursor);
      requireOriginalForumCursor(args.paginationOpts.endCursor ?? null);
      result = await ctx.db.query('forumReplies').withIndex('byPost', q => q.eq('postId', args.postId))
        .order('asc').paginate({ ...args.paginationOpts, numItems: Math.min(args.paginationOpts.numItems, 40) });
    }
    return {
      ...result,
      page: await Promise.all(
        result.page.map(async (r) => {
          const parent = r.replyToId ? await ctx.db.get(r.replyToId) : null;
          return { ...view(r, user.tokenIdentifier, schedule.times), replyToNickname: parent?.nickname ?? null };
        }),
      ),
    };
  },
});
export const addReply = mutation({
  args: {
    ...identity,
    postId: v.id('forumPosts'),
    text: v.string(),
    replyToId: v.optional(v.id('forumReplies')),
    requestId: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await actor(ctx, args);
    const post = await postFor(ctx, args.postId, user.universityId);
    const body = text(args.text, 600);
    request(args.requestId);
    const existing = await ctx.db
      .query('forumReplies')
      .withIndex('byRequest', (q) =>
        q.eq('authorToken', user.tokenIdentifier).eq('requestId', args.requestId),
      )
      .unique();
    if (existing) {
      if (existing.postId !== post._id) fail('REQUEST');
      return existing._id;
    }
    const parent = args.replyToId ? await ctx.db.get(args.replyToId) : null;
    if (
      args.replyToId &&
      (!parent || parent.postId !== post._id || parent.visibility !== 'visible')
    )
      fail('UNAVAILABLE');
    const now = Date.now();
    await limit(ctx, user.tokenIdentifier, 'forumReplies', now);
    const replyId = await ctx.db.insert('forumReplies', {
      universityId: user.universityId,
      townId: user.townId,
      homeUniversityId: user.homeUniversityId,
      authorToken: user.tokenIdentifier,
      nickname: user.profile.nickname,
      avatar: user.profile.avatar,
      portraitPresetId: user.profile.portraitPresetId,
      portraitUrl: user.profile.portraitUrl,
      postId: post._id,
      text: body,
      replyToId: args.replyToId,
      requestId: args.requestId,
      visibility: 'visible',
      edited: false,
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.patch(post._id, { replyCount: post.replyCount + 1 });
    const recipientToken = parent ? parent.authorToken : post.authorToken;
    if (recipientToken && recipientToken !== user.tokenIdentifier)
      await ctx.db.insert('forumNotices', {
        universityId: user.universityId,
      townId: user.townId,
        recipientToken,
        postId: post._id,
        replyId,
        read: false,
        createdAt: now,
      });
    return replyId;
  },
});
export const editContent = mutation({
  args: { ...identity, ...targetArgs, title: v.optional(v.string()), text: v.string() },
  handler: async (ctx, args) => {
    const user = await actor(ctx, args);
    const post = await postFor(ctx, args.postId, user.universityId);
    const row = args.replyId ? await ctx.db.get(args.replyId) : post;
    if (
      !row ||
      ('postId' in row && row.postId !== post._id) ||
      row.visibility !== 'visible' ||
      row.authorToken !== user.tokenIdentifier
    )
      fail('UNAVAILABLE');
    const body = text(args.text, args.replyId ? 600 : 2000);
    const title = args.replyId ? undefined : text(args.title ?? '', 80);
    if (row.text === body && (args.replyId || post.title === title)) return;
    if (Date.now() - row.updatedAt < 3000) fail('COOLDOWN');
    await invalidateTownSource(ctx, args.replyId ? 'forumReply' : 'forumPost', row._id);
    if (args.replyId)
      await ctx.db.patch(args.replyId, { text: body, edited: true, updatedAt: Date.now() });
    else
      await ctx.db.patch(post._id, {
        title: title!,
        text: body,
        edited: true,
        updatedAt: Date.now(),
      });
  },
});
async function hide(
  ctx: MutationCtx,
  post: Doc<'forumPosts'>,
  reply: Doc<'forumReplies'> | null,
  state: 'deleted' | 'hidden',
) {
  const row = reply ?? post;
  if (row.visibility !== 'visible') return;
  await invalidateTownSource(ctx, reply ? 'forumReply' : 'forumPost', row._id);
  if (reply) {
    await ctx.db.patch(reply._id, {
      visibility: state,
      ...(state === 'deleted' ? { text: '' } : {}),
      updatedAt: Date.now(),
    });
    await ctx.db.patch(post._id, { replyCount: Math.max(0, post.replyCount - 1) });
  } else
    await ctx.db.patch(post._id, {
      visibility: state,
      ...(state === 'deleted' ? { text: '', title: '' } : {}),
      updatedAt: Date.now(),
    });
}
export const deleteContent = mutation({
  args: { ...identity, ...targetArgs },
  handler: async (ctx, args) => {
    const user = await actor(ctx, args);
    const post = await ctx.db.get(args.postId);
    const reply = args.replyId ? await ctx.db.get(args.replyId) : null;
    if (
      !post ||
      !belongsToTtown(post) ||
      (args.replyId && (!reply || reply.postId !== post._id)) ||
      (reply ?? post).authorToken !== user.tokenIdentifier
    )
      fail('UNAVAILABLE');
    // Owners can erase their text even after moderation has hidden it.
    const row = reply ?? post;
    if (row.visibility === 'hidden') {
      await invalidateTownSource(ctx, reply ? 'forumReply' : 'forumPost', row._id);
      if (reply)
        await ctx.db.patch(reply._id, { text: '', visibility: 'deleted', updatedAt: Date.now() });
      else
        await ctx.db.patch(post._id, {
          text: '',
          title: '',
          visibility: 'deleted',
          updatedAt: Date.now(),
        });
    } else await hide(ctx, post, reply, 'deleted');
  },
});
async function noticeView(ctx: QueryCtx, notice: Doc<'forumNotices'>) {
  const post = await ctx.db.get(notice.postId),
    reply = await ctx.db.get(notice.replyId);
  if (!post || !reply || post.visibility !== 'visible' || reply.visibility !== 'visible')
    return null;
  return {
    _id: notice._id,
    postId: post._id,
    replyId: reply._id,
    title: post.title,
    text: reply.text,
    nickname: reply.nickname,
    homeUniversityId: reply.homeUniversityId,
    universityId: reply.universityId,
    avatar: reply.avatar,
    portraitPresetId: reply.portraitPresetId,
    portraitUrl: reply.portraitUrl,
    read: notice.read,
    createdAt: notice.createdAt,
  };
}
export const listNotices = query({
  args: { ...identity, ...pageArgs },
  handler: async (ctx, args) => {
    const user = await actor(ctx, args);
    const result = await ctx.db
      .query('forumNotices')
      .withIndex('byRecipient', (q) => q.eq('recipientToken', user.tokenIdentifier))
      .order('desc')
      .paginate({ ...args.paginationOpts, numItems: Math.min(args.paginationOpts.numItems, 30) });
    const rows = await Promise.all(
      result.page
        .filter((n) => belongsToTtown(n))
        .map((n) => noticeView(ctx, n)),
    );
    return { ...result, page: rows.filter((n): n is NonNullable<typeof n> => n !== null) };
  },
});
export const unreadCount = query({
  args: identity,
  handler: async (ctx, args) => {
    const user = await actor(ctx, args);
    const notices = ctx.db
      .query('forumNotices')
      .withIndex('byUnread', (q) => q.eq('recipientToken', user.tokenIdentifier).eq('read', false))
      .order('desc');
    let count = 0;
    // Hidden/deleted notices must not mask older unread replies. The UI caps at 99+.
    for await (const notice of notices) {
      if (belongsToTtown(notice) && (await noticeView(ctx, notice))) count++;
      if (count >= 100) break;
    }
    return count;
  },
});
export const markRead = mutation({
  args: { ...identity, replyIds: v.array(v.id('forumReplies')) },
  handler: async (ctx, args) => {
    const user = await actor(ctx, args);
    if (args.replyIds.length > 40) fail('REQUEST');
    for (const id of new Set(args.replyIds)) {
      const notices = await ctx.db
        .query('forumNotices')
        .withIndex('byReply', (q) => q.eq('replyId', id))
        .collect();
      for (const n of notices)
        if (
          n.recipientToken === user.tokenIdentifier &&
          belongsToTtown(n) &&
          !n.read
        )
          await ctx.db.patch(n._id, { read: true });
    }
  },
});
export const reportContent = mutation({
  args: {
    ...identity,
    ...targetArgs,
    reason: v.union(
      v.literal('harassment'),
      v.literal('spam'),
      v.literal('privacy'),
      v.literal('other'),
    ),
  },
  handler: async (ctx, args) => {
    const user = await actor(ctx, args);
    const post = await postFor(ctx, args.postId, user.universityId);
    const reply = args.replyId ? await ctx.db.get(args.replyId) : null;
    if (args.replyId && (!reply || reply.postId !== post._id || reply.visibility !== 'visible'))
      fail('UNAVAILABLE');
    if ((reply ?? post).authorToken === user.tokenIdentifier) fail('OWN_REPORT');
    const prior = await ctx.db
      .query('forumReports')
      .withIndex('byReporterTarget', (q) =>
        q
          .eq('reporterToken', user.tokenIdentifier)
          .eq('postId', post._id)
          .eq('replyId', args.replyId),
      )
      .first();
    if (prior) return prior._id;
    const recent = await ctx.db
      .query('forumReports')
      .withIndex('byReporter', (q) =>
        q.eq('reporterToken', user.tokenIdentifier).gte('createdAt', Date.now() - DAY),
      )
      .take(10);
    if (recent.length >= 10) fail('DAILY_LIMIT');
    return await ctx.db.insert('forumReports', {
      universityId: user.universityId,
      townId: user.townId,
      reporterToken: user.tokenIdentifier,
      postId: post._id,
      replyId: args.replyId,
      reason: args.reason,
      status: 'pending',
      createdAt: Date.now(),
    });
  },
});
export const listReports = query({
  args: { ...identity, ...pageArgs },
  handler: async (ctx, args) => {
    const user = await requireAdminActor(ctx, args);
    const result = await ctx.db
      .query('forumReports')
      .withIndex('byTownStatus', (q) =>
        q.eq('townId', user.townId).eq('status', 'pending'),
      )
      .order('asc')
      .paginate({ ...args.paginationOpts, numItems: Math.min(args.paginationOpts.numItems, 30) });
    return {
      ...result,
      page: await Promise.all(
        result.page.map(async (r) => {
          const post = await ctx.db.get(r.postId);
          const reply = r.replyId ? await ctx.db.get(r.replyId) : null;
          return {
            _id: r._id,
            reason: r.reason,
            title: post?.title ?? '',
            text: (r.replyId ? reply : post)?.text ?? '',
            nickname: (reply ?? post)?.nickname ?? 'Former student',
            visibility: (reply ?? post)?.visibility ?? 'deleted',
          };
        }),
      ),
    };
  },
});
export const resolveReport = mutation({
  args: { ...identity, reportId: v.id('forumReports'), hide: v.boolean() },
  handler: async (ctx, args) => {
    const user = await requireAdminActor(ctx, args);
    const report = await ctx.db.get(args.reportId);
    if (!report || !belongsToTtown(report)) fail('UNAVAILABLE');
    if (report.status === 'resolved') return;
    const post = await ctx.db.get(report.postId),
      reply = report.replyId ? await ctx.db.get(report.replyId) : null;
    if (args.hide && post && (!report.replyId || reply)) await hide(ctx, post, reply, 'hidden');
    await ctx.db.patch(report._id, { status: 'resolved' });
    await ctx.db.insert('campusAdminAuditLogs', {
      universityId: user.universityId,
      adminTokenIdentifier: user.tokenIdentifier,
      adminEmail: user.verifiedEmail,
      action: args.hide ? 'hide_forum_content' : 'dismiss_forum_report',
      targetTable: report.replyId ? 'forumReplies' : 'forumPosts',
      targetId: report.replyId ?? report.postId,
      reason: report.reason,
      createdAt: Date.now(),
    });
  },
});
