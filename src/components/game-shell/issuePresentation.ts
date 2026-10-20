export type IssueVoteShare = {
  support: number;
  oppose: number;
};

export function getIssueVoteShare(
  supportCount: number,
  opposeCount: number,
): IssueVoteShare | null {
  const support = normalizeVoteCount(supportCount);
  const oppose = normalizeVoteCount(opposeCount);
  const total = support + oppose;

  if (total === 0) {
    return null;
  }

  const supportShare = Math.round((support / total) * 100);
  return {
    support: supportShare,
    oppose: 100 - supportShare,
  };
}

function normalizeVoteCount(count: number) {
  return Number.isFinite(count) ? Math.max(0, count) : 0;
}
