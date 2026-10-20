import { v } from 'convex/values';
import { internalMutation, internalQuery } from './_generated/server';
import { isPersonalCampusEnabled } from './campus/personalMode';

function requireIsolatedCapacityTest() {
  if (process.env.TTOWN_ENV !== 'development' || process.env.TTOWN_CAPACITY_TEST !== 'true') {
    throw new Error(
      'Capacity fixtures require an explicitly enabled, isolated development backend.',
    );
  }
}

/** Internal only: prepares synthetic data without changing any application access checks. */
export const prepare = internalMutation({
  args: { runId: v.string(), students: v.number() },
  handler: async (ctx, { runId, students }) => {
    requireIsolatedCapacityTest();
    if (
      !/^[a-z0-9-]{8,60}$/.test(runId) ||
      !Number.isInteger(students) ||
      students < 2 ||
      students > 500 ||
      students % 2
    ) {
      throw new Error('Use a unique run ID and an even student count between 2 and 500.');
    }
    const universityId = 'thu_town';
    const worldStatus = await ctx.db
      .query('worldStatus')
      .withIndex('byUniversityId', (q) => q.eq('universityId', universityId))
      .unique();
    if (!worldStatus) throw new Error('Initialize the campus before preparing capacity fixtures.');
    const prefix = `capacity:${runId}:`;
    const existing = await ctx.db
      .query('studentProfiles')
      .withIndex('byTokenIdentifier', (q) => q.eq('tokenIdentifier', `${prefix}0`))
      .first();
    if (existing) throw new Error('This run ID already exists. Use a new run ID.');
    const now = Date.now();
    const accounts = [];
    for (let i = 0; i < students; i++) {
      const tokenIdentifier = `${prefix}${i}`;
      const simulatedEmail = `capacity-${runId}-${i}@mails.tsinghua.edu.cn`;
      await ctx.db.insert('studentProfiles', {
        tokenIdentifier,
        universityId,
        homeUniversityId: universityId,
        campusId: universityId,
        affiliationType: 'student',
        stage: 'undergraduate',
        academicField: 'engineering',
        nickname: `Capacity Student ${i}`,
        avatar: 'f1',
        entryYear: 2026,
        studentStage: 'undergraduate',
        schoolOrDepartment: 'Computer Science',
        residentialCollege: '',
        disciplineFaction: 'engineering_information',
        verifiedEmail: simulatedEmail,
        verifiedEmailDomain: 'mails.tsinghua.edu.cn',
        createdAt: now,
        updatedAt: now,
      });
      accounts.push({ tokenIdentifier, simulatedEmail });
    }
    const issueIds = [];
    for (let i = 0; i < 40; i++) {
      issueIds.push(
        await ctx.db.insert('campusIssues', {
          universityId,
          title: `Capacity fixture ${runId} ${i}`,
          description: 'Synthetic study-space proposal used only in isolated load testing.',
          category: 'student_life',
          authorTokenIdentifier: accounts[0].tokenIdentifier,
          authorNickname: 'Capacity fixture',
          authorSchoolOrDepartment: 'Computer Science',
          authorResidentialCollege: '',
          authorDisciplineFaction: 'engineering_information',
          supportCount: 0,
          opposeCount: 0,
          status: 'active',
          visibility: 'visible',
          createdAt: now,
          updatedAt: now,
        }),
      );
    }
    const threadIds = [];
    for (let i = 0; i < students; i += 2) {
      const signalId = await ctx.db.insert('campusSocialSignals', {
        allianceId: 'thu_pku_alliance',
        universityId,
        ownerTokenIdentifier: accounts[i].tokenIdentifier,
        intent: 'buddy',
        promptKey: 'intro',
        promptAnswer: 'Capacity study group',
        displayGender: false,
        displayHometown: false,
        schemaVersion: 2,
        category: 'buddy',
        title: 'Capacity study group',
        body: 'Synthetic test post.',
        tags: [],
        status: 'active',
        visibility: 'visible',
        expiresAt: now + 7 * 86400000,
        createdAt: now,
        updatedAt: now,
      });
      threadIds.push(
        await ctx.db.insert('campusSocialThreads', {
          allianceId: 'thu_pku_alliance',
          requesterUniversityId: universityId,
          ownerUniversityId: universityId,
          signalId,
          requesterTokenIdentifier: accounts[i + 1].tokenIdentifier,
          ownerTokenIdentifier: accounts[i].tokenIdentifier,
          status: 'active',
          lastMessageAt: now,
          expiresAt: now + 7 * 86400000,
          createdAt: now,
          updatedAt: now,
        }),
      );
    }
    return {
      runId,
      universityId,
      worldId: worldStatus.worldId,
      engineId: worldStatus.engineId,
      accounts,
      issueIds,
      threadIds,
    };
  },
});

/** Called before/after a run, never repeatedly as part of the measured workload. */
export const inspect = internalQuery({
  args: { worldId: v.id('worlds'), issueIds: v.array(v.id('campusIssues')) },
  handler: async (ctx, { worldId, issueIds }) => {
    requireIsolatedCapacityTest();
    const world = await ctx.db.get(worldId);
    if (!world) throw new Error('Test world does not exist.');
    const status = await ctx.db
      .query('worldStatus')
      .withIndex('worldId', (q) => q.eq('worldId', worldId))
      .unique();
    const votes = [];
    for (const issueId of issueIds) {
      const issue = await ctx.db.get(issueId);
      const rows = await ctx.db
        .query('campusIssueVotes')
        .withIndex('byIssueId', (q) => q.eq('issueId', issueId))
        .collect();
      votes.push({
        issueId,
        supportCount: issue?.supportCount,
        opposeCount: issue?.opposeCount,
        rowCount: rows.length,
        uniqueVoters: new Set(rows.map((row) => row.tokenIdentifier)).size,
      });
    }
    return {
      personalMode: isPersonalCampusEnabled(),
      status: status?.status,
      humanPlayers: world.players.filter((player) => player.human !== undefined).length,
      npcPlayers: world.agents.length,
      votes,
    };
  },
});
