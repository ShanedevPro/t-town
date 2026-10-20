import { townProfile, belongsToTtown } from './schoolRegistry/town';
import { registrationUniversities } from '../shared/registrationUniversities';
import { recordQuestFact } from './campus/goldieQuests';
import { ConvexError, v } from 'convex/values';
import { mutation, query } from './_generated/server';
import {
  requireAdminActor,
  requireInvitedCampusActor,
  campusIdentityArgValidators,
} from './campus/identity';
import { PKU_UNIVERSITY_ID, THU_UNIVERSITY_ID, isUniversityOpenForEntry } from './campus/config';
import { isAcademicField } from './campus/entry';
import { normalizeSocialTags, socialTagLabel, SocialTagError } from '../data/socialTags';

/**
 * Social is intentionally a small, opt-in campus alliance. Keep this config in
 * one place so every read and write can derive scope from the verified actor.
 */
export const SOCIAL_ALLIANCE_ID = 'ttown';
export const SOCIAL_THREAD_MESSAGE_LIMIT = 100;
export const socialAlliances = {
  [SOCIAL_ALLIANCE_ID]: {
    id: SOCIAL_ALLIANCE_ID,
    memberUniversityIds: registrationUniversities.map(school => school.id),
  },
} as const;

export const socialIntents = ['friends', 'dating', 'networking', 'buddy'] as const;
export type SocialIntent = (typeof socialIntents)[number];
export const socialPostCategories = ['buddy', 'interest', 'career', 'new_friends'] as const;
export type SocialPostCategory = (typeof socialPostCategories)[number];
export const socialPostTags = [
  'sports',
  'badminton',
  'basketball',
  'running',
  'food',
  'travel',
  'gaming',
  'arts',
  'exhibition',
  'music',
  'board_games',
  'job_hunting',
  'interview',
  'postgraduate',
  'study',
  'freshmen',
  'freshman',
  'hometown',
  'same_major',
  'contest',
  'project',
] as const;
export const socialAvailabilityTags = [
  'weekdays',
  'weekday_evenings',
  'weekends',
  'flexible',
] as const;
export const socialGenders = ['woman', 'man', 'nonbinary', 'prefer_not_to_say'] as const;
export type SocialGender = (typeof socialGenders)[number];

export const socialInterestTags = [
  'art_design',
  'board_games',
  'books_writing',
  'entrepreneurship',
  'film_music',
  'fitness_outdoors',
  'food_coffee',
  'gaming',
  'languages',
  'photography',
  'programming',
  'research',
  'sports',
  'travel',
  'volunteering',
] as const;

export const socialHometownTags = [
  'beijing',
  'shanghai',
  'guangzhou',
  'shenzhen',
  'hangzhou',
  'chengdu',
  'wuhan',
  'nanjing',
  'xian',
  'other',
] as const;

export const socialPromptKeys = ['intro', 'weekend', 'curious', 'collaborate'] as const;
export const socialGreetingKeys = [
  'same_interest',
  'curious',
  'warm_hello',
  'task_invite',
] as const;
export const socialContactGreetingKeys = [
  'wave_hello',
  'good_luck',
  'thinking_of_you',
  'task_invite',
] as const;
export const socialTaskLandmarks = ['lookout', 'library_steps', 'night_market'] as const;
export const socialTaskLandmarkChoices = [
  'take_a_photo',
  'read_the_sign',
  'follow_the_lights',
] as const;
export const socialTaskMomentChoices = ['share_a_song', 'pick_a_postcard', 'leave_a_note'] as const;
export const socialTaskExpressions = ['wave', 'smile', 'cheer'] as const;

const socialIntentValidator = v.union(
  v.literal('friends'),
  v.literal('dating'),
  v.literal('networking'),
  v.literal('buddy'),
);
const socialPostCategoryValidator = v.union(
  v.literal('buddy'),
  v.literal('interest'),
  v.literal('career'),
  v.literal('new_friends'),
);
const socialThreadActionValidator = v.union(
  v.literal('accept'),
  v.literal('decline'),
  v.literal('withdraw'),
);
const socialGenderValidator = v.union(
  v.literal('woman'),
  v.literal('man'),
  v.literal('nonbinary'),
  v.literal('prefer_not_to_say'),
);
const socialResponseTypeValidator = v.union(
  v.literal('me_too'),
  v.literal('question'),
  v.literal('task_invite'),
);
const socialResponseActionValidator = v.union(
  v.literal('accept'),
  v.literal('decline'),
  v.literal('withdraw'),
);
const socialContactDecisionValidator = v.union(v.literal('keep'), v.literal('remove'));
const socialContactGreetingKeyValidator = v.union(
  v.literal('wave_hello'),
  v.literal('good_luck'),
  v.literal('thinking_of_you'),
  v.literal('task_invite'),
);
const socialReportReasonValidator = v.union(
  v.literal('harassment'),
  v.literal('inappropriate'),
  v.literal('identity'),
  v.literal('spam'),
  v.literal('other'),
);

const socialIdentityArgs = {
  universityId: v.optional(v.string()),
  ...campusIdentityArgValidators,
};

const DAY = 24 * 60 * 60 * 1000;
const SIGNAL_DURATION = 30 * DAY;
const RESPONSE_DURATION = 7 * DAY;
const TASK_DURATION = 7 * DAY;
const MAX_SQUARE_CANDIDATES = 6;
const SOCIAL_POST_DURATION = 7 * DAY;
const SOCIAL_THREAD_REQUEST_DURATION = 7 * DAY;
const SOCIAL_POST_PAGE_SIZE = 6;

type SocialProfileLike = {
  birthMonth?: number;
  birthYear?: number;
  adultConfirmed?: boolean;
  gender?: string;
  datingGenderPreferences?: string[];
  interests?: string[];
  academicField?: string;
  hometown?: string;
};

export function getSocialAllianceForUniversity(universityId: string) {
  const alliance = socialAlliances[SOCIAL_ALLIANCE_ID];
  return isUniversityOpenForEntry(universityId) ||
    (alliance.memberUniversityIds as readonly string[]).includes(universityId)
    ? alliance
    : null;
}

export function requireSocialAllianceForUniversity(universityId: string) {
  const alliance = getSocialAllianceForUniversity(universityId);
  if (!alliance) {
    throw new ConvexError('Social Square requires an eligible T-Town school.');
  }
  return alliance;
}

export function isAdultAt(
  profile: Pick<SocialProfileLike, 'birthMonth' | 'birthYear' | 'adultConfirmed'>,
  now = Date.now(),
) {
  if (
    !profile.adultConfirmed ||
    typeof profile.birthMonth !== 'number' ||
    typeof profile.birthYear !== 'number' ||
    profile.birthMonth < 1 ||
    profile.birthMonth > 12
  ) {
    return false;
  }
  const current = new Date(now);
  const age = current.getUTCFullYear() - profile.birthYear;
  return age > 18 || (age === 18 && current.getUTCMonth() + 1 >= profile.birthMonth);
}

function isSocialProfileBanned(profile: { socialBannedAt?: number }) {
  return Boolean(profile.socialBannedAt);
}

export function isDatingCompatible(
  actor: Pick<SocialProfileLike, 'gender' | 'datingGenderPreferences'>,
  candidate: Pick<SocialProfileLike, 'gender' | 'datingGenderPreferences'>,
) {
  return Boolean(
    actor.gender &&
      candidate.gender &&
      acceptsDatingGender(actor.datingGenderPreferences, candidate.gender) &&
      acceptsDatingGender(candidate.datingGenderPreferences, actor.gender),
  );
}

// The UI uses `prefer_not_to_say` as its controlled "no preference" option.
// It never exposes a user's stored gender unless their individual signal opts in.
function acceptsDatingGender(preferences: string[] | undefined, otherGender: string) {
  return (
    preferences?.includes('prefer_not_to_say') === true ||
    preferences?.includes(otherGender) === true
  );
}

export function buildSocialMatchReasons({
  actor,
  candidate,
  actorUniversityId,
  candidateUniversityId,
  intent,
  actorHasIntent,
  includeHometownReason = false,
}: {
  actor: Pick<SocialProfileLike, 'interests' | 'academicField' | 'hometown'>;
  candidate: Pick<SocialProfileLike, 'interests' | 'academicField' | 'hometown'>;
  actorUniversityId: string;
  candidateUniversityId: string;
  intent: SocialIntent;
  actorHasIntent: boolean;
  includeHometownReason?: boolean;
}) {
  const reasons: string[] = [];
  if (actorHasIntent) {
    reasons.push(`你们都在寻找${socialIntentLabel(intent)}`);
  }
  const sharedInterest = (actor.interests ?? []).find((interest) =>
    (candidate.interests ?? []).includes(interest),
  );
  if (sharedInterest) {
    reasons.push(`同样喜欢${socialInterestLabel(sharedInterest)}`);
  }
  if (actor.academicField && actor.academicField === candidate.academicField) {
    reasons.push('同一学科领域');
  }
  if (includeHometownReason && actor.hometown && actor.hometown === candidate.hometown) {
    reasons.push('来自同一城市');
  }
  if (actorUniversityId === candidateUniversityId) {
    reasons.push('同一校园');
  }
  if (!reasons.length) {
    reasons.push('同在 T-Town');
  }
  return reasons.slice(0, 3);
}

export const getMySocialProfile = query({
  args: socialIdentityArgs,
  handler: async (ctx, args) => {
    const actor = await requireSocialActor(ctx, args);
    const profile = await getSocialProfile(ctx.db, actor);
    return {
      profile: profile
        ? {
            birthMonth: profile.birthMonth,
            birthYear: profile.birthYear,
            adultConfirmed: profile.adultConfirmed,
            adultEligible: isAdultAt(profile),
            gender: profile.gender ?? null,
            datingGenderPreferences: profile.datingGenderPreferences,
            interests: profile.interests,
            academicField: profile.academicField ?? null,
            hometown: profile.hometown ?? null,
            socialBanned: isSocialProfileBanned(profile),
            updatedAt: profile.updatedAt,
          }
        : null,
      options: {
        intents: socialIntents,
        genders: socialGenders,
        interests: socialInterestTags,
        hometowns: socialHometownTags,
        prompts: socialPromptKeys,
      },
    };
  },
});

export type SocialStationState = {
  eligible: boolean;
  activeSignalIntents: SocialIntent[];
  pendingResponseCount: number;
  incompleteStrollCount: number;
};

const IDLE_SOCIAL_STATION_STATE: SocialStationState = {
  eligible: false,
  activeSignalIntents: [],
  pendingResponseCount: 0,
  incompleteStrollCount: 0,
};

type SocialStationSignalLike = {
  allianceId: string;
  intent: string;
  status: string;
  visibility: string;
  expiresAt: number;
};

type SocialStationResponseLike = {
  allianceId: string;
  fromTokenIdentifier: string;
  toTokenIdentifier: string;
  status: string;
  expiresAt: number;
};

type SocialStationTaskLike = {
  _id: string;
  allianceId: string;
  initiatorTokenIdentifier: string;
  participantTokenIdentifier: string;
  status: string;
  expiresAt: number;
  initiatorCompletedAt?: number;
  participantCompletedAt?: number;
};

export function buildSocialStationState({
  eligible,
  allianceId,
  actorTokenIdentifier,
  signals,
  incomingResponses,
  tasks,
  blockedTokenIdentifiers = new Set<string>(),
  now = Date.now(),
}: {
  eligible: boolean;
  allianceId: string;
  actorTokenIdentifier: string;
  signals: readonly SocialStationSignalLike[];
  incomingResponses: readonly SocialStationResponseLike[];
  tasks: readonly SocialStationTaskLike[];
  blockedTokenIdentifiers?: ReadonlySet<string>;
  now?: number;
}): SocialStationState {
  if (!eligible) {
    return { ...IDLE_SOCIAL_STATION_STATE };
  }

  const activeSignalIntents = socialIntents.filter((intent) =>
    signals.some(
      (signal) =>
        signal.allianceId === allianceId &&
        signal.intent === intent &&
        signal.status === 'active' &&
        signal.visibility === 'visible' &&
        signal.expiresAt > now,
    ),
  );
  const pendingResponseCount = incomingResponses.filter(
    (response) =>
      response.allianceId === allianceId &&
      response.toTokenIdentifier === actorTokenIdentifier &&
      response.status === 'pending' &&
      response.expiresAt > now &&
      !blockedTokenIdentifiers.has(response.fromTokenIdentifier),
  ).length;
  const countedTaskIds = new Set<string>();
  const incompleteStrollCount = tasks.filter((task) => {
    if (
      countedTaskIds.has(task._id) ||
      task.allianceId !== allianceId ||
      task.status !== 'active' ||
      task.expiresAt <= now
    ) {
      return false;
    }
    countedTaskIds.add(task._id);
    const isInitiator = task.initiatorTokenIdentifier === actorTokenIdentifier;
    const isParticipant = task.participantTokenIdentifier === actorTokenIdentifier;
    if (!isInitiator && !isParticipant) {
      return false;
    }
    const otherTokenIdentifier = isInitiator
      ? task.participantTokenIdentifier
      : task.initiatorTokenIdentifier;
    if (blockedTokenIdentifiers.has(otherTokenIdentifier)) {
      return false;
    }
    return isInitiator ? !task.initiatorCompletedAt : !task.participantCompletedAt;
  }).length;

  return {
    eligible: true,
    activeSignalIntents: [...activeSignalIntents],
    pendingResponseCount,
    incompleteStrollCount,
  };
}

/** Compact map state for the simplified verified-campus social board. */
export const getSocialStationState = query({
  args: socialIdentityArgs,
  handler: async (ctx, args) => {
    const actor = await requireSocialActor(ctx, args);
    const now = Date.now();
    const [student, profile] = await Promise.all([
      getStudentProfile(ctx.db, actor.tokenIdentifier, actor.universityId),
      getSocialProfile(ctx.db, actor),
    ]);
    if (!student || (profile && isSocialProfileBanned(profile))) {
      return {
        eligible: false,
        activePostCategory: null,
        pendingThreadCount: 0,
        unreadMessageCount: 0,
      };
    }

    const [signals, ownedThreads, requestedThreads, blocked] = await Promise.all([
      ctx.db
        .query('campusSocialSignals')
        .withIndex('byOwner', (q) => q.eq('ownerTokenIdentifier', actor.tokenIdentifier))
        .collect(),
      ctx.db
        .query('campusSocialThreads')
        .withIndex('byOwner', (q) => q.eq('ownerTokenIdentifier', actor.tokenIdentifier))
        .collect(),
      ctx.db
        .query('campusSocialThreads')
        .withIndex('byRequester', (q) => q.eq('requesterTokenIdentifier', actor.tokenIdentifier))
        .collect(),
      getBlockedTokenIdentifiers(ctx.db, actor),
    ]);
    const activePost = signals.find(
      (signal) =>
        signal.schemaVersion === 2 &&
        signal.allianceId === actor.allianceId &&
        signal.status === 'active' &&
        signal.visibility === 'visible' &&
        signal.expiresAt > now,
    );
    const threads = [...ownedThreads, ...requestedThreads].filter((thread, index, all) => {
      if (all.findIndex((candidate) => candidate._id === thread._id) !== index) return false;
      const otherTokenIdentifier =
        thread.ownerTokenIdentifier === actor.tokenIdentifier
          ? thread.requesterTokenIdentifier
          : thread.ownerTokenIdentifier;
      return thread.allianceId === actor.allianceId && !blocked.has(otherTokenIdentifier);
    });
    const pendingThreadCount = threads.filter(
      (thread) =>
        thread.ownerTokenIdentifier === actor.tokenIdentifier &&
        thread.status === 'pending' &&
        thread.expiresAt > now,
    ).length;
    const unreadMessageCount = threads.filter((thread) => {
      if (thread.status !== 'pending' && thread.status !== 'active') return false;
      const lastReadAt =
        thread.ownerTokenIdentifier === actor.tokenIdentifier
          ? thread.ownerLastReadAt
          : thread.requesterLastReadAt;
      return thread.lastMessageAt > (lastReadAt ?? 0);
    }).length;
    return {
      eligible: true,
      activePostCategory: activePost?.category ?? null,
      pendingThreadCount,
      unreadMessageCount,
    };
  },
});

