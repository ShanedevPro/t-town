const messages: Record<string, string> = {
  'Your travel plan changed in another tab. Review it before saving again.':
    '另一页已更新旅行计划。你的输入已保留，可以点击“恢复已保存的计划”查看最新版本，再修改保存。',
  'Visit the metro to save your travel plan.': '请走到地铁站，再保存旅行计划。',
  'Name your companion first.': '先给小伙伴起个名字，再准备旅行。',
  'Enter a travel idea of 1–300 characters and a valid budget.':
    '请填写 1–300 字的旅行想法，并选择有效的预算。',
  'That keepsake is unavailable.': '这件纪念品已不可用，请重新选择。',
  'Your pet needs at least 20 energy before departure.':
    '出发前需要至少 20 点精力。可以先在家休息或使用补给。',
  'Write tonight’s mission before departure.': '请先填写今晚的任务。',
  'The mission must be at most 300 characters.': '任务不能超过 300 字。',
  'The spend cap is higher than your available coins.': '金币余额不足，请降低消费上限。',
  'That keepsake is not available.': '这件纪念品已不可用，请重新选择。',
  'Your pet is already exploring.': '宠物已经出发了，请查看当前旅程。',
  'Departures open at 20:00 UTC+8 and close at midnight.': '出发时间为每天 20:00 至午夜（UTC+8）。',
  'Walk closer to the THU metro entrance to depart.': '请走近清华地铁入口后再出发。',
  'Enter the open THU campus before traveling.': '请先进入开放的清华校园。',
};

/** Only authored rejection messages may cross from a server error into the form. */
export function preparationErrorMessage(
  error: unknown,
  language: 'en' | 'zh',
  action: 'depart' | 'save-plan' = 'depart',
) {
  const data = error && typeof error === 'object' && 'data' in error ? error.data : undefined;
  const detail =
    typeof data === 'string'
      ? data
      : error instanceof Error
        ? (error.message.match(/Uncaught ConvexError: ([^\n]+)/u)?.[1] ?? error.message)
        : '';
  if (Object.hasOwn(messages, detail)) return language === 'zh' ? messages[detail] : detail;
  if (action === 'save-plan')
    return language === 'zh'
      ? '计划暂未保存，输入已保留，请重试。'
      : 'The plan could not be saved. Your input is kept; please retry.';
  return language === 'zh'
    ? '暂时无法出发。草稿已保留，请稍后重试。'
    : 'Could not depart. Your draft is saved; please try again.';
}
