type RecordedMoment = {
  _id: string;
  step: number;
  venue: string;
  storyId?: string;
  coinReward: number;
  grantedItemIds: readonly string[];
  isMajorSetback: boolean;
};

/** Select existing records only: a story/find/help first, then varied places. */
export function petReportHighlights<T extends RecordedMoment>(events: readonly T[]): T[] {
  const score = (event: T) =>
    (event.storyId ? 8 : 0) +
    (event.grantedItemIds.length ? 6 : 0) +
    (event.coinReward > 0 ? 4 : 0) +
    (event.isMajorSetback ? 2 : 0);
  const remaining = [...events];
  const chosen: T[] = [];
  while (chosen.length < 3 && remaining.length) {
    remaining.sort((a, b) => {
      const rank = (event: T) =>
        score(event) + (chosen.some((previous) => previous.venue === event.venue) ? 0 : 1);
      return rank(b) - rank(a) || a.step - b.step;
    });
    chosen.push(remaining.shift()!);
  }
  return chosen.sort((a, b) => a.step - b.step);
}
