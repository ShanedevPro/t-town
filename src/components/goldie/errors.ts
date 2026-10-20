const messages: Record<string, [string, string]> = {
  'Walk closer to Goldie to collect your rewards.': [
    '请先走到小金身边，再领取奖励。',
    'Walk closer to Goldie to collect your rewards.',
  ],
  'Finish each selected quest before claiming.': [
    '请先完成选中的任务，再领取奖励。',
    'Finish each selected quest before claiming.',
  ],
  'Complete and collect the four reporting-in quests first.': [
    '先完成四个报到任务，并领取它们的奖励。',
    'Complete and collect the four reporting-in quests first.',
  ],
  'Enter the open THU campus first.': [
    '请先进入清华校园，再试一次。',
    'Enter THU campus and try again.',
  ],
  'Account deletion is in progress.': [
    '账号正在注销，暂时不能继续任务。',
    'Account deletion is in progress.',
  ],
};
export function questErrorMessage(error: unknown, english: boolean) {
  const data = error && typeof error === 'object' && 'data' in error ? error.data : undefined;
  const detail =
    typeof data === 'string'
      ? data
      : error instanceof Error
        ? (error.message.match(/Uncaught ConvexError: ([^\n]+)/u)?.[1] ?? error.message)
        : '';
  return (
    messages[detail]?.[english ? 1 : 0] ??
    (english ? 'Your progress has not synced yet. Please retry.' : '进度暂未同步，请重试。')
  );
}
