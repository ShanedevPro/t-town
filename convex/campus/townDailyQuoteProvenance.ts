import { campusResidents } from '../../data/campusResidents';
import type { Doc } from '../_generated/dataModel';

type Story = Doc<'townDailyEditions'>['story'];
type Message = Doc<'townDailyEditions'>['messages'][number];
export type TownDailyRecordedQuote = Readonly<{
  quoteId: string;
  residentKey: string;
  text: string;
  field: string;
}>;
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const actors = campusResidents.flatMap((resident) =>
  [...new Set([resident.fullName, resident.name])].map((name) => ({ name, key: resident.key })),
);
const names = actors
  .map(({ name }) => escape(name))
  .sort((a, b) => b.length - a.length)
  .join('|');
const quotePattern = /[“「]([^”」\n]{1,480})[”」]/gu;
// Detect unsupported long editorial speech too, so the supported window cannot
// be bypassed. Story metadata and new NPC dialogue keep their existing bounds.
const editorialQuotePattern = /[“「]([^”」\n]+)[”」]/gu;
const normalize = (text: string) => text.replace(/\s+/gu, '').replace(/[。！？.!?]+$/u, '');
const actorKey = (name: string | undefined) => actors.find((actor) => actor.name === name)?.key;
const failed = (): never => {
  throw new Error('TOWN_DAILY_QUOTE_ATTRIBUTION');
};

/** Only unambiguous named-subject colon quotes; never guess the referent of a pronoun. */
function namedQuotes(text: string) {
  const result: { residentKey: string; text: string; index: number }[] = [];
  for (const quote of text.matchAll(quotePattern)) {
    const normalized = normalize(quote[1]);
    if (Array.from(normalized).length < 4 || Array.from(normalized).length > 240) continue;
    const before = text.slice(0, quote.index);
    const boundary = Math.max(
      ...['。', '！', '？', '”', '」', '\n'].map((mark) => before.lastIndexOf(mark)),
    );
    const clause = before.slice(boundary + 1).trim();
    for (const actor of actors) {
      const prefix = new RegExp(
        `^(?:(?:随后|后来|这时|最后|接着|于是|然后)[，,]?\\s*)?${escape(actor.name)}([^。！？“”「」\\n]{0,24})[：:]\\s*$`,
      ).exec(clause);
      if (!prefix || actors.some((other) => prefix[1].includes(other.name))) continue;
      result.push({ residentKey: actor.key, text: quote[1], index: quote.index! });
      break;
    }
  }
  return result;
}

/** Public NPC story only; no student records, account IDs or private conversation text. */
export function recordedTownDailyQuotes(story: Story): readonly TownDailyRecordedQuote[] {
  const result: TownDailyRecordedQuote[] = [];
  if (story)
    for (const [index, event] of [story.main, ...story.minor].entries())
      for (const quote of namedQuotes(event.text)) {
        if (result.length >= 24) throw new Error('TOWN_DAILY_QUOTE_PROVENANCE_LIMIT');
        result.push(
          Object.freeze({
            quoteId: `quote-${result.length + 1}`,
            residentKey: quote.residentKey,
            text: quote.text,
            field: index ? `story.minor[${index - 1}].text` : 'story.main.text',
          }),
        );
      }
  return Object.freeze(result);
}

function historicalClaims(text: string, speaker?: string, includeNegated = false) {
  const claims: { residentKey: string; text: string; index: number }[] = [];
  const pattern = new RegExp(
    `(?:((${names})\\s*[，,]?\\s*)?(我|你)(?:(?:刚才|之前|方才|先前|此前)(?:说的|讲的)?)?那(?:句话|句)|(${names})(?:的|说的|讲的)?那(?:句话|句))\\s*[“「]([^”」\\n]{1,480})[”」]`,
    'gu',
  );
  for (const match of text.matchAll(pattern)) {
    const before = text.slice(Math.max(0, match.index! - 16), match.index);
    if (
      !includeNegated &&
      /(?:不是|并非|不算|未曾说过|没有说过|(?:别|不要)把[^。！？]{0,8}(?:当成|说成))\s*$/u.test(
        before,
      )
    )
      continue;
    const residentKey =
      match[3] === '我' ? speaker : actorKey(match[3] === '你' ? match[2] : match[4]);
    const quote = normalize(match[5]);
    if (residentKey && Array.from(quote).length >= 4 && Array.from(quote).length <= 240)
      claims.push({ residentKey, text: quote, index: match.index! });
  }
  return claims;
}

function actuallySaid(message: Message, fragment: string) {
  const text = message.text;
  // Removing an unrelated quoted concept below must not stitch together a
  // fragment that never appeared continuously in the actual utterance.
  if (!normalize(text).includes(fragment)) return false;
  const priorClaims = historicalClaims(text, message.residentKey, true);
  const quoted = [...text.matchAll(quotePattern)];
  const attributed = namedQuotes(text);
  const refersToOther = (before: string) =>
    actors.some(
      (actor) =>
        actor.key !== message.residentKey &&
        new RegExp(
          `${escape(actor.name)}[^，,；;。！？“”「」\\n]{0,12}(?:说|讲|那句|的话|嫌|认为|觉得|指出|表示|提醒|告诉|批评|评价)[^，,；;。！？“”「」\\n]{0,8}$`,
        ).test(before),
    );
  for (const clause of text.replace(quotePattern, '').split(/[。！？\n]/u)) {
    const normalized = normalize(clause);
    const position = normalized.indexOf(fragment);
    if (position >= 0 && !refersToOther(normalized.slice(0, position))) return true;
  }
  for (const quote of quoted) {
    if (!normalize(quote[1]).includes(fragment)) continue;
    if (
      priorClaims.some(
        (claim) =>
          claim.index <= quote.index! &&
          claim.text.includes(fragment) &&
          !/[”」]/u.test(text.slice(claim.index, quote.index)),
      )
    )
      continue;
    if (
      attributed.some(
        (record) => record.index === quote.index && record.residentKey !== message.residentKey,
      )
    )
      continue;
    // “Xing's remark …” is a reference, not a new self-authored utterance.
    const before = text.slice(Math.max(0, quote.index! - 28), quote.index);
    if (refersToOther(before)) continue;
    return true;
  }
  return false;
}

