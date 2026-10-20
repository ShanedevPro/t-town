import type { Doc } from '../_generated/dataModel';
import type { TownDailyEditionView, TownDailyReportView } from '../../shared/townDaily';
import { findResident } from '../../data/campusResidents';
import { parseLlmJsonObject } from '../util/llmJson';
export const MAX_SOURCES = 48;
export const MAX_MESSAGES = 15;
export const LEASE_MS = 120_000;
export const DAY_MS = 86_400_000;
export const enabled = () => process.env.TOWN_DAILY_ENABLED === 'true';
export const automaticDailyEnabled = () =>
  enabled() &&
  !(
    process.env.TTOWN_ENV === 'development' &&
    process.env.TTOWN_LOCAL_PET_QA === 'true' &&
    process.env.TTOWN_LOCAL_MANUAL_DAILY === 'true'
  );
export function dateKey(at: number) {
  return new Date(at + 8 * 3600000).toISOString().slice(0, 10);
}
export function cutoffForDate(date: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('TOWN_DAILY_DATE');
  const at = Date.parse(`${date}T12:00:00Z`);
  if (!Number.isFinite(at) || dateKey(at) !== date) throw new Error('TOWN_DAILY_DATE');
  return at;
}
// Conservative exclusion of identifiable/sensitive material. Avoid ordinary-English false positives
// such as "address a need" and the conversational interjection "don't tell me".
export function unsafeText(text: string) {
  return /https?:\/\/|www\.|[\w.+-]+@[\w.-]+\.[a-z]{2,}|(?:\+?\d[\s()-]*){7,}|(?:微信|微.?信号|手机号|身份证|学号|住址|真名|保密|别告诉(?!我)|不要告诉(?!我)|抑郁|自杀|性侵|诊断|病历|密码|银行卡)|\b(?:wechat|weixin|(?:phone|mobile)(?:\s*(?:number|no\.?)|\s*[:：]\s*\+?\d)|(?:home|street|postal|residential|email)\s+address|address(?:\s+(?:is|was|at)\b|\s*[:：])|(?:my|his|her|their|your)\s+address|passport|student.?id|real.?name|password|diagnos\w*|suicid\w*|sexual|confidential|secret|don[’']t tell(?!\s+me\b)|do not share)(?=\W|$)/i.test(
    text,
  );
}
function obj(x: unknown): Record<string, unknown> {
  if (!x || typeof x !== 'object' || Array.isArray(x)) throw new Error('TOWN_DAILY_OBJECT');
  return x as Record<string, unknown>;
}
function keys(x: Record<string, unknown>, allowed: string[]) {
  if (Object.keys(x).some((k) => !allowed.includes(k))) throw new Error('TOWN_DAILY_KEYS');
}
export function boundedText(x: unknown, max: number) {
  if (
    typeof x !== 'string' ||
    !x.trim() ||
    x.length > max ||
    unsafeText(x) ||
    /[\u0000-\u0008]/.test(x)
  )
    throw new Error('TOWN_DAILY_UNSAFE_TEXT');
  return x.trim();
}
function arr(x: unknown, min: number, max: number): unknown[] {
  if (!Array.isArray(x) || x.length < min || x.length > max) throw new Error('TOWN_DAILY_ARRAY');
  return x;
}
export function validateCast(x: unknown): string[] {
  const cast = arr(x, 3, 5).map((k) => boundedText(k, 80));
  if (new Set(cast).size !== cast.length || cast.some((k) => !findResident(k)))
    throw new Error('TOWN_DAILY_CAST');
  return cast;
}
export type Story = NonNullable<Doc<'townDailyEditions'>['story']>;
export function parseStory(input: unknown, cast: string[]): Story {
  const x = obj(input);
  keys(x, ['main', 'minor', 'commitments']);
  const event = (input: unknown) => {
    const e = obj(input);
    keys(e, ['title', 'text', 'residents']);
    const residents = arr(e.residents, 1, 5).map((k) => boundedText(k, 80));
    if (residents.some((k) => !cast.includes(k)) || new Set(residents).size !== residents.length)
      throw new Error('TOWN_DAILY_RESIDENT');
    return { title: boundedText(e.title, 100), text: boundedText(e.text, 700), residents };
  };
  return {
    main: event(x.main),
    minor: arr(x.minor, 0, 2).map(event),
    commitments: arr(x.commitments, 0, 6).map((v) => boundedText(v, 240)),
  };
}
export function parseContribution(input: unknown, cast: string[]) {
  const x = obj(input);
  keys(x, ['text', 'nextSpeaker', 'end']);
  const nextSpeaker = boundedText(x.nextSpeaker, 80);
  if (!cast.includes(nextSpeaker) || typeof x.end !== 'boolean')
    throw new Error('TOWN_DAILY_SPEAKER');
  return { text: boundedText(x.text, 500), nextSpeaker, end: x.end };
}
type ZhReport = NonNullable<Doc<'townDailyEditions'>['paperZh']>['headline'];
function parseZhReport(input: unknown, minor: boolean): ZhReport {
  const x = obj(input);
  keys(
    x,
    minor ? ['kicker', 'title', 'paragraphs'] : ['kicker', 'title', 'subtitle', 'paragraphs'],
  );
  const paragraphs = arr(x.paragraphs, 1, minor ? 3 : 6).map((v) =>
    boundedText(v, minor ? 180 : 400),
  );
  if (paragraphs.join('').length > (minor ? 250 : 700)) throw new Error('TOWN_DAILY_REPORT_LENGTH');
  // Providers commonly emit null/empty optional fields. They mean absent, not unsafe content.
  const optionalText = (value: unknown, max: number) =>
    value == null || (typeof value === 'string' && !value.trim())
      ? undefined
      : boundedText(value, max);
  const kicker = optionalText(x.kicker, 50),
    subtitle = optionalText(x.subtitle, 180);
  return {
    title: boundedText(x.title, 100),
    paragraphs,
    ...(kicker === undefined ? {} : { kicker }),
    ...(subtitle === undefined ? {} : { subtitle }),
  };
}
/** A renderable heading; chapter meter and NPC literary quality are advisory. */
export function parseChapterTitle(input: unknown): string {
  try {
    return boundedText(input, 100).replace(/\s+/gu, '　');
  } catch {
    // Keep the existing unpublished-checkpoint migration and failure classification.
    throw new Error('TOWN_DAILY_CHAPTER_TITLE');
  }
}
export function parsePaperZh(input: unknown, minorCount: number) {
  const x = obj(input);
  keys(x, ['title', 'headline', 'briefs']);
  const title = parseChapterTitle(x.title);
  const headline = parseZhReport({ ...obj(x.headline), title }, false);
  return {
    title,
    headline: { ...headline, title },
    briefs: arr(x.briefs, 0, minorCount).map((v) => parseZhReport(v, true)),
  };
}
function translatedText(x: unknown, zh: string, max: number) {
  const b = obj(x);
  keys(b, ['zh', 'en']);
  if (b.zh !== zh) throw new Error('TOWN_DAILY_TRANSLATION_CHANGED_ZH');
  const en = boundedText(b.en, max);
  return { zh, en };
}
function translatedReport(input: unknown, zh: ZhReport, minor: boolean): TownDailyReportView {
  const x = obj(input);
  keys(
    x,
    minor ? ['kicker', 'title', 'paragraphs'] : ['kicker', 'title', 'subtitle', 'paragraphs'],
  );
  const p = obj(x.paragraphs);
  keys(p, ['zh', 'en']);
  if (JSON.stringify(p.zh) !== JSON.stringify(zh.paragraphs))
    throw new Error('TOWN_DAILY_TRANSLATION_CHANGED_ZH');
  const result: TownDailyReportView = {
    title: translatedText(x.title, zh.title, 240),
    paragraphs: {
      zh: zh.paragraphs,
      en: arr(p.en, zh.paragraphs.length, zh.paragraphs.length).map((v, index) => {
        const en = boundedText(v, 1600);
        return en;
      }),
    },
  };
  for (const key of ['kicker', 'subtitle'] as const) {
    if (zh[key] !== undefined) result[key] = translatedText(x[key], zh[key]!, 600);
    else if (x[key] !== undefined) throw new Error('TOWN_DAILY_TRANSLATION_ADDED_FIELD');
  }
  return result;
}
export function parseTranslation(input: unknown, run: Doc<'townDailyEditions'>) {
  const x = obj(input);
  keys(x, ['title', 'headline', 'briefs', 'messages']);
  const zh = run.paperZh!;
  const title = translatedText(x.title, zh.title, 240);
  const headline = translatedReport(x.headline, zh.headline, false);
  // New editions share one title across tabs; retain legacy editions with distinct titles.
  if (zh.title === zh.headline.title) headline.title = title;
  return {
    title,
    headline,
    briefs: arr(x.briefs, zh.briefs.length, zh.briefs.length).map((v, i) =>
      translatedReport(v, zh.briefs[i], true),
    ),
    messages: arr(x.messages, run.messages.length, run.messages.length).map((v, i) => {
      const m = obj(v);
      keys(m, ['residentKey', 'text']);
      if (m.residentKey !== run.messages[i].residentKey)
        throw new Error('TOWN_DAILY_TRANSLATION_SPEAKER');
      return {
        residentKey: run.messages[i].residentKey,
        text: translatedText(m.text, run.messages[i].text, 1400),
      };
    }),
  };
}
/** Keep Chinese verbatim in code; the translator only has to return the matching English fields. */
export function parseEnglishTranslation(input: unknown, run: Doc<'townDailyEditions'>) {
  const x = obj(input);
  // Accept a still-running older bilingual response, but verify its Chinese strings strictly.
  if (typeof x.title !== 'string') return parseTranslation(input, run);
  keys(x, ['title', 'headline', 'briefs', 'messages']);
  const zh = run.paperZh!;
  const pair = (original: string, translated: unknown) => ({ zh: original, en: translated });
  const report = (value: unknown, original: ZhReport, minor: boolean) => {
    const r = obj(value);
    keys(
      r,
      minor ? ['kicker', 'title', 'paragraphs'] : ['kicker', 'title', 'subtitle', 'paragraphs'],
    );
    return {
      title: pair(original.title, r.title),
      paragraphs: { zh: original.paragraphs, en: r.paragraphs },
      ...(r.kicker == null || r.kicker === ''
        ? {}
        : { kicker: pair(original.kicker ?? '', r.kicker) }),
      ...(r.subtitle == null || r.subtitle === ''
        ? {}
        : { subtitle: pair(original.subtitle ?? '', r.subtitle) }),
    };
  };
  return parseTranslation(
    {
      title: pair(zh.title, x.title),
      headline: report(x.headline, zh.headline, false),
      briefs: arr(x.briefs, zh.briefs.length, zh.briefs.length).map((r, i) =>
        report(r, zh.briefs[i], true),
      ),
      messages: arr(x.messages, run.messages.length, run.messages.length).map((value, i) => {
        const m = obj(value);
        keys(m, ['residentKey', 'text']);
        return { residentKey: m.residentKey, text: pair(run.messages[i].text, m.text) };
      }),
    },
    run,
  );
}
export function parseOutput(raw: string): unknown {
  if (raw.length > 45000) throw new Error('TOWN_DAILY_OUTPUT_LIMIT');
  return parseLlmJsonObject(raw);
}
export function publicView(run: Doc<'townDailyEditions'>): TownDailyEditionView | null {
  if (run.status !== 'published' || !run.content || !run.publishedAt) return null;
  return {
    id: run._id,
    dateKey: run.dateKey,
    participants: run.participants,
    ...run.content,
    publishedAt: run.publishedAt,
  };
}
