import { assertCharacterSetupChoices } from '../shared/characterProfile';
import { INVITED_GUEST_AFFILIATION_ID } from '../shared/schoolRegistry';
import { isGovernanceRetired, assertGovernanceActive } from './campus/governanceRetirement';
import { ConvexError, v } from 'convex/values';
import { DatabaseReader, internalQuery, mutation, query } from './_generated/server';
import type { Doc } from './_generated/dataModel';
import {
  acceptedStudentAppearanceIds,
  isStudentAppearance,
  studentPresets,
} from '../data/characterCatalog';
import { disciplineFactions } from './campus/config';
import {
  applyIssueVote,
  assertCanVote,
  buildCampusIssueDraft,
  isVisibleIssue,
  issueVoteTypes,
  sortActiveIssues,
  type IssueVoteType,
  validateCampusIssueInput,
} from './campus/issues';
import { requireGovernanceNpcForUniversity } from './campus/npcs';
import {
  defaultStudentProfileInput,
  studentStages,
  type StudentProfileFields,
  validateStudentProfileInput,
} from './campus/studentProfile';
import { normalizeCampusMetricDelta, normalizeCampusMetrics } from './campus/metrics';
import { buildCampusRanking } from './campus/ranking';
import {
  getConfiguredUniversityTownConfig,
  listConfiguredUniversityTownConfigs,
  resolveUniversityId,
  toUniversityTownSeedDocument,
} from './campus/universityRegistry';
import {
  campusIdentityArgValidators,
  requireCampusActor,
  requireInvitedCampusActor,
} from './campus/identity';
import { reserveCampusQuota } from './campus/quotas';
import { toCampusIssueView } from './campus/issueViews';
import type { CampusAffiliationType } from './campus/entry';
import { attachPortrait } from './profilePortraitRecords';
import type { Id } from './_generated/dataModel';
import { validateCampusProfileInput, disciplineFactionForAcademicField, resolveCampusProfileStage } from './campus/campusProfile';
import { townProfile } from './schoolRegistry/town';

const avatarOptions = studentPresets.map(([id, , displayName]) => ({
  id,
  displayName,
}));

const avatarNames = acceptedStudentAppearanceIds;

export const getDefaultTown = query({
  args: {},
  handler: async (ctx) => {
    const actor = await requireInvitedCampusActor(ctx);
    const universityId = resolveUniversityId(actor.universityId);
    const { town, campusState } = await loadUniversityTownForRead(ctx.db, universityId);

    return {
      universityId,
      town: normalizeTownForRead(town),
      campusState: normalizeCampusStateForRead(campusState),
      disciplineFactions,
      studentStages,
      avatarOptions,
    };
  },
});

export const listUniversityTowns = query({
  args: {},
  handler: async (ctx) => {
    const actor = await requireInvitedCampusActor(ctx);
    const universityId = resolveUniversityId(actor.universityId);
    const towns = await listUniversityTownsForRead(ctx.db);
    return towns.filter((town) => town.universityId === universityId);
  },
});

export const getUniversityTown = query({
  args: {
    universityId: v.optional(v.string()),
    ...campusIdentityArgValidators,
  },
  handler: async (ctx, args) => {
    const actor = await requireCampusActor(ctx, args);
    const universityId = requireCampusReadScope(actor.universityId, args.universityId);
    const configuredTown = getConfiguredUniversityTownConfig(universityId);
    const { town, campusState } = await loadUniversityTownForRead(ctx.db, universityId);

    if (!town && !configuredTown) {
      return null;
    }

    return {
      universityId,
      town,
      campusState,
      disciplineFactions,
      studentStages,
      avatarOptions,
    };
  },
});

export const getCampusRanking = query({
  args: campusIdentityArgValidators,
  handler: async (ctx, args) => {
    if (isGovernanceRetired()) {
      await requireInvitedCampusActor(ctx, args);
      return { rows: [] };
    }
    await requireInvitedCampusActor(ctx, args);
    return await loadCampusRanking(ctx.db);
  },
});

export const getCampusRankingInternal = internalQuery({
  args: {},
  handler: async (ctx) => (isGovernanceRetired() ? { rows: [] } : await loadCampusRanking(ctx.db)),
});

