import { accountAccess } from './schoolRegistry/access';
import { INVITED_GUEST_AFFILIATION_ID } from '../shared/schoolRegistry';
import {
  getRegistrationUniversity,
  registrationUniversities,
} from '../shared/registrationUniversities';
import { recordQuestFact } from './campus/goldieQuests';
import { ConvexError, v } from 'convex/values';
import { paginationOptsValidator } from 'convex/server';
import {
  query,
  mutation,
  internalMutation,
  type QueryCtx,
  type MutationCtx,
} from './_generated/server';
import type { Doc, Id } from './_generated/dataModel';
import { campusIdentityArgValidators } from './campus/identity';
import { isUniversityOpenForEntry, openCampusUniversityIds } from './campus/config';
import { getConfiguredUniversityTownConfig } from './campus/universityRegistry';
import {
  requireSocialBoardActor,
  requireAvailableSocialUser,
  getBlockedTokenIdentifiers,
  assertNotBlocked,
  getStudentProfile,
  reserveSocialLimit,
  writeSocialAudit,
  needsSocialModeration,
  needsAcceptedChatModeration,
  SOCIAL_ALLIANCE_ID,
} from './campusSocial';
import { socialTagLabel } from '../data/socialTags';
import { discoveryAllowance, reserveDiscoveryAllowance } from './campus/discoveryQuota';
import { availablePresetAuthor } from './productionStarter/availability';
import { TOKEN_PREFIX } from './productionStarter/content';
import {
  interestKey,
  parseSignalInterests,
  SIGNAL_DAY,
  SIGNAL_INTRO_MAX,
  SIGNAL_GREETING_MAX,
  SIGNAL_MESSAGE_MAX,
  type SignalCard,
  type SignalResponse,
  type SignalIdentity,
} from '../shared/signalDiscovery';

type Ctx = QueryCtx | MutationCtx;
type Card = Doc<'campusSocialSignals'>;
type Thread = Doc<'campusSocialThreads'>;
const identity = campusIdentityArgValidators;
const fail = (code: string): never => {
  throw new ConvexError({ code });
};
const pairKey = (a: string, b: string) => JSON.stringify([a, b].sort());
const otherToken = (thread: Thread, token: string) =>
  thread.ownerTokenIdentifier === token
    ? thread.requesterTokenIdentifier
    : thread.ownerTokenIdentifier;
const requestStatus = (thread: Thread, now = Date.now()) =>
  thread.status === 'pending' && thread.expiresAt <= now ? ('expired' as const) : thread.status;
const deleted = (card: Card) =>
  Boolean(card.deletedAt || card.moderationReason === 'owner_deleted');
const published = (card: Card) =>
  card.schemaVersion === 3 && Boolean(card.publishedAt) && !deleted(card);
const discoverable = (card: Card) =>
  published(card) && card.status === 'active' && card.visibility === 'visible';
const snapshot = (card: Card) => ({
  signalId: card._id,
  introduction: card.body ?? '',
  interests: card.tags ?? [],
});

