import { getIssueVoteShare } from './issuePresentation';

describe('getIssueVoteShare', () => {
  test('returns null when an issue has no votes', () => {
    expect(getIssueVoteShare(0, 0)).toBeNull();
  });

  test('calculates support and oppose as shares of all votes', () => {
    expect(getIssueVoteShare(3, 1)).toEqual({
      support: 75,
      oppose: 25,
    });
  });

  test('keeps rounded shares at a stable total of 100', () => {
    const result = getIssueVoteShare(1, 2);

    expect(result).toEqual({
      support: 33,
      oppose: 67,
    });
    expect(result && result.support + result.oppose).toBe(100);
  });

  test('treats invalid and negative values as empty counts', () => {
    expect(getIssueVoteShare(Number.NaN, -2)).toBeNull();
    expect(getIssueVoteShare(Number.POSITIVE_INFINITY, 4)).toEqual({
      support: 0,
      oppose: 100,
    });
  });
});
