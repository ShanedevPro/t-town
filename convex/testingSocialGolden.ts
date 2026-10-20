import { internalMutation, internalQuery } from './_generated/server';
import { v } from 'convex/values';
import { PKU_UNIVERSITY_ID, THU_UNIVERSITY_ID } from './campus/config';
import { SOCIAL_ALLIANCE_ID } from './campusSocial';

const CAMPUS_SOCIAL_GOLDEN_TOKEN_PREFIX = 'social-golden:';
const CAMPUS_SOCIAL_GOLDEN_RUN_ID = /^\d{10,16}-[a-z0-9]{4,16}$/;

export type CampusSocialGoldenIdentity = {
  universityId: string;
  email: string;
  tokenIdentifier: string;
};

export type CampusSocialGoldenRowCounts = {
  studentProfiles: number;
  socialProfiles: number;
  signals: number;
  threads: number;
  messages: number;
  responses: number;
  tasks: number;
  contacts: number;
  greetings: number;
  blocks: number;
  reports: number;
  auditLogs: number;
  dailyLimits: number;
  total: number;
};

/**
 * The social golden path calls public mutations with explicitly simulated
 * identities. Keep that capability confined to the local development setup,
 * even if this internal action is accidentally deployed elsewhere.
 */
export function assertCampusSocialGoldenPathAllowed() {
  if (
    process.env.TTOWN_ENV !== 'development' ||
    process.env.TTOWN_ALLOW_SIMULATED_IDENTITY !== 'true'
  ) {
    throw new Error(
      'Campus Social golden path is available only in a simulated development deployment.',
    );
  }
}

function assertCampusSocialGoldenRunId(runId: string) {
  if (!CAMPUS_SOCIAL_GOLDEN_RUN_ID.test(runId)) {
    throw new Error('Invalid Campus Social golden-path run ID.');
  }
}

export function campusSocialGoldenIdentities(runId: string): {
  thu: CampusSocialGoldenIdentity;
  pku: CampusSocialGoldenIdentity;
} {
  assertCampusSocialGoldenRunId(runId);
  return {
    thu: {
      universityId: THU_UNIVERSITY_ID,
      email: `social-golden-thu-${runId}@mails.tsinghua.edu.cn`,
      tokenIdentifier: `${CAMPUS_SOCIAL_GOLDEN_TOKEN_PREFIX}${runId}:thu`,
    },
    pku: {
      universityId: PKU_UNIVERSITY_ID,
      email: `social-golden-pku-${runId}@stu.pku.edu.cn`,
      tokenIdentifier: `${CAMPUS_SOCIAL_GOLDEN_TOKEN_PREFIX}${runId}:pku`,
    },
  };
}

export function campusSocialGoldenIdentityArgs(identity: CampusSocialGoldenIdentity) {
  return {
    universityId: identity.universityId,
    simulatedEmail: identity.email,
    tokenIdentifier: identity.tokenIdentifier,
  };
}

export function campusSocialVisualQaIdentities(runId: string) {
  assertCampusSocialGoldenRunId(runId);
  const viewer: CampusSocialGoldenIdentity = {
    universityId: THU_UNIVERSITY_ID,
    email: `social-visual-viewer-${runId}@mails.tsinghua.edu.cn`,
    tokenIdentifier: `${CAMPUS_SOCIAL_GOLDEN_TOKEN_PREFIX}${runId}:visual-viewer`,
  };
  const posters = Array.from({ length: 6 }, (_, index): CampusSocialGoldenIdentity => {
    const universityId = index % 2 === 0 ? PKU_UNIVERSITY_ID : THU_UNIVERSITY_ID;
    const domain = universityId === PKU_UNIVERSITY_ID ? 'stu.pku.edu.cn' : 'mails.tsinghua.edu.cn';
    return {
      universityId,
      email: `social-visual-${index + 1}-${runId}@${domain}`,
      tokenIdentifier: `${CAMPUS_SOCIAL_GOLDEN_TOKEN_PREFIX}${runId}:visual-${index + 1}`,
    };
  });
  return { viewer, posters };
}

type CampusSocialGoldenRows = {
  studentProfiles: any[];
  socialProfiles: any[];
  signals: any[];
  threads: any[];
  messages: any[];
  responses: any[];
  tasks: any[];
  contacts: any[];
  greetings: any[];
  blocks: any[];
  reports: any[];
  auditLogs: any[];
  dailyLimits: any[];
};