export const getStudentProfileOptions = query({
  args: {},
  handler: async (ctx) => {
    const actor = await requireInvitedCampusActor(ctx);
    const universityId = resolveUniversityId(actor.universityId);
    const { town } = await loadUniversityTownForRead(ctx.db, universityId);
    const universityTowns = (await listUniversityTownsForRead(ctx.db)).filter(
      (candidate) => candidate.universityId === universityId,
    );

    return {
      defaultUniversityId: universityId,
      homeUniversityId: actor.homeUniversityId,
      defaultTown: normalizeTownForRead(town),
      universityTowns,
      disciplineFactions,
      studentStages,
      avatarOptions,
      defaultProfile: defaultStudentProfileInput,
    };
  },
});

export const getCurrentStudentProfile = query({
  args: {
    universityId: v.optional(v.string()),
    ...campusIdentityArgValidators,
  },
  handler: async (ctx, args) => {
    const actor = await requireInvitedCampusActor(ctx, args);

    return await townProfile(ctx.db, actor.tokenIdentifier);
  },
});

export const saveStudentProfile = mutation({
  args: {
    nickname: v.string(),
    avatar: v.string(),
    portraitId: v.optional(v.string()),
    portraitPresetId:v.optional(v.string()),portraitStorageId:v.optional(v.string()),profileRole:v.optional(v.string()),staffRole:v.optional(v.string()),gender:v.optional(v.string()),major:v.optional(v.string()),academicField:v.optional(v.string()),
    entryYear: v.number(),
    studentStage: v.string(),
    universityId: v.string(),
    schoolOrDepartment: v.optional(v.string()),
    residentialCollege: v.optional(v.string()),
    disciplineFaction: v.string(),
    ...campusIdentityArgValidators,
  },
  handler: async (ctx, args) => {
    const actor = await requireInvitedCampusActor(ctx, args);
    const town = await ctx.db
      .query('universityTowns')
      .withIndex('byUniversityId', (q) => q.eq('universityId', actor.universityId))
      .unique();
    if (!town) {
      throw new ConvexError(`Unknown university town: ${actor.universityId}`);
    }

    let profile: StudentProfileFields;
    try {
      profile = validateStudentProfileInput(
        {
          ...args,
          universityId: actor.universityId,
          studentStage: resolveCampusProfileStage((args.profileRole ?? (args.studentStage==='staff'?'faculty_staff':args.studentStage==='alumni'?'alumni':'student')) as CampusAffiliationType, args.studentStage),
        },
        avatarNames,
      );
    } catch (error) {
      throw new ConvexError(error instanceof Error ? error.message : 'Invalid student profile');
    }

    const existing = await townProfile(ctx.db, actor.tokenIdentifier);
    assertCharacterSetupChoices({ ...args, stage: args.studentStage });
    const character = validateCampusProfileInput({...args,homeUniversityId:actor.homeUniversityId,campusId:actor.universityId,affiliationType:actor.affiliationType,stage:profile.studentStage,schoolOrDepartment:profile.schoolOrDepartment,academicField:args.academicField ?? existing?.academicField ?? 'unspecified'});
    await attachPortrait(ctx,actor.tokenIdentifier,character.portraitStorageId,existing?.portraitStorageId);
    const portraitUrl=character.portraitStorageId ? await ctx.storage.getUrl(character.portraitStorageId as Id<'_storage'>) ?? undefined : undefined;
    const characterFields={portraitPresetId:character.portraitPresetId,portraitStorageId:character.portraitStorageId,portraitUrl,profileRole:character.profileRole,staffRole:character.staffRole,gender:character.gender,major:character.major,academicField:character.academicField,disciplineFaction:disciplineFactionForAcademicField(character.academicField)};
    const now = Date.now();
    const identityFields = {
      verifiedEmail: actor.verifiedEmail,
      verifiedEmailDomain: actor.verifiedEmailDomain,
      homeUniversityId: actor.homeUniversityId,
      townId: actor.townId,
      roleVerification: 'self_declared' as const,
      schoolVerification: actor.homeUniversityId === INVITED_GUEST_AFFILIATION_ID
        ? 'not_verified' as const : 'email_verified' as const,
      campusId: actor.universityId,
      affiliationType: actor.affiliationType,
    };

    if (existing) {
      const portraitPatch = characterFields;
      const { universityId: _legacySchoolScope, ...editableProfile } = profile;
      const { campusId: _legacyCampusScope, ...editableIdentity } = identityFields;
      await ctx.db.patch(existing._id, {
        ...editableProfile,
        ...portraitPatch,
        ...editableIdentity,
        updatedAt: now,
      });
      return {
        ...existing,
        ...editableProfile,
        ...portraitPatch,
        ...editableIdentity,
        updatedAt: now,
      };
    }

    const profileId = await ctx.db.insert('studentProfiles', {
      tokenIdentifier: actor.tokenIdentifier,
      ...profile,
      ...identityFields,
      ...characterFields,
      createdAt: now,
      updatedAt: now,
    });

    return await ctx.db.get(profileId);
  },
});