export const listSocialPosts = query({
  args: {
    category: v.optional(socialPostCategoryValidator),
    universityFilter: v.optional(v.union(v.literal('alliance'), v.literal('mine'))),
    page: v.optional(v.number()),
    ...socialIdentityArgs,
  },
  handler: async (ctx, args) => {
    const { actor } = await requireSocialBoardActor(ctx, args);
    const now = Date.now();
    const page = Math.max(0, Math.min(20, Math.floor(args.page ?? 0)));
    const blocked = await getBlockedTokenIdentifiers(ctx.db, actor);
    const signals = await ctx.db
      .query('campusSocialSignals')
      .withIndex('byAllianceStatus', (q) =>
        q.eq('allianceId', actor.allianceId).eq('status', 'active'),
      )
      .order('desc')
      .take(150);
    // Keep the legacy filter argument compatible; cross-campus browsing is not open yet.
    const eligible = signals.filter(
      (signal) =>
        signal.schemaVersion === 2 &&
        signal.ownerTokenIdentifier !== actor.tokenIdentifier &&
        signal.visibility === 'visible' &&
        signal.expiresAt > now &&
        !blocked.has(signal.ownerTokenIdentifier) &&
        (!args.category || signal.category === args.category) &&
        belongsToTtown(signal),
    );
    const posts = [] as any[];
    for (const signal of eligible.slice(
      page * SOCIAL_POST_PAGE_SIZE,
      (page + 1) * SOCIAL_POST_PAGE_SIZE,
    )) {
      const view = await toSocialPostView(ctx.db, actor, signal);
      if (view) posts.push(view);
    }
    return {
      allianceId: actor.allianceId,
      townId: actor.townId,
      page,
      pageSize: SOCIAL_POST_PAGE_SIZE,
      total: eligible.length,
      hasPreviousPage: page > 0,
      hasNextPage: (page + 1) * SOCIAL_POST_PAGE_SIZE < eligible.length,
      posts,
    };
  },
});

export const getMySocialPost = query({
  args: socialIdentityArgs,
  handler: async (ctx, args) => {
    const { actor } = await requireSocialBoardActor(ctx, args);
    const post = await getOwnBoardPost(ctx.db, actor);
    return post ? await toSocialPostView(ctx.db, actor, post, true) : null;
  },
});

export const upsertSocialPost = mutation({
  args: {
    category: socialPostCategoryValidator,
    title: v.string(),
    body: v.string(),
    tags: v.array(v.string()),
    availability: v.optional(v.string()),
    ...socialIdentityArgs,
  },
  handler: async (ctx, args) => {
    const { actor } = await requireSocialBoardActor(ctx, args);
    const now = Date.now();
    const title = normalizeSocialText(args.title, 24, 'Title');
    if (title.length < 2) throw new ConvexError('Title must be at least 2 characters.');
    const body = normalizeSocialText(args.body, 180, 'Card body');
    if (body.length < 10) throw new ConvexError('Card body must be at least 10 characters.');
    let tags: string[];
    try {
      tags = normalizeSocialTags(args.tags);
    } catch (error) {
      if (error instanceof SocialTagError) throw new ConvexError(error.message);
      throw error;
    }
    const availability = args.availability
      ? normalizeControlledValue(args.availability, socialAvailabilityTags, 'availability')
      : undefined;
    await reserveSocialLimit(ctx.db, actor, 'signal_update', now);
    const existing = await getOwnBoardPost(ctx.db, actor);
    const requiresReview = needsSocialModeration(
      `${title} ${body} ${tags.map((tag) => socialTagLabel(tag, 'en')).join(' ')}`,
    );
    const visibility: 'visible' | 'pending_review' | 'hidden' =
      existing?.visibility === 'hidden' ? 'hidden' : requiresReview ? 'pending_review' : 'visible';
    const legacyIntent = socialPostCategoryToLegacyIntent(args.category);
    const fields = {
      allianceId: actor.allianceId,
      townId: actor.townId,
      universityId: existing?.universityId ?? actor.universityId,
      ownerTokenIdentifier: actor.tokenIdentifier,
      schemaVersion: 2,
      category: args.category,
      title,
      body,
      tags,
      availability,
      intent: legacyIntent,
      promptKey: 'intro',
      promptAnswer: body,
      displayGender: false,
      displayHometown: false,
      status: 'active' as const,
      visibility,
      moderationReason: requiresReview ? 'automatic_text_review' : undefined,
      expiresAt: now + SOCIAL_POST_DURATION,
      updatedAt: now,
    };
    if (existing) {
      await ctx.db.patch(existing._id, fields);
      await writeSocialAudit(ctx.db, actor, {
        action: 'upsert_social_post',
        targetTable: 'campusSocialSignals',
        targetId: existing._id,
      });
      return await ctx.db.get(existing._id);
    }
    const signalId = await ctx.db.insert('campusSocialSignals', { ...fields, createdAt: now });
    await writeSocialAudit(ctx.db, actor, {
      action: 'upsert_social_post',
      targetTable: 'campusSocialSignals',
      targetId: signalId,
    });
    return await ctx.db.get(signalId);
  },
});

export const pauseSocialPost = mutation({
  args: socialIdentityArgs,
  handler: async (ctx, args) => {
    const { actor } = await requireSocialBoardActor(ctx, args);
    const post = await requireOwnBoardPost(ctx.db, actor);
    const now = Date.now();
    await ctx.db.patch(post._id, { status: 'paused', updatedAt: now });
    await writeSocialAudit(ctx.db, actor, {
      action: 'pause_social_post',
      targetTable: 'campusSocialSignals',
      targetId: post._id,
    });
    return { signalId: post._id, status: 'paused' as const };
  },
});

export const deleteSocialPost = mutation({
  args: socialIdentityArgs,
  handler: async (ctx, args) => {
    const { actor } = await requireSocialBoardActor(ctx, args);
    const post = await requireOwnBoardPost(ctx.db, actor);
    const now = Date.now();
    await ctx.db.patch(post._id, {
      status: 'paused',
      visibility: 'hidden',
      moderationReason: 'owner_deleted',
      hiddenAt: now,
      hiddenBy: actor.tokenIdentifier,
      updatedAt: now,
    });
    await writeSocialAudit(ctx.db, actor, {
      action: 'delete_social_post',
      targetTable: 'campusSocialSignals',
      targetId: post._id,
    });
    return { signalId: post._id, deleted: true };
  },
});

export const renewSocialPost = mutation({
  args: socialIdentityArgs,
  handler: async (ctx, args) => {
    const { actor } = await requireSocialBoardActor(ctx, args);
    const post = await requireOwnBoardPost(ctx.db, actor);
    const now = Date.now();
    await reserveSocialLimit(ctx.db, actor, 'signal_update', now);
    await ctx.db.patch(post._id, {
      status: 'active',
      expiresAt: now + SOCIAL_POST_DURATION,
      updatedAt: now,
    });
    await writeSocialAudit(ctx.db, actor, {
      action: 'renew_social_post',
      targetTable: 'campusSocialSignals',
      targetId: post._id,
    });
    return { signalId: post._id, status: 'active' as const, expiresAt: now + SOCIAL_POST_DURATION };
  },
});

export const createSocialThreadRequest = mutation({
  args: {
    signalId: v.id('campusSocialSignals'),
    body: v.string(),
    ...socialIdentityArgs,
  },
  handler: async (ctx, args) => {
    const { actor } = await requireSocialBoardActor(ctx, args);
    const now = Date.now();
    const post = await ctx.db.get(args.signalId);
    if (!post || !isActiveVisibleBoardPost(post, now) || post.allianceId !== actor.allianceId) {
      throw new ConvexError('This social card is unavailable.');
    }
    if (post.ownerTokenIdentifier === actor.tokenIdentifier) {
      throw new ConvexError('You cannot message your own card.');
    }
    await assertNotBlocked(ctx.db, actor, post.ownerTokenIdentifier);
    await requireAvailableSocialUser(
      ctx.db,
      actor.allianceId,
      post.ownerTokenIdentifier,
      post.universityId,
    );
    const existing = await ctx.db
      .query('campusSocialThreads')
      .withIndex('bySignalRequester', (q) =>
        q.eq('signalId', post._id).eq('requesterTokenIdentifier', actor.tokenIdentifier),
      )
      .unique();
    if (existing) throw new ConvexError('You have already contacted this card.');
    const body = normalizeSocialText(args.body, 120, 'Greeting');
    if (needsSocialModeration(body)) {
      throw new ConvexError(
        'Do not include links or contact details before the request is accepted.',
      );
    }
    await reserveSocialLimit(ctx.db, actor, 'response', now);
    const threadId = await ctx.db.insert('campusSocialThreads', {
      allianceId: actor.allianceId,
      townId: actor.townId,
      requesterUniversityId: actor.universityId,
      ownerUniversityId: post.universityId,
      signalId: post._id,
      requesterTokenIdentifier: actor.tokenIdentifier,
      ownerTokenIdentifier: post.ownerTokenIdentifier,
      status: 'pending',
      requesterLastReadAt: now,
      lastMessageAt: now,
      expiresAt: now + SOCIAL_THREAD_REQUEST_DURATION,
      createdAt: now,
      updatedAt: now,
    });
    const messageId = await ctx.db.insert('campusSocialMessages', {
      allianceId: actor.allianceId,
      townId: actor.townId,
      threadId,
      senderTokenIdentifier: actor.tokenIdentifier,
      body,
      visibility: 'visible',
      createdAt: now,
    });
    await writeSocialAudit(ctx.db, actor, {
      action: 'create_social_thread_request',
      targetTable: 'campusSocialThreads',
      targetId: threadId,
      targetOwnerTokenIdentifier: post.ownerTokenIdentifier,
    });
    return { threadId, messageId, status: 'pending' as const };
  },
});

export const listSocialThreads = query({
  args: socialIdentityArgs,
  handler: async (ctx, args) => {
    const { actor } = await requireSocialBoardActor(ctx, args);
    const [owned, requested, blocked] = await Promise.all([
      ctx.db
        .query('campusSocialThreads')
        .withIndex('byOwner', (q) => q.eq('ownerTokenIdentifier', actor.tokenIdentifier))
        .order('desc')
        .take(60),
      ctx.db
        .query('campusSocialThreads')
        .withIndex('byRequester', (q) => q.eq('requesterTokenIdentifier', actor.tokenIdentifier))
        .order('desc')
        .take(60),
      getBlockedTokenIdentifiers(ctx.db, actor),
    ]);
    const unique = [...owned, ...requested]
      .filter((thread, index, all) => all.findIndex((row) => row._id === thread._id) === index)
      .filter((thread) => {
        const other =
          thread.ownerTokenIdentifier === actor.tokenIdentifier
            ? thread.requesterTokenIdentifier
            : thread.ownerTokenIdentifier;
        return (
          thread.allianceId === actor.allianceId &&
          !blocked.has(other) &&
          !isDeletedAccountToken(other) &&
          thread.status !== 'blocked'
        );
      })
      .sort((left, right) => right.lastMessageAt - left.lastMessageAt);
    return await Promise.all(unique.map((thread) => toSocialThreadView(ctx.db, actor, thread)));
  },
});

export const getSocialThread = query({
  args: { threadId: v.id('campusSocialThreads'), ...socialIdentityArgs },
  handler: async (ctx, args) => {
    const { actor } = await requireSocialBoardActor(ctx, args);
    const { thread, otherTokenIdentifier } = await requireSocialThreadActor(
      ctx.db,
      actor,
      args.threadId,
    );
    await assertNotBlocked(ctx.db, actor, otherTokenIdentifier);
    const messages = await ctx.db
      .query('campusSocialMessages')
      .withIndex('byThreadCreatedAt', (q) => q.eq('threadId', thread._id))
      .order('asc')
      .take(100);
    return {
      ...(await toSocialThreadView(ctx.db, actor, thread)),
      messages: messages
        .filter((message) => message.visibility === 'visible')
        .map((message) => ({
          messageId: message._id,
          body: message.body,
          fromMe: message.senderTokenIdentifier === actor.tokenIdentifier,
          createdAt: message.createdAt,
        })),
    };
  },
});

export const resolveSocialThreadRequest = mutation({
  args: {
    threadId: v.id('campusSocialThreads'),
    action: socialThreadActionValidator,
    ...socialIdentityArgs,
  },
  handler: async (ctx, args) => {
    const { actor } = await requireSocialBoardActor(ctx, args);
    const { thread, isOwner, otherTokenIdentifier } = await requireSocialThreadActor(
      ctx.db,
      actor,
      args.threadId,
    );
    const now = Date.now();
    if (thread.status !== 'pending' || thread.expiresAt <= now) {
      throw new ConvexError('This message request is no longer pending.');
    }
    await assertNotBlocked(ctx.db, actor, otherTokenIdentifier);
    if (args.action === 'withdraw' && isOwner) {
      throw new ConvexError('Only the requester can withdraw this request.');
    }
    if (args.action !== 'withdraw' && !isOwner) {
      throw new ConvexError('Only the card owner can resolve this request.');
    }
    const status =
      args.action === 'accept' ? 'active' : args.action === 'decline' ? 'declined' : 'withdrawn';
    await ctx.db.patch(thread._id, {
      status,
      resolvedAt: now,
      ownerLastReadAt: isOwner ? now : thread.ownerLastReadAt,
      requesterLastReadAt: isOwner ? thread.requesterLastReadAt : now,
      updatedAt: now,
    });
    await writeSocialAudit(ctx.db, actor, {
      action: `resolve_social_thread_${args.action}`,
      targetTable: 'campusSocialThreads',
      targetId: thread._id,
      targetOwnerTokenIdentifier: otherTokenIdentifier,
    });
    return { threadId: thread._id, status };
  },
});

