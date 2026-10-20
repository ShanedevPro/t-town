/** Do not repeatedly reintroduce the same disclosed author to the conversation. */
export function remainingNightChatAnecdotes<T extends { nickname: string }>(
  anecdotes: T[],
  speaker: string,
  messages: { residentKey: string; text: string }[],
): T[] {
  const ownMessages = messages.filter((message) => message.residentKey === speaker);
  return anecdotes.filter(
    (anecdote) => !ownMessages.some((message) => message.text.includes(anecdote.nickname)),
  );
}

/** Reject near-copies by the same speaker; recurring goals alone are allowed. */
export function assertTownChatNovelty(
  text: string,
  speaker: string,
  messages: { residentKey: string; text: string }[],
) {
  const normalize = (s: string) => s.toLowerCase().replace(/[\p{P}\p{Z}\s]/gu, '');
  const grams = (s: string) =>
    new Set(Array.from({ length: Math.max(0, s.length - 2) }, (_, i) => s.slice(i, i + 3)));
  const candidate = normalize(text);
  if (candidate.length < 30) return;
  const current = grams(candidate);
  for (const prior of messages.filter((m) => m.residentKey === speaker).slice(-2)) {
    const previous = normalize(prior.text);
    if (previous.length < 30) continue;
    const earlier = grams(previous);
    const shared = [...current].filter((gram) => earlier.has(gram)).length;
    if ((2 * shared) / (current.size + earlier.size) >= 0.6)
      throw new Error('TOWN_DAILY_REPEATED_CONTRIBUTION');
  }
}
