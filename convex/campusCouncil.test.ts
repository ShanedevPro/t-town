import { getPendingCouncilIssueEntries, toCouncilFailureCode } from './campusCouncil';

describe('daily council retry planning', () => {
  test('skips resolved issues and preserves original council order', () => {
    const issues = [
      { title: 'Already completed', status: 'resolved' },
      { title: 'Retry this issue', status: 'council' },
      { title: 'Also pending', status: 'active' },
    ];

    expect(getPendingCouncilIssueEntries(issues)).toEqual([
      {
        issue: issues[1],
        issueOrder: 1,
      },
      {
        issue: issues[2],
        issueOrder: 2,
      },
    ]);
  });

  test('does not regenerate any issue when a failed council already stored every outcome', () => {
    expect(getPendingCouncilIssueEntries([{ status: 'resolved' }, { status: 'resolved' }])).toEqual(
      [],
    );
  });

  test('stores a safe council failure code instead of provider details', () => {
    expect(toCouncilFailureCode(new Error('Chat completion timed out after 120000ms.'))).toBe(
      'COUNCIL_TIMEOUT',
    );
    expect(
      toCouncilFailureCode(
        new Error('[CONVEX A(campusCouncil)] Request ID: secret provider response'),
      ),
    ).toBe('COUNCIL_FAILED');
  });
});
