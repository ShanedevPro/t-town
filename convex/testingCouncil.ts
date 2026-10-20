import { assertGovernanceActive } from './campus/governanceRetirement';
import { v } from 'convex/values';
import { internalMutation } from './_generated/server';
import { DEFAULT_UNIVERSITY_ID } from './campus/config';
import { DEFAULT_NAME } from './constants';

export const seedCouncilPipelineIssues = internalMutation({
  args: {
    universityId: v.optional(v.string()),
    runId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    assertGovernanceActive();
    const universityId = args.universityId ?? DEFAULT_UNIVERSITY_ID;
    const now = Date.now();
    const runMarker = args.runId ?? `smoke-${now}`;
    const seedIssues = [
      {
        title: `Smoke test: ${runMarker} high heat evening study rooms`,
        description: 'Open several study rooms later so students have quieter evening space.',
        category: 'student_life',
        supportCount: 1_000_003,
        opposeCount: 1_000_000,
      },
      {
        title: `Smoke test: ${runMarker} supported seminar pilot`,
        description: 'Pilot a small cross-school seminar for students from different disciplines.',
        category: 'academic',
        supportCount: 1_000_004,
        opposeCount: 0,
      },
      {
        title: `Smoke test: ${runMarker} repair shared lab equipment`,
        description: 'Prioritize maintenance for shared equipment used by multiple departments.',
        category: 'operations',
        supportCount: 1_000_001,
        opposeCount: 0,
      },
    ];
    const issueIds = [];

    for (const [index, issue] of seedIssues.entries()) {
      const issueId = await ctx.db.insert('campusIssues', {
        universityId,
        title: issue.title,
        description: issue.description,
        category: issue.category,
        authorTokenIdentifier: DEFAULT_NAME,
        authorNickname: 'Council Smoke Test',
        authorSchoolOrDepartment: 'Testing',
        authorResidentialCollege: '',
        authorDisciplineFaction: 'engineering_information',
        supportCount: issue.supportCount,
        opposeCount: issue.opposeCount,
        status: 'active',
        visibility: 'visible',
        createdAt: now + index,
        updatedAt: now + index,
      });
      issueIds.push(issueId);
    }

    return { seeded: seedIssues.length, issueIds };
  },
});

export const resolveSmokeTestIssues = internalMutation({
  args: {
    universityId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const universityId = args.universityId ?? DEFAULT_UNIVERSITY_ID;
    const activeIssues = await ctx.db
      .query('campusIssues')
      .withIndex('byUniversityIdStatus', (q) =>
        q.eq('universityId', universityId).eq('status', 'active'),
      )
      .collect();
    const now = Date.now();
    let resolved = 0;

    for (const issue of activeIssues) {
      if (!issue.title.startsWith('Smoke test:')) {
        continue;
      }
      await ctx.db.patch(issue._id, {
        status: 'resolved',
        updatedAt: now,
      });
      resolved++;
    }

    return { resolved };
  },
});