export function universityName(id: string) {
  if (id === INVITED_GUEST_AFFILIATION_ID) return '受邀访客 / Invited guest';
  return (
    ({ thu_town: '清华大学', pku_town: '北京大学' } as Record<string, string>)[id] ??
    getRegistrationUniversity(id)?.zh ??
    getConfiguredUniversityTownConfig(id)?.displayName ??
    id
  );
}
async function actorFor(ctx: Ctx, args: unknown) {
  const { actor, student } = await requireSocialBoardActor(ctx, args);
  if (actor.townId !== 'ttown') fail('TOWN_ACCESS');
  return { actor, student: student as Doc<'studentProfiles'> };
}
async function available(ctx: Ctx, token: string, universityId: string, signalId?: Id<'campusSocialSignals'>) {
  if (token.startsWith('deleted:')) return null;
  const student = await getStudentProfile(ctx.db, token, universityId);
  const profile = await ctx.db
    .query('campusSocialProfiles')
    .withIndex('byAllianceTokenIdentifier', (q) =>
      q.eq('allianceId', SOCIAL_ALLIANCE_ID).eq('tokenIdentifier', token),
    )
    .first();
  if (!student || profile?.socialBannedAt) return null;
  if (token.startsWith(TOKEN_PREFIX))
    return await availablePresetAuthor(ctx.db, student, signalId) ? student : null;
  if (!student.verifiedEmail) return null;
  const access = await accountAccess(ctx.db, token, student.verifiedEmail);
  return access.admitted && !access.revoked ? (student as Doc<'studentProfiles'>) : null;
}
function profileView(student: Doc<'studentProfiles'>): SignalIdentity {
  return {
    nickname: student.nickname,
    avatar: student.avatar,
    portraitPresetId: student.portraitPresetId,
    portraitUrl: student.portraitUrl,
    universityId: student.homeUniversityId ?? student.universityId,
    universityName: universityName(student.homeUniversityId ?? student.universityId),
  };
}
async function ownCard(ctx: Ctx, token: string) {
  const cards = await ctx.db
    .query('campusSocialSignals')
    .withIndex('byOwner', (q) => q.eq('ownerTokenIdentifier', token))
    .collect();
  return (
    cards
      .filter(
        (c) =>
          c.allianceId === SOCIAL_ALLIANCE_ID && (c.schemaVersion === 2 || c.schemaVersion === 3),
      )
      .sort(
        (a, b) => (b.schemaVersion ?? 0) - (a.schemaVersion ?? 0) || b.updatedAt - a.updatedAt,
      )[0] ?? null
  );
}
function cardView(card: Card, student: Doc<'studentProfiles'>): SignalCard {
  return {
    signalId: card._id,
    profile: profileView(student),
    introduction: card.body ?? card.promptAnswer,
    interests:
      card.schemaVersion === 3
        ? (card.tags ?? [])
        : (card.tags ?? []).map((t) => socialTagLabel(t, 'zh')),
    status: !published(card) ? 'draft' : card.status,
    visibility: card.visibility,
    published: published(card),
    deleted: deleted(card),
    updatedAt: card.updatedAt,
  };
}
async function actorThreads(ctx: Ctx, token: string) {
  const [sent, received] = await Promise.all([
    ctx.db
      .query('campusSocialThreads')
      .withIndex('byRequester', (q) => q.eq('requesterTokenIdentifier', token))
      .collect(),
    ctx.db
      .query('campusSocialThreads')
      .withIndex('byOwner', (q) => q.eq('ownerTokenIdentifier', token))
      .collect(),
  ]);
  return [...new Map([...sent, ...received].map((t) => [t._id, t])).values()].filter(
    (t) => t.allianceId === SOCIAL_ALLIANCE_ID,
  );
}
function relationshipUnavailable(thread: Thread, now: number) {
  const status = requestStatus(thread, now);
  if (status === 'active' || status === 'pending' || status === 'blocked' || status === 'closed')
    return true;
  return (
    now <
    (status === 'expired' ? thread.expiresAt : (thread.resolvedAt ?? thread.updatedAt)) +
      7 * SIGNAL_DAY
  );
}
async function requireThread(ctx: Ctx, args: { threadId: Id<'campusSocialThreads'> }) {
  const { actor } = await actorFor(ctx, args);
  const thread = await ctx.db.get(args.threadId);
  if (
    !thread ||
    thread.allianceId !== actor.allianceId ||
    ![thread.ownerTokenIdentifier, thread.requesterTokenIdentifier].includes(actor.tokenIdentifier)
  )
    fail('THREAD_UNAVAILABLE');
  const t = thread!;
  const owner = t.ownerTokenIdentifier === actor.tokenIdentifier;
  const other = otherToken(t, actor.tokenIdentifier);
  await assertNotBlocked(ctx.db, actor, other);
  if (!(await available(ctx, other, owner ? t.requesterUniversityId : t.ownerUniversityId, t.signalId)))
    fail('THREAD_UNAVAILABLE');
  return { actor, thread: t, owner, other };
}
function textValue(value: string, max: number, code: string) {
  const text = value.trim().normalize('NFC');
  if (!text || [...text].length > max || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/u.test(text)) fail(code);
  return text;
}