export const listCampusIssues = query({
  args: {
    universityId: v.optional(v.string()),
    ...campusIdentityArgValidators,
  },
  handler: async (ctx, args) => {
    if (isGovernanceRetired()) {
      const actor = await requireInvitedCampusActor(ctx, args);
      requireCampusReadScope(actor.universityId, args.universityId);
      return [];
    }
    const actor = await requireInvitedCampusActor(ctx, args);
    const issues = await ctx.db
      .query('campusIssues')
      .withIndex('byUniversityIdStatus', (q) =>
        q.eq('universityId', actor.universityId).eq('status', 'active'),
      )
      .collect();

    const visibleIssues = issues.filter((issue) => issue.visibility !== 'hidden');
    const issuesWithVotes = await Promise.all(
      sortActiveIssues(visibleIssues).map(async (issue) => {
        const currentVote = await ctx.db
          .query('campusIssueVotes')
          .withIndex('byIssueTokenIdentifier', (q) =>
            q.eq('issueId', issue._id).eq('tokenIdentifier', actor.tokenIdentifier),
          )
          .unique();

        return {
          ...toCampusIssueView(issue, actor.tokenIdentifier),
          currentVote: currentVote?.voteType ?? null,
        };
      }),
    );

    return issuesWithVotes;
  },
});

// Keep the legacy combined query above for cached clients during rollout.
export const listCampusIssueSummaries = query({
  args: {
    universityId: v.optional(v.string()),
    includeArchived: v.optional(v.boolean()),
    ...campusIdentityArgValidators,
  },
  handler: async (ctx, args) => {
    if (isGovernanceRetired()) {
      const actor = await requireInvitedCampusActor(ctx, args);
      requireCampusReadScope(actor.universityId, args.universityId);
      return [];
    }
    const actor = await requireInvitedCampusActor(ctx, args);
    const universityId = requireCampusReadScope(actor.universityId, args.universityId);
    const issues = await ctx.db
      .query('campusIssues')
      .withIndex('byUniversityIdStatus', (q) =>
        q.eq('universityId', universityId).eq('status', 'active'),
      )
      .collect();
    const archived = args.includeArchived
      ? (
          await Promise.all(
            (['council', 'resolved'] as const).map((status) =>
              ctx.db
                .query('campusIssues')
                .withIndex('byUniversityIdStatus', (q) =>
                  q.eq('universityId', universityId).eq('status', status),
                )
                .order('desc')
                .take(30),
            ),
          )
        )
          .flat()
          .filter(isVisibleIssue)
          .sort((a, b) => b.createdAt - a.createdAt)
      : [];
    return [...sortActiveIssues(issues.filter(isVisibleIssue)), ...archived].map((issue) => ({
      _id: issue._id,
      title: issue.title,
      description: issue.description,
      category: issue.category,
      authorNickname: issue.authorNickname,
      authorDisciplineFaction: issue.authorDisciplineFaction,
      sponsorNpcName: issue.sponsorNpcName,
      sponsorNpcRole: issue.sponsorNpcRole,
      supportCount: issue.supportCount,
      opposeCount: issue.opposeCount,
      commentCount: issue.commentCount ?? 0,
      status: issue.status,
    }));
  },
});