/** An explicit speech attribution, not a quoted concept or an inferred speaker. */
function editorialQuotes(text: string) {
  const result = namedQuotes(text)
    .filter(
      (quote) =>
        !/(?:没(?:有)?|并未|未曾|不曾|不是|并非)(?:说|道|表示|强调|指出|提醒|回应|回答|承认|反驳|批评|告诫|感叹|喊)[：:]\s*$/u.test(
          text.slice(0, quote.index),
        ),
    )
    .map((quote) => ({ ...quote, text: normalize(quote.text) }));
  for (const quote of text.matchAll(editorialQuotePattern)) {
    const fragment = normalize(quote[1]);
    if (Array.from(fragment).length < 4) continue;
    if (result.some((claim) => claim.index === quote.index)) continue;
    const before = text.slice(Math.max(0, quote.index! - 64), quote.index);
    const after = text.slice(quote.index! + quote[0].length);
    for (const actor of actors) {
      const name = escape(actor.name);
      const speech = new RegExp(
        `${name}([^。！？“”「」\\n]{0,24})(?:说|道|表示|强调|指出|提醒|回应|回答|承认|反驳|批评|告诫|感叹|喊)[：:]?\\s*$`,
      ).exec(before);
      const by = new RegExp(`${name}\\s*(?:以|用|拿)\\s*$`).exec(before);
      const attributedBy =
        by &&
        /^[，,\s]*(?:予以|加以)?(?:驳回|反驳|回应|回答|拒绝|否定|提醒|批评|告诫|劝说)/u.test(after);
      const prefix = speech ?? (attributedBy ? by : null);
      if (!prefix) continue;
      if (
        speech &&
        (actors.some((other) => speech[1].includes(other.name)) ||
          /(?:没(?:有)?|并未|未曾|不曾|未|不是|并非|不(?:会|再)?|别|不要)\s*$/u.test(speech[1]))
      )
        continue;
      if (/(?:不是|并非)\s*$/u.test(before.slice(0, prefix.index))) continue;
      if (Array.from(fragment).length > 240) failed();
      result.push({ residentKey: actor.key, text: fragment, index: quote.index! });
      break;
    }
  }
  return result;
}

/** Editorial speech requires an exact owned fragment; unquoted paraphrases need semantic review. */
export function assertTownDailyQuoteAttribution(
  story: Story,
  prior: readonly Message[],
  speaker: string | undefined,
  text: string,
  editorial = false,
) {
  const recorded = recordedTownDailyQuotes(story);
  const claims = historicalClaims(text, speaker);
  // An editor cannot introduce new speech. A fresh NPC contribution may.
  if (editorial) claims.push(...editorialQuotes(text));
  for (const claim of claims) {
    const matching = recorded.filter((quote) => normalize(quote.text).includes(claim.text));
    const owned =
      matching.some((quote) => quote.residentKey === claim.residentKey) ||
      prior.some(
        (message) => message.residentKey === claim.residentKey && actuallySaid(message, claim.text),
      );
    // Editorial speech must be an exact continuous fragment of an actual
    // utterance, including Night Chat-only speech. Missing/edited words cannot
    // be authorized merely because the story contains no matching quotation.
    if (editorial ? !owned : matching.length && !owned) failed();
  }
}

export function assertTownDailyConversationQuotes(story: Story, messages: readonly Message[]) {
  for (let i = 0; i < messages.length; i++)
    assertTownDailyQuoteAttribution(
      story,
      messages.slice(0, i),
      messages[i].residentKey,
      messages[i].text,
    );
}

export function assertTownDailyEditorialQuotes(
  story: Story,
  messages: readonly Message[],
  paper: unknown,
) {
  const visit = (value: unknown, depth: number): void => {
    if (depth > 6) throw new Error('TOWN_DAILY_KEYS');
    if (typeof value === 'string')
      assertTownDailyQuoteAttribution(story, messages, undefined, value, true);
    else if (Array.isArray(value)) value.forEach((item) => visit(item, depth + 1));
    else if (value && typeof value === 'object')
      for (const [key, item] of Object.entries(value))
        if (key !== 'messages' && key !== 'residents' && key !== 'residentKey')
          visit(item, depth + 1);
  };
  visit(paper, 0);
}

export const TOWN_DAILY_QUOTE_PROVENANCE_RULES = ` When supplied, quotedSpeech records public NPC fiction with fixed speaker ownership. Preserve who spoke an earlier quoted remark, who heard it, and who or what was criticized. A listener repeating or paraphrasing a criticism does not retroactively become its original speaker. Before saying “your earlier words”, “my remark”, “你那句” or “我那句”, check the named story speaker and actual earlier contributions. Do not treat a prior mistaken attribution or somebody accepting it as new proof. The recorded Night Chat is authorized new fiction but cannot rewrite an earlier quotation's speaker; reject that contradiction even if the editor copied it faithfully. New fictional dialogue and independently reusing ordinary wording are allowed, but must remain new utterances instead of silently rewriting the earlier record. Attribute a critique to its recorded speaker, not the actor who was criticized. Editors and translators must preserve that ownership too, including English references and paraphrases that the exact-text guard cannot check. Add a distinct contribution instead of repeating an earlier closing warning or directive after a small new point; when the discussion is resolved, end naturally.`;