export const sendSocialMessage = mutation({
  args: {
    threadId: v.id('campusSocialThreads'),
    body: v.string(),
    ...socialIdentityArgs,
  },
  handler: async (ctx, args) => {
    const { actor } = await requireSocialBoardActor(ctx, args);
    const { thread, isOwner, otherTokenIdentifier } = await requireSocialThreadActor(
      ctx.db,
      actor,
      args.threadId,
    );
    if (thread.status !== 'active') {
      throw new ConvexError('Accept the message request before sending another message.');
    }
    await assertNotBlocked(ctx.db, actor, otherTokenIdentifier);
    const body = normalizeSocialText(args.body, 500, 'Message');
    if (needsAcceptedChatModeration(body)) {
      throw new ConvexError('Links and repeated spam are not supported in campus chat.');
    }
    const now = Date.now();
    await reserveSocialLimit(ctx.db, actor, 'message', now);
    const messageId = await ctx.db.insert('campusSocialMessages', {
      allianceId: actor.allianceId,
      townId: actor.townId,
      threadId: thread._id,
      senderTokenIdentifier: actor.tokenIdentifier,
      body,
      visibility: 'visible',
      createdAt: now,
    });
    await ctx.db.patch(thread._id, {
      lastMessageAt: now,
      ownerLastReadAt: isOwner ? now : thread.ownerLastReadAt,
      requesterLastReadAt: isOwner ? thread.requesterLastReadAt : now,
      updatedAt: now,
    });
    await writeSocialAudit(ctx.db, actor, {
      action: 'send_social_message',
      targetTable: 'campusSocialMessages',
      targetId: messageId,
      targetOwnerTokenIdentifier: otherTokenIdentifier,
    });
    return { messageId, createdAt: now };
  },
});

export const markSocialThreadRead = mutation({
  args: { threadId: v.id('campusSocialThreads'), ...socialIdentityArgs },
  handler: async (ctx, args) => {
    const { actor } = await requireSocialBoardActor(ctx, args);
    const { thread, isOwner, otherTokenIdentifier } = await requireSocialThreadActor(
      ctx.db,
      actor,
      args.threadId,
    );
    await assertNotBlocked(ctx.db, actor, otherTokenIdentifier);
    const now = Date.now();
    await ctx.db.patch(
      thread._id,
      isOwner ? { ownerLastReadAt: now } : { requesterLastReadAt: now },
    );
    return { threadId: thread._id, readAt: now };
  },
});

export const closeSocialThread = mutation({
  args: { threadId: v.id('campusSocialThreads'), ...socialIdentityArgs },
  handler: async (ctx, args) => {
    const { actor } = await requireSocialBoardActor(ctx, args);
    const { thread, otherTokenIdentifier } = await requireSocialThreadActor(
      ctx.db,
      actor,
      args.threadId,
    );
    if (thread.status !== 'active') throw new ConvexError('Only an active chat can be closed.');
    const now = Date.now();
    await ctx.db.patch(thread._id, { status: 'closed', resolvedAt: now, updatedAt: now });
    await writeSocialAudit(ctx.db, actor, {
      action: 'close_social_thread',
      targetTable: 'campusSocialThreads',
      targetId: thread._id,
      targetOwnerTokenIdentifier: otherTokenIdentifier,
    });
    return { threadId: thread._id, status: 'closed' as const };
  },
});

export const saveSocialProfile = mutation({
  args: {
    birthMonth: v.number(),
    birthYear: v.number(),
    adultConfirmed: v.boolean(),
    gender: v.optional(socialGenderValidator),
    datingGenderPreferences: v.array(socialGenderValidator),
    interests: v.array(v.string()),
    academicField: v.optional(v.string()),
    hometown: v.optional(v.string()),
    ...socialIdentityArgs,
  },
  handler: async (ctx, args) => {
    const actor = await requireSocialActor(ctx, args);
    const now = Date.now();
    assertBirthDate(args.birthMonth, args.birthYear, now);
    const interests = normalizeControlledValues(args.interests, socialInterestTags, 5, 'interests');
    if (!interests.length) {
      throw new ConvexError('Choose at least one interest for Social Square.');
    }
    const datingGenderPreferences = normalizeControlledValues(
      args.datingGenderPreferences,
      socialGenders,
      socialGenders.length,
      'dating gender preferences',
    );
    const academicField = normalizeAcademicField(args.academicField);
    const hometown = normalizeOptionalControlledValue(
      args.hometown,
      socialHometownTags,
      'hometown',
    );
    const existing = await getSocialProfile(ctx.db, actor);
    if (existing && isSocialProfileBanned(existing)) {
      throw new ConvexError('Social Square access has been suspended.');
    }
    const fields = {
      allianceId: actor.allianceId,
      townId: actor.townId,
      universityId: existing?.universityId ?? actor.universityId,
      homeUniversityId: actor.homeUniversityId,
      birthMonth: args.birthMonth,
      birthYear: args.birthYear,
      adultConfirmed: args.adultConfirmed,
      gender: args.gender,
      datingGenderPreferences,
      interests,
      academicField,
      hometown,
      updatedAt: now,
    };
    if (existing) {
      await ctx.db.patch(existing._id, fields);
      await writeSocialAudit(ctx.db, actor, {
        action: 'save_social_profile',
        targetTable: 'campusSocialProfiles',
        targetId: existing._id,
      });
      return await ctx.db.get(existing._id);
    }
    const profileId = await ctx.db.insert('campusSocialProfiles', {
      tokenIdentifier: actor.tokenIdentifier,
      ...fields,
      createdAt: now,
    });
    await writeSocialAudit(ctx.db, actor, {
      action: 'save_social_profile',
      targetTable: 'campusSocialProfiles',
      targetId: profileId,
    });
    return await ctx.db.get(profileId);
  },
});

export const upsertSocialSignal = mutation({
  args: {
    intent: socialIntentValidator,
    promptKey: v.string(),
    promptAnswer: v.string(),
    displayGender: v.optional(v.boolean()),
    displayHometown: v.optional(v.boolean()),
    ...socialIdentityArgs,
  },
  handler: async (ctx, args) => {
    const actor = await requireSocialActor(ctx, args);
    const now = Date.now();
    const profile = await requireActiveSocialProfile(ctx.db, actor, now);
    if (args.intent === 'dating') {
      assertDatingProfile(profile);
    }
    const promptKey = normalizeControlledValue(args.promptKey, socialPromptKeys, 'prompt');
    const promptAnswer = normalizeSocialText(args.promptAnswer, 180, 'Signal answer');
    await reserveSocialLimit(ctx.db, actor, 'signal_update', now);
    const existing = (
      await ctx.db
        .query('campusSocialSignals')
        .withIndex('byOwnerIntent', (q) =>
          q.eq('ownerTokenIdentifier', actor.tokenIdentifier).eq('intent', args.intent),
        )
        .collect()
    ).find((signal) => signal.schemaVersion !== 2);
    const visibility: 'hidden' | 'pending_review' | 'visible' =
      existing?.visibility === 'hidden'
        ? 'hidden'
        : needsSocialModeration(promptAnswer)
          ? 'pending_review'
          : 'visible';
    const signalFields = {
      allianceId: actor.allianceId,
      townId: actor.townId,
      universityId: existing?.universityId ?? actor.universityId,
      ownerTokenIdentifier: actor.tokenIdentifier,
      intent: args.intent,
      promptKey,
      promptAnswer,
      displayGender: args.displayGender === true,
      displayHometown: args.displayHometown === true,
      status: 'active' as const,
      visibility,
      moderationReason: visibility === 'pending_review' ? 'automatic_text_review' : undefined,
      expiresAt: now + SIGNAL_DURATION,
      updatedAt: now,
    };
    if (existing) {
      await ctx.db.patch(existing._id, signalFields);
      await writeSocialAudit(ctx.db, actor, {
        action: 'upsert_social_signal',
        targetTable: 'campusSocialSignals',
        targetId: existing._id,
      });
      return await ctx.db.get(existing._id);
    }
    const signalId = await ctx.db.insert('campusSocialSignals', {
      ...signalFields,
      createdAt: now,
    });
    await writeSocialAudit(ctx.db, actor, {
      action: 'upsert_social_signal',
      targetTable: 'campusSocialSignals',
      targetId: signalId,
    });
    return await ctx.db.get(signalId);
  },
});

export const pauseSocialSignal = mutation({
  args: {
    intent: socialIntentValidator,
    ...socialIdentityArgs,
  },
  handler: async (ctx, args) => {
    const actor = await requireSocialActor(ctx, args);
    await requireActiveSocialProfile(ctx.db, actor, Date.now());
    const signal = (
      await ctx.db
        .query('campusSocialSignals')
        .withIndex('byOwnerIntent', (q) =>
          q.eq('ownerTokenIdentifier', actor.tokenIdentifier).eq('intent', args.intent),
        )
        .collect()
    ).find((candidate) => candidate.schemaVersion !== 2);
    if (!signal || signal.allianceId !== actor.allianceId) {
      throw new ConvexError('Social signal not found.');
    }
    const now = Date.now();
    await ctx.db.patch(signal._id, { status: 'paused', updatedAt: now });
    await writeSocialAudit(ctx.db, actor, {
      action: 'pause_social_signal',
      targetTable: 'campusSocialSignals',
      targetId: signal._id,
    });
    return await ctx.db.get(signal._id);
  },
});

export const getSocialSquare = query({
  args: {
    intent: v.optional(socialIntentValidator),
    gender: v.optional(socialGenderValidator),
    interests: v.optional(v.array(v.string())),
    academicField: v.optional(v.string()),
    hometown: v.optional(v.string()),
    ...socialIdentityArgs,
  },
  handler: async (ctx, args) => {
    const actor = await requireSocialActor(ctx, args);
    const now = Date.now();
    const profile = await getSocialProfile(ctx.db, actor);
    const mySignals = await getOwnSignalSummaries(ctx.db, actor, now);
    if (!profile || !isAdultAt(profile, now) || isSocialProfileBanned(profile)) {
      return {
        allianceId: actor.allianceId,
      townId: actor.townId,
        profileReady: false,
        candidates: [],
        mySignals,
      };
    }
    const interestFilter = args.interests
      ? normalizeControlledValues(
          args.interests,
          socialInterestTags,
          socialInterestTags.length,
          'interests',
        )
      : [];
    const academicFieldFilter = args.academicField
      ? normalizeAcademicField(args.academicField)
      : undefined;
    const hometownFilter = args.hometown
      ? normalizeOptionalControlledValue(args.hometown, socialHometownTags, 'hometown')
      : undefined;
    const blocked = await getBlockedTokenIdentifiers(ctx.db, actor);
    const activeIntentSet = new Set(
      mySignals
        .filter((signal: any) => isActiveVisibleSignal(signal, now))
        .map((signal: any) => signal.intent),
    );
    const activeSignals = await ctx.db
      .query('campusSocialSignals')
      .withIndex('byAllianceStatus', (q) =>
        q.eq('allianceId', actor.allianceId).eq('status', 'active'),
      )
      .take(100);
    const candidates = [] as any[];
    for (const signal of activeSignals) {
      if (
        signal.schemaVersion === 2 ||
        signal.ownerTokenIdentifier === actor.tokenIdentifier ||
        signal.visibility !== 'visible' ||
        signal.expiresAt <= now ||
        blocked.has(signal.ownerTokenIdentifier) ||
        (args.intent && signal.intent !== args.intent)
      ) {
        continue;
      }
      const candidateProfile = await getSocialProfileByToken(
        ctx.db,
        actor.allianceId,
        signal.ownerTokenIdentifier,
      );
      if (
        !candidateProfile ||
        !isAdultAt(candidateProfile, now) ||
        isSocialProfileBanned(candidateProfile)
      ) {
        continue;
      }
      const student = await getStudentProfile(
        ctx.db,
        signal.ownerTokenIdentifier,
        signal.universityId,
      );
      if (!student) {
        continue;
      }
      const candidateAcademicField = candidateProfile.academicField ?? student.academicField;
      if (
        !matchesVisibleSocialProfileFilters({
          requestedGender: args.gender,
          requestedHometown: hometownFilter,
          displayGender: signal.displayGender,
          displayHometown: signal.displayHometown,
          candidateGender: candidateProfile.gender,
          candidateHometown: candidateProfile.hometown,
        }) ||
        (interestFilter.length &&
          !interestFilter.some((tag) => (candidateProfile.interests ?? []).includes(tag))) ||
        (academicFieldFilter && candidateAcademicField !== academicFieldFilter)
      ) {
        continue;
      }
      if (
        signal.intent === 'dating' &&
        (!activeIntentSet.has('dating') || !isDatingCompatible(profile, candidateProfile))
      ) {
        continue;
      }
      const response = await ctx.db
        .query('campusSocialResponses')
        .withIndex('bySignalFrom', (q) =>
          q.eq('signalId', signal._id).eq('fromTokenIdentifier', actor.tokenIdentifier),
        )
        .unique();
      const responseStatus = response ? currentResponseStatus(response, now) : 'none';
      const matchReasons = buildSocialMatchReasons({
        actor: profile,
        candidate: { ...candidateProfile, academicField: candidateAcademicField },
        actorUniversityId: actor.universityId,
        candidateUniversityId: signal.universityId,
        intent: signal.intent,
        actorHasIntent: activeIntentSet.has(signal.intent),
        includeHometownReason: signal.displayHometown,
      });
      candidates.push({
        signalId: signal._id,
        intent: signal.intent,
        promptKey: signal.promptKey,
        promptAnswer: signal.promptAnswer,
        profile: {
          nickname: student.nickname,
          avatar: student.avatar,
                portraitPresetId: student.portraitPresetId,
                portraitUrl: student.portraitUrl,
          universityId: signal.universityId,
          gender: signal.displayGender ? (candidateProfile.gender ?? null) : null,
          hometown: signal.displayHometown ? (candidateProfile.hometown ?? null) : null,
          interests: candidateProfile.interests ?? [],
          academicField: candidateAcademicField ?? null,
        },
        matchReasons,
        responseStatus,
        canInviteTask: responseStatus === 'none',
        expiresAt: signal.expiresAt,
        score: matchReasons.length,
        updatedAt: signal.updatedAt,
      });
    }
    return {
      allianceId: actor.allianceId,
      townId: actor.townId,
      profileReady: true,
      candidates: candidates
        .sort((left, right) => right.score - left.score || right.updatedAt - left.updatedAt)
        .slice(0, MAX_SQUARE_CANDIDATES)
        .map(({ score: _score, updatedAt: _updatedAt, ...candidate }) => candidate),
      mySignals,
    };
  },
});

export function matchesVisibleSocialProfileFilters({
  requestedGender,
  requestedHometown,
  displayGender,
  displayHometown,
  candidateGender,
  candidateHometown,
}: {
  requestedGender?: string;
  requestedHometown?: string;
  displayGender: boolean;
  displayHometown: boolean;
  candidateGender?: string;
  candidateHometown?: string;
}) {
  if (requestedGender && (!displayGender || candidateGender !== requestedGender)) {
    return false;
  }
  if (requestedHometown && (!displayHometown || candidateHometown !== requestedHometown)) {
    return false;
  }
  return true;
}

