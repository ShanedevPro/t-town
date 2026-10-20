import {
  applyIssueVote,
  assertCanVote,
  buildCampusIssueDraft,
  sortActiveIssues,
  validateCampusIssueInput,
} from './issues';

const profile = {
  nickname: 'Campus Student',
  schoolOrDepartment: 'Computer Science',
  residentialCollege: 'Wuqiong College',
  disciplineFaction: 'engineering_information',
};

describe('Campus Towns issues', () => {
  test('validates issue input and trims text', () => {
    expect(
      validateCampusIssueInput({
        title: '  More evening study rooms  ',
        description: '  Keep one library floor open later.  ',
        category: 'student_life',
      }),
    ).toEqual({
      title: 'More evening study rooms',
      description: 'Keep one library floor open later.',
      category: 'student_life',
    });

    expect(() =>
      validateCampusIssueInput({
        title: '',
        description: 'Valid description',
        category: 'student_life',
      }),
    ).toThrow('Title is required');
    expect(() =>
      validateCampusIssueInput({
        title: 'Valid title',
        description: '',
        category: 'student_life',
      }),
    ).toThrow('Description is required');
  });

  test('builds issue drafts with author profile snapshots', () => {
    const issue = buildCampusIssueDraft({
      input: {
        title: 'More evening study rooms',
        description: 'Keep one library floor open later.',
        category: 'student_life',
        sponsorNpcName: 'Amara Ulrich',
        sponsorNpcRole: 'Student Development & Campus Life Officer',
        sourceConversationId: 'c:1',
        language: 'zh',
      },
      universityId: 'default_town',
      tokenIdentifier: 'Me',
      authorPlayerId: 'p:1',
      profile,
      now: 123,
    });

    expect(issue).toMatchObject({
      universityId: 'default_town',
      title: 'More evening study rooms',
      authorTokenIdentifier: 'Me',
      authorPlayerId: 'p:1',
      authorNickname: 'Campus Student',
      authorSchoolOrDepartment: 'Computer Science',
      authorResidentialCollege: 'Wuqiong College',
      authorDisciplineFaction: 'engineering_information',
      sponsorNpcName: 'Amara Ulrich',
      sponsorNpcRole: 'Student Development & Campus Life Officer',
      sourceConversationId: 'c:1',
      language: 'zh',
      supportCount: 0,
      opposeCount: 0,
      status: 'active',
      createdAt: 123,
      updatedAt: 123,
    });
  });

  test('sorts active issues by support count and recency', () => {
    const issues = [
      { supportCount: 2, createdAt: 300 },
      { supportCount: 5, createdAt: 100 },
      { supportCount: 5, createdAt: 200 },
    ];

    expect(sortActiveIssues(issues)).toEqual([
      { supportCount: 5, createdAt: 200 },
      { supportCount: 5, createdAt: 100 },
      { supportCount: 2, createdAt: 300 },
    ]);
  });

  test('prevents duplicate voting by the same local profile', () => {
    expect(() => assertCanVote(null)).not.toThrow();
    expect(() => assertCanVote({ voteType: 'support' })).toThrow('already voted');
  });

  test('applies support and oppose vote counts', () => {
    expect(applyIssueVote({ supportCount: 1, opposeCount: 2 }, 'support')).toEqual({
      supportCount: 2,
      opposeCount: 2,
    });
    expect(applyIssueVote({ supportCount: 1, opposeCount: 2 }, 'oppose')).toEqual({
      supportCount: 1,
      opposeCount: 3,
    });
  });
});
