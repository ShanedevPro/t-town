import type { MutationCtx } from '../_generated/server';
import { ACCOUNT_DELETION_BATCH_SIZE } from './accountDeletion';
// Follow the existing public discussion policy: preserve text, unlink the account.
export async function anonymizeForumBatch(ctx: MutationCtx, token: string) {
  for (const table of ['forumPosts', 'forumReplies'] as const) {
    const rows = await ctx.db
      .query(table)
      .withIndex('byAuthor', (q) => q.eq('authorToken', token))
      .take(ACCOUNT_DELETION_BATCH_SIZE);
    if (rows.length) {
      for (const row of rows)
        await ctx.db.patch(row._id, {
          authorToken: undefined,
          nickname: 'Former student',
          avatar: 'f1',
          portraitPresetId: undefined,portraitUrl:undefined,
          requestId: 'account-deleted',
        });
      return true;
    }
  }
  const notices = await ctx.db
    .query('forumNotices')
    .withIndex('byRecipient', (q) => q.eq('recipientToken', token))
    .take(ACCOUNT_DELETION_BATCH_SIZE);
  if (notices.length) {
    for (const row of notices) await ctx.db.delete(row._id);
    return true;
  }
  const reports = await ctx.db
    .query('forumReports')
    .withIndex('byReporter', (q) => q.eq('reporterToken', token))
    .take(ACCOUNT_DELETION_BATCH_SIZE);
  if (reports.length) {
    for (const row of reports) await ctx.db.patch(row._id, { reporterToken: undefined });
    return true;
  }
  return false;
}