export const getMyCard = query({
  args: identity,
  handler: async (ctx, args) => {
    const { actor, student } = await actorFor(ctx, args);
    const card = await ownCard(ctx, actor.tokenIdentifier);
    return card ? cardView(card, student) : null;
  },
});
export const universities = query({
  args: identity,
  handler: async (ctx, args) => {
    await actorFor(ctx, args);
    return (await ctx.db.query('schools').collect()).map((school) => ({
      id: school.schoolId,
      name: school.nameZh,
    }));
  },
});
export const saveCard = mutation({
  args: {
    ...identity, introduction: v.string(), interestsText: v.string(),
    expectedUpdatedAt: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const { actor, student } = await actorFor(ctx, args);
    const body = textValue(args.introduction, SIGNAL_INTRO_MAX, 'INTRO_INVALID');
    let tags: string[];
    try {
      tags = parseSignalInterests(args.interestsText);
    } catch {
      return fail('INTERESTS_INVALID');
    }
    const previous = await ownCard(ctx, actor.tokenIdentifier);
    // Conditional fixture refreshes must never revive or overwrite a changed card.
    if (args.expectedUpdatedAt !== undefined && (!previous ||
      previous.updatedAt !== args.expectedUpdatedAt || previous.status !== 'active' ||
      previous.visibility !== 'visible' || !published(previous))) fail('CARD_CHANGED');
    if (previous?.visibility === 'hidden' && previous.moderationReason !== 'owner_deleted')
      fail('CARD_HIDDEN');
    await reserveSocialLimit(ctx.db, actor, 'signal_update', Date.now());
    const review = needsSocialModeration(body + ' ' + tags.join(' '));
    const now = Date.now();
    const fields = {
      allianceId: actor.allianceId,
      townId: actor.townId,
      universityId: previous?.universityId ?? actor.universityId,
      homeUniversityId: actor.homeUniversityId,
      ownerTokenIdentifier: actor.tokenIdentifier,
      schemaVersion: 3,
      body,
      tags,
      // Required legacy fields stay inert. v3 never reads expiresAt; zero also excludes
      // these opt-in discovery cards from the former dating/task endpoints.
      intent: 'friends' as const,
      promptKey: 'intro',
      promptAnswer: body,
      displayGender: false,
      displayHometown: false,
      expiresAt: 0,
      status: previous && published(previous) ? previous.status : ('active' as const),
      visibility:
        review || previous?.visibility === 'pending_review'
          ? ('pending_review' as const)
          : ('visible' as const),
      moderationReason: review
        ? 'automatic_text_review'
        : previous?.visibility === 'pending_review'
          ? previous.moderationReason
          : undefined,
      publishedAt: previous?.publishedAt ?? now,
      deletedAt: undefined,
      hiddenAt: undefined,
      hiddenBy: undefined,
      updatedAt: now,
    };
    const id =
      previous?._id ?? (await ctx.db.insert('campusSocialSignals', { ...fields, createdAt: now }));
    if (previous) await ctx.db.patch(id, fields);
    await writeSocialAudit(ctx.db, actor, {
      action: 'save_discovery_card',
      targetTable: 'campusSocialSignals',
      targetId: id,
    });
    if (fields.visibility === 'visible')
      await recordQuestFact(ctx, actor.tokenIdentifier, 'card_published', String(id));
    return cardView((await ctx.db.get(id))!, student);
  },
});
export const setCardPaused = mutation({
  args: { ...identity, paused: v.boolean() },
  handler: async (ctx, args) => {
    const { actor } = await actorFor(ctx, args);
    const card = await ownCard(ctx, actor.tokenIdentifier);
    if (!card || !published(card)) fail('CARD_REQUIRED');
    if (card!.visibility !== 'visible') fail('CARD_HIDDEN');
    await ctx.db.patch(card!._id, {
      status: args.paused ? 'paused' : 'active',
      updatedAt: Date.now(),
    });
  },
});
export const deleteCard = mutation({
  args: identity,
  handler: async (ctx, args) => {
    const { actor } = await actorFor(ctx, args);
    const card = await ownCard(ctx, actor.tokenIdentifier);
    if (!card || deleted(card)) return;
    const now = Date.now();
    await ctx.db.patch(card._id, { status: 'paused', deletedAt: now, updatedAt: now });
    for (const thread of await actorThreads(ctx, actor.tokenIdentifier)) {
      if (thread.status !== 'pending') continue;
      await ctx.db.patch(thread._id, {
        status: 'withdrawn',
        resolvedAt: now,
        requestUpdatedAt: now,
        updatedAt: now,
      });
    }
    await writeSocialAudit(ctx.db, actor, {
      action: 'delete_discovery_card',
      targetTable: 'campusSocialSignals',
      targetId: card._id,
    });
  },
});

