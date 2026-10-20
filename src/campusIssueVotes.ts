import type { IssueVoteType } from '../convex/campus/issues';

export function stableCampusIssueIds(issues: readonly { _id: string }[] | undefined) {
  return issues ? [...new Set(issues.map((issue) => issue._id))].sort() : undefined;
}

export function mergeCampusIssueVotes<T extends { _id: string }>(
  issues: readonly T[] | undefined,
  votes: readonly { issueId: string; voteType: IssueVoteType }[] | undefined,
) {
  // Wait for private state before showing voting controls, including on sign-in changes.
  if (issues === undefined || votes === undefined) return undefined;
  const byIssue = new Map(votes.map((vote) => [vote.issueId, vote.voteType]));
  return issues.map((issue) => ({ ...issue, currentVote: byIssue.get(issue._id) ?? null }));
}
