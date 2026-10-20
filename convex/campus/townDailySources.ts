import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../_generated/server';
import { findResident } from '../../data/campusResidents';
import { TOWN_DAILY_DISCLOSURE_VERSION } from '../../shared/townDaily';
import { disclosureFor } from './townDailyAccess';
import { MAX_SOURCES, unsafeText } from './townDailyValidation';
type DB = QueryCtx['db'];
type Source = Omit<Doc<'townDailySources'>, '_id' | '_creationTime' | 'valid' | 'createdAt'>;
async function accountEligible(db: DB, token: string, campus: string) {
  const profile = await db
    .query('studentProfiles')
    .withIndex('byTokenIdentifierUniversityId', (q) =>
      q.eq('tokenIdentifier', token).eq('universityId', campus),
    )
    .unique();
  const deletion = await db
    .query('campusAccountDeletionJobs')
    .withIndex('byTokenIdentifier', (q) => q.eq('tokenIdentifier', token))
    .first();
  return profile && !deletion ? profile : null;
}
async function forumSource(
  db: DB,
  type: 'forumPost' | 'forumReply',
  id: string,
  campus: string,
): Promise<Source | null> {
  const normalized = db.normalizeId(type === 'forumPost' ? 'forumPosts' : 'forumReplies', id);
  const row = normalized ? await db.get(normalized) : null;
  if (!row || row.universityId !== campus || row.visibility !== 'visible' || !row.authorToken)
    return null;
  const parent = 'postId' in row ? await db.get(row.postId) : null;
  if (
    'postId' in row &&
    (!parent || parent.universityId !== campus || parent.visibility !== 'visible')
  )
    return null;
  const material = JSON.stringify({
    sourceKind: type,
    authorType: 'student',
    nickname: row.nickname,
    title: 'title' in row ? row.title : (parent?.title ?? ''),
    text: row.text,
    evidence:
      'The student authored this forum content. Their requests, goals and claims are not verified events or NPC goals. No NPC authored this post or reply.',
  });
  if (material.length > 1400 || unsafeText(material)) return null;
  if (!(await accountEligible(db, row.authorToken, campus))) return null;
  return {
    universityId: campus,
    type,
    sourceId: id,
    ...('postId' in row ? { parentId: row.postId } : {}),
    studentToken: row.authorToken,
    material,
    snapshot: JSON.stringify([
      row.text,
      row.nickname,
      'title' in row ? row.title : null,
      row.updatedAt,
      row.authorToken,
      parent?.title ?? null,
      parent?.text ?? null,
      parent?.updatedAt ?? null,
    ]),
  };
}
async function privateSource(
  db: DB,
  studentId: string,
  campus: string,
  cutoff: number,
): Promise<Source | null> {
  const id = db.normalizeId('campusNpcChatMessages', studentId);
  const student = id ? await db.get(id) : null;
  if (
    !student ||
    student.author !== 'student' ||
    !student.turnId ||
    student.universityId !== campus
  )
    return null;
  const turn = await db.get(student.turnId);
  if (
    !turn ||
    turn.status !== 'completed' ||
    turn.cancelledAt !== undefined ||
    turn.studentMessageId !== student._id ||
    !turn.npcMessageId ||
    !turn.completedAt ||
    turn.completedAt > cutoff ||
    turn.universityId !== campus ||
    turn.sessionId !== student.sessionId
  )
    return null;
  const npc = await db.get(turn.npcMessageId),
    session = await db.get(turn.sessionId);
  if (
    !npc ||
    !session ||
    !findResident(session.npcRole) ||
    session.universityId !== campus ||
    session.studentToken !== turn.studentToken ||
    npc.author !== 'npc' ||
    npc.universityId !== campus ||
    npc.sessionId !== session._id ||
    npc.turnId !== turn._id ||
    student.worldId !== session.worldId ||
    npc.worldId !== session.worldId ||
    turn.worldId !== session.worldId ||
    student.requestId !== turn.requestId ||
    npc.requestId !== turn.requestId ||
    student.text !== turn.studentText ||
    npc.text !== turn.reply
  )
    return null;
  const disclosure = await disclosureFor(db, session.studentToken, campus);
  if (
    !disclosure ||
    disclosure.version !== TOWN_DAILY_DISCLOSURE_VERSION ||
    student.createdAt <= disclosure.acceptedAt ||
    npc.createdAt <= disclosure.acceptedAt ||
    student.createdAt > cutoff ||
    npc.createdAt > cutoff
  )
    return null;
  const profile = await accountEligible(db, session.studentToken, campus);
  if (!profile) return null;
  const material = JSON.stringify({
    nickname: profile.nickname,
    student: student.text,
    resident: npc.text,
  });
  if (material.length > 1400 || !student.text.trim() || !npc.text.trim() || unsafeText(material))
    return null;
  return {
    universityId: campus,
    type: 'privateMessage',
    sourceId: student._id,
    pairedId: npc._id,
    studentToken: session.studentToken,
    residentKey: session.npcRole,
    disclosureVersion: disclosure.version,
    disclosedAt: disclosure.acceptedAt,
    material,
    snapshot: JSON.stringify([
      material,
      student.createdAt,
      npc.createdAt,
      turn.completedAt,
      session.npcRole,
      disclosure.version,
      disclosure.acceptedAt,
    ]),
  };
}
export async function sourceValid(
  db: DB,
  source: Doc<'townDailySources'>,
  cutoff = Date.now(),
): Promise<boolean> {
  if (!source.valid) return false;
  const current =
    source.type === 'privateMessage'
      ? await privateSource(db, source.sourceId, source.universityId, cutoff)
      : await forumSource(db, source.type, source.sourceId, source.universityId);
  return !!current && current.snapshot === source.snapshot;
}
export async function sourcesValid(
  db: DB,
  ids: Id<'townDailySources'>[],
  campus: string,
): Promise<boolean> {
  if (ids.length > MAX_SOURCES || new Set(ids).size !== ids.length) return false;
  for (const id of ids) {
    const s = await db.get(id);
    if (!s || s.universityId !== campus || !(await sourceValid(db, s))) return false;
  }
  return true;
}
export async function collectSources(
  ctx: MutationCtx,
  campus: string,
  start: number,
  cutoff: number,
) {
  const budget = Math.min(12, MAX_SOURCES);
  const candidates: Source[] = [];
  const posts = await ctx.db
    .query('forumPosts')
    .withIndex('byCampusVisibility', (q) =>
      q.eq('universityId', campus).eq('visibility', 'visible'),
    )
    .order('desc')
    .take(16);
  for (const post of posts) {
    if (post.createdAt > start && post.createdAt <= cutoff) {
      const s = await forumSource(ctx.db, 'forumPost', post._id, campus);
      if (s) candidates.push(s);
    }
    const replies = await ctx.db
      .query('forumReplies')
      .withIndex('byPost', (q) =>
        q.eq('postId', post._id).gt('createdAt', start).lte('createdAt', cutoff),
      )
      .order('desc')
      .take(4);
    for (const reply of replies) {
      const s = await forumSource(ctx.db, 'forumReply', reply._id, campus);
      if (s) candidates.push(s);
    }
  }
  const turns = await ctx.db
    .query('campusNpcChatTurns')
    .withIndex('universityCreatedAt', (q) =>
      q.eq('universityId', campus).gt('createdAt', start).lte('createdAt', cutoff),
    )
    .order('desc')
    .take(30);
  const privateCandidates: Source[] = [];
  for (const turn of turns) {
    if (!turn.studentMessageId) continue;
    const s = await privateSource(ctx.db, turn.studentMessageId, campus, cutoff);
    if (s) privateCandidates.push(s);
  }
  // Reserve half of a bounded material budget for disclosed conversations when available.
  const selected = [
    ...candidates.slice(0, Math.ceil(budget / 2)),
    ...privateCandidates.slice(0, Math.floor(budget / 2)),
  ];
  for (const s of candidates)
    if (selected.length < budget && !selected.includes(s)) selected.push(s);
  const result: Doc<'townDailySources'>[] = [];
  for (const s of selected) {
    const id = await ctx.db.insert('townDailySources', { ...s, valid: true, createdAt: cutoff });
    result.push((await ctx.db.get(id))!);
  }
  return result;
}
/** Only newly collected private material is passed, and only to the resident who experienced it. */
export async function materialFor(db: DB, run: Doc<'townDailyEditions'>, resident?: string) {
  const material: string[] = [];
  for (const id of run.sourceIds) {
    const s = await db.get(id);
    if (!s || s.createdAt !== run.cutoff) continue;
    if (s.type === 'privateMessage' && s.residentKey !== resident) continue;
    material.push(
      s.type === 'privateMessage'
        ? `Own disclosed conversation (paraphrase only): ${s.material}`
        : `Public forum: ${s.material}`,
    );
  }
  return material;
}
/** Structured speaker evidence keeps authors attached to their own conversation, not a nearby forum post. */
export async function nightChatEvidence(db: DB, run: Doc<'townDailyEditions'>, resident: string) {
  const publicForum: unknown[] = [];
  const ownDisclosedConversations: { nickname: string; student: string; resident: string }[] = [];
  for (const id of run.sourceIds) {
    const source = await db.get(id);
    if (!source || source.createdAt !== run.cutoff || !source.valid) continue;
    let value: Record<string, unknown>;
    try {
      value = JSON.parse(source.material);
    } catch {
      continue;
    }
    if (source.type !== 'privateMessage') publicForum.push(value);
    else if (
      source.residentKey === resident &&
      typeof value.nickname === 'string' &&
      typeof value.student === 'string' &&
      typeof value.resident === 'string'
    ) {
      ownDisclosedConversations.push({
        nickname: value.nickname,
        student: value.student,
        resident: value.resident,
      });
    }
  }
  return { publicForum, ownDisclosedConversations };
}