export const listMyCampusIssueVotes = query({
  args: {
    universityId: v.optional(v.string()),
    issueIds: v.array(v.id('campusIssues')),
    ...campusIdentityArgValidators,
  },
  handler: async (ctx, args) => {
    if (isGovernanceRetired()) {
      const actor = await requireInvitedCampusActor(ctx, args);
      requireCampusReadScope(actor.universityId, args.universityId);
      return [];
    }
    const actor = await requireInvitedCampusActor(ctx, args);
    const universityId = requireCampusReadScope(actor.universityId, args.universityId);
    // Exact per-user index ranges: another student's vote does not invalidate this query.
    // Do not read issue documents here, since their shared counters change on every vote.
    const votes = await Promise.all(
      [...new Set(args.issueIds)].map((issueId) =>
        ctx.db
          .query('campusIssueVotes')
          .withIndex('byIssueTokenIdentifier', (q) =>
            q.eq('issueId', issueId).eq('tokenIdentifier', actor.tokenIdentifier),
          )
          .unique(),
      ),
    );
    return votes.flatMap((vote) =>
      vote?.universityId === universityId
        ? [{ issueId: vote.issueId, voteType: vote.voteType }]
        : [],
    );
  },
});

export const getMyActiveCampusIssue = query({
  args: {
    universityId: v.optional(v.string()),
    ...campusIdentityArgValidators,
  },
  handler: async (ctx, args) => {
    if (isGovernanceRetired()) {
      const actor = await requireInvitedCampusActor(ctx, args);
      requireCampusReadScope(actor.universityId, args.universityId);
      return null;
    }
    const actor = await requireInvitedCampusActor(ctx, args);
    const universityId = requireCampusReadScope(actor.universityId, args.universityId);
    const issues = await ctx.db
      .query('campusIssues')
      .withIndex('byAuthorTokenIdentifier', (q) =>
        q.eq('authorTokenIdentifier', actor.tokenIdentifier),
      )
      .collect();
    const issue = sortActiveIssues(
      issues.filter(
        (candidate) =>
          candidate.universityId === universityId &&
          candidate.status === 'active' &&
          isVisibleIssue(candidate),
      ),
    )[0];
    return issue ? { _id: issue._id, title: issue.title } : null;
  },
});