function uniqueGoldenRows<T extends { _id: unknown }>(rows: T[]) {
  return [...new Map(rows.map((row) => [String(row._id), row])).values()];
}

function campusSocialGoldenRowCounts(rows: CampusSocialGoldenRows): CampusSocialGoldenRowCounts {
  const counts = {
    studentProfiles: rows.studentProfiles.length,
    socialProfiles: rows.socialProfiles.length,
    signals: rows.signals.length,
    threads: rows.threads.length,
    messages: rows.messages.length,
    responses: rows.responses.length,
    tasks: rows.tasks.length,
    contacts: rows.contacts.length,
    greetings: rows.greetings.length,
    blocks: rows.blocks.length,
    reports: rows.reports.length,
    auditLogs: rows.auditLogs.length,
    dailyLimits: rows.dailyLimits.length,
  };
  return {
    ...counts,
    total: Object.values(counts).reduce((total, count) => total + count, 0),
  };
}

/**
 * Load only records owned by the two deterministic identities of one social
 * golden-path run. Every lookup is backed by an identity index; this must never
 * scan a university or touch seeded players such as Ada.
 */
async function loadCampusSocialGoldenRows(
  db: any,
  runId: string,
  selectedIdentities?: CampusSocialGoldenIdentity[],
): Promise<CampusSocialGoldenRows> {
  assertCampusSocialGoldenRunId(runId);
  const identities = selectedIdentities ?? Object.values(campusSocialGoldenIdentities(runId));

  const [
    socialProfiles,
    studentProfiles,
    signalGroups,
    requestedThreadGroups,
    ownedThreadGroups,
    messageGroups,
    sentResponseGroups,
    receivedResponseGroups,
    initiatedTaskGroups,
    participatingTaskGroups,
    firstContactGroups,
    secondContactGroups,
    sentGreetingGroups,
    receivedGreetingGroups,
    blockingGroups,
    blockedGroups,
    reportedGroups,
    targetedReportGroups,
    auditGroups,
    dailyLimitGroups,
  ] = await Promise.all([
    Promise.all(
      identities.map((identity) =>
        db
          .query('campusSocialProfiles')
          .withIndex('byTokenIdentifierUniversityId', (q: any) =>
            q
              .eq('tokenIdentifier', identity.tokenIdentifier)
              .eq('universityId', identity.universityId),
          )
          .unique(),
      ),
    ),
    Promise.all(
      identities.map((identity) =>
        db
          .query('studentProfiles')
          .withIndex('byTokenIdentifierUniversityId', (q: any) =>
            q
              .eq('tokenIdentifier', identity.tokenIdentifier)
              .eq('universityId', identity.universityId),
          )
          .unique(),
      ),
    ),
    Promise.all(
      identities.map((identity) =>
        db
          .query('campusSocialSignals')
          .withIndex('byOwner', (q: any) =>
            q.eq('ownerTokenIdentifier', identity.tokenIdentifier),
          )
          .collect(),
      ),
    ),
    Promise.all(
      identities.map((identity) =>
        db
          .query('campusSocialThreads')
          .withIndex('byRequester', (q: any) =>
            q.eq('requesterTokenIdentifier', identity.tokenIdentifier),
          )
          .collect(),
      ),
    ),
    Promise.all(
      identities.map((identity) =>
        db
          .query('campusSocialThreads')
          .withIndex('byOwner', (q: any) =>
            q.eq('ownerTokenIdentifier', identity.tokenIdentifier),
          )
          .collect(),
      ),
    ),
    Promise.all(
      identities.map((identity) =>
        db
          .query('campusSocialMessages')
          .withIndex('bySenderCreatedAt', (q: any) =>
            q.eq('senderTokenIdentifier', identity.tokenIdentifier),
          )
          .collect(),
      ),
    ),
    Promise.all(
      identities.map((identity) =>
        db
          .query('campusSocialResponses')
          .withIndex('bySender', (q: any) =>
            q.eq('fromTokenIdentifier', identity.tokenIdentifier),
          )
          .collect(),
      ),
    ),
    Promise.all(
      identities.map((identity) =>
        db
          .query('campusSocialResponses')
          .withIndex('byRecipient', (q: any) =>
            q.eq('toTokenIdentifier', identity.tokenIdentifier),
          )
          .collect(),
      ),
    ),
    Promise.all(
      identities.map((identity) =>
        db
          .query('campusSocialTasks')
          .withIndex('byInitiator', (q: any) =>
            q.eq('initiatorTokenIdentifier', identity.tokenIdentifier),
          )
          .collect(),
      ),
    ),
    Promise.all(
      identities.map((identity) =>
        db
          .query('campusSocialTasks')
          .withIndex('byParticipant', (q: any) =>
            q.eq('participantTokenIdentifier', identity.tokenIdentifier),
          )
          .collect(),
      ),
    ),
    Promise.all(
      identities.map((identity) =>
        db
          .query('campusSocialContacts')
          .withIndex('byFirst', (q: any) =>
            q.eq('firstTokenIdentifier', identity.tokenIdentifier),
          )
          .collect(),
      ),
    ),
    Promise.all(
      identities.map((identity) =>
        db
          .query('campusSocialContacts')
          .withIndex('bySecond', (q: any) =>
            q.eq('secondTokenIdentifier', identity.tokenIdentifier),
          )
          .collect(),
      ),
    ),
    Promise.all(
      identities.map((identity) =>
        db
          .query('campusSocialContactGreetings')
          .withIndex('bySenderCreatedAt', (q: any) =>
            q.eq('fromTokenIdentifier', identity.tokenIdentifier),
          )
          .collect(),
      ),
    ),
    Promise.all(
      identities.map((identity) =>
        db
          .query('campusSocialContactGreetings')
          .withIndex('byRecipientCreatedAt', (q: any) =>
            q.eq('toTokenIdentifier', identity.tokenIdentifier),
          )
          .collect(),
      ),
    ),
    Promise.all(
      identities.map((identity) =>
        db
          .query('campusSocialBlocks')
          .withIndex('byBlocker', (q: any) =>
            q.eq('blockerTokenIdentifier', identity.tokenIdentifier),
          )
          .collect(),
      ),
    ),
    Promise.all(
      identities.map((identity) =>
        db
          .query('campusSocialBlocks')
          .withIndex('byBlocked', (q: any) =>
            q.eq('blockedTokenIdentifier', identity.tokenIdentifier),
          )
          .collect(),
      ),
    ),
    Promise.all(
      identities.map((identity) =>
        db
          .query('campusSocialReports')
          .withIndex('byReporter', (q: any) =>
            q.eq('reporterTokenIdentifier', identity.tokenIdentifier),
          )
          .collect(),
      ),
    ),
    Promise.all(
      identities.map((identity) =>
        db
          .query('campusSocialReports')
          .withIndex('byTargetOwner', (q: any) =>
            q.eq('targetOwnerTokenIdentifier', identity.tokenIdentifier),
          )
          .collect(),
      ),
    ),
    Promise.all(
      identities.map((identity) =>
        db
          .query('campusSocialAuditLogs')
          .withIndex('byActor', (q: any) =>
            q.eq('actorTokenIdentifier', identity.tokenIdentifier),
          )
          .collect(),
      ),
    ),
    Promise.all(
      identities.map((identity) =>
        db
          .query('campusSocialDailyLimits')
          .withIndex('byActor', (q: any) =>
            q
              .eq('allianceId', SOCIAL_ALLIANCE_ID)
              .eq('tokenIdentifier', identity.tokenIdentifier),
          )
          .collect(),
      ),
    ),
  ]);

  return {
    studentProfiles: studentProfiles.filter(Boolean),
    socialProfiles: socialProfiles.filter(Boolean),
    signals: uniqueGoldenRows(signalGroups.flat()),
    threads: uniqueGoldenRows([...requestedThreadGroups.flat(), ...ownedThreadGroups.flat()]),
    messages: uniqueGoldenRows(messageGroups.flat()),
    responses: uniqueGoldenRows([...sentResponseGroups.flat(), ...receivedResponseGroups.flat()]),
    tasks: uniqueGoldenRows([...initiatedTaskGroups.flat(), ...participatingTaskGroups.flat()]),
    contacts: uniqueGoldenRows([...firstContactGroups.flat(), ...secondContactGroups.flat()]),
    greetings: uniqueGoldenRows([...sentGreetingGroups.flat(), ...receivedGreetingGroups.flat()]),
    blocks: uniqueGoldenRows([...blockingGroups.flat(), ...blockedGroups.flat()]),
    reports: uniqueGoldenRows([...reportedGroups.flat(), ...targetedReportGroups.flat()]),
    auditLogs: uniqueGoldenRows(auditGroups.flat()),
    dailyLimits: uniqueGoldenRows(dailyLimitGroups.flat()),
  };
}

