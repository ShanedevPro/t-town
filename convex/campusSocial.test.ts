import {
  SOCIAL_ALLIANCE_ID,
  buildSocialStationState,
  buildSocialTaskViewerState,
  buildSocialMatchReasons,
  getSocialAllianceForUniversity,
  isAdultAt,
  isDatingCompatible,
  matchesVisibleSocialProfileFilters,
  requireSocialAllianceForUniversity,
  resolveResponseReportOwner,
} from './campusSocial';
import { readFileSync } from 'fs';

describe('Social Square eligibility and matching contracts', () => {
  const now = Date.UTC(2026, 7, 2);

  test('opens the shared alliance to registered T-Town schools only', () => {
    expect(getSocialAllianceForUniversity('thu_town')?.id).toBe(SOCIAL_ALLIANCE_ID);
    expect(getSocialAllianceForUniversity('pku_town')?.id).toBe(SOCIAL_ALLIANCE_ID);
    expect(getSocialAllianceForUniversity('ruc')?.id).toBe(SOCIAL_ALLIANCE_ID);
    expect(getSocialAllianceForUniversity('default_town')).toBeNull();
    expect(() => requireSocialAllianceForUniversity('default_town')).toThrow(
      'Social Square requires an eligible T-Town school.',
    );
  });

  test('requires both an adult confirmation and an eighteen-year age gate', () => {
    expect(isAdultAt({ birthMonth: 8, birthYear: 2008, adultConfirmed: true }, now)).toBe(true);
    expect(isAdultAt({ birthMonth: 9, birthYear: 2008, adultConfirmed: true }, now)).toBe(false);
    expect(isAdultAt({ birthMonth: 8, birthYear: 2000, adultConfirmed: false }, now)).toBe(false);
  });

  test('keeps the map station idle before eligibility and summarizes only actionable social state', () => {
    const baseArgs = {
      allianceId: SOCIAL_ALLIANCE_ID,
      actorTokenIdentifier: 'student:me',
      signals: [
        {
          allianceId: SOCIAL_ALLIANCE_ID,
          intent: 'friends',
          status: 'active',
          visibility: 'visible',
          expiresAt: now + 1_000,
        },
        {
          allianceId: SOCIAL_ALLIANCE_ID,
          intent: 'dating',
          status: 'paused',
          visibility: 'visible',
          expiresAt: now + 1_000,
        },
      ],
      incomingResponses: [
        {
          allianceId: SOCIAL_ALLIANCE_ID,
          fromTokenIdentifier: 'student:visible',
          toTokenIdentifier: 'student:me',
          status: 'pending',
          expiresAt: now + 1_000,
        },
        {
          allianceId: SOCIAL_ALLIANCE_ID,
          fromTokenIdentifier: 'student:blocked',
          toTokenIdentifier: 'student:me',
          status: 'pending',
          expiresAt: now + 1_000,
        },
      ],
      tasks: [
        {
          _id: 'task:mine',
          allianceId: SOCIAL_ALLIANCE_ID,
          initiatorTokenIdentifier: 'student:me',
          participantTokenIdentifier: 'student:visible',
          status: 'active',
          expiresAt: now + 1_000,
        },
        {
          _id: 'task:done',
          allianceId: SOCIAL_ALLIANCE_ID,
          initiatorTokenIdentifier: 'student:me',
          participantTokenIdentifier: 'student:visible',
          status: 'active',
          expiresAt: now + 1_000,
          initiatorCompletedAt: now - 1_000,
        },
      ],
      blockedTokenIdentifiers: new Set(['student:blocked']),
      now,
    };

    expect(buildSocialStationState({ ...baseArgs, eligible: false })).toEqual({
      eligible: false,
      activeSignalIntents: [],
      pendingResponseCount: 0,
      incompleteStrollCount: 0,
    });
    expect(buildSocialStationState({ ...baseArgs, eligible: true })).toEqual({
      eligible: true,
      activeSignalIntents: ['friends'],
      pendingResponseCount: 1,
      incompleteStrollCount: 1,
    });
  });

  test('requires reciprocal dating preferences and produces non-sensitive match reasons', () => {
    const actor = {
      gender: 'woman',
      datingGenderPreferences: ['man'],
      interests: ['programming', 'film_music'],
      academicField: 'engineering',
      hometown: 'beijing',
    };
    const candidate = {
      gender: 'man',
      datingGenderPreferences: ['woman'],
      interests: ['programming'],
      academicField: 'engineering',
      hometown: 'shanghai',
    };

    expect(isDatingCompatible(actor, candidate)).toBe(true);
    expect(
      isDatingCompatible(actor, { ...candidate, datingGenderPreferences: ['nonbinary'] }),
    ).toBe(false);
    expect(
      isDatingCompatible({ ...actor, datingGenderPreferences: ['prefer_not_to_say'] }, candidate),
    ).toBe(true);
    expect(
      buildSocialMatchReasons({
        actor,
        candidate,
        actorUniversityId: 'thu_town',
        candidateUniversityId: 'pku_town',
        intent: 'dating',
        actorHasIntent: true,
      }),
    ).toEqual(expect.arrayContaining(['你们都在寻找恋爱连接', '同样喜欢编程', '同一学科领域']));
    expect(
      buildSocialMatchReasons({
        actor,
        candidate: { ...candidate, hometown: 'beijing' },
        actorUniversityId: 'thu_town',
        candidateUniversityId: 'pku_town',
        intent: 'friends',
        actorHasIntent: false,
      }),
    ).not.toContain('来自同一城市');
  });

  test('keeps private birth fields out of the Social Square candidate projection', () => {
    const source = readFileSync(new URL('./campusSocial.ts', import.meta.url), 'utf8');
    const squareSource = source.slice(
      source.indexOf('export const getSocialSquare'),
      source.indexOf('export const getMySocialInbox'),
    );

    expect(squareSource).not.toContain('birthYear:');
    expect(squareSource).not.toContain('birthMonth:');
    expect(squareSource).not.toContain('verifiedEmail');
  });

  test('uses gender and hometown filters only when the candidate chose to display them', () => {
    const privateProfile = {
      requestedGender: 'woman',
      requestedHometown: 'beijing',
      displayGender: false,
      displayHometown: false,
      candidateGender: 'woman',
      candidateHometown: 'beijing',
    };
    expect(matchesVisibleSocialProfileFilters(privateProfile)).toBe(false);
    expect(
      matchesVisibleSocialProfileFilters({
        ...privateProfile,
        candidateGender: 'man',
        candidateHometown: 'shanghai',
      }),
    ).toBe(false);
    expect(
      matchesVisibleSocialProfileFilters({
        ...privateProfile,
        displayGender: true,
        displayHometown: true,
      }),
    ).toBe(true);
    expect(
      matchesVisibleSocialProfileFilters({
        ...privateProfile,
        displayGender: true,
        displayHometown: true,
        candidateHometown: 'shanghai',
      }),
    ).toBe(false);
    expect(
      matchesVisibleSocialProfileFilters({
        displayGender: false,
        displayHometown: false,
        candidateGender: 'woman',
        candidateHometown: 'beijing',
      }),
    ).toBe(true);
  });

  test('keeps the anti-harassment and moderation controls wired in the public contract', () => {
    const source = readFileSync(new URL('./campusSocial.ts', import.meta.url), 'utf8');
    const schema = readFileSync(new URL('./campus/schema.ts', import.meta.url), 'utf8');
    const taskRead = source.slice(
      source.indexOf('export const getMySocialTasks'),
      source.indexOf('export const completeSocialTask'),
    );

    expect(schema).toContain(".index('byOwnerIntent', ['ownerTokenIdentifier', 'intent'])");
    expect(source).toContain("withIndex('byOwnerIntent'");
    expect(source).toContain('isGreetingAllowedForResponseType');
    expect(source).toContain('socialTaskLandmarkChoices');
    expect(source).toContain('socialTaskMomentChoices');
    expect(source).toContain('socialTaskExpressions');
    expect(taskRead).toContain('getBlockedTokenIdentifiers');
    expect(taskRead).toContain('!blocked.has(otherTokenIdentifier)');
    expect(source).toContain('campusSocialReports');
    expect(source).toContain('campusSocialAuditLogs');
    expect(source).toContain('campusAdminAuditLogs');
    expect(source).toContain('requireInvitedCampusActor');
    expect(source).not.toContain('requireCampusActor');
    expect(source).not.toContain('args.universityId');
  });

  test('attributes response reports to the author and rejects self-reports', () => {
    const source = readFileSync(new URL('./campusSocial.ts', import.meta.url), 'utf8');
    const reportResolution = source.slice(
      source.indexOf('if (options.forReport)'),
      source.indexOf("table: 'campusSocialResponses'", source.indexOf('if (options.forReport)')),
    );
    const response = {
      fromTokenIdentifier: 'student:pku-author',
      toTokenIdentifier: 'student:thu-recipient',
    };

    expect(resolveResponseReportOwner(response, 'student:thu-recipient')).toBe(
      'student:pku-author',
    );
    expect(() => resolveResponseReportOwner(response, 'student:pku-author')).toThrow(
      'You cannot report your own content.',
    );
    expect(() => resolveResponseReportOwner(response, 'student:outsider')).toThrow(
      'Social response not found.',
    );
    expect(reportResolution).toContain('getSocialProfileByToken');
    expect(reportResolution).toContain('universityId: profile.homeUniversityId ?? profile.universityId');
    expect(reportResolution).not.toContain('universityId: response.universityId');
  });

  test('keeps retained deletion evidence admin-only and out of counterpart views', () => {
    const source = readFileSync(new URL('./campusSocial.ts', import.meta.url), 'utf8');
    const adminReports = source.slice(
      source.indexOf('export const listSocialReports'),
      source.indexOf('export const hideSocialSignal'),
    );
    const threadList = source.slice(
      source.indexOf('export const listSocialThreads'),
      source.indexOf('export const getSocialThread'),
    );
    const inbox = source.slice(
      source.indexOf('export const getMySocialInbox'),
      source.indexOf('export const respondToSignal'),
    );

    expect(adminReports).toContain('requireSocialAdmin');
    expect(adminReports).toContain('socialReportTargetSnapshot');
    expect(source).toContain("tokenIdentifier.startsWith('deleted-account:')");
    expect(threadList).toContain('!isDeletedAccountToken(other)');
    expect(inbox).toContain('!isDeletedAccountToken(response.fromTokenIdentifier)');
    expect(inbox).toContain('!isDeletedAccountToken(response.toTokenIdentifier)');
    expect(source).toContain('const targetSnapshot = await socialReportTargetSnapshot');
    expect(source).toContain('report.targetSnapshot ??');
    expect(source).toContain("withIndex('byThreadSenderCreatedAt'");
    expect(source).toContain('SOCIAL_THREAD_MESSAGE_LIMIT = 100');
    expect(source).toContain('.take(SOCIAL_THREAD_MESSAGE_LIMIT)');
    expect(source).toContain('isDeletedAccountToken(otherTokenIdentifier)');
    expect(source).toContain('.slice(0, SOCIAL_THREAD_MESSAGE_LIMIT * 501)');
  });

  test('keeps contact follow-ups bilateral, rate-limited, and preset-only', () => {
    const source = readFileSync(new URL('./campusSocial.ts', import.meta.url), 'utf8');
    const schema = readFileSync(new URL('./campus/schema.ts', import.meta.url), 'utf8');
    const contactTask = source.slice(
      source.indexOf('export const startSocialContactTask'),
      source.indexOf('export const blockSocialUser'),
    );

    expect(schema).toContain('campusSocialContactGreetings: defineTable');
    expect(schema).toContain(".index('byContactCreatedAt', ['contactId', 'createdAt'])");
    expect(schema).toContain(".index('byContactStatus', ['contactId', 'status'])");
    expect(source).toContain('export const getSocialContactGreetings = query');
    expect(source).toContain('export const sendSocialContactGreeting = mutation');
    expect(source).toContain('socialContactGreetingKeyValidator');
    expect(contactTask).toContain('requireActiveSocialContact');
    expect(contactTask).toContain("reserveSocialLimit(ctx.db, actor, 'contact_task'");
    expect(contactTask).toContain("source: 'contact'");
    expect(contactTask).toContain("withIndex('byContactStatus'");
    expect(source).toContain("reserveSocialLimit(ctx.db, actor, 'preset_greeting'");
  });

  test('builds a shared postcard while hiding either contact decision until both are final', () => {
    const completedTask = {
      source: 'response',
      initiatorCompletedAt: now - 2_000,
      participantCompletedAt: now - 1_000,
      initiatorLandmarkChoice: 'take_a_photo',
      initiatorMomentChoice: 'share_a_song',
      initiatorExpression: 'wave',
      participantLandmarkChoice: 'follow_the_lights',
      participantMomentChoice: 'leave_a_note',
      participantExpression: 'smile',
      initiatorContactDecision: 'pending',
      participantContactDecision: 'remove',
    };

    const choosingView = buildSocialTaskViewerState(completedTask, true);
    expect(choosingView.contactDecisionState).toBe('choose');
    expect(choosingView.ownChoices).toEqual({
      landmarkChoice: 'take_a_photo',
      momentChoice: 'share_a_song',
      expression: 'wave',
    });
    expect(choosingView.partnerChoices).toEqual({
      landmarkChoice: 'follow_the_lights',
      momentChoice: 'leave_a_note',
      expression: 'smile',
    });
    expect(choosingView).not.toHaveProperty('partnerContactDecision');

    expect(
      buildSocialTaskViewerState(
        {
          ...completedTask,
          initiatorContactDecision: 'keep',
          participantContactDecision: 'pending',
        },
        true,
      ).contactDecisionState,
    ).toBe('waiting');
    expect(
      buildSocialTaskViewerState(
        { ...completedTask, initiatorContactDecision: 'keep', participantContactDecision: 'keep' },
        true,
      ).contactDecisionState,
    ).toBe('kept');
    expect(
      buildSocialTaskViewerState(
        {
          ...completedTask,
          initiatorContactDecision: 'keep',
          participantContactDecision: 'remove',
        },
        true,
      ).contactDecisionState,
    ).toBe('ended');
  });
});