export const discover = query({
  args: {
    ...identity,
    universityIds: v.array(v.string()),
    paginationOpts: paginationOptsValidator,
    refreshKey: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const { actor } = await actorFor(ctx, args);
    if (args.universityIds.some((id) => !registrationUniversities.some((s) => s.id === id)))
      fail('UNIVERSITY_CLOSED');
    const selected = new Set(
      args.universityIds.length ? args.universityIds : registrationUniversities.map((s) => s.id),
    );
    // The unfiltered town includes invited guests, without treating them as a school.
    if (!args.universityIds.length) selected.add(INVITED_GUEST_AFFILIATION_ID);
    const [mine, threads, skips, blocked] = await Promise.all([
      ownCard(ctx, actor.tokenIdentifier),
      actorThreads(ctx, actor.tokenIdentifier),
      ctx.db
        .query('campusSocialSkips')
        .withIndex('byActorCreated', (q) => q.eq('actorTokenIdentifier', actor.tokenIdentifier))
        .collect(),
      getBlockedTokenIdentifiers(ctx.db, actor),
    ]);
    const now = Date.now();
    const excluded = new Set(
      threads
        .filter((t) => relationshipUnavailable(t, now))
        .map((t) => otherToken(t, actor.tokenIdentifier)),
    );
    const skipped = new Set(skips.filter((s) => s.expiresAt > now).map((s) => s.signalId));
    const interests = new Set((mine?.tags ?? []).map(interestKey));
    const batch = await ctx.db
      .query('campusSocialSignals')
      .withIndex('byDiscovery', (q) =>
        q.eq('allianceId', actor.allianceId).eq('schemaVersion', 3).eq('status', 'active'),
      )
      .order('desc')
      .paginate({
        ...args.paginationOpts,
        numItems: Math.min(40, Math.max(1, args.paginationOpts.numItems)),
      });
    const cards: SignalCard[] = [];
    for (const card of batch.page) {
      if (
        !discoverable(card) ||
        card.ownerTokenIdentifier === actor.tokenIdentifier ||
        !selected.has(card.homeUniversityId ?? card.universityId) ||
        blocked.has(card.ownerTokenIdentifier) ||
        excluded.has(card.ownerTokenIdentifier) ||
        skipped.has(card._id)
      )
        continue;
      const student = await available(ctx, card.ownerTokenIdentifier, card.universityId, card._id);
      if (student) cards.push(cardView(card, student));
    }
    const score = (card: SignalCard) =>
      card.interests.filter((t) => interests.has(interestKey(t))).length;
    cards.sort(
      (a, b) =>
        score(b) - score(a) || b.updatedAt - a.updatedAt || a.signalId.localeCompare(b.signalId),
    );
    return { ...batch, page: cards };
  },
});
export const skipCard = mutation({
  args: { ...identity, signalId: v.id('campusSocialSignals') },
  handler: async (ctx, args) => {
    const { actor } = await actorFor(ctx, args);
    const card = await ctx.db.get(args.signalId);
    if (
      !card ||
      !discoverable(card) ||
      (card.townId !== 'ttown' && !['thu_town', 'pku_town'].includes(card.universityId)) ||
      card.ownerTokenIdentifier === actor.tokenIdentifier
    )
      fail('CARD_UNAVAILABLE');
    await assertNotBlocked(ctx.db, actor, card!.ownerTokenIdentifier);
    const existing = await ctx.db
      .query('campusSocialSkips')
      .withIndex('byActorSignal', (q) =>
        q.eq('actorTokenIdentifier', actor.tokenIdentifier).eq('signalId', args.signalId),
      )
      .unique();
    const now = Date.now();
    // An active skip is a retry, not another browse. Undo removes this marker
    // but never refunds the daily allowance.
    if (existing && existing.expiresAt > now) return;
    await reserveDiscoveryAllowance(ctx.db, actor, 'skip', now);
    if (existing) await ctx.db.patch(existing._id, { createdAt: now, expiresAt: now + SIGNAL_DAY });
    else
      await ctx.db.insert('campusSocialSkips', {
        actorTokenIdentifier: actor.tokenIdentifier,
        targetTokenIdentifier: card!.ownerTokenIdentifier,
        signalId: args.signalId,
        createdAt: now,
        expiresAt: now + SIGNAL_DAY,
      });
  },
});
export const undoSkip = mutation({
  args: identity,
  handler: async (ctx, args) => {
    const { actor } = await actorFor(ctx, args);
    const skipped = await ctx.db
      .query('campusSocialSkips')
      .withIndex('byActorCreated', (q) => q.eq('actorTokenIdentifier', actor.tokenIdentifier))
      .order('desc')
      .first();
    if (!skipped || skipped.expiresAt <= Date.now()) return null;
    await ctx.db.delete(skipped._id);
    const card = await ctx.db.get(skipped.signalId);
    if (!card || !discoverable(card)) return null;
    const blocked = await getBlockedTokenIdentifiers(ctx.db, actor);
    if (blocked.has(card.ownerTokenIdentifier)) return null;
    const related = (await actorThreads(ctx, actor.tokenIdentifier)).some(
      (t) =>
        otherToken(t, actor.tokenIdentifier) === card.ownerTokenIdentifier &&
        relationshipUnavailable(t, Date.now()),
    );
    const student = await available(ctx, card.ownerTokenIdentifier, card.universityId, card._id);
    return student && !related ? cardView(card, student) : null;
  },
});

