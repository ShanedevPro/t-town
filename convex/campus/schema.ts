import { npcEmotionValidator } from './npcEmotion';
import { searchResultValidator } from './npcSearch';
import { defineTable } from 'convex/server';
import { v } from 'convex/values';
import { conversationLanguage } from '../util/conversationLanguage';
import { playerId } from '../aiTown/ids';

export const campusMetricFields = {
  academicPrestige: v.optional(v.number()),
  researchPerformance: v.optional(v.number()),
  teachingLearning: v.optional(v.number()),
  graduateOutcomes: v.optional(v.number()),
  globalEngagement: v.optional(v.number()),
  innovationSocialImpact: v.optional(v.number()),
  institutionalCapacity: v.optional(v.number()),
  studentExperience: v.optional(v.number()),
  researchImpact: v.optional(v.number()),
  teachingQuality: v.optional(v.number()),
  studentHappiness: v.optional(v.number()),
  campusPressure: v.optional(v.number()),
  budgetHealth: v.optional(v.number()),
  internationalReputation: v.optional(v.number()),
  disciplineBalance: v.optional(v.number()),
};

export const npcArchetype = v.object({
  role: v.string(),
  governanceDimension: v.string(),
  responsibilities: v.optional(v.array(v.string())),
  boundaries: v.optional(v.array(v.string())),
  issueCategories: v.optional(v.array(v.string())),
  relatedMetrics: v.optional(v.array(v.string())),
  speakingStyle: v.optional(v.string()),
  councilBehavior: v.optional(v.string()),
  typicalQuestion: v.optional(v.string()),
});

export const presidentPersonaCandidate = v.object({
  id: v.string(),
  displayName: v.string(),
  sourceType: v.string(),
  description: v.string(),
  decisionHeuristics: v.array(v.string()),
  speakingStyle: v.string(),
  sourceNotes: v.array(v.string()),
});

export const rankingSourceSnapshot = v.object({
  qsWorldRank2026: v.number(),
  theWorldRank2026: v.number(),
  arwuWorldRank2025: v.number(),
  shanghaiChinaRank2025: v.number(),
  sourceUrls: v.optional(
    v.array(
      v.object({
        label: v.string(),
        url: v.string(),
      }),
    ),
  ),
});

const councilStance = v.union(
  v.literal('strong_support'),
  v.literal('support'),
  v.literal('conditional_support'),
  v.literal('neutral'),
  v.literal('oppose'),
  v.literal('strong_oppose'),
);

const councilAdoptionType = v.union(
  v.literal('full'),
  v.literal('partial'),
  v.literal('pilot'),
  v.literal('delayed'),
  v.literal('rejected'),
);

const dailyCouncilStatus = v.union(
  v.literal('draft'),
  v.literal('assembling'),
  v.literal('completed'),
  v.literal('failed'),
);

const socialIntent = v.union(
  v.literal('friends'),
  v.literal('dating'),
  v.literal('networking'),
  v.literal('buddy'),
);

const socialGender = v.union(
  v.literal('woman'),
  v.literal('man'),
  v.literal('nonbinary'),
  v.literal('prefer_not_to_say'),
);

const socialSignalStatus = v.union(v.literal('active'), v.literal('paused'));
const socialSignalVisibility = v.union(
  v.literal('visible'),
  v.literal('pending_review'),
  v.literal('hidden'),
);
const socialResponseStatus = v.union(
  v.literal('pending'),
  v.literal('accepted'),
  v.literal('declined'),
  v.literal('withdrawn'),
  v.literal('expired'),
);
const socialResponseType = v.union(
  v.literal('me_too'),
  v.literal('question'),
  v.literal('task_invite'),
);
const socialTaskStatus = v.union(
  v.literal('active'),
  v.literal('completed'),
  v.literal('cancelled'),
  v.literal('expired'),
);
const socialTaskSource = v.union(v.literal('response'), v.literal('contact'));
const socialContactDecision = v.union(v.literal('pending'), v.literal('keep'), v.literal('remove'));
const socialContactStatus = v.union(
  v.literal('active'),
  v.literal('removed'),
  v.literal('blocked'),
);
const socialReportStatus = v.union(
  v.literal('pending'),
  v.literal('resolved'),
  v.literal('dismissed'),
);
const socialContactGreetingKey = v.union(
  v.literal('wave_hello'),
  v.literal('good_luck'),
  v.literal('thinking_of_you'),
  v.literal('task_invite'),
);

const socialPostCategory = v.union(
  v.literal('buddy'),
  v.literal('interest'),
  v.literal('career'),
  v.literal('new_friends'),
);

const socialThreadStatus = v.union(
  v.literal('pending'),
  v.literal('active'),
  v.literal('declined'),
  v.literal('withdrawn'),
  v.literal('closed'),
  v.literal('blocked'),
);

const socialMessageVisibility = v.union(v.literal('visible'), v.literal('hidden'));

const discoveryCardSnapshot = v.object({
  signalId: v.id('campusSocialSignals'),
  introduction: v.string(),
  interests: v.array(v.string()),
});