describe('simplified campus card and protected chat contracts', () => {
  const source = readFileSync(new URL('./campusSocial.ts', import.meta.url), 'utf8');
  const schema = readFileSync(new URL('./campus/schema.ts', import.meta.url), 'utf8');

  test('uses verified campus identity without reading the legacy age gate', () => {
    const boardActorSource = source.slice(
      source.indexOf('async function requireSocialBoardActor'),
      source.indexOf('async function requireAvailableSocialUser'),
    );
    expect(boardActorSource).toContain('getStudentProfile');
    expect(boardActorSource).toContain('isSocialProfileBanned');
    expect(boardActorSource).not.toContain('isAdultAt');
    expect(boardActorSource).not.toContain('birthYear');
    expect(boardActorSource).not.toContain('adultConfirmed');
  });

  test('stores versioned cards while preserving the legacy signal rows', () => {
    expect(schema).toContain('schemaVersion: v.optional(v.number())');
    expect(schema).toContain('category: v.optional(socialPostCategory)');
    expect(schema).toContain('title: v.optional(v.string())');
    expect(schema).toContain('body: v.optional(v.string())');
    expect(schema).toContain(".index('byOwner', ['ownerTokenIdentifier'])");
    expect(source).toContain('signal.schemaVersion === 2');
    expect(source).toContain('signal.schemaVersion !== 2');
    expect(source).toContain('SOCIAL_POST_PAGE_SIZE = 6');
    expect(source).toContain('SOCIAL_POST_DURATION = 7 * DAY');
  });

  test('enforces one request message before acceptance and text chat after acceptance', () => {
    expect(schema).toContain('campusSocialThreads: defineTable');
    expect(schema).toContain('campusSocialMessages: defineTable');
    expect(schema).toContain(
      ".index('bySignalRequester', ['signalId', 'requesterTokenIdentifier'])",
    );
    expect(source).toContain('You have already contacted this card.');
    expect(source).toContain("status: 'pending'");
    expect(source).toContain("if (thread.status !== 'active')");
    expect(source).toContain('Accept the message request before sending another message.');
    expect(source).toContain("reserveSocialLimit(ctx.db, actor, 'message'");
    expect(source).toContain("kind === 'message'");
    expect(source).toContain('? 200');
  });

  test('checks alliance, participants, blocks, moderation and audit at the server boundary', () => {
    const threadRead = source.slice(
      source.indexOf('export const getSocialThread'),
      source.indexOf('export const resolveSocialThreadRequest'),
    );
    const messageSend = source.slice(
      source.indexOf('export const sendSocialMessage'),
      source.indexOf('export const markSocialThreadRead'),
    );
    const markRead = source.slice(
      source.indexOf('export const markSocialThreadRead'),
      source.indexOf('export const closeSocialThread'),
    );
    expect(source).toContain('requireSocialThreadActor');
    expect(threadRead).toContain('assertNotBlocked');
    expect(messageSend).toContain('assertNotBlocked');
    expect(markRead).toContain('assertNotBlocked');
    expect(source).toContain('needsAcceptedChatModeration');
    expect(source).toContain("targetTable: 'campusSocialMessages'");
    expect(source).toContain('campusSocialAuditLogs');
  });

  test('exposes the simplified API surface and keeps legacy journeys out of the new golden path', () => {
    for (const name of [
      'listSocialPosts',
      'getMySocialPost',
      'upsertSocialPost',
      'pauseSocialPost',
      'renewSocialPost',
      'createSocialThreadRequest',
      'listSocialThreads',
      'getSocialThread',
      'resolveSocialThreadRequest',
      'sendSocialMessage',
      'markSocialThreadRead',
      'closeSocialThread',
    ]) {
      expect(source).toContain(`export const ${name}`);
    }
    const golden = readFileSync(new URL('./testing.ts', import.meta.url), 'utf8');
    const goldenPath = golden.slice(
      golden.indexOf('export const testCampusSocialGoldenPath'),
      golden.indexOf('async function stopWorld'),
    );
    expect(goldenPath).toContain('createSocialThreadRequest');
    expect(goldenPath).toContain('preAcceptanceBlocked');
    expect(goldenPath).toContain('sendSocialMessage');
    expect(goldenPath).toContain('blockDisappearance');
    expect(goldenPath).not.toContain('completeSocialTask');
    expect(goldenPath).not.toContain('resolveSocialContact');
  });
});
