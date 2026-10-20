import type { FilterBuilder, GenericTableInfo, PaginationOptions } from 'convex/server';
import type { Doc } from '../_generated/dataModel';
import { forumDisplayAt } from './forumDisplay';

type Row = Doc<'forumPosts'> | Doc<'forumReplies'>;
type Key = { at: number; creation: number; id: string };
const PREFIX = 'forum-display-v1:';
const invalid = (): never => { throw new Error('InvalidCursor: Forum display order changed; restart pagination.'); };
export function requireOriginalForumCursor(cursor: string | null) {
  if (cursor?.startsWith(PREFIX)) invalid();
}
function decode(cursor: string | null | undefined, scope: string): Key | null {
  if (cursor == null) return null;
  try {
    if (!cursor.startsWith(PREFIX)) invalid();
    const [savedScope, key] = JSON.parse(cursor.slice(PREFIX.length));
    if (savedScope !== scope || !Number.isFinite(key?.at) || !Number.isFinite(key?.creation) || typeof key?.id !== 'string') invalid();
    return key;
  } catch { return invalid(); }
}
const encode = (key: Key, scope: string) => PREFIX + JSON.stringify([scope, key]);
const keyOf = (row: Row, times: ReadonlyMap<string, number>): Key => ({ at: forumDisplayAt(row, times), creation: row._creationTime, id: row._id });
const compare = (a: Key, b: Key) => a.at - b.at || a.creation - b.creation || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
// Existing indexes order by createdAt, implicit _creationTime and _id. Ordinary rows are never rewritten.
export function ordinaryDisplayRange(f: FilterBuilder<GenericTableInfo>, start: Key | null, end: Key | null, descending: boolean, excluded: string[]) {
  const boundary = (key: Key, inclusive: boolean, after: boolean) => {
    const greater = descending !== after;
    const time = greater ? f.gt(f.field('createdAt'), key.at) : f.lt(f.field('createdAt'), key.at);
    const creation = greater ? f.gt(f.field('_creationTime'), key.creation) : f.lt(f.field('_creationTime'), key.creation);
    const id = greater
      ? (inclusive ? f.gte(f.field('_id'), key.id) : f.gt(f.field('_id'), key.id))
      : (inclusive ? f.lte(f.field('_id'), key.id) : f.lt(f.field('_id'), key.id));
    return f.or(time, f.and(f.eq(f.field('createdAt'), key.at), creation),
      f.and(f.eq(f.field('createdAt'), key.at), f.eq(f.field('_creationTime'), key.creation), id));
  };
  return f.and(...excluded.map(id => f.neq(f.field('_id'), id)),
    ...(start ? [boundary(start, false, true)] : []), ...(end ? [boundary(end, true, false)] : []));
}
export async function displayPage<T extends Row>(
  fetch: (start: Key | null, end: Key | null, limit: number, excluded: string[]) => Promise<T[]>,
  scheduled: T[], times: ReadonlyMap<string, number>, scope: string, descending: boolean,
  opts: PaginationOptions, maximum: number,
) {
  const start = decode(opts.cursor, scope), end = decode(opts.endCursor, scope);
  const direction = descending ? -1 : 1;
  const count = Math.min(opts.numItems, maximum);
  if (count < 1) invalid();
  const inRange = (row: T) => (!start || direction * compare(keyOf(row, times), start) > 0) &&
    (!end || direction * compare(keyOf(row, times), end) <= 0);
  // Bounded ordinary head plus at most ten preset rows is sufficient to merge the next page globally.
  // An explicit endCursor keeps reactive split-page boundaries stable when rows arrive or disappear.
  const readLimit = end ? 101 : count + 1;
  const ordinary = await fetch(start, end, readLimit, scheduled.map(r => r._id));
  const merged = [...ordinary, ...scheduled.filter(inRange)].sort((a, b) => direction * compare(keyOf(a, times), keyOf(b, times)));
  if (end && merged.length > 100) return {
    page: merged.slice(0, 100), isDone: false, continueCursor: opts.endCursor!,
    pageStatus: 'SplitRequired' as const, splitCursor: encode(keyOf(merged[49], times), scope),
  };
  const page = end ? merged : merged.slice(0, count);
  return { page, isDone: !end && merged.length <= count,
    continueCursor: end ? opts.endCursor! : page.length ? encode(keyOf(page[page.length - 1], times), scope) : opts.cursor ?? '',
    splitCursor: end && page.length > count * 2 ? encode(keyOf(page[Math.floor(page.length / 2)], times), scope) : null };
}