export const getMySocialInbox = query({
  args: socialIdentityArgs,
  handler: async (ctx, args) => {
    const actor = await requireSocialActor(ctx, args);
    const now = Date.now();
    await requireActiveSocialProfile(ctx.db, actor, now);
    const blocked = await getBlockedTokenIdentifiers(ctx.db, actor);
    const incoming = await ctx.db
      .query('campusSocialResponses')
      .withIndex('byRecipient', (q) => q.eq('toTokenIdentifier', actor.tokenIdentifier))
      .order('desc')
      .take(40);
    const outgoing = await ctx.db
      .query('campusSocialResponses')
      .withIndex('bySender', (q) => q.eq('fromTokenIdentifier', actor.tokenIdentifier))
      .order('desc')
      .take(40);
    return {
      incoming: await hydrateResponseViews(
        ctx.db,
        actor,
        incoming.filter(
          (response) =>
            !blocked.has(response.fromTokenIdentifier) &&
            !isDeletedAccountToken(response.fromTokenIdentifier),
        ),
        now,
      ),
      outgoing: await hydrateResponseViews(
        ctx.db,
        actor,
        outgoing.filter(
          (response) =>
            !blocked.has(response.toTokenIdentifier) &&
            !isDeletedAccountToken(response.toTokenIdentifier),
        ),
        now,
      ),
    };
  },
});

export const respondToSignal = mutation({
  args: {
    signalId: v.id('campusSocialSignals'),
    responseType: socialResponseTypeValidator,
    greetingKey: v.string(),
    question: v.optional(v.string()),
    ...socialIdentityArgs,
  },
  handler: async (ctx, args) => {
    const actor = await requireSocialActor(ctx, args);
    const now = Date.now();
    const profile = await requireActiveSocialProfile(ctx.db, actor, now);
    const signal = await ctx.db.get(args.signalId);
    if (
      !signal ||
      signal.allianceId !== actor.allianceId ||
      signal.ownerTokenIdentifier === actor.tokenIdentifier
    ) {
      throw new ConvexError('This social signal is unavailable.');
    }
    if (!isActiveVisibleSignal(signal, now)) {
      throw new ConvexError('This social signal is no longer available.');
    }
    await assertNotBlocked(ctx.db, actor, signal.ownerTokenIdentifier);
    const recipientProfile = await getSocialProfileByToken(
      ctx.db,
      actor.allianceId,
      signal.ownerTokenIdentifier,
    );
    if (
      !recipientProfile ||
      !isAdultAt(recipientProfile, now) ||
      isSocialProfileBanned(recipientProfile)
    ) {
      throw new ConvexError('This social signal is unavailable.');
    }
    if (signal.intent === 'dating') {
      const ownDatingSignal = await getOwnSignalByIntent(ctx.db, actor, 'dating');
      if (!ownDatingSignal || !isActiveVisibleSignal(ownDatingSignal, now)) {
        throw new ConvexError('Enable an active dating signal before responding.');
      }
      if (!isDatingCompatible(profile, recipientProfile)) {
        throw new ConvexError('Dating preferences are not mutually compatible.');
      }
    }
    const existing = await ctx.db
      .query('campusSocialResponses')
      .withIndex('bySignalFrom', (q) =>
        q.eq('signalId', signal._id).eq('fromTokenIdentifier', actor.tokenIdentifier),
      )
      .unique();
    if (existing) {
      throw new ConvexError('You have already responded to this signal.');
    }
    const greetingKey = normalizeControlledValue(args.greetingKey, socialGreetingKeys, 'greeting');
    if (!isGreetingAllowedForResponseType(args.responseType, greetingKey)) {
      throw new ConvexError('Choose a greeting that matches the response type.');
    }
    const question = args.question
      ? normalizeSocialText(args.question, 120, 'Question')
      : undefined;
    if (question && needsSocialModeration(question)) {
      throw new ConvexError('Please keep questions on T-Town and do not include contact details.');
    }
    if (args.responseType === 'question' && !question) {
      throw new ConvexError('Add a short question for this response type.');
    }
    await reserveSocialLimit(ctx.db, actor, 'response', now);
    const responseId = await ctx.db.insert('campusSocialResponses', {
      allianceId: actor.allianceId,
      townId: actor.townId,
      universityId: signal.universityId,
      signalId: signal._id,
      intent: signal.intent,
      fromTokenIdentifier: actor.tokenIdentifier,
      toTokenIdentifier: signal.ownerTokenIdentifier,
      responseType: args.responseType,
      greetingKey,
      question,
      status: 'pending',
      expiresAt: now + RESPONSE_DURATION,
      createdAt: now,
      updatedAt: now,
    });
    await writeSocialAudit(ctx.db, actor, {
      action: 'respond_to_signal',
      targetTable: 'campusSocialResponses',
      targetId: responseId,
      targetOwnerTokenIdentifier: signal.ownerTokenIdentifier,
    });
    return await ctx.db.get(responseId);
  },
});

export const resolveSocialResponse = mutation({
  args: {
    responseId: v.id('campusSocialResponses'),
    action: socialResponseActionValidator,
    ...socialIdentityArgs,
  },
  handler: async (ctx, args) => {
    const actor = await requireSocialActor(ctx, args);
    const now = Date.now();
    const response = await ctx.db.get(args.responseId);
    if (!response || response.allianceId !== actor.allianceId) {
      throw new ConvexError('Social response not found.');
    }
    if (
      response.fromTokenIdentifier !== actor.tokenIdentifier &&
      response.toTokenIdentifier !== actor.tokenIdentifier
    ) {
      throw new ConvexError('Social response not found.');
    }
    if (currentResponseStatus(response, now) === 'expired') {
      if (response.status === 'pending') {
        await ctx.db.patch(response._id, { status: 'expired', resolvedAt: now, updatedAt: now });
      }
      return { response: { ...(await ctx.db.get(response._id)), status: 'expired' }, task: null };
    }
    if (response.status !== 'pending') {
      throw new ConvexError('This social response is already resolved.');
    }
    if (args.action === 'withdraw') {
      if (response.fromTokenIdentifier !== actor.tokenIdentifier) {
        throw new ConvexError('Only the sender can withdraw this response.');
      }
      await ctx.db.patch(response._id, { status: 'withdrawn', resolvedAt: now, updatedAt: now });
      await writeSocialAudit(ctx.db, actor, {
        action: 'withdraw_social_response',
        targetTable: 'campusSocialResponses',
        targetId: response._id,
        targetOwnerTokenIdentifier: response.toTokenIdentifier,
      });
      return { response: await ctx.db.get(response._id), task: null };
    }
    if (response.toTokenIdentifier !== actor.tokenIdentifier) {
      throw new ConvexError('Only the recipient can resolve this response.');
    }
    if (args.action === 'decline') {
      await ctx.db.patch(response._id, { status: 'declined', resolvedAt: now, updatedAt: now });
      await writeSocialAudit(ctx.db, actor, {
        action: 'decline_social_response',
        targetTable: 'campusSocialResponses',
        targetId: response._id,
        targetOwnerTokenIdentifier: response.fromTokenIdentifier,
      });
      return { response: await ctx.db.get(response._id), task: null };
    }
    const signal = await ctx.db.get(response.signalId);
    if (!signal || !isActiveVisibleSignal(signal, now)) {
      throw new ConvexError('The original signal is no longer available.');
    }
    await assertNotBlocked(ctx.db, actor, response.fromTokenIdentifier);
    const recipientProfile = await requireActiveSocialProfile(ctx.db, actor, now);
    const senderProfile = await getSocialProfileByToken(
      ctx.db,
      actor.allianceId,
      response.fromTokenIdentifier,
    );
    if (!senderProfile || !isAdultAt(senderProfile, now) || isSocialProfileBanned(senderProfile)) {
      throw new ConvexError('The sender is no longer eligible for social features.');
    }
    if (response.intent === 'dating' && !isDatingCompatible(recipientProfile, senderProfile)) {
      throw new ConvexError('Dating preferences are no longer mutually compatible.');
    }
    let task = await ctx.db
      .query('campusSocialTasks')
      .withIndex('byResponseId', (q) => q.eq('responseId', response._id))
      .unique();
    if (!task) {
      const taskId = await ctx.db.insert('campusSocialTasks', {
        allianceId: actor.allianceId,
      townId: actor.townId,
        responseId: response._id,
        source: 'response',
        initiatorTokenIdentifier: response.fromTokenIdentifier,
        participantTokenIdentifier: response.toTokenIdentifier,
        landmark: chooseTaskLandmark(response._id),
        status: 'active',
        initiatorContactDecision: 'pending',
        participantContactDecision: 'pending',
        expiresAt: now + TASK_DURATION,
        createdAt: now,
        updatedAt: now,
      });
      task = await ctx.db.get(taskId);
      await ctx.db.patch(response._id, {
        status: 'accepted',
        resolvedAt: now,
        taskId,
        updatedAt: now,
      });
    } else {
      await ctx.db.patch(response._id, {
        status: 'accepted',
        resolvedAt: now,
        taskId: task._id,
        updatedAt: now,
      });
    }
    await writeSocialAudit(ctx.db, actor, {
      action: 'accept_social_response',
      targetTable: 'campusSocialResponses',
      targetId: response._id,
      targetOwnerTokenIdentifier: response.fromTokenIdentifier,
    });
    return { response: await ctx.db.get(response._id), task };
  },
});

export const getMySocialTasks = query({
  args: socialIdentityArgs,
  handler: async (ctx, args) => {
    const actor = await requireSocialActor(ctx, args);
    const now = Date.now();
    await requireActiveSocialProfile(ctx.db, actor, now);
    const [initiated, participating] = await Promise.all([
      ctx.db
        .query('campusSocialTasks')
        .withIndex('byInitiator', (q) => q.eq('initiatorTokenIdentifier', actor.tokenIdentifier))
        .order('desc')
        .take(30),
      ctx.db
        .query('campusSocialTasks')
        .withIndex('byParticipant', (q) =>
          q.eq('participantTokenIdentifier', actor.tokenIdentifier),
        )
        .order('desc')
        .take(30),
    ]);
    const tasks = [...initiated, ...participating].filter(
      (task, index, all) => all.findIndex((candidate) => candidate._id === task._id) === index,
    );
    const blocked = await getBlockedTokenIdentifiers(ctx.db, actor);
    return await Promise.all(
      tasks
        .filter((task) => {
          const otherTokenIdentifier =
            task.initiatorTokenIdentifier === actor.tokenIdentifier
              ? task.participantTokenIdentifier
              : task.initiatorTokenIdentifier;
          return task.allianceId === actor.allianceId && !blocked.has(otherTokenIdentifier);
        })
        .map((task) => toSocialTaskView(ctx.db, actor, task, now)),
    );
  },
});

export const completeSocialTask = mutation({
  args: {
    taskId: v.id('campusSocialTasks'),
    landmarkChoice: v.string(),
    momentChoice: v.string(),
    expression: v.string(),
    ...socialIdentityArgs,
  },
  handler: async (ctx, args) => {
    const actor = await requireSocialActor(ctx, args);
    await requireActiveSocialProfile(ctx.db, actor, Date.now());
    const now = Date.now();
    const task = await ctx.db.get(args.taskId);
    if (!task) {
      throw new ConvexError('Town stroll not found.');
    }
    assertTaskActor(task, actor);
    if (task.status !== 'active' || task.expiresAt <= now) {
      if (task.status === 'active' && task.expiresAt <= now) {
        await ctx.db.patch(task._id, { status: 'expired', updatedAt: now });
      }
      throw new ConvexError('This town stroll is no longer active.');
    }
    const landmarkChoice = normalizeControlledValue(
      args.landmarkChoice,
      socialTaskLandmarkChoices,
      'landmark choice',
    );
    const momentChoice = normalizeControlledValue(
      args.momentChoice,
      socialTaskMomentChoices,
      'moment choice',
    );
    const expression = normalizeControlledValue(
      args.expression,
      socialTaskExpressions,
      'expression',
    );
    const isInitiator = task.initiatorTokenIdentifier === actor.tokenIdentifier;
    if (
      (isInitiator && task.initiatorCompletedAt) ||
      (!isInitiator && task.participantCompletedAt)
    ) {
      throw new ConvexError('You have already completed this town stroll.');
    }
    const fields = isInitiator
      ? {
          initiatorLandmarkChoice: landmarkChoice,
          initiatorMomentChoice: momentChoice,
          initiatorExpression: expression,
          initiatorCompletedAt: now,
        }
      : {
          participantLandmarkChoice: landmarkChoice,
          participantMomentChoice: momentChoice,
          participantExpression: expression,
          participantCompletedAt: now,
        };
    const otherCompleted = isInitiator
      ? Boolean(task.participantCompletedAt)
      : Boolean(task.initiatorCompletedAt);
    await ctx.db.patch(task._id, {
      ...fields,
      status: otherCompleted ? 'completed' : 'active',
      completedAt: otherCompleted ? now : task.completedAt,
      updatedAt: now,
    });
    await writeSocialAudit(ctx.db, actor, {
      action: 'complete_social_task_step',
      targetTable: 'campusSocialTasks',
      targetId: task._id,
      targetOwnerTokenIdentifier: isInitiator
        ? task.participantTokenIdentifier
        : task.initiatorTokenIdentifier,
    });
    return await ctx.db.get(task._id);
  },
});

export const resolveSocialContact = mutation({
  args: {
    taskId: v.id('campusSocialTasks'),
    decision: socialContactDecisionValidator,
    ...socialIdentityArgs,
  },
  handler: async (ctx, args) => {
    const actor = await requireSocialActor(ctx, args);
    await requireActiveSocialProfile(ctx.db, actor, Date.now());
    const task = await ctx.db.get(args.taskId);
    if (!task) {
      throw new ConvexError('Town stroll not found.');
    }
    assertTaskActor(task, actor);
    if (task.status !== 'completed') {
      throw new ConvexError('Complete the town stroll before deciding on contact.');
    }
    if (task.source === 'contact') {
      throw new ConvexError(
        'This is already an active contact; no new contact decision is needed.',
      );
    }
    const now = Date.now();
    const isInitiator = task.initiatorTokenIdentifier === actor.tokenIdentifier;
    const ownDecision = isInitiator
      ? task.initiatorContactDecision
      : task.participantContactDecision;
    if (ownDecision !== 'pending') {
      throw new ConvexError('You have already made your contact decision.');
    }
    const nextInitiatorDecision = isInitiator ? args.decision : task.initiatorContactDecision;
    const nextParticipantDecision = isInitiator ? task.participantContactDecision : args.decision;
    let contact = null as any;
    if (nextInitiatorDecision === 'keep' && nextParticipantDecision === 'keep') {
      await assertNotBlocked(
        ctx.db,
        actor,
        isInitiator ? task.participantTokenIdentifier : task.initiatorTokenIdentifier,
      );
      contact = await ensureSocialContact(ctx.db, actor.allianceId, task, now);
    }
    await ctx.db.patch(task._id, {
      initiatorContactDecision: nextInitiatorDecision,
      participantContactDecision: nextParticipantDecision,
      contactId: contact?._id ?? task.contactId,
      updatedAt: now,
    });
    await writeSocialAudit(ctx.db, actor, {
      action: `resolve_social_contact_${args.decision}`,
      targetTable: 'campusSocialTasks',
      targetId: task._id,
      targetOwnerTokenIdentifier: isInitiator
        ? task.participantTokenIdentifier
        : task.initiatorTokenIdentifier,
    });
    return { task: await ctx.db.get(task._id), contact };
  },
});