export const createCampusIssue = mutation({
  args: {
    universityId: v.optional(v.string()),
    title: v.string(),
    description: v.string(),
    category: v.string(),
    sourceSessionId: v.optional(v.id('campusNpcChatSessions')),
    sourceDraftId: v.optional(v.id('campusProposalDrafts')),
    requestId: v.optional(v.string()),
    language: v.optional(v.union(v.literal('zh'), v.literal('en'))),
    ...campusIdentityArgValidators,
  },
  handler: async (ctx, args) => {
    assertGovernanceActive();
    const actor = await requireInvitedCampusActor(ctx, args);
    const universityId = actor.universityId;
    const privateDraft = args.sourceDraftId ? await ctx.db.get(args.sourceDraftId) : null;
    if (
      args.sourceDraftId &&
      (!privateDraft ||
        privateDraft.studentToken !== actor.tokenIdentifier ||
        privateDraft.universityId !== universityId ||
        (args.sourceSessionId && privateDraft.sessionId !== args.sourceSessionId))
    )
      throw new ConvexError('Draft not found.');
    if (privateDraft?.issueId) {
      const previous = await ctx.db.get(privateDraft.issueId);
      return previous ? toCampusIssueView(previous, actor.tokenIdentifier) : null;
    }
    if (privateDraft && privateDraft.status !== 'draft')
      throw new ConvexError('This draft has been dismissed.');
    const sourceSessionId = privateDraft?.sessionId ?? args.sourceSessionId;
    const sourceSession = sourceSessionId ? await ctx.db.get(sourceSessionId) : null;
    if (
      sourceSessionId &&
      (!sourceSession ||
        sourceSession.studentToken !== actor.tokenIdentifier ||
        sourceSession.universityId !== universityId)
    )
      throw new ConvexError('Conversation not found.');
    if (sourceSession && !privateDraft) {
      const completedTurns = await ctx.db
        .query('campusNpcChatTurns')
        .withIndex('sessionStatus', (q) =>
          q.eq('sessionId', sourceSession._id).eq('status', 'completed'),
        )
        .collect();
      if (
        !completedTurns.some(
          (turn) => turn.studentMessageId && turn.npcMessageId && turn.reply?.trim(),
        )
      )
        throw new ConvexError(
          'Complete at least one exchange before publishing this conversation as an issue.',
        );
      const existing = await ctx.db
        .query('campusIssues')
        .withIndex('bySourceSessionId', (q) => q.eq('sourceSessionId', sourceSession._id))
        .first();
      if (existing) return toCampusIssueView(existing, actor.tokenIdentifier);
    }
    if (!sourceSession && (!args.requestId?.trim() || args.requestId.length > 128))
      throw new ConvexError('A publishing request ID is required.');
    if (args.requestId) {
      if (!args.requestId.trim() || args.requestId.length > 128)
        throw new ConvexError('Invalid publishing request.');
      const previous = await ctx.db
        .query('campusIssues')
        .withIndex('byAuthorRequest', (q) =>
          q
            .eq('authorTokenIdentifier', actor.tokenIdentifier)
            .eq('publishRequestId', args.requestId),
        )
        .unique();
      if (previous) {
        if (
          previous.title !== args.title.trim() ||
          previous.description !== args.description.trim() ||
          previous.category !== (args.category.trim() || 'general') ||
          previous.sourceSessionId !== sourceSessionId ||
          previous.sourceDraftId !== args.sourceDraftId
        )
          throw new ConvexError('This publishing request was already used.');
        return toCampusIssueView(previous, actor.tokenIdentifier);
      }
    }
    const profile = await ctx.db
      .query('studentProfiles')
      .withIndex('byTokenIdentifierUniversityId', (q) =>
        q.eq('tokenIdentifier', actor.tokenIdentifier).eq('universityId', universityId),
      )
      .unique();
    if (!profile) throw new ConvexError('Create a student profile before posting an issue.');
    const sponsor = sourceSession
      ? requireGovernanceNpcForUniversity(universityId, sourceSession.npcRole)
      : undefined;
    const now = Date.now();
    const issue = buildCampusIssueDraft({
      input: validateCampusIssueInput({
        title: args.title,
        description: args.description,
        category: args.category,
        sponsorNpcName: sponsor?.name,
        sponsorNpcRole: sponsor?.role,
        language: privateDraft?.language ?? sourceSession?.preferredLanguage ?? args.language,
      }),
      universityId,
      tokenIdentifier: actor.tokenIdentifier,
      profile,
      now,
    });
    await reserveCampusQuota(ctx, actor, 'issue_publish');
    const issueId = await ctx.db.insert('campusIssues', {
      ...issue,
      sourceSessionId,
      sourceDraftId: privateDraft?._id,
      publishRequestId: args.requestId,
      commentCount: 0,
    });
    if (privateDraft)
      await ctx.db.patch(privateDraft._id, { status: 'published', issueId, updatedAt: now });
    const created = await ctx.db.get(issueId);
    return created ? toCampusIssueView(created, actor.tokenIdentifier) : null;
  },
});

export const voteOnCampusIssue = mutation({
  args: {
    issueId: v.id('campusIssues'),
    voteType: v.union(v.literal('support'), v.literal('oppose')),
    ...campusIdentityArgValidators,
  },
  handler: async (ctx, args) => {
    assertGovernanceActive();
    const actor = await requireInvitedCampusActor(ctx, args);
    const issue = await ctx.db.get(args.issueId);
    if (!issue || issue.universityId !== actor.universityId) {
      throw new ConvexError('Issue not found.');
    }
    if (issue.status !== 'active') {
      throw new ConvexError('This issue is no longer active.');
    }
    if (!isVisibleIssue(issue)) {
      throw new ConvexError('This issue is not available for voting.');
    }

    const profile = await ctx.db
      .query('studentProfiles')
      .withIndex('byTokenIdentifierUniversityId', (q) =>
        q.eq('tokenIdentifier', actor.tokenIdentifier).eq('universityId', actor.universityId),
      )
      .unique();
    if (!profile) {
      throw new ConvexError('Create a student profile before voting.');
    }

    const existingVote = await ctx.db
      .query('campusIssueVotes')
      .withIndex('byIssueTokenIdentifier', (q) =>
        q.eq('issueId', issue._id).eq('tokenIdentifier', actor.tokenIdentifier),
      )
      .unique();
    try {
      assertCanVote(existingVote);
    } catch (error) {
      throw new ConvexError(error instanceof Error ? error.message : 'You have already voted.');
    }

    const voteType: IssueVoteType = issueVoteTypes.includes(args.voteType)
      ? args.voteType
      : 'support';
    const updatedCounts = applyIssueVote(issue, voteType);
    const now = Date.now();
    await ctx.db.insert('campusIssueVotes', {
      universityId: issue.universityId,
      issueId: issue._id,
      tokenIdentifier: actor.tokenIdentifier,
      voterNicknameSnapshot: profile.nickname,
      voteType,
      createdAt: now,
    });
    await ctx.db.patch(issue._id, {
      ...updatedCounts,
      updatedAt: now,
    });

    const updatedIssue = await ctx.db.get(issue._id);
    return updatedIssue ? toCampusIssueView(updatedIssue, actor.tokenIdentifier) : null;
  },
});