export const sendInterest = mutation({
  args: { ...identity, signalId: v.id('campusSocialSignals'), requestId: v.string() },
  handler: async (ctx, args) => {
    const { actor } = await actorFor(ctx, args);
    const requestId = textValue(args.requestId, 100, 'REQUEST_INVALID');
    const duplicate = await ctx.db
      .query('campusSocialThreads')
      .withIndex('byRequestId', (q) =>
        q.eq('requesterTokenIdentifier', actor.tokenIdentifier).eq('requestId', requestId),
      )
      .first();
    if (duplicate) {
      if (duplicate.signalId !== args.signalId) fail('REQUEST_INVALID');
      await requireThread(ctx, { ...args, threadId: duplicate._id });
      return { threadId: duplicate._id, status: requestStatus(duplicate) };
    }
    const [mine, target] = await Promise.all([
      ownCard(ctx, actor.tokenIdentifier),
      ctx.db.get(args.signalId),
    ]);
    if (!mine || !published(mine) || mine.visibility !== 'visible') fail('CARD_REQUIRED');
    if (
      !target ||
      !discoverable(target) ||
      target.ownerTokenIdentifier === actor.tokenIdentifier ||
      (target.townId !== 'ttown' && !['thu_town', 'pku_town'].includes(target.universityId))
    )
      fail('CARD_UNAVAILABLE');
    const card = target!;
    await assertNotBlocked(ctx.db, actor, card.ownerTokenIdentifier);
    if (card.ownerTokenIdentifier.startsWith(TOKEN_PREFIX) &&
      !(await available(ctx, card.ownerTokenIdentifier, card.universityId, card._id))) fail('CARD_UNAVAILABLE');
    await requireAvailableSocialUser(
      ctx.db,
      actor.allianceId,
      card.ownerTokenIdentifier,
      card.universityId,
    );
    const now = Date.now();
    // Reading participant indexes also covers pre-migration threads and serializes
    // simultaneous A->B / B->A writes under Convex transaction retry semantics.
    const related = (await actorThreads(ctx, actor.tokenIdentifier))
      .filter((t) => otherToken(t, actor.tokenIdentifier) === card.ownerTokenIdentifier)
      .sort((a, b) => b.createdAt - a.createdAt);
    const active = related.find((t) => t.status === 'active');
    if (active) return { threadId: active._id, status: 'active' as const };
    const pending = related.find((t) => requestStatus(t, now) === 'pending');
    if (pending) {
      if (pending.ownerTokenIdentifier === actor.tokenIdentifier) {
        await ctx.db.patch(pending._id, {
          status: 'active',
          resolvedAt: now,
          requestUpdatedAt: now,
          ownerResponseReadAt: now,
          updatedAt: now,
        });
        return { threadId: pending._id, status: 'active' as const };
      }
      return { threadId: pending._id, status: 'pending' as const };
    }
    if (related.some((t) => relationshipUnavailable(t, now))) fail('REQUEST_COOLDOWN');
    await reserveDiscoveryAllowance(ctx.db, actor, 'interest', now);
    const threadId = await ctx.db.insert('campusSocialThreads', {
      allianceId: actor.allianceId,
      townId: actor.townId,
      signalId: card._id,
      requesterUniversityId: actor.universityId,
      ownerUniversityId: card.universityId,
      requesterTokenIdentifier: actor.tokenIdentifier,
      ownerTokenIdentifier: card.ownerTokenIdentifier,
      pairKey: pairKey(actor.tokenIdentifier, card.ownerTokenIdentifier),
      requestId,
      requesterCard: snapshot(mine!),
      ownerCard: snapshot(card),
      status: 'pending',
      requesterLastReadAt: now,
      requesterResponseReadAt: now,
      requestUpdatedAt: now,
      lastMessageAt: now,
      expiresAt: now + 7 * SIGNAL_DAY,
      createdAt: now,
      updatedAt: now,
    });
    await writeSocialAudit(ctx.db, actor, {
      action: 'send_discovery_interest',
      targetTable: 'campusSocialThreads',
      targetId: threadId,
    });
    return { threadId, status: 'pending' as const };
  },
});
export const addGreeting = mutation({
  args: { ...identity, threadId: v.id('campusSocialThreads'), body: v.string() },
  handler: async (ctx, args) => {
    const { actor, thread, owner } = await requireThread(ctx, args);
    if (owner) fail('REQUEST_FORBIDDEN');
    if (thread.greetingMessageId) return { status: requestStatus(thread) };
    if (requestStatus(thread) !== 'pending') return { status: requestStatus(thread) };
    // Legacy requests already have their greeting in message history.
    const first = await ctx.db
      .query('campusSocialMessages')
      .withIndex('byThreadCreatedAt', (q) => q.eq('threadId', thread._id))
      .first();
    if (first) return { status: 'pending' as const };
    const body = textValue(args.body, SIGNAL_GREETING_MAX, 'GREETING_INVALID');
    if (needsSocialModeration(body)) fail('GREETING_RESTRICTED');
    const now = Date.now();
    const id = await ctx.db.insert('campusSocialMessages', {
      allianceId: actor.allianceId,
      townId: actor.townId,
      threadId: thread._id,
      senderTokenIdentifier: actor.tokenIdentifier,
      body,
      visibility: 'visible',
      createdAt: now,
    });
    await ctx.db.patch(thread._id, {
      greetingMessageId: id,
      lastMessageAt: now,
      lastSenderTokenIdentifier: actor.tokenIdentifier,
      requesterLastReadAt: now,
      requestUpdatedAt: now,
      requesterResponseReadAt: now,
      updatedAt: now,
    });
    return { status: 'pending' as const };
  },
});
export const resolveRequest = mutation({
  args: {
    ...identity,
    threadId: v.id('campusSocialThreads'),
    action: v.union(v.literal('accept'), v.literal('decline'), v.literal('withdraw')),
  },
  handler: async (ctx, args) => {
    const { actor, thread, owner } = await requireThread(ctx, args);
    if ((args.action === 'withdraw') === owner) fail('REQUEST_FORBIDDEN');
    if (requestStatus(thread) !== 'pending')
      return { threadId: thread._id, status: requestStatus(thread) };
    const status =
      args.action === 'accept'
        ? ('active' as const)
        : args.action === 'decline'
          ? ('declined' as const)
          : ('withdrawn' as const);
    const now = Date.now();
    await ctx.db.patch(thread._id, {
      status,
      resolvedAt: now,
      requestUpdatedAt: now,
      updatedAt: now,
      ...(owner ? { ownerResponseReadAt: now } : { requesterResponseReadAt: now }),
    });
    await writeSocialAudit(ctx.db, actor, {
      action: 'discovery_request_' + args.action,
      targetTable: 'campusSocialThreads',
      targetId: thread._id,
    });
    return { threadId: thread._id, status };
  },
});

