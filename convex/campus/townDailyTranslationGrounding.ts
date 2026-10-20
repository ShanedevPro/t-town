/** A narrow reproduced duration-role check, not a general translation evaluator. */
export function assertTownElapsedPromiseTranslation(zh: string, en: string): void {
  const elapsed =
    /(?:承诺|诺言|约定)(?:已经|已有|已|至今)?\s*([一二两三四五六七八九十\d]{1,3})(?:天|日)(?:仍|还|一直)?(?:未|没有|没)(?:能)?(?:兑现|履行|实现)/gu;
  for (const match of zh.matchAll(elapsed)) {
    const amount = chineseDays(match[1]);
    if (amount === null) continue;
    // A paragraph can record a deadline as well as its subsequent elapsed delay.
    // Leave such mixed clauses to semantic review instead of guessing their actor.
    if (/[一二两三四五六七八九十\d]{1,3}(?:天|日)(?:内|之内|以内|后)/u.test(zh)) continue;
    const englishAmount = englishDays[amount] ?? String(amount);
    const deadline = new RegExp(
      `\\b(?:${amount}|${englishAmount})[-\\u2010-\\u2015 ]day\\s+(?:promise|pledge|commitment)\\b`,
      'gi',
    );
    for (const translated of en.matchAll(deadline)) {
      const before = en.slice(Math.max(0, translated.index! - 24), translated.index);
      if (/\b(?:not|never|isn't|wasn't)\s+(?:a\s+)?$/i.test(before)) continue;
      // “A two-day promise” asserts a duration for the promise, not that an
      // otherwise unspecified promise has remained unfulfilled for two days.
      throw new Error('TOWN_DAILY_TRANSLATION_DURATION_ROLE');
    }
  }
}

function chineseDays(text: string): number | null {
  if (/^\d+$/.test(text)) return Number(text);
  const digits: Record<string, number> = {
    一: 1,
    二: 2,
    两: 2,
    三: 3,
    四: 4,
    五: 5,
    六: 6,
    七: 7,
    八: 8,
    九: 9,
  };
  if (text in digits) return digits[text];
  if (text === '十') return 10;
  const ten = /^([一二三四五六七八九])?十([一二三四五六七八九])?$/.exec(text);
  return ten ? (ten[1] ? digits[ten[1]] : 1) * 10 + (ten[2] ? digits[ten[2]] : 0) : null;
}

const englishDays: Record<number, string> = {
  1: 'one',
  2: 'two',
  3: 'three',
  4: 'four',
  5: 'five',
  6: 'six',
  7: 'seven',
  8: 'eight',
  9: 'nine',
  10: 'ten',
  11: 'eleven',
  12: 'twelve',
  13: 'thirteen',
  14: 'fourteen',
  15: 'fifteen',
  16: 'sixteen',
  17: 'seventeen',
  18: 'eighteen',
  19: 'nineteen',
  20: 'twenty',
};
/** Narrow reproduced meaning checks, in addition to the semantic review. */
export function assertTownDailyTranslationGrounding(zh: string, en: string): void {
  assertTownElapsedPromiseTranslation(zh, en);
  if (/说中了/u.test(zh) && !/放在心上|介意|在意|当真|信以为真/u.test(zh))
    for (const match of en.matchAll(
      /\b(?:took|take|taken)\s+(?:it|that|the joke)\s+to heart\b/gi,
    )) {
      const before = en.slice(Math.max(0, match.index! - 24), match.index);
      if (/\b(?:not|never|didn't|did not)\s*$/i.test(before)) continue;
      throw new Error('TOWN_DAILY_TRANSLATION_REACTION');
    }
}