export const campusTables = {
  campusWorldPresence: defineTable({
    worldId: v.id('worlds'),
    universityId: v.string(),
    tokenIdentifier: v.string(),
    lastSeenAt: v.number(),
  })
    .index('byWorldActor', ['worldId', 'tokenIdentifier'])
    .index('byWorldLastSeen', ['worldId', 'lastSeenAt'])
    .index('byTokenIdentifier', ['tokenIdentifier'])
    .index('byLastSeen', ['lastSeenAt']),

  campusProposalDrafts: defineTable({
    universityId: v.string(),
    studentToken: v.string(),
    sessionId: v.id('campusNpcChatSessions'),
    turnId: v.id('campusNpcChatTurns'),
    sourceMessageIds: v.array(v.id('campusNpcChatMessages')),
    sourceExcerpts: v.array(v.object({ author: v.string(), text: v.string() })),
    title: v.string(),
    description: v.string(),
    category: v.string(),
    npcName: v.string(),
    npcRole: v.string(),
    language: v.optional(v.union(v.literal('zh'), v.literal('en'))),
    status: v.union(v.literal('draft'), v.literal('dismissed'), v.literal('published')),
    issueId: v.optional(v.id('campusIssues')),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('bySession', ['sessionId', 'createdAt'])
    .index('byStudent', ['studentToken'])
    .index('byTurn', ['turnId']),

  campusIssueComments: defineTable({
    universityId: v.string(),
    issueId: v.id('campusIssues'),
    authorTokenIdentifier: v.optional(v.string()),
    authorNickname: v.string(),
    avatar: v.string(),
    portraitId: v.optional(v.string()),
    text: v.string(),
    rootCommentId: v.optional(v.id('campusIssueComments')),
    replyToCommentId: v.optional(v.id('campusIssueComments')),
    replyToNickname: v.optional(v.string()),
    requestId: v.string(),
    visibility: v.union(v.literal('visible'), v.literal('deleted'), v.literal('hidden')),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('byIssue', ['issueId', 'createdAt'])
    .index('byAuthorCreatedAt', ['authorTokenIdentifier', 'createdAt'])
    .index('byAuthorRequest', ['authorTokenIdentifier', 'requestId']),

  campusIssueReplyNotices: defineTable({
    universityId: v.string(),
    recipientToken: v.string(),
    issueId: v.id('campusIssues'),
    commentId: v.id('campusIssueComments'),
    createdAt: v.number(),
    readAt: v.optional(v.number()),
  })
    .index('byRecipientRead', ['recipientToken', 'readAt'])
    .index('byRecipientIssue', ['recipientToken', 'issueId', 'readAt'])
    .index('byComment', ['commentId']),

  campusIssueCommentReports: defineTable({
    universityId: v.string(),
    issueId: v.id('campusIssues'),
    commentId: v.id('campusIssueComments'),
    reporterToken: v.optional(v.string()),
    reason: v.string(),
    status: v.union(v.literal('pending'), v.literal('resolved')),
    createdAt: v.number(),
  })
    .index('byCampusStatus', ['universityId', 'status', 'createdAt'])
    .index('byReporterComment', ['reporterToken', 'commentId'])
    .index('byReporterCreatedAt', ['reporterToken', 'createdAt'])
    .index('byComment', ['commentId']),

  campusAccountDeletionJobs: defineTable({
    clerkUserId: v.string(),
    tokenIdentifier: v.string(),
    email: v.string(),
    // Optional for jobs created before campus-scoped retry authorization was added.
    // Legacy jobs derive the same value from their immutable email snapshot.
    universityId: v.optional(v.string()),
    nicknameSnapshot: v.string(),
    status: v.union(
      v.literal('prepared'),
      v.literal('canceled'),
      v.literal('processing'),
      v.literal('failed'),
    ),
    phase: v.union(
      v.literal('coreIdentity'),
      v.literal('worlds'),
      v.literal('archivedPlayers'),
      v.literal('inputs'),
      v.literal('privateChats'),
      v.literal('social'),
      v.literal('requests'),
      v.literal('quotas'),
      v.literal('votes'),
      v.literal('issues'),
      v.literal('adminRecords'),
      v.literal('profiles'),
      v.literal('invite'),
    ),
    currentSessionId: v.optional(v.id('campusNpcChatSessions')),
    currentSocialThreadId: v.optional(v.id('campusSocialThreads')),
    worldScanCursor: v.optional(v.string()),
    // Optional for older jobs; completed before email-bearing identity is removed.
    betaAccessAuditCursor: v.optional(v.string()),
    // playerIds is retained for safe compatibility with deletion jobs created
    // before world-scoped player references were introduced. Never use it for
    // destructive lookups because player IDs are only unique within a world.
    playerIds: v.array(v.string()),
    playerRefs: v.optional(
      v.array(
        v.object({
          worldId: v.id('worlds'),
          playerId: v.string(),
        }),
      ),
    ),
    retryCount: v.number(),
    failureCode: v.optional(v.string()),
    requestedAt: v.number(),
    canceledAt: v.optional(v.number()),
    clerkDeletedAt: v.optional(v.number()),
    updatedAt: v.number(),
  })
    .index('byClerkUserId', ['clerkUserId'])
    .index('byTokenIdentifier', ['tokenIdentifier'])
    .index('byStatusUpdatedAt', ['status', 'updatedAt']),

  campusBetaInvites: defineTable({
    email: v.string(),
    universityId: v.string(),
    status: v.union(
      v.literal('invited'),
      v.literal('used'),
      v.literal('expired'),
      v.literal('revoked'),
    ),
    tokenIdentifier: v.optional(v.string()),
    invitedBy: v.string(),
    applicationId: v.optional(v.id('campusBetaApplications')),
    cohort: v.optional(v.string()),
    expiresAt: v.optional(v.number()),
    sentAt: v.optional(v.number()),
    emailGeneration: v.optional(v.number()),
    emailQueuedGeneration: v.optional(v.number()),
    revokedBy: v.optional(v.string()),
    usedAt: v.optional(v.number()),
    expiredAt: v.optional(v.number()),
    revokedAt: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('byEmail', ['email'])
    .index('byUniversity', ['universityId'])
    .index('byStatus', ['status'])
    .index('byUniversityStatus', ['universityId', 'status'])
    .index('byTokenIdentifier', ['tokenIdentifier'])
    .index('byInvitedBy', ['invitedBy'])
    .index('byRevokedBy', ['revokedBy']),

  campusBetaApplications: defineTable({
    email: v.string(),
    applicantTokenIdentifier: v.optional(v.string()),
    universityId: v.string(),
    affiliationType: v.string(),
    departmentStage: v.optional(v.string()),
    motivation: v.string(),
    featureInterests: v.array(v.string()),
    wechatId: v.optional(v.string()),
    participationIntent: v.optional(v.union(v.literal('yes'), v.literal('unsure'))),
    availability: v.optional(v.string()),
    feedbackCommitment: v.optional(v.boolean()),
    discoverySource: v.optional(v.string()),
    discoverySourceOther: v.optional(v.string()),
    featureInterestOther: v.optional(v.string()),
    privacyConsentVersion: v.string(),
    cohort: v.optional(v.string()),
    status: v.union(
      v.literal('submitted'),
      v.literal('shortlisted'),
      v.literal('approved'),
      v.literal('not_selected'),
      v.literal('withdrawn'),
    ),
    internalNote: v.optional(v.string()),
    reviewedBy: v.optional(v.string()),
    reviewedAt: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('byEmail', ['email'])
    .index('byApplicantTokenIdentifier', ['applicantTokenIdentifier'])
    .index('byStatus', ['status'])
    .index('byUniversity', ['universityId'])
    .index('byUniversityStatus', ['universityId', 'status'])
    .index('byCohort', ['cohort'])
    .index('byCohortStatus', ['cohort', 'status'])
    .index('byCohortUniversity', ['cohort', 'universityId'])
    .index('byCohortUniversityStatus', ['cohort', 'universityId', 'status'])
    .index('byReviewedBy', ['reviewedBy'])
    .index('byCreatedAt', ['createdAt']),

  campusBetaSettings: defineTable({
    key: v.string(),
    applicationsOpen: v.boolean(),
    applicationRequired: v.optional(v.boolean()),
    invitationLimitEnabled: v.optional(v.boolean()),
    waitlistOpen: v.optional(v.boolean()),
    currentCohort: v.string(),
    totalCapacity: v.number(),
    thuCapacity: v.number(),
    pkuCapacity: v.number(),
    inviteTtlDays: v.number(),
    privacyConsentVersion: v.string(),
    updatedBy: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('byKey', ['key'])
    .index('byUpdatedBy', ['updatedBy']),

  campusBetaApplicationRateLimits: defineTable({
    keyHash: v.string(),
    windowStartedAt: v.number(),
    count: v.number(),
    updatedAt: v.number(),
  })
    .index('byKeyHash', ['keyHash'])
    .index('byUpdatedAt', ['updatedAt']),

  universityTowns: defineTable({
    universityId: v.string(),
    displayName: v.string(),
    shortName: v.string(),
    launchStatus: v.optional(v.string()),
    firstNameInitial: v.string(),
    lastNameInitial: v.string(),
    themeColor: v.string(),
    cultureProfile: v.string(),
    strengths: v.array(v.string()),
    weaknesses: v.array(v.string()),
    initialMetrics: v.object(campusMetricFields),
    aliases: v.optional(v.array(v.string())),
    metricSeedMethod: v.optional(v.string()),
    rankingSources: v.optional(rankingSourceSnapshot),
    npcArchetypes: v.array(npcArchetype),
    activePresidentPersonaId: v.optional(v.string()),
    presidentPersonaCandidates: v.optional(v.array(presidentPersonaCandidate)),
    createdAt: v.number(),
    updatedAt: v.number(),
  }).index('byUniversityId', ['universityId']),

  campusStates: defineTable({
    universityId: v.string(),
    ...campusMetricFields,
    updatedAt: v.number(),
  }).index('byUniversityId', ['universityId']),

  studentProfiles: defineTable({
    townId: v.optional(v.literal('ttown')),
    roleVerification: v.optional(v.literal('self_declared')),
    schoolVerification: v.optional(v.union(v.literal('email_verified'), v.literal('not_verified'))),
    tokenIdentifier: v.string(),
    universityId: v.string(),
    nickname: v.string(),
    avatar: v.string(),
    portraitId: v.optional(v.string()),
    portraitPresetId: v.optional(v.string()),
    portraitStorageId: v.optional(v.string()),
    portraitUrl: v.optional(v.string()),
    profileRole: v.optional(v.string()),
    staffRole: v.optional(v.string()),
    gender: v.optional(v.string()),
    entryYear: v.number(),
    studentStage: v.string(),
    schoolOrDepartment: v.string(),
    residentialCollege: v.string(),
    disciplineFaction: v.string(),
    verifiedEmail: v.optional(v.string()),
    verifiedEmailDomain: v.optional(v.string()),
    homeUniversityId: v.optional(v.string()),
    campusId: v.optional(v.union(v.string(), v.null())),
    affiliationType: v.optional(v.string()),
    stage: v.optional(v.string()),
    major: v.optional(v.string()),
    academicField: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('byTokenIdentifier', ['tokenIdentifier'])
    .index('byTokenIdentifierUniversityId', ['tokenIdentifier', 'universityId'])
    .index('byUniversityId', ['universityId']),

  // One row per account, reused for the legacy "request a campus" record and for
  // the waitlist form. Legacy rows keep their original fields and status.
  campusRequests: defineTable({
    tokenIdentifier: v.string(),
    verifiedEmail: v.string(),
    verifiedEmailDomain: v.string(),
    homeUniversityId: v.string(),
    status: v.union(
      v.literal('requested'),
      v.literal('waitlisted'),
      v.literal('completed'),
      v.literal('withdrawn'),
    ),
    schoolName: v.optional(v.string()),
    schoolVerification: v.optional(
      v.union(v.literal('recognized'), v.literal('pending'), v.literal('verified')),
    ),
    motivation: v.optional(v.string()),
    featureInterests: v.optional(v.array(v.string())),
    featureInterestOther: v.optional(v.string()),
    wechatId: v.optional(v.string()),
    discoverySource: v.optional(v.string()),
    discoverySourceOther: v.optional(v.string()),
    privacyConsentVersion: v.optional(v.string()),
    internalNote: v.optional(v.string()),
    reviewedBy: v.optional(v.string()),
    reviewedAt: v.optional(v.number()),
    withdrawnAt: v.optional(v.number()),
    // Per-account submission window; kept on the row so one mutation stays atomic.
    rateWindowStartedAt: v.optional(v.number()),
    rateWindowCount: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('byTokenIdentifier', ['tokenIdentifier'])
    .index('byHomeUniversityId', ['homeUniversityId'])
    .index('byVerifiedEmail', ['verifiedEmail']),

  campusIssues: defineTable({
    universityId: v.string(),
    title: v.string(),
    description: v.string(),
    category: v.string(),
    authorTokenIdentifier: v.optional(v.string()),
    authorPlayerId: v.optional(v.string()),
    authorNickname: v.string(),
    authorSchoolOrDepartment: v.string(),
    authorResidentialCollege: v.string(),
    authorDisciplineFaction: v.string(),
    sponsorNpcName: v.optional(v.string()),
    sponsorNpcRole: v.optional(v.string()),
    sourceConversationId: v.optional(v.string()),
    sourceSessionId: v.optional(v.id('campusNpcChatSessions')),
    sourceDraftId: v.optional(v.id('campusProposalDrafts')),
    publishRequestId: v.optional(v.string()),
    commentCount: v.optional(v.number()),
    language: v.optional(conversationLanguage),
    supportCount: v.number(),
    opposeCount: v.number(),
    status: v.union(v.literal('active'), v.literal('council'), v.literal('resolved')),
    visibility: v.optional(v.union(v.literal('visible'), v.literal('hidden'))),
    hiddenAt: v.optional(v.number()),
    hiddenBy: v.optional(v.string()),
    hiddenReason: v.optional(v.string()),
    restoredAt: v.optional(v.number()),
    restoredBy: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('byUniversityId', ['universityId'])
    .index('byUniversityIdStatus', ['universityId', 'status'])
    .index('byAuthorTokenIdentifier', ['authorTokenIdentifier'])
    .index('bySourceSessionId', ['sourceSessionId'])
    .index('byAuthorRequest', ['authorTokenIdentifier', 'publishRequestId'])
    .index('byHiddenBy', ['hiddenBy'])
    .index('byRestoredBy', ['restoredBy']),

  campusIssueVotes: defineTable({
    universityId: v.string(),
    issueId: v.id('campusIssues'),
    tokenIdentifier: v.optional(v.string()),
    voterNicknameSnapshot: v.optional(v.string()),
    voteType: v.union(v.literal('support'), v.literal('oppose')),
    createdAt: v.number(),
  })
    .index('byUniversityId', ['universityId'])
    .index('byIssueTokenIdentifier', ['issueId', 'tokenIdentifier'])
    .index('byTokenIdentifier', ['tokenIdentifier'])
    .index('byIssueId', ['issueId']),

  campusUserDailyQuotas: defineTable({
    universityId: v.string(),
    tokenIdentifier: v.string(),
    dateKey: v.string(),
    issuePublishAttempts: v.number(),
    issueDraftAttempts: v.number(),
    chatMessageAttempts: v.number(),
    lastChatMessageAt: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('byUserDay', ['universityId', 'tokenIdentifier', 'dateKey'])
    .index('byTokenIdentifier', ['tokenIdentifier'])
    .index('byUniversityDay', ['universityId', 'dateKey']),

  campusAdminAuditLogs: defineTable({
    universityId: v.string(),
    adminTokenIdentifier: v.string(),
    adminEmail: v.string(),
    action: v.string(),
    targetTable: v.string(),
    targetId: v.string(),
    reason: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index('byAdminTokenIdentifier', ['adminTokenIdentifier'])
    .index('byUniversityId', ['universityId'])
    .index('byUniversityCreatedAt', ['universityId', 'createdAt'])
    .index('byTargetTableCreatedAt', ['targetTable', 'createdAt']),

  // Social eligibility remains private. Reads only project the fields deliberately
  // chosen for a public signal; date of birth and gender preferences never leave this table.
  campusSocialProfiles: defineTable({
    townId: v.optional(v.literal('ttown')),
    tokenIdentifier: v.string(),
    universityId: v.string(),
    allianceId: v.string(),
    // Legacy 18+ profile fields remain optional so the simplified campus board
    // can use verified student identity without collecting age or dating data.
    birthMonth: v.optional(v.number()),
    birthYear: v.optional(v.number()),
    adultConfirmed: v.optional(v.boolean()),
    gender: v.optional(socialGender),
    datingGenderPreferences: v.optional(v.array(socialGender)),
    interests: v.optional(v.array(v.string())),
    academicField: v.optional(v.string()),
    hometown: v.optional(v.string()),
    socialBannedAt: v.optional(v.number()),
    socialBannedBy: v.optional(v.string()),
    socialBanReason: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('byTokenIdentifierUniversityId', ['tokenIdentifier', 'universityId'])
    .index('byTokenIdentifier', ['tokenIdentifier'])
    .index('byAllianceTokenIdentifier', ['allianceId', 'tokenIdentifier'])
    .index('bySocialBannedBy', ['socialBannedBy']),

  // Version 2 uses one durable row per owner for the simplified campus card.
  // The owner/intent index remains for compatibility with legacy beta signals.
  campusSocialSignals: defineTable({
    homeUniversityId: v.optional(v.string()),
    townId: v.optional(v.literal('ttown')),
    allianceId: v.string(),
    universityId: v.string(),
    ownerTokenIdentifier: v.string(),
    intent: socialIntent,
    promptKey: v.string(),
    promptAnswer: v.string(),
    displayGender: v.boolean(),
    displayHometown: v.boolean(),
    // schemaVersion 2 rows are the simplified public cards. Legacy rows remain
    // readable by the former beta flow but are excluded from the new board.
    schemaVersion: v.optional(v.number()),
    publishedAt: v.optional(v.number()),
    deletedAt: v.optional(v.number()),
    category: v.optional(socialPostCategory),
    title: v.optional(v.string()),
    body: v.optional(v.string()),
    tags: v.optional(v.array(v.string())),
    availability: v.optional(v.string()),
    status: socialSignalStatus,
    visibility: socialSignalVisibility,
    moderationReason: v.optional(v.string()),
    hiddenAt: v.optional(v.number()),
    hiddenBy: v.optional(v.string()),
    expiresAt: v.number(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('byOwnerIntent', ['ownerTokenIdentifier', 'intent'])
    .index('byOwner', ['ownerTokenIdentifier'])
    .index('byAllianceStatus', ['allianceId', 'status'])
    .index('byDiscovery', ['allianceId', 'schemaVersion', 'status', 'updatedAt'])
    .index('byTownVisibility', ['townId', 'visibility'])
    .index('byUniversityVisibility', ['universityId', 'visibility'])
    .index('byHiddenBy', ['hiddenBy']),

  campusSocialThreads: defineTable({
    townId: v.optional(v.literal('ttown')),
    allianceId: v.string(),
    requesterUniversityId: v.string(),
    ownerUniversityId: v.string(),
    signalId: v.id('campusSocialSignals'),
    requesterTokenIdentifier: v.string(),
    ownerTokenIdentifier: v.string(),
    status: socialThreadStatus,
    pairKey: v.optional(v.string()),
    requestId: v.optional(v.string()),
    requesterCard: v.optional(discoveryCardSnapshot),
    ownerCard: v.optional(discoveryCardSnapshot),
    greetingMessageId: v.optional(v.id('campusSocialMessages')),
    requestUpdatedAt: v.optional(v.number()),
    requesterResponseReadAt: v.optional(v.number()),
    ownerResponseReadAt: v.optional(v.number()),
    lastSenderTokenIdentifier: v.optional(v.string()),
    requesterLastReadAt: v.optional(v.number()),
    ownerLastReadAt: v.optional(v.number()),
    lastMessageAt: v.number(),
    expiresAt: v.number(),
    resolvedAt: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('bySignalRequester', ['signalId', 'requesterTokenIdentifier'])
    .index('byPair', ['pairKey'])
    .index('byRequestId', ['requesterTokenIdentifier', 'requestId'])
    .index('byRequester', ['requesterTokenIdentifier'])
    .index('byOwner', ['ownerTokenIdentifier'])
    .index('byOwnerStatus', ['ownerTokenIdentifier', 'status'])
    .index('byAllianceLastMessage', ['allianceId', 'lastMessageAt']),

  campusSocialMessages: defineTable({
    townId: v.optional(v.literal('ttown')),
    allianceId: v.string(),
    threadId: v.id('campusSocialThreads'),
    senderTokenIdentifier: v.string(),
    body: v.string(),
    requestId: v.optional(v.string()),
    visibility: socialMessageVisibility,
    moderationReason: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index('byThreadCreatedAt', ['threadId', 'createdAt'])
    .index('byThreadSenderCreatedAt', ['threadId', 'senderTokenIdentifier', 'createdAt'])
    .index('byRequestId', ['threadId', 'senderTokenIdentifier', 'requestId'])
    .index('bySenderCreatedAt', ['senderTokenIdentifier', 'createdAt']),

  campusSocialSkips: defineTable({
    townId: v.optional(v.literal('ttown')),
    actorTokenIdentifier: v.string(),
    targetTokenIdentifier: v.string(),
    signalId: v.id('campusSocialSignals'),
    createdAt: v.number(),
    expiresAt: v.number(),
  })
    .index('byActorSignal', ['actorTokenIdentifier', 'signalId'])
    .index('byActorCreated', ['actorTokenIdentifier', 'createdAt'])
    .index('byTarget', ['targetTokenIdentifier']),

  campusSocialResponses: defineTable({
    townId: v.optional(v.literal('ttown')),
    allianceId: v.string(),
    universityId: v.string(),
    signalId: v.id('campusSocialSignals'),
    intent: socialIntent,
    fromTokenIdentifier: v.string(),
    toTokenIdentifier: v.string(),
    responseType: socialResponseType,
    greetingKey: v.string(),
    question: v.optional(v.string()),
    status: socialResponseStatus,
    expiresAt: v.number(),
    resolvedAt: v.optional(v.number()),
    taskId: v.optional(v.id('campusSocialTasks')),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('bySignalFrom', ['signalId', 'fromTokenIdentifier'])
    .index('byRecipientStatus', ['toTokenIdentifier', 'status'])
    .index('bySenderStatus', ['fromTokenIdentifier', 'status'])
    .index('byRecipient', ['toTokenIdentifier'])
    .index('bySender', ['fromTokenIdentifier']),

  campusSocialTasks: defineTable({
    townId: v.optional(v.literal('ttown')),
    allianceId: v.string(),
    responseId: v.optional(v.id('campusSocialResponses')),
    source: v.optional(socialTaskSource),
    initiatorTokenIdentifier: v.string(),
    participantTokenIdentifier: v.string(),
    landmark: v.string(),
    status: socialTaskStatus,
    initiatorLandmarkChoice: v.optional(v.string()),
    participantLandmarkChoice: v.optional(v.string()),
    initiatorMomentChoice: v.optional(v.string()),
    participantMomentChoice: v.optional(v.string()),
    initiatorExpression: v.optional(v.string()),
    participantExpression: v.optional(v.string()),
    initiatorCompletedAt: v.optional(v.number()),
    participantCompletedAt: v.optional(v.number()),
    initiatorContactDecision: socialContactDecision,
    participantContactDecision: socialContactDecision,
    contactId: v.optional(v.id('campusSocialContacts')),
    expiresAt: v.number(),
    completedAt: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('byResponseId', ['responseId'])
    .index('byContactStatus', ['contactId', 'status'])
    .index('byInitiator', ['initiatorTokenIdentifier'])
    .index('byParticipant', ['participantTokenIdentifier']),

  campusSocialContacts: defineTable({
    townId: v.optional(v.literal('ttown')),
    allianceId: v.string(),
    pairKey: v.string(),
    firstTokenIdentifier: v.string(),
    secondTokenIdentifier: v.string(),
    status: socialContactStatus,
    sourceTaskId: v.id('campusSocialTasks'),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('byPair', ['allianceId', 'pairKey'])
    .index('byFirst', ['firstTokenIdentifier'])
    .index('bySecond', ['secondTokenIdentifier']),

  campusSocialContactGreetings: defineTable({
    townId: v.optional(v.literal('ttown')),
    allianceId: v.string(),
    contactId: v.id('campusSocialContacts'),
    fromTokenIdentifier: v.string(),
    toTokenIdentifier: v.string(),
    greetingKey: socialContactGreetingKey,
    createdAt: v.number(),
  })
    .index('byContactCreatedAt', ['contactId', 'createdAt'])
    .index('byRecipientCreatedAt', ['toTokenIdentifier', 'createdAt'])
    .index('bySenderCreatedAt', ['fromTokenIdentifier', 'createdAt']),

  campusSocialBlocks: defineTable({
    townId: v.optional(v.literal('ttown')),
    allianceId: v.string(),
    universityId: v.string(),
    blockerTokenIdentifier: v.string(),
    blockedTokenIdentifier: v.string(),
    createdAt: v.number(),
  })
    .index('byBlockerBlocked', ['blockerTokenIdentifier', 'blockedTokenIdentifier'])
    .index('byBlocker', ['blockerTokenIdentifier'])
    .index('byBlocked', ['blockedTokenIdentifier']),

  campusSocialReports: defineTable({
    townId: v.optional(v.literal('ttown')),
    allianceId: v.string(),
    reporterUniversityId: v.string(),
    reporterTokenIdentifier: v.string(),
    targetUniversityId: v.string(),
    targetOwnerTokenIdentifier: v.string(),
    targetTable: v.string(),
    targetId: v.string(),
    targetSnapshot: v.optional(v.string()),
    reason: v.string(),
    details: v.optional(v.string()),
    status: socialReportStatus,
    reviewedBy: v.optional(v.string()),
    reviewedAt: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('byReporterTarget', ['reporterTokenIdentifier', 'targetTable', 'targetId'])
    .index('byReporter', ['reporterTokenIdentifier'])
    .index('byTarget', ['targetTable', 'targetId'])
    .index('byTargetOwner', ['targetOwnerTokenIdentifier'])
    .index('byTownStatus', ['townId', 'status'])
    .index('byTargetUniversityStatus', ['targetUniversityId', 'status'])
    .index('byStatusCreatedAt', ['status', 'createdAt'])
    .index('byReviewedBy', ['reviewedBy']),

  campusSocialAuditLogs: defineTable({
    townId: v.optional(v.literal('ttown')),
    allianceId: v.string(),
    universityId: v.string(),
    actorTokenIdentifier: v.string(),
    action: v.string(),
    targetTable: v.string(),
    targetId: v.string(),
    targetOwnerTokenIdentifier: v.optional(v.string()),
    reason: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index('byUniversityCreatedAt', ['universityId', 'createdAt'])
    .index('byActor', ['actorTokenIdentifier'])
    .index('byTargetOwner', ['targetOwnerTokenIdentifier'])
    .index('byTarget', ['targetTable', 'targetId']),

  campusSocialDailyLimits: defineTable({
    townId: v.optional(v.literal('ttown')),
    allianceId: v.string(),
    tokenIdentifier: v.string(),
    dateKey: v.string(),
    signalUpdateAttempts: v.number(),
    responseAttempts: v.number(),
    discoverySkipAttempts: v.optional(v.number()),
    reportAttempts: v.number(),
    // Optional for existing beta rate-limit rows created before contact follow-ups.
    contactTaskAttempts: v.optional(v.number()),
    presetGreetingAttempts: v.optional(v.number()),
    messageAttempts: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('byActorDay', ['allianceId', 'tokenIdentifier', 'dateKey'])
    .index('byTokenIdentifier', ['tokenIdentifier'])
    .index('byActor', ['allianceId', 'tokenIdentifier']),

  dailyCouncils: defineTable({
    universityId: v.string(),
    dateKey: v.string(),
    issueIds: v.array(v.id('campusIssues')),
    status: dailyCouncilStatus,
    createdAt: v.number(),
    completedAt: v.optional(v.number()),
    failedAt: v.optional(v.number()),
    failureStage: v.optional(v.string()),
    failureMessage: v.optional(v.string()),
    retryCount: v.optional(v.number()),
    lastRetriedAt: v.optional(v.number()),
  })
    .index('byUniversityId', ['universityId'])
    .index('byUniversityIdDateKey', ['universityId', 'dateKey'])
    .index('byUniversityIdCreatedAt', ['universityId', 'createdAt']),

  npcStatements: defineTable({
    universityId: v.string(),
    councilId: v.id('dailyCouncils'),
    issueId: v.id('campusIssues'),
    speakerOrder: v.number(),
    npcRole: v.string(),
    npcName: v.string(),
    stance: councilStance,
    statement: v.string(),
    condition: v.string(),
    concern: v.string(),
    createdAt: v.number(),
  })
    .index('byUniversityId', ['universityId'])
    .index('byCouncilId', ['councilId'])
    .index('byIssueId', ['issueId']),

  presidentDecisions: defineTable({
    universityId: v.string(),
    councilId: v.id('dailyCouncils'),
    issueId: v.id('campusIssues'),
    issueOrder: v.number(),
    policyName: v.string(),
    adoptionType: councilAdoptionType,
    reason: v.string(),
    summary: v.string(),
    createdAt: v.number(),
  })
    .index('byUniversityId', ['universityId'])
    .index('byCouncilId', ['councilId'])
    .index('byIssueId', ['issueId']),

  policyEffects: defineTable({
    universityId: v.string(),
    councilId: v.id('dailyCouncils'),
    decisionId: v.id('presidentDecisions'),
    issueId: v.id('campusIssues'),
    issueOrder: v.number(),
    beforeState: v.object(campusMetricFields),
    delta: v.object(campusMetricFields),
    afterState: v.object(campusMetricFields),
    createdAt: v.number(),
  })
    .index('byUniversityId', ['universityId'])
    .index('byCouncilId', ['councilId'])
    .index('byDecisionId', ['decisionId'])
    .index('byIssueId', ['issueId']),

  campusNews: defineTable({
    universityId: v.string(),
    councilId: v.id('dailyCouncils'),
    issueId: v.id('campusIssues'),
    decisionId: v.id('presidentDecisions'),
    issueOrder: v.number(),
    title: v.string(),
    body: v.string(),
    language: v.optional(conversationLanguage),
    createdAt: v.number(),
  })
    .index('byUniversityId', ['universityId'])
    .index('byUniversityIdCreatedAt', ['universityId', 'createdAt'])
    .index('byCouncilId', ['councilId'])
    .index('byDecisionId', ['decisionId']),

  campusNpcMemories: defineTable({
    notebookText: v.optional(v.string()),
    universityId: v.string(),
    studentToken: v.string(),
    npcRole: v.string(),
    notes: v.object({
      name: v.string(),
      interest: v.string(),
      topic: v.string(),
      shared: v.string(),
    }),
    provenance: v.literal('student_edited'),
    updatedAt: v.number(),
  })
    .index('ownerNpc', ['universityId', 'studentToken', 'npcRole'])
    .index('byStudentToken', ['studentToken']),

  campusNpcSearchCache: defineTable({
    key: v.string(),
    result: searchResultValidator,
    expiresAt: v.number(),
  }).index('key', ['key']),

  campusNpcChatSessions: defineTable({
    townId: v.optional(v.literal('ttown')),
    worldId: v.id('worlds'),
    universityId: v.string(),
    studentToken: v.string(),
    npcRole: v.string(),
    targetPlayerId: v.optional(playerId),
    preferredLanguage: v.optional(v.union(v.literal('en'), v.literal('zh'))),
    status: v.union(v.literal('active'), v.literal('ended')),
    createdAt: v.number(),
    updatedAt: v.number(),
    endedAt: v.optional(v.number()),
  })
    .index('studentNpc', ['worldId', 'studentToken', 'npcRole', 'status'])
    .index('byStudentToken', ['studentToken'])
    .index('studentNpcUpdatedAt', ['worldId', 'studentToken', 'npcRole', 'updatedAt'])
    .index('studentUniversityNpc', ['universityId', 'studentToken', 'npcRole', 'status'])
    .index('studentUniversityNpcUpdatedAt', [
      'universityId',
      'studentToken',
      'npcRole',
      'updatedAt',
    ])
    .index('updatedAt', ['worldId', 'updatedAt']),

  campusNpcChatMessages: defineTable({
    townId: v.optional(v.literal('ttown')),
    sessionId: v.id('campusNpcChatSessions'),
    worldId: v.id('worlds'),
    universityId: v.string(),
    turnId: v.optional(v.id('campusNpcChatTurns')),
    requestId: v.optional(v.string()),
    author: v.union(v.literal('student'), v.literal('npc')),
    authorName: v.string(),
    text: v.string(),
    stickerId: v.optional(v.string()),
    emotion: v.optional(npcEmotionValidator),
    searchResult: v.optional(searchResultValidator),
    createdAt: v.number(),
  })
    .index('session', ['sessionId', 'createdAt'])
    .index('universitySession', ['universityId', 'sessionId', 'createdAt']),

  campusNpcChatTurns: defineTable({
    townId: v.optional(v.literal('ttown')),
    generation: v.optional(v.number()),
    sessionId: v.id('campusNpcChatSessions'),
    worldId: v.id('worlds'),
    universityId: v.string(),
    studentToken: v.string(),
    requestId: v.string(),
    studentText: v.string(),
    stickerId: v.optional(v.string()),
    search: v.optional(v.boolean()),
    phase: v.optional(
      v.union(v.literal('replying'), v.literal('searching'), v.literal('drafting')),
    ),
    cancelledAt: v.optional(v.number()),
    status: v.union(v.literal('pending'), v.literal('completed'), v.literal('failed')),
    studentMessageId: v.optional(v.id('campusNpcChatMessages')),
    npcMessageId: v.optional(v.id('campusNpcChatMessages')),
    reply: v.optional(v.string()),
    ended: v.optional(v.boolean()),
    error: v.optional(v.string()),
    errorCode: v.optional(
      v.union(
        v.literal('ai_timeout'),
        v.literal('ai_unavailable'),
        v.literal('ai_invalid_response'),
        v.literal('conversation_ended'),
        v.literal('ai_failed'),
      ),
    ),
    quotaId: v.optional(v.id('campusUserDailyQuotas')),
    quotaReservedAt: v.optional(v.number()),
    quotaPreviousLastChatMessageAt: v.optional(v.number()),
    quotaReleasedAt: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
    completedAt: v.optional(v.number()),
    failedAt: v.optional(v.number()),
  })
    .index('sessionRequest', ['sessionId', 'requestId'])
    .index('sessionStatus', ['sessionId', 'status'])
    .index('universityCreatedAt', ['universityId', 'createdAt']),
};
