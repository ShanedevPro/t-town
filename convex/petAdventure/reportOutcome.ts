export type ReportOutcomeMoment = {
  id: string;
  actionId?: string;
  outcome?: string;
  sceneKey?: string;
  description?: string;
  descriptionZh?: string;
};

type ReportOutcomeText = {
  title?: string;
  text: string;
  eventIds?: readonly string[];
};

// These saved challenges have known outcome semantics; this is not a general prose validator.
const gameChallenges = new Set(['try_arcade_challenge', 'activity:wdk-paper-crown']);
const victoryClaim =
  /\b(?:won(?!['’]t\b)|win|wins|winning|victory|victorious)\b|通关|获胜|胜利|赢了|赢得|赢下/giu;
const clauseBoundary = /[.!?。！？;；\n,:：，]|\b(?:but|however|yet)\b|但是|不过|然而/giu;

function assertsVictory(text: string): boolean {
  text = text.replace(/[’]/gu, "'");
  for (const match of text.matchAll(victoryClaim)) {
    const start = match.index!;
    const before = text.slice(0, start);
    const boundaries = [...before.matchAll(clauseBoundary)];
    const last = boundaries.at(-1);
    const prefix = before
      .slice(last ? last.index! + last[0].length : 0)
      .slice(-80)
      .replace(/\b(?:not\s+(?:only|just)|no\s+wonder)\b/giu, '')
      .trimStart();
    const suffix = text.slice(start + match[0].length);
    if (/^\s*[?？]/u.test(suffix)) continue;
    if (
      /\b(?:no|not|never|without|cannot|can't|didn't|couldn't|wouldn't|shouldn't|won't|wasn't|isn't|weren't|haven't|hasn't|failed\s+to)(?:\s+\w+){0,3}\s*$/iu.test(
        prefix,
      ) ||
      /\b(?:might|may|could|would|can|will|should)\s+(?:have\s+)?(?:a\s+)?$/iu.test(prefix) ||
      /\b(?:maybe|perhaps|if|whether|unsure|uncertain)(?:\s+[\w']+){0,3}\s*$/iu.test(prefix) ||
      /\b(?:hope|hoped|hoping|wish|wished|want|wanted|try|tried|trying|aim|aimed|aiming)\s+to\s*$/iu.test(
        prefix,
      ) ||
      /\b(?:almost|nearly)\s*$/iu.test(prefix) ||
      /\b(?:hope|hoped|hoping)\s+(?:I(?:'d)?\s+)?(?:have|had)?\s*$/iu.test(prefix) ||
      /\b(?:wish|wished)\s+(?:I\s+had|I'd)\s*$/iu.test(prefix) ||
      /\b(?:feel|felt)\s+like\s+(?:a\s+)?$/iu.test(prefix) ||
      /^[\s,，]*(?:maybe|perhaps|or\s+not|I\s+(?:think|am\s+not\s+sure))\b/iu.test(suffix) ||
      /^\s+(?:(?:was|is|were)\s+(?:not|never)\b|wasn't\b|isn't\b|weren't\b|eluded\b|escaped\b|nothing\b|no\b|zero\b)/iu.test(
        suffix,
      ) ||
      /(?:没有|没能|没|未能|未曾|未|从未|并非|不是|不算|谈不上|无缘|无法|不能|不可能|不会).{0,6}$/u.test(
        prefix,
      ) ||
      /(?:也许|或许|可能|大概|不确定|不知道|如果|要是|是否|能否|会不会|能不能).{0,8}$/u.test(
        prefix,
      ) ||
      /(?:希望|想要|想|期待|争取|尝试)(?:能够|可以|能|会|再次|下次|有朝一日)?$/u.test(prefix) ||
      /(?:差点|差一点|仿佛|好像|像)$/u.test(prefix) ||
      /^(?:般|似的|也说不准|还不确定|也不确定|吗|了吗|失败|并不属于|不属于|与我无缘)/u.test(suffix)
    )
      continue;
    return true;
  }
  return false;
}

/** Reject an affirmative victory when every cited game records failure or only playing a round. */
export function reportContradictsFailedGameOutcome(
  report: ReportOutcomeText,
  moments: readonly ReportOutcomeMoment[],
): boolean {
  const supportingIds = report.eventIds === undefined ? undefined : new Set(report.eventIds);
  const games = moments.filter(
    (moment) =>
      (!supportingIds || supportingIds.has(moment.id)) && gameChallenges.has(moment.actionId ?? ''),
  );
  // A successful paper-crown challenge records a win. The ordinary postcard racing
  // scene records only playing; its successful execution is not a racing victory.
  // Unknown legacy outcomes/scenes remain compatible rather than implying a loss.
  if (
    !games.length ||
    games.some(
      (moment) =>
        moment.outcome !== 'failed' &&
        !(
          moment.actionId === 'try_arcade_challenge' &&
          moment.outcome === 'success' &&
          moment.sceneKey === 'internet-cafe-game'
        ),
    )
  )
    return false;
  return assertsVictory(report.title ?? '') || assertsVictory(report.text);
}

/** Literal dumpling claims only; food metaphors and ambiguous references stay outside this check. */
function assertsDumplingConsumption(text: string): boolean {
  const sentences = text.match(/[^.!?。！？;；\n]+[.!?。！？;；]?/gu) ?? [];
  for (const sentence of sentences) {
    if (/[?？]\s*$/u.test(sentence)) continue;
    // Conservatively leave negated, hypothetical and imagined food claims alone.
    if (
      /\b(?:not|never|didn't|didn’t|haven't|haven’t|hasn't|hasn’t|might|may|could|would|hope|hoping|wish|want|maybe|perhaps|imagine|imagined|if|whether|uncertain|unsure)\b/iu.test(
        sentence,
      ) ||
      /(?:没有|没|未曾|未能|并未|不曾)(?:吃|尝|品尝)|也许|或许|可能|大概|希望|想象|想像|期待|如果|要是|不确定|不知道|仿佛|看起来|闻起来/u.test(
        sentence,
      )
    )
      continue;
    if (
      /\b(?:ate|eaten|tasted|sampled)\s+(?:(?:a|an|the|my|some|those|these|crooked|lopsided|wonky|little|small|one|two|\d+)\s+){0,4}dumplings?\b/iu.test(
        sentence,
      ) ||
      /\bdumplings?\b\s*(?:,\s*(?:(?:which|that|they)\s+)?)?(?:tasted|tastes?|were)\s+(?:very\s+)?(?:good|great|delicious|tasty)\b/iu.test(
        sentence,
      ) ||
      /(?:吃了|吃过|吃掉|尝了|尝过|品尝了|品尝过)\s*(?:(?:一个|一只|一份|几个|一些|这些|那些|刚包好的|歪歪的|歪歪扭扭的)\s*){0,3}饺子/u.test(
        sentence,
      ) ||
      /饺子\s*(?:[，,]\s*)?(?:虽然(?:卖相|样子|外形).{0,16}?但)?(?:的)?(?:味道(?:不错|很好|很棒)|(?:真|很)?好吃)/u.test(
        sentence,
      )
    )
      return true;
  }
  return false;
}

/** Folding a dumpling is not evidence of eating it; explicit cited consumption remains allowed. */
export function reportAddsUnrecordedDumplingConsumption(
  report: ReportOutcomeText,
  moments: readonly ReportOutcomeMoment[],
): boolean {
  const supportingIds = report.eventIds === undefined ? undefined : new Set(report.eventIds);
  const cited = moments.filter((moment) => !supportingIds || supportingIds.has(moment.id));
  if (
    !cited.some(
      (moment) =>
        moment.actionId === 'activity:wdk-crooked-dumpling-model' && moment.outcome === 'success',
    ) ||
    cited.some(
      (moment) =>
        moment.outcome === 'success' &&
        (assertsDumplingConsumption(moment.description ?? '') ||
          assertsDumplingConsumption(moment.descriptionZh ?? '')),
    )
  )
    return false;
  return assertsDumplingConsumption(report.title ?? '') || assertsDumplingConsumption(report.text);
}

function assertsMultipleDumplings(text: string): boolean {
  const sentences = text.match(/[^.!?。！？;；\n]+[.!?。！？;；]?/gu) ?? [];
  return sentences.some(
    (sentence) =>
      !/[?？]\s*$/u.test(sentence) &&
      !/\b(?:not|never|didn't|might|may|could|hope|wish|if|imagine)\b|没有|没包|未包|希望|如果|想象/u.test(
        sentence,
      ) &&
      /(?:包|折|做|捏)(?:了|出|出了)?\s*(?:几|数|多|二|两|三|四|五|六|七|八|九|十|[2-9]\d*)\s*(?:个|只|份|批)?\s*(?:歪歪扭扭的|歪歪的|小)?饺子|\b(?:folded|made|shaped)\s+(?:(?:a\s+few|a\s+batch\s+of|some|several|many|two|three|four|five|[2-9]\d*)\s+)(?:(?:crooked|lopsided|wonky|little|small)\s+){0,3}dumplings\b/iu.test(
        sentence,
      ),
  );
}

/** A single folding record with no quantity cannot establish several dumplings. */
export function reportAddsUnrecordedDumplingCount(
  report: ReportOutcomeText,
  moments: readonly ReportOutcomeMoment[],
): boolean {
  const supportingIds = report.eventIds === undefined ? undefined : new Set(report.eventIds);
  const folds = moments.filter(
    (moment) =>
      (!supportingIds || supportingIds.has(moment.id)) &&
      moment.actionId === 'activity:wdk-crooked-dumpling-model' &&
      moment.outcome === 'success',
  );
  // Multiple or explicitly quantified older records remain compatible.
  if (
    folds.length !== 1 ||
    folds.some(
      (moment) =>
        assertsMultipleDumplings(moment.description ?? '') ||
        assertsMultipleDumplings(moment.descriptionZh ?? ''),
    )
  )
    return false;
  return assertsMultipleDumplings(report.title ?? '') || assertsMultipleDumplings(report.text);
}

export function reportAddsUnrecordedDumplingDetail(
  report: ReportOutcomeText,
  moments: readonly ReportOutcomeMoment[],
): boolean {
  return (
    reportAddsUnrecordedDumplingConsumption(report, moments) ||
    reportAddsUnrecordedDumplingCount(report, moments)
  );
}