const visualQaCards = [
  {
    category: 'career',
    title: '找秋招模拟面试搭子',
    body: '准备产品和研发方向的秋招，希望每周线上模拟一次面试，互相整理问题和反馈。',
    tags: ['job_hunting', 'interview', 'study'],
    availability: 'weekday_evenings',
    nickname: '程月',
    avatar: 'f2',
    school: '信息科学技术学院',
  },
  {
    category: 'buddy',
    title: '周三晚羽毛球搭子',
    body: '水平普通，想找一位稳定搭子每周打一次，主要是锻炼和放松，不卷球技。',
    tags: ['badminton', 'sports'],
    availability: 'weekday_evenings',
    nickname: '周野',
    avatar: 'f3',
    school: '建筑学院',
  },
  {
    category: 'interest',
    title: '周末一起看新展',
    body: '最近在补当代艺术，想约两校同学周末看展，结束后可以一起喝咖啡聊感受。',
    tags: ['exhibition', 'arts', 'food'],
    availability: 'weekends',
    nickname: '苏眠',
    avatar: 'f4',
    school: '艺术学院',
  },
  {
    category: 'new_friends',
    title: '新生想认识同专业同学',
    body: '刚到校园，对选课和实验室都还不熟，想认识一些同专业同学一起交换信息。',
    tags: ['freshman', 'same_major'],
    availability: 'flexible',
    nickname: '沈知行',
    avatar: 'f5',
    school: '电子工程系',
  },
  {
    category: 'buddy',
    title: '国庆短途旅行搭子',
    body: '计划去北京周边两天一夜，路线和预算都可以一起商量，希望轻松随意一点。',
    tags: ['travel', 'food'],
    availability: 'weekends',
    nickname: '许一航',
    avatar: 'f6',
    school: '经济管理学院',
  },
  {
    category: 'interest',
    title: '独立游戏试玩交流',
    body: '正在做一款小型独立游戏，想找也喜欢游戏设计的同学互相试玩并交换建议。',
    tags: ['gaming', 'project'],
    availability: 'flexible',
    nickname: '唐桑',
    avatar: 'f7',
    school: '计算机学院',
  },
] as const;