export const getMySocialContacts = query({
  args: socialIdentityArgs,
  handler: async (ctx, args) => {
    const actor = await requireSocialActor(ctx, args);
    await requireActiveSocialProfile(ctx.db, actor, Date.now());
    const [first, second] = await Promise.all([
      ctx.db
        .query('campusSocialContacts')
        .withIndex('byFirst', (q) => q.eq('firstTokenIdentifier', actor.tokenIdentifier))
        .order('desc')
        .take(50),
      ctx.db
        .query('campusSocialContacts')
        .withIndex('bySecond', (q) => q.eq('secondTokenIdentifier', actor.tokenIdentifier))
        .order('desc')
        .take(50),
    ]);
    const blocked = await getBlockedTokenIdentifiers(ctx.db, actor);
    const contacts = [...first, ...second].filter(
      (contact) =>
        contact.allianceId === actor.allianceId &&
        contact.status === 'active' &&
        !blocked.has(
          contact.firstTokenIdentifier === actor.tokenIdentifier
            ? contact.secondTokenIdentifier
            : contact.firstTokenIdentifier,
        ),
    );
    return await Promise.all(
      contacts.map(async (contact) => {
        const otherTokenIdentifier =
          contact.firstTokenIdentifier === actor.tokenIdentifier
            ? contact.secondTokenIdentifier
            : contact.firstTokenIdentifier;
        const socialProfile = await getSocialProfileByToken(
          ctx.db,
          actor.allianceId,
          otherTokenIdentifier,
        );
        const student = socialProfile
          ? await getStudentProfile(ctx.db, otherTokenIdentifier, socialProfile.universityId)
          : null;
        const signals = await ctx.db
          .query('campusSocialSignals')
          .withIndex('byOwner', (q) => q.eq('ownerTokenIdentifier', otherTokenIdentifier))
          .collect();
        const latestGreeting = await ctx.db
          .query('campusSocialContactGreetings')
          .withIndex('byContactCreatedAt', (q) => q.eq('contactId', contact._id))
          .order('desc')
          .first();
        return {
          contactId: contact._id,
          createdAt: contact.createdAt,
          profile: student
            ? {
                nickname: student.nickname,
                avatar: student.avatar,
                portraitPresetId: student.portraitPresetId,
                portraitUrl: student.portraitUrl,
                universityId: socialProfile?.universityId,
              }
            : null,
          publicSignals: signals
            .filter((signal) => isActiveVisibleSignal(signal, Date.now()))
            .map((signal) => ({
              signalId: signal._id,
              intent: signal.intent,
              promptKey: signal.promptKey,
              promptAnswer: signal.promptAnswer,
              updatedAt: signal.updatedAt,
            })),
          latestGreeting: latestGreeting
            ? {
                greetingId: latestGreeting._id,
                greetingKey: latestGreeting.greetingKey,
                fromMe: latestGreeting.fromTokenIdentifier === actor.tokenIdentifier,
                createdAt: latestGreeting.createdAt,
              }
            : null,
        };
      }),
    );
  },
});

export const getSocialContactGreetings = query({
  args: {
    contactId: v.id('campusSocialContacts'),
    ...socialIdentityArgs,
  },
  handler: async (ctx, args) => {
    const actor = await requireSocialActor(ctx, args);
    const now = Date.now();
    await requireActiveSocialProfile(ctx.db, actor, now);
    const { contact } = await requireActiveSocialContact(ctx.db, actor, args.contactId, now);
    const greetings = await ctx.db
      .query('campusSocialContactGreetings')
      .withIndex('byContactCreatedAt', (q) => q.eq('contactId', contact._id))
      .order('desc')
      .take(30);
    return {
      contactId: contact._id,
      greetings: greetings.map((greeting) => ({
        greetingId: greeting._id,
        greetingKey: greeting.greetingKey,
        fromMe: greeting.fromTokenIdentifier === actor.tokenIdentifier,
        createdAt: greeting.createdAt,
      })),
    };
  },
});

export const sendSocialContactGreeting = mutation({
  args: {
    contactId: v.id('campusSocialContacts'),
    greetingKey: socialContactGreetingKeyValidator,
    ...socialIdentityArgs,
  },
  handler: async (ctx, args) => {
    const actor = await requireSocialActor(ctx, args);
    const now = Date.now();
    await requireActiveSocialProfile(ctx.db, actor, now);
    const { contact, otherTokenIdentifier } = await requireActiveSocialContact(
      ctx.db,
      actor,
      args.contactId,
      now,
    );
    const latest = await ctx.db
      .query('campusSocialContactGreetings')
      .withIndex('byContactCreatedAt', (q) => q.eq('contactId', contact._id))
      .order('desc')
      .first();
    if (
      latest &&
      latest.fromTokenIdentifier === actor.tokenIdentifier &&
      now - latest.createdAt < 60 * 1000
    ) {
      throw new ConvexError('Wait a moment before sending another preset greeting.');
    }
    await reserveSocialLimit(ctx.db, actor, 'preset_greeting', now);
    const greetingId = await ctx.db.insert('campusSocialContactGreetings', {
      allianceId: actor.allianceId,
      townId: actor.townId,
      contactId: contact._id,
      fromTokenIdentifier: actor.tokenIdentifier,
      toTokenIdentifier: otherTokenIdentifier,
      greetingKey: args.greetingKey,
      createdAt: now,
    });
    await writeSocialAudit(ctx.db, actor, {
      action: 'send_social_contact_greeting',
      targetTable: 'campusSocialContactGreetings',
      targetId: greetingId,
      targetOwnerTokenIdentifier: otherTokenIdentifier,
      reason: args.greetingKey,
    });
    return {
      greetingId,
      greetingKey: args.greetingKey,
      fromMe: true,
      createdAt: now,
    };
  },
});

export const startSocialContactTask = mutation({
  args: {
    contactId: v.id('campusSocialContacts'),
    landmark: v.optional(v.string()),
    ...socialIdentityArgs,
  },
  handler: async (ctx, args) => {
    const actor = await requireSocialActor(ctx, args);
    const now = Date.now();
    await requireActiveSocialProfile(ctx.db, actor, now);
    const { contact, otherTokenIdentifier } = await requireActiveSocialContact(
      ctx.db,
      actor,
      args.contactId,
      now,
    );
    const activeTask = await ctx.db
      .query('campusSocialTasks')
      .withIndex('byContactStatus', (q) => q.eq('contactId', contact._id).eq('status', 'active'))
      .unique();
    if (activeTask && activeTask.expiresAt > now) {
      throw new ConvexError('You already have an active town stroll with this contact.');
    }
    if (activeTask) {
      await ctx.db.patch(activeTask._id, { status: 'expired', updatedAt: now });
    }
    const landmark = args.landmark
      ? normalizeControlledValue(args.landmark, socialTaskLandmarks, 'town stroll location')
      : chooseTaskLandmark(`${contact._id}:${Math.floor(now / DAY)}`);
    await reserveSocialLimit(ctx.db, actor, 'contact_task', now);
    const taskId = await ctx.db.insert('campusSocialTasks', {
      allianceId: actor.allianceId,
      townId: actor.townId,
      source: 'contact',
      contactId: contact._id,
      initiatorTokenIdentifier: actor.tokenIdentifier,
      participantTokenIdentifier: otherTokenIdentifier,
      landmark,
      status: 'active',
      initiatorContactDecision: 'keep',
      participantContactDecision: 'keep',
      expiresAt: now + TASK_DURATION,
      createdAt: now,
      updatedAt: now,
    });
    await writeSocialAudit(ctx.db, actor, {
      action: 'start_social_contact_task',
      targetTable: 'campusSocialTasks',
      targetId: taskId,
      targetOwnerTokenIdentifier: otherTokenIdentifier,
    });
    const task = await ctx.db.get(taskId);
    if (!task) {
      throw new ConvexError('Town stroll could not be created.');
    }
    return await toSocialTaskView(ctx.db, actor, task, now);
  },
});

export const blockSocialUser = mutation({
  args: {
    signalId: v.optional(v.id('campusSocialSignals')),
    responseId: v.optional(v.id('campusSocialResponses')),
    contactId: v.optional(v.id('campusSocialContacts')),
    threadId: v.optional(v.id('campusSocialThreads')),
    messageId: v.optional(v.id('campusSocialMessages')),
    ...socialIdentityArgs,
  },
  handler: async (ctx, args) => {
    const actor = await requireSocialActor(ctx, args);
    const target = await resolveSocialTarget(ctx.db, actor, args);
    if (target.tokenIdentifier === actor.tokenIdentifier) {
      throw new ConvexError('You cannot block yourself.');
    }
    const existing = await ctx.db
      .query('campusSocialBlocks')
      .withIndex('byBlockerBlocked', (q) =>
        q
          .eq('blockerTokenIdentifier', actor.tokenIdentifier)
          .eq('blockedTokenIdentifier', target.tokenIdentifier),
      )
      .unique();
    if (!existing) {
      const now = Date.now();
      await ctx.db.insert('campusSocialBlocks', {
        allianceId: actor.allianceId,
      townId: actor.townId,
        universityId: actor.universityId,
        blockerTokenIdentifier: actor.tokenIdentifier,
        blockedTokenIdentifier: target.tokenIdentifier,
        createdAt: now,
      });
      await cancelSocialRelationship(ctx.db, actor, target.tokenIdentifier, now);
      await writeSocialAudit(ctx.db, actor, {
        action: 'block_social_user',
        targetTable: target.table,
        targetId: target.id,
        targetOwnerTokenIdentifier: target.tokenIdentifier,
      });
    }
    return { blocked: true };
  },
});

export const reportSocialContent = mutation({
  args: {
    signalId: v.optional(v.id('campusSocialSignals')),
    responseId: v.optional(v.id('campusSocialResponses')),
    contactId: v.optional(v.id('campusSocialContacts')),
    threadId: v.optional(v.id('campusSocialThreads')),
    messageId: v.optional(v.id('campusSocialMessages')),
    reason: socialReportReasonValidator,
    details: v.optional(v.string()),
    ...socialIdentityArgs,
  },
  handler: async (ctx, args) => {
    const actor = await requireSocialActor(ctx, args);
    const target = await resolveSocialTarget(ctx.db, actor, args, { forReport: true });
    if (target.tokenIdentifier === actor.tokenIdentifier) {
      throw new ConvexError('You cannot report your own content.');
    }
    const details = args.details
      ? normalizeSocialText(args.details, 300, 'Report details')
      : undefined;
    const existing = await ctx.db
      .query('campusSocialReports')
      .withIndex('byReporterTarget', (q) =>
        q
          .eq('reporterTokenIdentifier', actor.tokenIdentifier)
          .eq('targetTable', target.table)
          .eq('targetId', target.id),
      )
      .unique();
    if (existing) {
      return { reportId: existing._id, status: existing.status, duplicate: true };
    }
    const now = Date.now();
    await reserveSocialLimit(ctx.db, actor, 'report', now);
    const targetSnapshot = await socialReportTargetSnapshot(ctx.db, {
      targetTable: target.table,
      targetId: target.id,
      targetOwnerTokenIdentifier: target.tokenIdentifier,
    });
    const reportId = await ctx.db.insert('campusSocialReports', {
      allianceId: actor.allianceId,
      townId: actor.townId,
      reporterUniversityId: actor.universityId,
      reporterTokenIdentifier: actor.tokenIdentifier,
      targetUniversityId: target.universityId,
      targetOwnerTokenIdentifier: target.tokenIdentifier,
      targetTable: target.table,
      targetId: target.id,
      ...(targetSnapshot ? { targetSnapshot } : {}),
      reason: args.reason,
      details,
      status: 'pending',
      createdAt: now,
      updatedAt: now,
    });
    await writeSocialAudit(ctx.db, actor, {
      action: 'report_social_content',
      targetTable: target.table,
      targetId: target.id,
      targetOwnerTokenIdentifier: target.tokenIdentifier,
      reason: args.reason,
    });
    return { reportId, status: 'pending', duplicate: false };
  },
});

export const listSocialReports = query({
  args: socialIdentityArgs,
  handler: async (ctx, args) => {
    const actor = await requireSocialAdmin(ctx, args);
    const reports = await ctx.db
      .query('campusSocialReports')
      .withIndex('byTownStatus', (q) =>
        q.eq('townId', actor.townId).eq('status', 'pending'),
      )
      .order('desc')
      .take(50);
    const pendingSignals = await ctx.db
      .query('campusSocialSignals')
      .withIndex('byTownVisibility', (q) =>
        q.eq('townId', actor.townId).eq('visibility', 'pending_review'),
      )
      .order('desc')
      .take(50);
    const hiddenSignals = await ctx.db
      .query('campusSocialSignals')
      .withIndex('byTownVisibility', (q) =>
        q.eq('townId', actor.townId).eq('visibility', 'hidden'),
      )
      .order('desc')
      .take(50);
    return {
      reports: await Promise.all(
        reports.map(async (report) => ({
          reportId: report._id,
          targetTable: report.targetTable,
          targetId: report.targetId,
          targetOwnerTokenIdentifier: report.targetOwnerTokenIdentifier,
          targetSnapshot:
            report.targetSnapshot ?? (await socialReportTargetSnapshot(ctx.db, report)),
          reason: report.reason,
          details: report.details,
          status: report.status,
          createdAt: report.createdAt,
        })),
      ),
      pendingSignals: await Promise.all(
        pendingSignals.map((signal) => toAdminSocialSignalView(ctx.db, signal)),
      ),
      hiddenSignals: await Promise.all(
        hiddenSignals.map((signal) => toAdminSocialSignalView(ctx.db, signal)),
      ),
    };
  },
});

export const hideSocialSignal = mutation({
  args: {
    signalId: v.id('campusSocialSignals'),
    reason: v.string(),
    ...socialIdentityArgs,
  },
  handler: async (ctx, args) => {
    const actor = await requireSocialAdmin(ctx, args);
    const signal = await ctx.db.get(args.signalId);
    if (
      !signal ||
      !belongsToTtown(signal) ||
      signal.allianceId !== actor.allianceId
    ) {
      throw new ConvexError('Social signal not found.');
    }
    const reason = normalizeSocialText(args.reason, 300, 'Moderation reason');
    const now = Date.now();
    await ctx.db.patch(signal._id, {
      visibility: 'hidden',
      moderationReason: reason,
      hiddenAt: now,
      hiddenBy: actor.tokenIdentifier,
      updatedAt: now,
    });
    await writeAdminSocialAudit(ctx.db, actor, 'hide_social_signal', signal._id, reason);
    return { signalId: signal._id, visibility: 'hidden' as const };
  },
});

