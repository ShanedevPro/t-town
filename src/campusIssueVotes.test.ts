import { mergeCampusIssueVotes, stableCampusIssueIds } from './campusIssueVotes';

test('vote-driven proposal reordering keeps the same private query key', () => {
  expect(stableCampusIssueIds([{ _id: 'b' }, { _id: 'a' }])).toEqual(
    stableCampusIssueIds([{ _id: 'a' }, { _id: 'b' }]),
  );
  expect(stableCampusIssueIds([{ _id: 'b' }, { _id: 'b' }])).toEqual(['b']);
});

test('voting waits for personal data and combines votes by ID rather than display order', () => {
  const issues = [
    { _id: 'b', supportCount: 3 },
    { _id: 'a', supportCount: 2 },
  ];
  expect(mergeCampusIssueVotes(issues, undefined)).toBeUndefined();
  expect(mergeCampusIssueVotes(undefined, [])).toBeUndefined();
  expect(mergeCampusIssueVotes(issues, [{ issueId: 'a', voteType: 'support' }])).toEqual([
    { _id: 'b', supportCount: 3, currentVote: null },
    { _id: 'a', supportCount: 2, currentVote: 'support' },
  ]);
  expect(issues[1]).not.toHaveProperty('currentVote');
});
