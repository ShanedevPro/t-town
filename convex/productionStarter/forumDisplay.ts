import type { DatabaseReader } from '../_generated/server';
import type { Doc } from '../_generated/dataModel';
import { BATCH_ID, PAYLOAD_SHA256, CONTENT, presetToken } from './content';

export const FORUM_DISPLAY_VERSION = 'stagger-v1' as const;
export const FORUM_DISPLAY_ANCHOR = Date.parse('2026-10-10T10:57:26.909Z');
// Minutes before the factual publication anchor. This policy never uses the read/apply clock.
const postOffsets: Record<string, number> = {
  sleep: 4033, 'music-app': 3707, weekend: 3308, movies: 2992, hello: 2609,
  rest: 2116, coop: 1661, 'simple-app': 1144, listening: 696, 'music-en': 261,
};
const replyDelays: Record<string, number> = {
  'reply-01': 137, 'reply-02': 225, 'reply-03': 46, 'reply-04': 186,
  'reply-05': 88, 'reply-06': 252, 'reply-07': 37, 'reply-08': 169,
  'reply-09': 69, 'reply-10': 51,
};
export function fixedForumTimes() {
  const posts = CONTENT.posts.map(p => ({ key: p.key, displayAt: FORUM_DISPLAY_ANCHOR - postOffsets[p.key] * 60000 }));
  const replies = CONTENT.replies.map(r => ({ key: r.key, displayAt: posts.find(p => p.key === r.postKey)!.displayAt + replyDelays[r.key] * 60000 }));
  return { posts, replies };
}
type ForumRow = Doc<'forumPosts'> | Doc<'forumReplies'>;
export async function forumDisplaySchedule(db: DatabaseReader) {
  const batch = await db.query('productionStarterBatches').withIndex('byBatch', q => q.eq('batchId', BATCH_ID)).unique();
  const times = new Map<string, number>();
  const posts: Doc<'forumPosts'>[] = [], replies: Doc<'forumReplies'>[] = [];
  if (!batch || batch.state !== 'active' || batch.payloadSha256 !== PAYLOAD_SHA256 ||
    batch.publishedAt !== FORUM_DISPLAY_ANCHOR || batch.forumDisplayVersion !== FORUM_DISPLAY_VERSION ||
    batch.posts.length !== 10 || batch.replies.length !== 10 ||
    new Set(batch.posts.map(p => p.id)).size !== 10 || new Set(batch.posts.map(p => p.key)).size !== 10 ||
    new Set(batch.replies.map(r => r.id)).size !== 10 || new Set(batch.replies.map(r => r.key)).size !== 10)
    return { times, posts, replies, scope: null };
  const schedule = fixedForumTimes();
  for (const p of batch.posts) {
    const source = CONTENT.posts.find(s => s.key === p.key), row = await db.get(p.id);
    if (source && row && row.townId === 'ttown' && row.authorToken === presetToken(source.residentKey) &&
      row.requestId === `${BATCH_ID}:${p.key}` && row.createdAt === batch.publishedAt)
      { times.set(row._id, schedule.posts.find(s => s.key === p.key)!.displayAt); posts.push(row); }
  }
  for (const r of batch.replies) {
    const source = CONTENT.replies.find(s => s.key === r.key), row = await db.get(r.id);
    if (source && row && row.townId === 'ttown' && row.authorToken === presetToken(source.residentKey) &&
      row.requestId === `${BATCH_ID}:${r.key}` && row.createdAt === batch.publishedAt &&
      times.has(row.postId) && row.postId === batch.posts.find(p => p.key === source.postKey)?.id)
      { times.set(row._id, schedule.replies.find(s => s.key === r.key)!.displayAt); replies.push(row); }
  }
  return { times, posts, replies, scope: `${batch._id}:${FORUM_DISPLAY_VERSION}` };
}
export const forumDisplayAt = (row: ForumRow, times: ReadonlyMap<string, number>) => times.get(row._id) ?? row.createdAt;