async function threadView(ctx: Ctx, thread: Thread, token: string): Promise<SignalResponse | null> {
  const incoming = thread.ownerTokenIdentifier === token;
  const student = await available(
    ctx,
    otherToken(thread, token),
    incoming ? thread.requesterUniversityId : thread.ownerUniversityId,
    thread.signalId,
  );
  if (!student) return null;
  const snap = incoming ? thread.requesterCard : thread.ownerCard;
  const card = snap
    ? await ctx.db.get(snap.signalId)
    : await ownCard(ctx, otherToken(thread, token));
  const safeCard = card && !deleted(card) && card.visibility === 'visible';
  const first = thread.greetingMessageId
    ? await ctx.db.get(thread.greetingMessageId)
    : thread.requestId
      ? null
      : await ctx.db
          .query('campusSocialMessages')
          .withIndex('byThreadCreatedAt', (q) => q.eq('threadId', thread._id))
          .first();
  const last = await ctx.db
    .query('campusSocialMessages')
    .withIndex('byThreadCreatedAt', (q) => q.eq('threadId', thread._id))
    .order('desc')
    .filter((q) => q.eq(q.field('visibility'), 'visible'))
    .first();
  const status = requestStatus(thread);
  return {
    threadId: thread._id,
    incoming,
    profile: profileView(student),
    status,
    introduction: safeCard ? (snap?.introduction ?? card.body ?? '') : '',
    interests: safeCard
      ? (snap?.interests ??
        (card.schemaVersion === 3
          ? (card.tags ?? [])
          : (card.tags ?? []).map((t) => socialTagLabel(t, 'zh'))))
      : [],
    greeting:
      first?.visibility === 'visible' &&
      first.senderTokenIdentifier === thread.requesterTokenIdentifier
        ? first.body
        : null,
    canGreet: !incoming && status === 'pending' && !first,
    createdAt: thread.createdAt,
    lastMessageAt: last?.createdAt ?? thread.resolvedAt ?? thread.createdAt,
    latestMessage: last?.body ?? null,
    responseUnread:
      (thread.requestUpdatedAt ?? thread.resolvedAt ?? thread.createdAt) >
      (incoming ? (thread.ownerResponseReadAt ?? 0) : (thread.requesterResponseReadAt ?? 0)),
    unread: Boolean(
      last &&
        last.senderTokenIdentifier !== token &&
        last.createdAt >
          (incoming ? (thread.ownerLastReadAt ?? 0) : (thread.requesterLastReadAt ?? 0)),
    ),
  };
}
export const responses = query({
  args: { ...identity, refreshKey: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const { actor } = await actorFor(ctx, args);
    const blocked = await getBlockedTokenIdentifiers(ctx.db, actor);
    const result: SignalResponse[] = [];
    for (const thread of (await actorThreads(ctx, actor.tokenIdentifier)).sort(
      (a, b) => b.createdAt - a.createdAt,
    )) {
      if (thread.status === 'blocked' || blocked.has(otherToken(thread, actor.tokenIdentifier)))
        continue;
      const view = await threadView(ctx, thread, actor.tokenIdentifier);
      if (view) result.push(view);
    }
    return result;
  },
});
export const markResponsesSeen = mutation({
  args: { ...identity, incoming: v.boolean(), through: v.number() },
  handler: async (ctx, args) => {
    const { actor } = await actorFor(ctx, args);
    const through = Math.min(Date.now(), args.through);
    for (const thread of await actorThreads(ctx, actor.tokenIdentifier)) {
      const owner = thread.ownerTokenIdentifier === actor.tokenIdentifier;
      if (owner !== args.incoming) continue;
      const lastSeen = owner
        ? (thread.ownerResponseReadAt ?? 0)
        : (thread.requesterResponseReadAt ?? 0);
      if (lastSeen >= through) continue;
      await ctx.db.patch(
        thread._id,
        owner ? { ownerResponseReadAt: through } : { requesterResponseReadAt: through },
      );
    }
  },
});
export const contacts = query({
  args: identity,
  handler: async (ctx, args) => {
    const { actor } = await actorFor(ctx, args);
    const blocked = await getBlockedTokenIdentifiers(ctx.db, actor);
    const result: SignalResponse[] = [];
    for (const thread of await actorThreads(ctx, actor.tokenIdentifier)) {
      if (thread.status !== 'active' || blocked.has(otherToken(thread, actor.tokenIdentifier)))
        continue;
      const view = await threadView(ctx, thread, actor.tokenIdentifier);
      if (view) result.push(view);
    }
    return result.sort((a, b) => b.lastMessageAt - a.lastMessageAt);
  },
});
export const messages = query({
  args: {
    ...identity,
    threadId: v.id('campusSocialThreads'),
    paginationOpts: paginationOptsValidator,
  },
  handler: async (ctx, args) => {
    const { actor, thread } = await requireThread(ctx, args);
    if (thread.status !== 'active') fail('THREAD_NOT_ACTIVE');
    const batch = await ctx.db
      .query('campusSocialMessages')
      .withIndex('byThreadCreatedAt', (q) => q.eq('threadId', thread._id))
      .filter((q) => q.eq(q.field('visibility'), 'visible'))
      .order('desc')
      .paginate({
        ...args.paginationOpts,
        numItems: Math.min(50, Math.max(1, args.paginationOpts.numItems)),
      });
    return {
      ...batch,
      page: batch.page.map((m) => ({
        messageId: m._id,
        body: m.body,
        fromMe: m.senderTokenIdentifier === actor.tokenIdentifier,
        createdAt: m.createdAt,
      })),
    };
  },
});
export const sendMessage = mutation({
  args: {
    ...identity,
    threadId: v.id('campusSocialThreads'),
    requestId: v.string(),
    body: v.string(),
  },
  handler: async (ctx, args) => {
    const { actor, thread, owner } = await requireThread(ctx, args);
    if (thread.status !== 'active') fail('THREAD_NOT_ACTIVE');
    const requestId = textValue(args.requestId, 100, 'REQUEST_INVALID');
    const existing = await ctx.db
      .query('campusSocialMessages')
      .withIndex('byRequestId', (q) =>
        q
          .eq('threadId', thread._id)
          .eq('senderTokenIdentifier', actor.tokenIdentifier)
          .eq('requestId', requestId),
      )
      .first();
    if (existing) return { messageId: existing._id };
    const body = textValue(args.body, SIGNAL_MESSAGE_MAX, 'MESSAGE_INVALID');
    if (needsAcceptedChatModeration(body)) fail('MESSAGE_RESTRICTED');
    const now = Date.now();
    await reserveSocialLimit(ctx.db, actor, 'message', now);
    const id = await ctx.db.insert('campusSocialMessages', {
      allianceId: actor.allianceId,
      townId: actor.townId,
      threadId: thread._id,
      senderTokenIdentifier: actor.tokenIdentifier,
      body,
      requestId,
      visibility: 'visible',
      createdAt: now,
    });
    await ctx.db.patch(thread._id, {
      lastMessageAt: now,
      lastSenderTokenIdentifier: actor.tokenIdentifier,
      updatedAt: now,
      ...(owner ? { ownerLastReadAt: now } : { requesterLastReadAt: now }),
    });
    return { messageId: id };
  },
});
export const markRead = mutation({
  args: { ...identity, threadId: v.id('campusSocialThreads'), through: v.number() },
  handler: async (ctx, args) => {
    const { thread, owner } = await requireThread(ctx, args);
    if (thread.status !== 'active') return;
    const old = owner ? (thread.ownerLastReadAt ?? 0) : (thread.requesterLastReadAt ?? 0);
    const through = Math.max(old, Math.min(args.through, Date.now()));
    await ctx.db.patch(
      thread._id,
      owner ? { ownerLastReadAt: through } : { requesterLastReadAt: through },
    );
  },
});
export const stationState = query({
  args: { ...identity, refreshKey: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const { actor } = await actorFor(ctx, args);
    const [card, threads, blocked] = await Promise.all([
      ownCard(ctx, actor.tokenIdentifier),
      actorThreads(ctx, actor.tokenIdentifier),
      getBlockedTokenIdentifiers(ctx.db, actor),
    ]);
    let pendingThreadCount = 0,
      responseActivityCount = 0,
      unreadMessageCount = 0;
    for (const thread of threads) {
      if (thread.status === 'blocked' || blocked.has(otherToken(thread, actor.tokenIdentifier)))
        continue;
      const incoming = thread.ownerTokenIdentifier === actor.tokenIdentifier;
      if (
        !(await available(
          ctx,
          otherToken(thread, actor.tokenIdentifier),
          incoming ? thread.requesterUniversityId : thread.ownerUniversityId,
          thread.signalId,
        ))
      )
        continue;
      if (incoming && requestStatus(thread) === 'pending') pendingThreadCount++;
      if (
        (thread.requestUpdatedAt ?? thread.resolvedAt ?? thread.createdAt) >
        (incoming ? (thread.ownerResponseReadAt ?? 0) : (thread.requesterResponseReadAt ?? 0))
      )
        responseActivityCount++;
      if (thread.status === 'active') {
        const last = await ctx.db
          .query('campusSocialMessages')
          .withIndex('byThreadCreatedAt', (q) => q.eq('threadId', thread._id))
          .order('desc')
          .filter((q) => q.eq(q.field('visibility'), 'visible'))
          .first();
        if (
          last &&
          last.senderTokenIdentifier !== actor.tokenIdentifier &&
          last.createdAt >
            (incoming ? (thread.ownerLastReadAt ?? 0) : (thread.requesterLastReadAt ?? 0))
        )
          unreadMessageCount++;
      }
    }
    return {
      eligible: true,
      activePostCategory: null,
      hasActiveCard: Boolean(card && discoverable(card)),
      pendingThreadCount,
      responseActivityCount,
      unreadMessageCount,
    };
  },
});