export const seedCampusSocialVisualQaInternal = internalMutation({
  args: { runId: v.string() },
  handler: async (ctx, args) => {
    assertCampusSocialGoldenPathAllowed();
    const { viewer, posters } = campusSocialVisualQaIdentities(args.runId);
    const now = Date.now();
    for (const [index, identity] of [viewer, ...posters].entries()) {
      await ctx.db.insert('studentProfiles', {
        tokenIdentifier: identity.tokenIdentifier,
        universityId: identity.universityId,
        nickname: index === 0 ? '视觉验收同学' : visualQaCards[index - 1].nickname,
        avatar: index === 0 ? 'f1' : visualQaCards[index - 1].avatar,
        entryYear: 2026,
        studentStage: 'undergraduate',
        schoolOrDepartment: index === 0 ? '计算机科学与技术系' : visualQaCards[index - 1].school,
        residentialCollege: '校园认证',
        disciplineFaction: 'interdisciplinary',
        verifiedEmail: identity.email,
        verifiedEmailDomain: identity.email.split('@')[1],
        homeUniversityId: identity.universityId,
        stage: 'undergraduate',
        major: 'Visual QA',
        academicField: 'interdisciplinary',
        createdAt: now,
        updatedAt: now,
      });
    }
    const signalIds = [];
    for (const [index, identity] of posters.entries()) {
      const card = visualQaCards[index];
      signalIds.push(
        await ctx.db.insert('campusSocialSignals', {
          allianceId: SOCIAL_ALLIANCE_ID,
          universityId: identity.universityId,
          ownerTokenIdentifier: identity.tokenIdentifier,
          schemaVersion: 2,
          category: card.category,
          title: card.title,
          body: card.body,
          tags: [...card.tags],
          availability: card.availability,
          intent:
            card.category === 'career'
              ? 'networking'
              : card.category === 'buddy'
                ? 'buddy'
                : card.category === 'interest'
                  ? 'friends'
                  : 'dating',
          promptKey: 'intro',
          promptAnswer: card.body,
          displayGender: false,
          displayHometown: false,
          status: 'active',
          visibility: 'visible',
          expiresAt: now + 7 * 24 * 60 * 60 * 1000,
          createdAt: now - index * 60_000,
          updatedAt: now - index * 60_000,
        }),
      );
    }
    return {
      viewer: campusSocialGoldenIdentityArgs(viewer),
      posterCount: posters.length,
      signalIds,
    };
  },
});