export const restoreSocialSignal = mutation({
  args: {
    signalId: v.id('campusSocialSignals'),
    ...socialIdentityArgs,
  },
  handler: async (ctx, args) => {
    const actor = await requireSocialAdmin(ctx, args);
    const signal = await ctx.db.get(args.signalId);
    if (
      !signal ||
      !belongsToTtown(signal) ||
      signal.allianceId !== actor.allianceId
    ) {
      throw new ConvexError('Social signal not found.');
    }
    const ownerProfile = await getSocialProfileByToken(
      ctx.db,
      actor.allianceId,
      signal.ownerTokenIdentifier,
    );
    if (ownerProfile && isSocialProfileBanned(ownerProfile)) {
      throw new ConvexError('A suspended Social Square account cannot be restored.');
    }
    const now = Date.now();
    await ctx.db.patch(signal._id, {
      visibility: 'visible',
      moderationReason: undefined,
      hiddenAt: undefined,
      hiddenBy: undefined,
      updatedAt: now,
    });
    if (
      signal.schemaVersion === 3 &&
      signal.publishedAt &&
      !signal.deletedAt &&
      signal.universityId === 'thu_town'
    )
      await recordQuestFact(ctx, signal.ownerTokenIdentifier, 'card_published', String(signal._id));
    await writeAdminSocialAudit(ctx.db, actor, 'restore_social_signal', signal._id);
    return { signalId: signal._id, visibility: 'visible' as const };
  },
});

export const banSocialSignalOwner = mutation({
  args: {
    signalId: v.id('campusSocialSignals'),
    reason: v.string(),
    ...socialIdentityArgs,
  },
  handler: async (ctx, args) => {
    const actor = await requireSocialAdmin(ctx, args);
    const signal = await ctx.db.get(args.signalId);
    if (
      !signal ||
      !belongsToTtown(signal) ||
      signal.allianceId !== actor.allianceId
    ) {
      throw new ConvexError('Social signal not found.');
    }
    let profile = await getSocialProfileByToken(
      ctx.db,
      actor.allianceId,
      signal.ownerTokenIdentifier,
    );
    if (profile && !belongsToTtown(profile)) {
      throw new ConvexError('Social profile not found.');
    }
    const reason = normalizeSocialText(args.reason, 300, 'Moderation reason');
    const now = Date.now();
    if (!profile) {
      const profileId = await ctx.db.insert('campusSocialProfiles', {
        tokenIdentifier: signal.ownerTokenIdentifier,
        universityId: signal.universityId,
        allianceId: actor.allianceId,
      townId: actor.townId,
        socialBannedAt: now,
        socialBannedBy: actor.tokenIdentifier,
        socialBanReason: reason,
        createdAt: now,
        updatedAt: now,
      });
      profile = await ctx.db.get(profileId);
    }
    await ctx.db.patch(profile._id, {
      socialBannedAt: now,
      socialBannedBy: actor.tokenIdentifier,
      socialBanReason: reason,
      updatedAt: now,
    });
    const ownerSignals = await ctx.db
      .query('campusSocialSignals')
      .withIndex('byOwner', (q) => q.eq('ownerTokenIdentifier', signal.ownerTokenIdentifier))
      .collect();
    await Promise.all(
      ownerSignals
        .filter((ownedSignal) => ownedSignal.allianceId === actor.allianceId)
        .map((ownedSignal) =>
          ctx.db.patch(ownedSignal._id, {
            status: 'paused',
            visibility: 'hidden',
            moderationReason: reason,
            hiddenAt: now,
            hiddenBy: actor.tokenIdentifier,
            updatedAt: now,
          }),
        ),
    );
    await cancelAllSocialActivityForToken(
      ctx.db,
      actor.allianceId,
      signal.ownerTokenIdentifier,
      now,
    );
    await writeAdminSocialAudit(ctx.db, actor, 'ban_social_signal_owner', signal._id, reason);
    return { signalId: signal._id, suspended: true };
  },
});

export const resolveSocialReport = mutation({
  args: {
    reportId: v.id('campusSocialReports'),
    resolution: v.union(v.literal('resolved'), v.literal('dismissed')),
    hideTarget: v.optional(v.boolean()),
    ...socialIdentityArgs,
  },
  handler: async (ctx, args) => {
    const actor = await requireSocialAdmin(ctx, args);
    const report = await ctx.db.get(args.reportId);
    if (
      !report ||
      !belongsToTtown(report) ||
      report.allianceId !== actor.allianceId
    ) {
      throw new ConvexError('Social report not found.');
    }
    const now = Date.now();
    let signalHidden = false;
    if (args.hideTarget && report.targetTable === 'campusSocialSignals') {
      const signal = await (ctx.db as any).get(report.targetId);
      if (signal && belongsToTtown(signal)) {
        await ctx.db.patch(signal._id, {
          visibility: 'hidden',
          moderationReason: `report:${report.reason}`,
          hiddenAt: now,
          hiddenBy: actor.tokenIdentifier,
          updatedAt: now,
        });
        signalHidden = true;
      }
    }
    if (args.hideTarget && report.targetTable === 'campusSocialMessages') {
      const message = await (ctx.db as any).get(report.targetId);
      if (message && message.allianceId === actor.allianceId) {
        await ctx.db.patch(message._id, {
          visibility: 'hidden',
          moderationReason: `report:${report.reason}`,
        });
        signalHidden = true;
      }
    }
    await ctx.db.patch(report._id, {
      status: args.resolution,
      reviewedBy: actor.tokenIdentifier,
      reviewedAt: now,
      updatedAt: now,
    });
    await writeAdminSocialAudit(
      ctx.db,
      actor,
      `resolve_social_report_${args.resolution}`,
      report._id,
      args.hideTarget ? 'target_hidden' : undefined,
    );
    return { reportId: report._id, status: args.resolution, signalHidden };
  },
});

async function requireSocialActor(ctx: any, args: any) {
  const actor = await requireInvitedCampusActor(ctx, args);
  const alliance = requireSocialAllianceForUniversity(actor.universityId);
  return { ...actor, allianceId: alliance.id };
}

async function requireSocialAdmin(ctx: any, args: any) {
  const actor = await requireAdminActor(ctx, args);
  const alliance = getSocialAllianceForUniversity(actor.universityId);
  if (!alliance) {
    throw new ConvexError('Social Square is unavailable for this university.');
  }
  return { ...actor, allianceId: alliance.id };
}

async function getSocialProfile(db: any, actor: {tokenIdentifier:string;universityId:string}) {
  return getSocialProfileByToken(db, SOCIAL_ALLIANCE_ID, actor.tokenIdentifier);
}

async function getSocialProfileByToken(db: any, allianceId: string, tokenIdentifier: string) {
  return await db
    .query('campusSocialProfiles')
    .withIndex('byAllianceTokenIdentifier', (q: any) =>
      q.eq('allianceId', allianceId).eq('tokenIdentifier', tokenIdentifier),
    )
    .unique();
}

export async function getStudentProfile(db: any, tokenIdentifier: string, _universityId: string) {
  return townProfile(db, tokenIdentifier);
}

export async function requireSocialBoardActor(ctx: any, args: any) {
  const actor = await requireSocialActor(ctx, args);
  const [student, socialProfile] = await Promise.all([
    getStudentProfile(ctx.db, actor.tokenIdentifier, actor.universityId),
    getSocialProfile(ctx.db, actor),
  ]);
  if (!student) {
    throw new ConvexError('Complete your verified campus profile before using Social Square.');
  }
  if (socialProfile && isSocialProfileBanned(socialProfile)) {
    throw new ConvexError('Social Square access has been suspended.');
  }
  return { actor, student, socialProfile };
}

export async function requireAvailableSocialUser(
  db: any,
  allianceId: string,
  tokenIdentifier: string,
  universityId: string,
) {
  const [student, profile] = await Promise.all([
    getStudentProfile(db, tokenIdentifier, universityId),
    getSocialProfileByToken(db, allianceId, tokenIdentifier),
  ]);
  if (!student || (profile && isSocialProfileBanned(profile))) {
    throw new ConvexError('This campus user is unavailable.');
  }
  return student;
}

function socialPostCategoryToLegacyIntent(category: SocialPostCategory): SocialIntent {
  return (
    {
      buddy: 'buddy',
      interest: 'friends',
      career: 'networking',
      new_friends: 'dating',
    } as const
  )[category];
}

function isBoardPost(post: any) {
  return Boolean(
    post &&
      post.schemaVersion === 2 &&
      socialPostCategories.includes(post.category) &&
      typeof post.title === 'string' &&
      typeof post.body === 'string',
  );
}

function isActiveVisibleBoardPost(post: any, now: number) {
  return Boolean(
    isBoardPost(post) &&
      post.status === 'active' &&
      post.visibility === 'visible' &&
      post.expiresAt > now,
  );
}

async function getOwnBoardPost(db: any, actor: any) {
  const signals = await db
    .query('campusSocialSignals')
    .withIndex('byOwner', (q: any) => q.eq('ownerTokenIdentifier', actor.tokenIdentifier))
    .collect();
  return (
    signals
      .filter((signal: any) => signal.allianceId === actor.allianceId && isBoardPost(signal))
      .sort((left: any, right: any) => right.updatedAt - left.updatedAt)[0] ?? null
  );
}

async function requireOwnBoardPost(db: any, actor: any) {
  const post = await getOwnBoardPost(db, actor);
  if (!post) throw new ConvexError('Social card not found.');
  return post;
}

function currentBoardPostStatus(post: any, now: number) {
  return post.status === 'active' && post.expiresAt <= now ? 'expired' : post.status;
}

function currentThreadStatus(thread: any, now: number) {
  return thread.status === 'pending' && thread.expiresAt <= now ? 'expired' : thread.status;
}

async function toSocialPostView(db: any, actor: any, post: any, isMine = false) {
  if (!isBoardPost(post) || post.allianceId !== actor.allianceId) return null;
  const student = await getStudentProfile(db, post.ownerTokenIdentifier, post.universityId);
  if (!student) return null;
  let requestStatus = 'none';
  if (!isMine && post.ownerTokenIdentifier !== actor.tokenIdentifier) {
    const thread = await db
      .query('campusSocialThreads')
      .withIndex('bySignalRequester', (q: any) =>
        q.eq('signalId', post._id).eq('requesterTokenIdentifier', actor.tokenIdentifier),
      )
      .unique();
    if (thread) requestStatus = currentThreadStatus(thread, Date.now());
  }
  return {
    signalId: post._id,
    category: post.category,
    title: post.title,
    body: post.body,
    tags: post.tags ?? [],
    availability: post.availability ?? null,
    status: currentBoardPostStatus(post, Date.now()),
    visibility: post.visibility,
    expiresAt: post.expiresAt,
    createdAt: post.createdAt,
    updatedAt: post.updatedAt,
    isMine: isMine || post.ownerTokenIdentifier === actor.tokenIdentifier,
    requestStatus,
    profile: {
      nickname: student.nickname,
      avatar: student.avatar,
                portraitPresetId: student.portraitPresetId,
                portraitUrl: student.portraitUrl,
      universityId: student.homeUniversityId ?? post.universityId,
      schoolOrDepartment: student.schoolOrDepartment,
      academicField: student.academicField ?? null,
    },
  };
}

async function requireSocialThreadActor(db: any, actor: any, threadId: any) {
  const thread = await db.get(threadId);
  if (
    !thread ||
    thread.allianceId !== actor.allianceId ||
    (thread.requesterTokenIdentifier !== actor.tokenIdentifier &&
      thread.ownerTokenIdentifier !== actor.tokenIdentifier)
  ) {
    throw new ConvexError('Social chat not found.');
  }
  const isOwner = thread.ownerTokenIdentifier === actor.tokenIdentifier;
  const otherTokenIdentifier = isOwner
    ? thread.requesterTokenIdentifier
    : thread.ownerTokenIdentifier;
  if (isDeletedAccountToken(otherTokenIdentifier)) {
    throw new ConvexError('Social chat not found.');
  }
  return {
    thread,
    isOwner,
    otherTokenIdentifier,
  };
}

async function toSocialThreadView(db: any, actor: any, thread: any) {
  const isOwner = thread.ownerTokenIdentifier === actor.tokenIdentifier;
  const otherTokenIdentifier = isOwner
    ? thread.requesterTokenIdentifier
    : thread.ownerTokenIdentifier;
  const otherUniversityId = isOwner ? thread.requesterUniversityId : thread.ownerUniversityId;
  const [student, post, messages] = await Promise.all([
    getStudentProfile(db, otherTokenIdentifier, otherUniversityId),
    db.get(thread.signalId),
    db
      .query('campusSocialMessages')
      .withIndex('byThreadCreatedAt', (q: any) => q.eq('threadId', thread._id))
      .order('desc')
      .take(100),
  ]);
  const visibleMessages = messages.filter((message: any) => message.visibility === 'visible');
  const lastReadAt = isOwner ? thread.ownerLastReadAt : thread.requesterLastReadAt;
  const unreadCount = visibleMessages.filter(
    (message: any) =>
      message.senderTokenIdentifier !== actor.tokenIdentifier &&
      message.createdAt > (lastReadAt ?? 0),
  ).length;
  const latestMessage = visibleMessages[0] ?? null;
  return {
    threadId: thread._id,
    status: currentThreadStatus(thread, Date.now()),
    isIncomingRequest: isOwner && thread.status === 'pending',
    unreadCount,
    lastMessageAt: thread.lastMessageAt,
    expiresAt: thread.expiresAt,
    profile: student
      ? {
          nickname: student.nickname,
          avatar: student.avatar,
                portraitPresetId: student.portraitPresetId,
                portraitUrl: student.portraitUrl,
          universityId: otherUniversityId,
          schoolOrDepartment: student.schoolOrDepartment,
        }
      : null,
    post:
      isBoardPost(post) &&
      (post.visibility === 'visible' || post.ownerTokenIdentifier === actor.tokenIdentifier)
        ? {
            signalId: post._id,
            category: post.category,
            title: post.title,
            body: post.body,
          }
        : null,
    latestMessage: latestMessage
      ? {
          body: latestMessage.body,
          fromMe: latestMessage.senderTokenIdentifier === actor.tokenIdentifier,
          createdAt: latestMessage.createdAt,
        }
      : null,
  };
}

async function requireActiveSocialProfile(db: any, actor: any, now: number) {
  const profile = await getSocialProfile(db, actor);
  if (!profile || !isAdultAt(profile, now) || isSocialProfileBanned(profile)) {
    throw new ConvexError('Complete the 18+ Social Square profile before continuing.');
  }
  return profile;
}

async function getOwnSignalByIntent(db: any, actor: any, intent: SocialIntent) {
  const signal = (
    await db
      .query('campusSocialSignals')
      .withIndex('byOwnerIntent', (q: any) =>
        q.eq('ownerTokenIdentifier', actor.tokenIdentifier).eq('intent', intent),
      )
      .collect()
  ).find((candidate: any) => candidate.schemaVersion !== 2);
  return signal?.allianceId === actor.allianceId ? signal : null;
}