export const getLatestDailyCouncil = query({
  args: {
    universityId: v.optional(v.string()),
    ...campusIdentityArgValidators,
  },
  handler: async (ctx, args) => {
    if (isGovernanceRetired()) {
      const actor = await requireInvitedCampusActor(ctx, args);
      requireCampusReadScope(actor.universityId, args.universityId);
      return null;
    }
    const actor = await requireInvitedCampusActor(ctx, args);
    return await loadLatestDailyCouncil(ctx.db, actor.universityId, true);
  },
});

export const getLatestDailyCouncilInternal = internalQuery({
  args: {
    universityId: v.string(),
  },
  handler: async (ctx, args) => {
    if (isGovernanceRetired()) return null;
    return await loadLatestDailyCouncil(ctx.db, resolveUniversityId(args.universityId));
  },
});

export const listCampusNews = query({
  args: {
    universityId: v.optional(v.string()),
    limit: v.optional(v.number()),
    ...campusIdentityArgValidators,
  },
  handler: async (ctx, args) => {
    if (isGovernanceRetired()) {
      const actor = await requireInvitedCampusActor(ctx, args);
      requireCampusReadScope(actor.universityId, args.universityId);
      return [];
    }
    const actor = await requireInvitedCampusActor(ctx, args);
    const limit = Math.max(1, Math.min(args.limit ?? 5, 20));

    return await loadCampusNews(ctx.db, actor.universityId, limit, true);
  },
});

export const listCampusNewsInternal = internalQuery({
  args: {
    universityId: v.string(),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    if (isGovernanceRetired()) return [];
    const limit = Math.max(1, Math.min(args.limit ?? 5, 20));
    return await loadCampusNews(ctx.db, resolveUniversityId(args.universityId), limit);
  },
});

async function loadLatestDailyCouncil(
  db: DatabaseReader,
  universityId: string,
  publicRead = false,
) {
  const town = await db
    .query('universityTowns')
    .withIndex('byUniversityId', (q) => q.eq('universityId', universityId))
    .unique();
  const campusState = await db
    .query('campusStates')
    .withIndex('byUniversityId', (q) => q.eq('universityId', universityId))
    .unique();
  const council = await db
    .query('dailyCouncils')
    .withIndex('byUniversityIdCreatedAt', (q) => q.eq('universityId', universityId))
    .order('desc')
    .first();

  if (!council) {
    return null;
  }

  const statements = await db
    .query('npcStatements')
    .withIndex('byCouncilId', (q) => q.eq('councilId', council._id))
    .collect();
  const decisions = await db
    .query('presidentDecisions')
    .withIndex('byCouncilId', (q) => q.eq('councilId', council._id))
    .collect();
  const policyEffects = await db
    .query('policyEffects')
    .withIndex('byCouncilId', (q) => q.eq('councilId', council._id))
    .collect();
  const newsItems = await db
    .query('campusNews')
    .withIndex('byCouncilId', (q) => q.eq('councilId', council._id))
    .collect();

  const issues = [];
  for (const issueId of council.issueIds) {
    const issue = await db.get(issueId);
    if (!issue || (publicRead && (issue.universityId !== universityId || !isVisibleIssue(issue)))) {
      continue;
    }
    issues.push({
      issue: publicRead ? toCampusIssueView(issue) : issue,
      statements: statements
        .filter((statement) => statement.issueId === issueId)
        .sort((a, b) => a.speakerOrder - b.speakerOrder || a.createdAt - b.createdAt),
      decision:
        decisions
          .filter((decision) => decision.issueId === issueId)
          .sort((a, b) => a.issueOrder - b.issueOrder || a.createdAt - b.createdAt)[0] ?? null,
      policyEffect: normalizePolicyEffectForRead(
        policyEffects
          .filter((effect) => effect.issueId === issueId)
          .sort((a, b) => a.issueOrder - b.issueOrder || a.createdAt - b.createdAt)[0] ?? null,
      ),
      news:
        newsItems
          .filter((news) => news.issueId === issueId)
          .sort((a, b) => a.issueOrder - b.issueOrder || a.createdAt - b.createdAt)[0] ?? null,
    });
  }

  return {
    universityId,
    town: normalizeTownForRead(town),
    campusState: normalizeCampusStateForRead(campusState),
    council: publicRead ? { ...council, issueIds: issues.map(({ issue }) => issue._id) } : council,
    issues,
  };
}