export const cleanupCampusSocialVisualQaInternal = internalMutation({
  args: { runId: v.string() },
  handler: async (ctx, args) => {
    assertCampusSocialGoldenPathAllowed();
    const identities = Object.values(campusSocialVisualQaIdentities(args.runId)).flat();
    const rows = await loadCampusSocialGoldenRows(ctx.db, args.runId, identities);
    for (const message of rows.messages) await ctx.db.delete(message._id);
    for (const thread of rows.threads) await ctx.db.delete(thread._id);
    for (const greeting of rows.greetings) await ctx.db.delete(greeting._id);
    for (const report of rows.reports) await ctx.db.delete(report._id);
    for (const auditLog of rows.auditLogs) await ctx.db.delete(auditLog._id);
    for (const block of rows.blocks) await ctx.db.delete(block._id);
    for (const contact of rows.contacts) await ctx.db.delete(contact._id);
    for (const task of rows.tasks) await ctx.db.delete(task._id);
    for (const response of rows.responses) await ctx.db.delete(response._id);
    for (const signal of rows.signals) await ctx.db.delete(signal._id);
    for (const dailyLimit of rows.dailyLimits) await ctx.db.delete(dailyLimit._id);
    for (const profile of rows.socialProfiles) await ctx.db.delete(profile._id);
    for (const profile of rows.studentProfiles) await ctx.db.delete(profile._id);
    return campusSocialGoldenRowCounts(rows);
  },
});

/**
 * Removes the exact records created by one simulated THU/PKU golden-path run.
 * It intentionally has no broad-table fallback: an invalid run ID fails closed.
 */
export const cleanupCampusSocialGoldenPathInternal = internalMutation({
  args: {
    runId: v.string(),
  },
  handler: async (ctx, args) => {
    assertCampusSocialGoldenPathAllowed();
    const rows = await loadCampusSocialGoldenRows(ctx.db, args.runId);

    for (const message of rows.messages) await ctx.db.delete(message._id);
    for (const thread of rows.threads) await ctx.db.delete(thread._id);
    for (const greeting of rows.greetings) await ctx.db.delete(greeting._id);
    for (const report of rows.reports) await ctx.db.delete(report._id);
    for (const auditLog of rows.auditLogs) await ctx.db.delete(auditLog._id);
    for (const block of rows.blocks) await ctx.db.delete(block._id);
    for (const contact of rows.contacts) await ctx.db.delete(contact._id);
    for (const task of rows.tasks) await ctx.db.delete(task._id);
    for (const response of rows.responses) await ctx.db.delete(response._id);
    for (const signal of rows.signals) await ctx.db.delete(signal._id);
    for (const dailyLimit of rows.dailyLimits) await ctx.db.delete(dailyLimit._id);
    for (const profile of rows.socialProfiles) await ctx.db.delete(profile._id);
    for (const profile of rows.studentProfiles) await ctx.db.delete(profile._id);

    return campusSocialGoldenRowCounts(rows);
  },
});

export const getCampusSocialGoldenPathResidueInternal = internalQuery({
  args: {
    runId: v.string(),
  },
  handler: async (ctx, args) => {
    assertCampusSocialGoldenPathAllowed();
    return campusSocialGoldenRowCounts(await loadCampusSocialGoldenRows(ctx.db, args.runId));
  },
});