async function getOwnSignalSummaries(db: any, actor: any, now: number) {
  const signals = await db
    .query('campusSocialSignals')
    .withIndex('byOwner', (q: any) => q.eq('ownerTokenIdentifier', actor.tokenIdentifier))
    .collect();
  return signals
    .filter((signal: any) => signal.allianceId === actor.allianceId && signal.schemaVersion !== 2)
    .map((signal: any) => ({
      signalId: signal._id,
      intent: signal.intent,
      promptKey: signal.promptKey,
      promptAnswer: signal.promptAnswer,
      status: signal.expiresAt <= now && signal.status === 'active' ? 'expired' : signal.status,
      visibility: signal.visibility,
      displayGender: signal.displayGender,
      displayHometown: signal.displayHometown,
      expiresAt: signal.expiresAt,
      updatedAt: signal.updatedAt,
    }));
}

function isActiveVisibleSignal(signal: any, now: number) {
  return signal.status === 'active' && signal.visibility === 'visible' && signal.expiresAt > now;
}

function currentResponseStatus(response: any, now: number) {
  return response.status === 'pending' && response.expiresAt <= now ? 'expired' : response.status;
}

export async function getBlockedTokenIdentifiers(db: any, actor: any) {
  const [blockedByActor, blockedActor] = await Promise.all([
    db
      .query('campusSocialBlocks')
      .withIndex('byBlocker', (q: any) => q.eq('blockerTokenIdentifier', actor.tokenIdentifier))
      .collect(),
    db
      .query('campusSocialBlocks')
      .withIndex('byBlocked', (q: any) => q.eq('blockedTokenIdentifier', actor.tokenIdentifier))
      .collect(),
  ]);
  return new Set([
    ...blockedByActor
      .filter((block: any) => block.allianceId === actor.allianceId)
      .map((block: any) => block.blockedTokenIdentifier),
    ...blockedActor
      .filter((block: any) => block.allianceId === actor.allianceId)
      .map((block: any) => block.blockerTokenIdentifier),
  ]);
}

export async function assertNotBlocked(db: any, actor: any, otherTokenIdentifier: string) {
  const blocked = await getBlockedTokenIdentifiers(db, actor);
  if (blocked.has(otherTokenIdentifier)) {
    throw new ConvexError('This social interaction is unavailable.');
  }
}

async function hydrateResponseViews(db: any, actor: any, responses: any[], now: number) {
  return await Promise.all(
    responses
      .filter((response) => response.allianceId === actor.allianceId)
      .map(async (response) => {
        const isIncoming = response.toTokenIdentifier === actor.tokenIdentifier;
        const otherTokenIdentifier = isIncoming
          ? response.fromTokenIdentifier
          : response.toTokenIdentifier;
        const signal = await db.get(response.signalId);
        const socialProfile = await getSocialProfileByToken(
          db,
          actor.allianceId,
          otherTokenIdentifier,
        );
        const student = socialProfile
          ? await getStudentProfile(db, otherTokenIdentifier, socialProfile.universityId)
          : null;
        return {
          responseId: response._id,
          intent: response.intent,
          responseType: response.responseType,
          greetingKey: response.greetingKey,
          question: response.question ?? null,
          status: currentResponseStatus(response, now),
          createdAt: response.createdAt,
          expiresAt: response.expiresAt,
          signal: signal
            ? {
                signalId: signal._id,
                intent: signal.intent,
                promptKey: signal.promptKey,
                promptAnswer: signal.promptAnswer,
              }
            : null,
          profile: student
            ? {
                nickname: student.nickname,
                avatar: student.avatar,
                portraitPresetId: student.portraitPresetId,
                portraitUrl: student.portraitUrl,
                universityId: socialProfile?.universityId,
              }
            : null,
        };
      }),
  );
}

function isDeletedAccountToken(tokenIdentifier: string) {
  return tokenIdentifier.startsWith('deleted-account:');
}

async function socialReportTargetSnapshot(
  db: any,
  report: { targetTable: string; targetId: string; targetOwnerTokenIdentifier: string },
) {
  if (report.targetTable === 'campusSocialThreads') {
    const messages = await db
      .query('campusSocialMessages')
      .withIndex('byThreadSenderCreatedAt', (q: any) =>
        q
          .eq('threadId', report.targetId)
          .eq('senderTokenIdentifier', report.targetOwnerTokenIdentifier),
      )
      .order('desc')
      .take(SOCIAL_THREAD_MESSAGE_LIMIT);
    return boundedSocialReportSnapshot(messages.reverse().map((message: any) => message.body));
  }
  const target = await db.get(report.targetId);
  if (!target) return null;
  if (report.targetTable === 'campusSocialSignals') {
    return boundedSocialReportSnapshot([
      target.title,
      target.body,
      target.promptAnswer,
      ...(target.tags ?? []).map((tag: string) => `#${socialTagLabel(tag, 'zh')}`),
    ]);
  }
  if (report.targetTable === 'campusSocialResponses') {
    return boundedSocialReportSnapshot([target.question, target.greetingKey]);
  }
  if (report.targetTable === 'campusSocialMessages') {
    return boundedSocialReportSnapshot([target.body]);
  }
  if (report.targetTable === 'campusSocialContacts') {
    return boundedSocialReportSnapshot([`Contact status: ${target.status}`]);
  }
  return null;
}

function boundedSocialReportSnapshot(values: Array<unknown>) {
  const value = values
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    .map((item) => item.trim())
    .join('\n')
    .slice(0, SOCIAL_THREAD_MESSAGE_LIMIT * 501);
  return value || null;
}

async function toSocialTaskView(db: any, actor: any, task: any, now: number) {
  const isInitiator = task.initiatorTokenIdentifier === actor.tokenIdentifier;
  const otherTokenIdentifier = isInitiator
    ? task.participantTokenIdentifier
    : task.initiatorTokenIdentifier;
  const socialProfile = await getSocialProfileByToken(db, actor.allianceId, otherTokenIdentifier);
  const student = socialProfile
    ? await getStudentProfile(db, otherTokenIdentifier, socialProfile.universityId)
    : null;
  const viewerState = buildSocialTaskViewerState(task, isInitiator);
  return {
    taskId: task._id,
    responseId: task.responseId ?? null,
    contactId: task.contactId ?? null,
    source: task.source ?? 'response',
    landmark: task.landmark,
    status: task.status === 'active' && task.expiresAt <= now ? 'expired' : task.status,
    expiresAt: task.expiresAt,
    completedAt: task.completedAt ?? null,
    ...viewerState,
    profile: student
      ? {
          nickname: student.nickname,
          avatar: student.avatar,
                portraitPresetId: student.portraitPresetId,
                portraitUrl: student.portraitUrl,
          universityId: socialProfile?.universityId,
        }
      : null,
  };
}

type SocialTaskChoiceView = {
  landmarkChoice: string;
  momentChoice: string;
  expression: string;
};

export type SocialTaskContactDecisionState =
  | 'choose'
  | 'waiting'
  | 'kept'
  | 'ended'
  | 'not_required';

/**
 * Builds the actor-relative task state without returning the other person's raw
 * contact decision. Until both people have decided, callers can only learn that
 * the result is still pending.
 */
export function buildSocialTaskViewerState(
  task: any,
  isInitiator: boolean,
): {
  requiresContactDecision: boolean;
  ownCompleted: boolean;
  partnerCompleted: boolean;
  ownChoices: SocialTaskChoiceView | null;
  partnerChoices: SocialTaskChoiceView | null;
  ownContactDecision: 'pending' | 'keep' | 'remove';
  contactDecisionState: SocialTaskContactDecisionState;
} {
  const ownCompleted = Boolean(
    isInitiator ? task.initiatorCompletedAt : task.participantCompletedAt,
  );
  const partnerCompleted = Boolean(
    isInitiator ? task.participantCompletedAt : task.initiatorCompletedAt,
  );
  const ownContactDecision = isInitiator
    ? task.initiatorContactDecision
    : task.participantContactDecision;
  const otherDecision = isInitiator
    ? task.participantContactDecision
    : task.initiatorContactDecision;
  const requiresContactDecision = task.source !== 'contact';
  const choicesFor = (prefix: 'initiator' | 'participant'): SocialTaskChoiceView | null => {
    const landmarkChoice = task[`${prefix}LandmarkChoice`];
    const momentChoice = task[`${prefix}MomentChoice`];
    const expression = task[`${prefix}Expression`];
    return landmarkChoice && momentChoice && expression
      ? { landmarkChoice, momentChoice, expression }
      : null;
  };
  const ownChoices = choicesFor(isInitiator ? 'initiator' : 'participant');
  const partnerChoices =
    ownCompleted && partnerCompleted ? choicesFor(isInitiator ? 'participant' : 'initiator') : null;

  let contactDecisionState: SocialTaskContactDecisionState = 'not_required';
  if (requiresContactDecision) {
    if (ownContactDecision === 'pending') {
      contactDecisionState = 'choose';
    } else if (otherDecision === 'pending') {
      contactDecisionState = 'waiting';
    } else if (ownContactDecision === 'keep' && otherDecision === 'keep') {
      contactDecisionState = 'kept';
    } else {
      contactDecisionState = 'ended';
    }
  }

  return {
    requiresContactDecision,
    ownCompleted,
    partnerCompleted,
    ownChoices,
    partnerChoices,
    ownContactDecision,
    contactDecisionState,
  };
}

function assertTaskActor(task: any, actor: any) {
  if (
    !task ||
    task.allianceId !== actor.allianceId ||
    (task.initiatorTokenIdentifier !== actor.tokenIdentifier &&
      task.participantTokenIdentifier !== actor.tokenIdentifier)
  ) {
    throw new ConvexError('Town stroll not found.');
  }
}

async function requireActiveSocialContact(db: any, actor: any, contactId: any, now: number) {
  const contact = await db.get(contactId);
  if (
    !contact ||
    contact.allianceId !== actor.allianceId ||
    contact.status !== 'active' ||
    (contact.firstTokenIdentifier !== actor.tokenIdentifier &&
      contact.secondTokenIdentifier !== actor.tokenIdentifier)
  ) {
    throw new ConvexError('Active social contact not found.');
  }
  const otherTokenIdentifier =
    contact.firstTokenIdentifier === actor.tokenIdentifier
      ? contact.secondTokenIdentifier
      : contact.firstTokenIdentifier;
  await assertNotBlocked(db, actor, otherTokenIdentifier);
  const otherProfile = await getSocialProfileByToken(db, actor.allianceId, otherTokenIdentifier);
  if (!otherProfile || !isAdultAt(otherProfile, now) || isSocialProfileBanned(otherProfile)) {
    throw new ConvexError('This social contact is unavailable.');
  }
  return { contact, otherTokenIdentifier };
}

async function ensureSocialContact(db: any, allianceId: string, task: any, now: number) {
  const [firstTokenIdentifier, secondTokenIdentifier] = canonicalSocialPair(
    task.initiatorTokenIdentifier,
    task.participantTokenIdentifier,
  );
  const pairKey = `${firstTokenIdentifier}:${secondTokenIdentifier}`;
  const existing = await db
    .query('campusSocialContacts')
    .withIndex('byPair', (q: any) => q.eq('allianceId', allianceId).eq('pairKey', pairKey))
    .unique();
  if (existing) {
    if (existing.status !== 'active') {
      await db.patch(existing._id, { status: 'active', updatedAt: now, sourceTaskId: task._id });
    }
    return await db.get(existing._id);
  }
  const contactId = await db.insert('campusSocialContacts', {
    allianceId,
    pairKey,
    firstTokenIdentifier,
    secondTokenIdentifier,
    status: 'active',
    sourceTaskId: task._id,
    createdAt: now,
    updatedAt: now,
  });
  return await db.get(contactId);
}

function canonicalSocialPair(first: string, second: string): [string, string] {
  return first.localeCompare(second) <= 0 ? [first, second] : [second, first];
}

export function resolveResponseReportOwner(
  response: { fromTokenIdentifier: string; toTokenIdentifier: string },
  actorTokenIdentifier: string,
) {
  if (
    response.fromTokenIdentifier !== actorTokenIdentifier &&
    response.toTokenIdentifier !== actorTokenIdentifier
  ) {
    throw new ConvexError('Social response not found.');
  }
  if (response.fromTokenIdentifier === actorTokenIdentifier) {
    throw new ConvexError('You cannot report your own content.');
  }
  return response.fromTokenIdentifier;
}

async function resolveSocialTarget(
  db: any,
  actor: any,
  args: any,
  options: { forReport?: boolean } = {},
) {
  const targetCount =
    Number(Boolean(args.signalId)) +
    Number(Boolean(args.responseId)) +
    Number(Boolean(args.contactId)) +
    Number(Boolean(args.threadId)) +
    Number(Boolean(args.messageId));
  if (targetCount !== 1) {
    throw new ConvexError('Choose exactly one social item.');
  }
  if (args.signalId) {
    const signal = await db.get(args.signalId);
    if (!signal || signal.allianceId !== actor.allianceId) {
      throw new ConvexError('Social signal not found.');
    }
    return {
      tokenIdentifier: signal.ownerTokenIdentifier,
      universityId: signal.universityId,
      table: 'campusSocialSignals',
      id: signal._id,
    };
  }
  if (args.responseId) {
    const response = await db.get(args.responseId);
    if (!response || response.allianceId !== actor.allianceId) {
      throw new ConvexError('Social response not found.');
    }
    if (
      response.fromTokenIdentifier !== actor.tokenIdentifier &&
      response.toTokenIdentifier !== actor.tokenIdentifier
    ) {
      throw new ConvexError('Social response not found.');
    }
    if (options.forReport) {
      const tokenIdentifier = resolveResponseReportOwner(response, actor.tokenIdentifier);
      const profile = await getSocialProfileByToken(db, actor.allianceId, tokenIdentifier);
      if (!profile) {
        throw new ConvexError('Social response not found.');
      }
      return {
        tokenIdentifier,
        universityId: profile.homeUniversityId ?? profile.universityId,
        table: 'campusSocialResponses',
        id: response._id,
      };
    }
    return {
      tokenIdentifier:
        response.fromTokenIdentifier === actor.tokenIdentifier
          ? response.toTokenIdentifier
          : response.fromTokenIdentifier,
      universityId: response.universityId,
      table: 'campusSocialResponses',
      id: response._id,
    };
  }
  if (args.messageId) {
    const message = await db.get(args.messageId);
    if (!message || message.allianceId !== actor.allianceId) {
      throw new ConvexError('Social message not found.');
    }
    const { thread } = await requireSocialThreadActor(db, actor, message.threadId);
    if (message.senderTokenIdentifier === actor.tokenIdentifier) {
      throw new ConvexError('You cannot target your own message.');
    }
    return {
      tokenIdentifier: message.senderTokenIdentifier,
      universityId:
        thread.ownerTokenIdentifier === message.senderTokenIdentifier
          ? thread.ownerUniversityId
          : thread.requesterUniversityId,
      table: 'campusSocialMessages',
      id: message._id,
    };
  }
  if (args.threadId) {
    const { thread, otherTokenIdentifier, isOwner } = await requireSocialThreadActor(
      db,
      actor,
      args.threadId,
    );
    return {
      tokenIdentifier: otherTokenIdentifier,
      universityId: isOwner ? thread.requesterUniversityId : thread.ownerUniversityId,
      table: 'campusSocialThreads',
      id: thread._id,
    };
  }
  const contact = await db.get(args.contactId);
  if (
    !contact ||
    contact.allianceId !== actor.allianceId ||
    (contact.firstTokenIdentifier !== actor.tokenIdentifier &&
      contact.secondTokenIdentifier !== actor.tokenIdentifier)
  ) {
    throw new ConvexError('Social contact not found.');
  }
  const tokenIdentifier =
    contact.firstTokenIdentifier === actor.tokenIdentifier
      ? contact.secondTokenIdentifier
      : contact.firstTokenIdentifier;
  const profile = await getSocialProfileByToken(db, actor.allianceId, tokenIdentifier);
  if (!profile) {
    throw new ConvexError('Social contact not found.');
  }
  return {
    tokenIdentifier,
    universityId: profile.homeUniversityId ?? profile.universityId,
    table: 'campusSocialContacts',
    id: contact._id,
  };
}