export const dailyAllowance = query({
  args: { ...identity, refreshKey: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const { actor } = await actorFor(ctx, args);
    return discoveryAllowance(ctx.db, actor, Date.now());
  },
});

/** Local/test or explicitly authorized release migration. Never invoked by a public client. */
export const migrateCards = internalMutation({
  args: { dryRun: v.boolean(), paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    const page = await ctx.db.query('campusSocialSignals').paginate(args.paginationOpts);
    const candidates = page.page.filter((c) => c.schemaVersion === 2);
    if (!args.dryRun)
      for (const card of candidates) {
        await ctx.db.patch(card._id, {
          schemaVersion: 3,
          status: 'paused',
          publishedAt: undefined,
          tags: (card.tags ?? []).map((t) => socialTagLabel(t, 'zh')),
          deletedAt:
            card.moderationReason === 'owner_deleted'
              ? (card.hiddenAt ?? card.updatedAt)
              : undefined,
        });
      }
    return {
      scanned: page.page.length,
      candidates: candidates.length,
      migrated: args.dryRun ? 0 : candidates.length,
      isDone: page.isDone,
      continueCursor: page.continueCursor,
    };
  },
});

/** Inventory duplicate historical pairs without merging or deleting their history. */
export const migrateThreads = internalMutation({
  args: { dryRun: v.boolean(), paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    const page = await ctx.db.query('campusSocialThreads').paginate(args.paginationOpts);
    let candidates = 0;
    const duplicatePairs: string[] = [];
    for (const thread of page.page) {
      if (
        thread.ownerTokenIdentifier.startsWith('deleted:') ||
        thread.requesterTokenIdentifier.startsWith('deleted:')
      )
        continue;
      const key = pairKey(thread.ownerTokenIdentifier, thread.requesterTokenIdentifier);
      const siblings = (await actorThreads(ctx, thread.ownerTokenIdentifier)).filter(
        (t) =>
          t._id !== thread._id &&
          pairKey(t.ownerTokenIdentifier, t.requesterTokenIdentifier) === key &&
          t.status === 'active',
      );
      if (thread.status === 'active' && siblings.length) duplicatePairs.push(String(thread._id));
      if (thread.pairKey) continue;
      candidates++;
      const first = await ctx.db
        .query('campusSocialMessages')
        .withIndex('byThreadCreatedAt', (q) => q.eq('threadId', thread._id))
        .first();
      if (!args.dryRun)
        await ctx.db.patch(thread._id, {
          pairKey: key,
          requestUpdatedAt: thread.resolvedAt ?? thread.createdAt,
          greetingMessageId:
            first?.senderTokenIdentifier === thread.requesterTokenIdentifier
              ? first._id
              : undefined,
        });
    }
    return {
      scanned: page.page.length,
      candidates,
      migrated: args.dryRun ? 0 : candidates,
      duplicateThreadIds: duplicatePairs,
      isDone: page.isDone,
      continueCursor: page.continueCursor,
    };
  },
});