async function loadCampusNews(
  db: DatabaseReader,
  universityId: string,
  limit: number,
  publicRead = false,
) {
  const newsQuery = db
    .query('campusNews')
    .withIndex('byUniversityIdCreatedAt', (q) => q.eq('universityId', universityId))
    .order('desc');
  if (!publicRead) return await newsQuery.take(limit);

  const news: Doc<'campusNews'>[] = [];
  let examined = 0;
  // Bound lookups even when the campus has a long history of hidden content.
  const scanLimit = 100;
  for await (const item of newsQuery) {
    const issue = await db.get(item.issueId);
    if (issue && issue.universityId === universityId && isVisibleIssue(issue)) {
      news.push(item);
    }
    examined += 1;
    if (news.length >= limit || examined >= scanLimit) break;
  }
  return news;
}

function normalizeTownForRead<
  T extends { universityId?: string; launchStatus?: string; initialMetrics?: any } | null,
>(town: T) {
  if (!town) {
    return town;
  }
  const configuredTown = getConfiguredUniversityTownConfig(town.universityId);
  return {
    ...town,
    launchStatus: town.launchStatus ?? configuredTown?.launchStatus,
    initialMetrics: normalizeCampusMetrics(town.initialMetrics),
  };
}

async function listUniversityTownsForRead(db: DatabaseReader) {
  const persistedTowns = await db.query('universityTowns').collect();
  const configuredTowns = listConfiguredUniversityTownConfigs();
  const now = Date.now();

  return configuredTowns.map((config) => {
    const persistedTown =
      persistedTowns.find((town) => town.universityId === config.universityId) ??
      toUniversityTownSeedDocument(config, now);
    return normalizeTownForRead(persistedTown);
  });
}

async function loadCampusRanking(db: DatabaseReader) {
  const towns = await listUniversityTownsForRead(db);
  const campusStates = await db.query('campusStates').collect();
  return buildCampusRanking({ towns, campusStates });
}

function requireCampusReadScope(actorUniversityId: string, requestedUniversityId?: string) {
  const universityId = resolveUniversityId(requestedUniversityId ?? actorUniversityId);
  if (universityId !== actorUniversityId) {
    throw new ConvexError('Campus reads are limited to your verified school.');
  }
  return universityId;
}

async function loadUniversityTownForRead(db: DatabaseReader, universityId: string) {
  const town =
    (await db
      .query('universityTowns')
      .withIndex('byUniversityId', (q) => q.eq('universityId', universityId))
      .unique()) ??
    (() => {
      const config = getConfiguredUniversityTownConfig(universityId);
      return config ? toUniversityTownSeedDocument(config, Date.now()) : null;
    })();
  const campusState = await db
    .query('campusStates')
    .withIndex('byUniversityId', (q) => q.eq('universityId', universityId))
    .unique();

  return {
    town: normalizeTownForRead(town),
    campusState: normalizeCampusStateForRead(campusState),
  };
}

function normalizeCampusStateForRead<T extends Record<string, any> | null>(campusState: T) {
  if (!campusState) {
    return campusState;
  }
  return {
    ...campusState,
    ...normalizeCampusMetrics(campusState),
  };
}

function normalizePolicyEffectForRead<T extends Record<string, any> | null>(policyEffect: T) {
  if (!policyEffect) {
    return policyEffect;
  }
  return {
    ...policyEffect,
    beforeState: normalizeCampusMetrics(policyEffect.beforeState),
    delta: normalizeCampusMetricDelta(policyEffect.delta),
    afterState: normalizeCampusMetrics(policyEffect.afterState),
  };
}