async function cancelSocialRelationship(
  db: any,
  actor: any,
  otherTokenIdentifier: string,
  now: number,
) {
  const [sent, received, initiated, participating, requestedThreads, ownedThreads] =
    await Promise.all([
      db
        .query('campusSocialResponses')
        .withIndex('bySenderStatus', (q: any) =>
          q.eq('fromTokenIdentifier', actor.tokenIdentifier).eq('status', 'pending'),
        )
        .collect(),
      db
        .query('campusSocialResponses')
        .withIndex('byRecipientStatus', (q: any) =>
          q.eq('toTokenIdentifier', actor.tokenIdentifier).eq('status', 'pending'),
        )
        .collect(),
      db
        .query('campusSocialTasks')
        .withIndex('byInitiator', (q: any) =>
          q.eq('initiatorTokenIdentifier', actor.tokenIdentifier),
        )
        .collect(),
      db
        .query('campusSocialTasks')
        .withIndex('byParticipant', (q: any) =>
          q.eq('participantTokenIdentifier', actor.tokenIdentifier),
        )
        .collect(),
      db
        .query('campusSocialThreads')
        .withIndex('byRequester', (q: any) =>
          q.eq('requesterTokenIdentifier', actor.tokenIdentifier),
        )
        .collect(),
      db
        .query('campusSocialThreads')
        .withIndex('byOwner', (q: any) => q.eq('ownerTokenIdentifier', actor.tokenIdentifier))
        .collect(),
    ]);
  await Promise.all(
    [
      ...sent.filter((response: any) => response.toTokenIdentifier === otherTokenIdentifier),
      ...received.filter((response: any) => response.fromTokenIdentifier === otherTokenIdentifier),
    ].map((response: any) =>
      db.patch(response._id, { status: 'withdrawn', resolvedAt: now, updatedAt: now }),
    ),
  );
  await Promise.all(
    [...requestedThreads, ...ownedThreads]
      .filter(
        (thread: any) =>
          thread.status !== 'blocked' &&
          (thread.requesterTokenIdentifier === otherTokenIdentifier ||
            thread.ownerTokenIdentifier === otherTokenIdentifier),
      )
      .map((thread: any) =>
        db.patch(thread._id, { status: 'blocked', resolvedAt: now, updatedAt: now }),
      ),
  );
  await Promise.all(
    [...initiated, ...participating]
      .filter(
        (task: any) =>
          task.status === 'active' &&
          (task.initiatorTokenIdentifier === otherTokenIdentifier ||
            task.participantTokenIdentifier === otherTokenIdentifier),
      )
      .map((task: any) => db.patch(task._id, { status: 'cancelled', updatedAt: now })),
  );
  const [firstTokenIdentifier, secondTokenIdentifier] = canonicalSocialPair(
    actor.tokenIdentifier,
    otherTokenIdentifier,
  );
  const contact = await db
    .query('campusSocialContacts')
    .withIndex('byPair', (q: any) =>
      q
        .eq('allianceId', actor.allianceId)
        .eq('pairKey', `${firstTokenIdentifier}:${secondTokenIdentifier}`),
    )
    .unique();
  if (contact) {
    await db.patch(contact._id, { status: 'blocked', updatedAt: now });
  }
}

async function cancelAllSocialActivityForToken(
  db: any,
  allianceId: string,
  tokenIdentifier: string,
  now: number,
) {
  const [
    sent,
    received,
    initiated,
    participating,
    firstContacts,
    secondContacts,
    requestedThreads,
    ownedThreads,
  ] = await Promise.all([
    db
      .query('campusSocialResponses')
      .withIndex('bySender', (q: any) => q.eq('fromTokenIdentifier', tokenIdentifier))
      .collect(),
    db
      .query('campusSocialResponses')
      .withIndex('byRecipient', (q: any) => q.eq('toTokenIdentifier', tokenIdentifier))
      .collect(),
    db
      .query('campusSocialTasks')
      .withIndex('byInitiator', (q: any) => q.eq('initiatorTokenIdentifier', tokenIdentifier))
      .collect(),
    db
      .query('campusSocialTasks')
      .withIndex('byParticipant', (q: any) => q.eq('participantTokenIdentifier', tokenIdentifier))
      .collect(),
    db
      .query('campusSocialContacts')
      .withIndex('byFirst', (q: any) => q.eq('firstTokenIdentifier', tokenIdentifier))
      .collect(),
    db
      .query('campusSocialContacts')
      .withIndex('bySecond', (q: any) => q.eq('secondTokenIdentifier', tokenIdentifier))
      .collect(),
    db
      .query('campusSocialThreads')
      .withIndex('byRequester', (q: any) => q.eq('requesterTokenIdentifier', tokenIdentifier))
      .collect(),
    db
      .query('campusSocialThreads')
      .withIndex('byOwner', (q: any) => q.eq('ownerTokenIdentifier', tokenIdentifier))
      .collect(),
  ]);
  await Promise.all(
    [...sent, ...received]
      .filter(
        (response: any) => response.allianceId === allianceId && response.status === 'pending',
      )
      .map((response: any) =>
        db.patch(response._id, { status: 'withdrawn', resolvedAt: now, updatedAt: now }),
      ),
  );
  await Promise.all(
    [...requestedThreads, ...ownedThreads]
      .filter((thread: any) => thread.allianceId === allianceId && thread.status !== 'blocked')
      .map((thread: any) =>
        db.patch(thread._id, { status: 'blocked', resolvedAt: now, updatedAt: now }),
      ),
  );
  await Promise.all(
    [...initiated, ...participating]
      .filter((task: any) => task.allianceId === allianceId && task.status === 'active')
      .map((task: any) => db.patch(task._id, { status: 'cancelled', updatedAt: now })),
  );
  await Promise.all(
    [...firstContacts, ...secondContacts]
      .filter((contact: any) => contact.allianceId === allianceId && contact.status === 'active')
      .map((contact: any) => db.patch(contact._id, { status: 'blocked', updatedAt: now })),
  );
}

async function getAdminOwnerPreview(db: any, tokenIdentifier: string, universityId: string) {
  const profile = await getStudentProfile(db, tokenIdentifier, universityId);
  return profile ? { nickname: profile.nickname, avatar: profile.avatar, portraitPresetId: profile.portraitPresetId, portraitUrl: profile.portraitUrl } : null;
}

async function toAdminSocialSignalView(db: any, signal: any) {
  return {
    signalId: signal._id,
    intent: signal.category ?? signal.intent,
    promptKey: signal.promptKey,
    promptAnswer: signal.title
      ? `${signal.title}\n${signal.body ?? ''}\n${(signal.tags ?? []).map((tag: string) => `#${socialTagLabel(tag, 'zh')}`).join(' ')}`
      : signal.promptAnswer,
    owner: await getAdminOwnerPreview(db, signal.ownerTokenIdentifier, signal.universityId),
    createdAt: signal.createdAt,
    moderationReason: signal.moderationReason,
  };
}

export async function writeSocialAudit(db: any, actor: any, entry: any) {
  await db.insert('campusSocialAuditLogs', {
    allianceId: actor.allianceId,
      townId: actor.townId,
    universityId: actor.universityId,
    actorTokenIdentifier: actor.tokenIdentifier,
    ...entry,
    createdAt: Date.now(),
  });
}

async function writeAdminSocialAudit(
  db: any,
  actor: any,
  action: string,
  targetId: string,
  reason?: string,
) {
  await db.insert('campusAdminAuditLogs', {
    universityId: actor.universityId,
    adminTokenIdentifier: actor.tokenIdentifier,
    adminEmail: actor.verifiedEmail,
    action,
    targetTable: 'campusSocialSignals',
    targetId,
    reason,
    createdAt: Date.now(),
  });
  await writeSocialAudit(db, actor, {
    action,
    targetTable: 'campusSocialModeration',
    targetId,
    reason,
  });
}

export async function reserveSocialLimit(
  db: any,
  actor: any,
  kind: 'signal_update' | 'response' | 'report' | 'contact_task' | 'preset_greeting' | 'message',
  now: number,
) {
  const dateKey = new Date(now + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const existing = await db
    .query('campusSocialDailyLimits')
    .withIndex('byActorDay', (q: any) =>
      q
        .eq('allianceId', actor.allianceId)
        .eq('tokenIdentifier', actor.tokenIdentifier)
        .eq('dateKey', dateKey),
    )
    .unique();
  const limit =
    kind === 'signal_update'
      ? 8
      : kind === 'response'
        ? 12
        : kind === 'message'
          ? 200
          : kind === 'contact_task'
            ? 6
            : kind === 'preset_greeting'
              ? 10
              : 8;
  const field =
    kind === 'signal_update'
      ? 'signalUpdateAttempts'
      : kind === 'response'
        ? 'responseAttempts'
        : kind === 'message'
          ? 'messageAttempts'
          : kind === 'contact_task'
            ? 'contactTaskAttempts'
            : kind === 'preset_greeting'
              ? 'presetGreetingAttempts'
              : 'reportAttempts';
  const attempts = existing?.[field] ?? 0;
  if (attempts >= limit) {
    throw new ConvexError('Daily Social Square limit reached.');
  }
  if (existing) {
    await db.patch(existing._id, { [field]: attempts + 1, updatedAt: now });
    return;
  }
  await db.insert('campusSocialDailyLimits', {
    allianceId: actor.allianceId,
      townId: actor.townId,
    tokenIdentifier: actor.tokenIdentifier,
    dateKey,
    signalUpdateAttempts: kind === 'signal_update' ? 1 : 0,
    responseAttempts: kind === 'response' ? 1 : 0,
    reportAttempts: kind === 'report' ? 1 : 0,
    contactTaskAttempts: kind === 'contact_task' ? 1 : 0,
    presetGreetingAttempts: kind === 'preset_greeting' ? 1 : 0,
    messageAttempts: kind === 'message' ? 1 : 0,
    createdAt: now,
    updatedAt: now,
  });
}

function assertBirthDate(birthMonth: number, birthYear: number, now: number) {
  const year = new Date(now).getUTCFullYear();
  if (!Number.isInteger(birthMonth) || birthMonth < 1 || birthMonth > 12) {
    throw new ConvexError('Birth month must be between 1 and 12.');
  }
  if (!Number.isInteger(birthYear) || birthYear < year - 120 || birthYear > year) {
    throw new ConvexError('Enter a valid birth year.');
  }
}

function assertDatingProfile(profile: SocialProfileLike) {
  if (!profile.gender || (profile.datingGenderPreferences ?? []).length === 0) {
    throw new ConvexError('Dating signals require your gender and matching preferences.');
  }
}

function normalizeControlledValues<T extends readonly string[]>(
  values: string[],
  allowed: T,
  max: number,
  label: string,
): T[number][] {
  const normalized = [...new Set(values.map((value) => value.trim()).filter(Boolean))];
  if (
    normalized.length > max ||
    normalized.some((value) => !allowed.includes(value as T[number]))
  ) {
    throw new ConvexError(`Choose valid ${label}.`);
  }
  return normalized;
}

function normalizeControlledValue<T extends readonly string[]>(
  value: string,
  allowed: T,
  label: string,
) {
  const normalized = value.trim();
  if (!allowed.includes(normalized as T[number])) {
    throw new ConvexError(`Choose a valid ${label}.`);
  }
  return normalized;
}

function normalizeOptionalControlledValue<T extends readonly string[]>(
  value: string | undefined,
  allowed: T,
  label: string,
) {
  if (!value?.trim()) {
    return undefined;
  }
  return normalizeControlledValue(value, allowed, label);
}

function normalizeAcademicField(value: string | undefined) {
  if (!value?.trim()) {
    return undefined;
  }
  const normalized = value.trim();
  if (!isAcademicField(normalized)) {
    throw new ConvexError('Choose a valid academic field.');
  }
  return normalized;
}

export function normalizeSocialText(value: string, maxLength: number, label: string) {
  const normalized = value.trim().replace(/\s+/g, ' ');
  if (!normalized) {
    throw new ConvexError(`${label} is required.`);
  }
  if (normalized.length > maxLength) {
    throw new ConvexError(`${label} must be ${maxLength} characters or fewer.`);
  }
  return normalized;
}

export function needsSocialModeration(text: string) {
  return /https?:\/\/|www\.|telegram|whatsapp|wechat|微信|\bvx\b|\bqq\b|@[\w.-]+\.[a-z]{2,}/i.test(
    text,
  );
}

export function needsAcceptedChatModeration(text: string) {
  return /https?:\/\/|www\.|(.)\1{15,}/i.test(text);
}

function isGreetingAllowedForResponseType(responseType: string, greetingKey: string) {
  return (
    (responseType === 'me_too' && ['same_interest', 'warm_hello'].includes(greetingKey)) ||
    (responseType === 'question' && ['curious', 'warm_hello'].includes(greetingKey)) ||
    (responseType === 'task_invite' && ['task_invite', 'warm_hello'].includes(greetingKey))
  );
}

function socialIntentLabel(intent: SocialIntent) {
  return (
    {
      friends: '同好',
      dating: '恋爱连接',
      networking: '人脉交流',
      buddy: '活动搭子',
    } as const
  )[intent];
}

function socialInterestLabel(interest: string) {
  return (
    (
      {
        art_design: '艺术与设计',
        board_games: '桌游',
        books_writing: '阅读与写作',
        entrepreneurship: '创业',
        film_music: '电影与音乐',
        fitness_outdoors: '运动与户外',
        food_coffee: '咖啡与美食',
        gaming: '游戏',
        languages: '语言学习',
        photography: '摄影',
        programming: '编程',
        research: '研究',
        sports: '体育',
        travel: '旅行',
        volunteering: '志愿服务',
      } as Record<string, string>
    )[interest] ?? interest
  );
}

function chooseTaskLandmark(seed: string) {
  const index =
    [...seed].reduce((total, character) => total + character.charCodeAt(0), 0) %
    socialTaskLandmarks.length;
  return socialTaskLandmarks[index];
}