/** Reject literal private retellings even when a model disregards paraphrasing instructions. */
export async function assertNoPrivateQuotation(
  db: DB,
  ids: Id<'townDailySources'>[],
  output: string,
) {
  const normalize = (text: string) => text.replace(/[\s\p{P}]/gu, '').toLowerCase();
  const normalized = normalize(output);
  for (const id of ids) {
    const s = await db.get(id);
    if (s?.type !== 'privateMessage' || !s.material) continue;
    const pair = JSON.parse(s.material) as { student: string; resident: string };
    for (const text of [pair.student, pair.resident]) {
      const source = normalize(text);
      // Short greetings cannot safely distinguish a quotation from ordinary speech.
      const width = /[\u3400-\u9fff]/.test(source) ? 12 : 40;
      for (let i = 0; i + width <= source.length; i++)
        if (normalized.includes(source.slice(i, i + width)))
          throw new Error('TOWN_DAILY_PRIVATE_QUOTATION');
    }
  }
}

/** Game nicknames only; never account IDs. Used to reject invented player decisions. */
export async function sourceStudentNicknames(db: DB, run: Doc<'townDailyEditions'>) {
  const names: string[] = [];
  for (const id of run.sourceIds) {
    const source = await db.get(id);
    if (!source?.material) continue;
    try {
      const data = JSON.parse(source.material) as { nickname?: unknown };
      if (typeof data.nickname === 'string') names.push(data.nickname);
    } catch {
      /* Pre-attribution material has no author metadata; never guess its author. */
    }
  }
  return names;
}
