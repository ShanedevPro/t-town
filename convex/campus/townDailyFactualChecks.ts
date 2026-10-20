import type { Doc } from '../_generated/dataModel';
import type { QueryCtx } from '../_generated/server';
import { campusResidents } from '../../data/campusResidents';

export type TownDailyFactualEvidence = Readonly<{
  evidenceId: string;
  channel: 'forumPost' | 'forumReply' | 'privateMessage' | 'story' | 'nightChat';
  text: string;
  nickname?: string;
  residentKey?: string;
  actor?: 'student' | 'resident';
}>;
export type TownDailyFactualCheck = Readonly<{
  checkId: string;
  kind: 'source_channel' | 'completed_action' | 'heading';
  field: string;
  text: string;
  nickname?: string;
  claimedChannel?: 'forum' | 'private';
  residentKey?: string;
  /** Explicit intentions or unresolved states may remain unperformed in a heading. */
  allowsUnperformed?: boolean;
  reportsSpeech?: boolean;
}>;
export type TownDailyFactualLedger = Readonly<{
  checks: readonly TownDailyFactualCheck[];
  evidence: readonly TownDailyFactualEvidence[];
}>;
type EditionRecords = Pick<Doc<'townDailyEditions'>, 'story' | 'messages' | 'content'>;
const rejected = (): never => {
  throw new Error('TOWN_DAILY_FACTUAL_REVIEW_REJECTED');
};
const invalid = (): never => {
  throw new Error('TOWN_DAILY_FACTUAL_REVIEW_INVALID');
};
const normalize = (text: string) => text.replace(/\s+/gu, ' ').trim();
export const TOWN_DAILY_FACTUAL_CHECK_LIMIT = 12;
const clauses = (text: string, nicknames: readonly string[] = []) => {
  const protectedRanges: [number, number][] = [];
  for (const nickname of nicknames) {
    if (!nickname) continue;
    for (
      let from = 0, index = text.indexOf(nickname);
      index >= 0;
      index = text.indexOf(nickname, from)
    ) {
      protectedRanges.push([index, index + nickname.length]);
      from = index + nickname.length;
    }
  }
  const result: string[] = [];
  let start = 0;
  for (const match of text.matchAll(/[。！？.!?；;\n]/gu)) {
    const index = match.index!;
    if (protectedRanges.some(([from, to]) => from <= index && index < to)) continue;
    result.push(text.slice(start, index + 1));
    start = index + 1;
  }
  if (start < text.length) result.push(text.slice(start));
  return result;
};
const futureActors = [
  '我',
  '他',
  '她',
  ...campusResidents.flatMap((resident) => [resident.name, resident.fullName]),
].join('|');
const futureOnly = new RegExp(
  `^[“「\\s]*(?:${futureActors})(?:(?:今晚|明早|明天|明晚|稍后|下次|之后)(?:就|再)?(?:把|去|做|补|重|再)|得先|得(?:把|去|再)|打算|准备(?:先|把|去|在|明)|计划(?:先|把|去|在|明)|要先|将(?:要|会|把))|^[“「\\s]*(?:明天|明早|明晚|下次)|\\b(?:I|he|she|they) (?:will|must|plan to|intend to)\\b`,
  'iu',
);
/** Bounded explicit claims only. The ordinary review still checks all other semantics. */
export function buildTownDailyFactualLedger(
  records: EditionRecords,
  sources: readonly Omit<TownDailyFactualEvidence, 'evidenceId'>[],
): TownDailyFactualLedger {
  const evidence: TownDailyFactualEvidence[] = sources.map((source, i) =>
    Object.freeze({ ...source, evidenceId: `source-${i + 1}` }),
  );
  if (records.story)
    for (const [i, event] of [records.story.main, ...records.story.minor].entries())
      evidence.push(
        Object.freeze({ evidenceId: `story-${i + 1}`, channel: 'story', text: event.text }),
      );
  for (const [i, message] of records.messages.entries())
    evidence.push(
      Object.freeze({
        evidenceId: `chat-${i + 1}`,
        channel: 'nightChat',
        residentKey: message.residentKey,
        text: message.text,
      }),
    );
  const checks: TownDailyFactualCheck[] = [];
  const names = [
    ...new Set(sources.flatMap((source) => (source.nickname ? [source.nickname] : []))),
  ];
  const add = (check: Omit<TownDailyFactualCheck, 'checkId'>) => {
    // An overflowing edition must be revised, never approved after dropping claims.
    if (checks.length >= TOWN_DAILY_FACTUAL_CHECK_LIMIT) rejected();
    checks.push(Object.freeze({ ...check, checkId: `check-${checks.length + 1}` }));
  };
  const inspect = (text: string, field: string, residentKey?: string) => {
    for (const clause of clauses(text, names)) {
      if (/[?？]\s*$/u.test(clause)) continue;
      const channels: ('forum' | 'private')[] = [];
      if (/论坛|公开帖|\b(?:forum|thread|post|posted)\b/iu.test(clause)) channels.push('forum');
      if (
        /私聊|私信|私下(?:说|问|聊)|私人(?:消息|对话)|\bprivate (?:message|chat|conversation)\b/iu.test(
          clause,
        )
      )
        channels.push('private');
      for (const nickname of names)
        if (clause.includes(nickname))
          for (const claimedChannel of channels)
            add({
              kind: 'source_channel',
              field,
              text: clause.trim(),
              nickname,
              claimedChannel,
              ...(residentKey ? { residentKey } : {}),
            });
    }
  };
  if (records.story)
    for (const [i, event] of [records.story.main, ...records.story.minor].entries())
      inspect(event.text, `story.${i === 0 ? 'main' : `minor[${i - 1}]`}.text`);
  if (records.content) {
    const visit = (value: unknown, field: string, residentKey?: string): void => {
      if (typeof value === 'string') inspect(value, field, residentKey);
      else if (Array.isArray(value))
        value.forEach((item, i) => visit(item, `${field}[${i}]`, residentKey));
      else if (value && typeof value === 'object')
        for (const [key, item] of Object.entries(value))
          if (key !== 'residentKey') visit(item, `${field}.${key}`, residentKey);
    };
    for (const [key, value] of Object.entries(records.content))
      if (key !== 'messages') visit(value, `edition.${key}`);
    for (const [i, message] of records.content.messages.entries())
      visit(message.text, `edition.messages[${i}].text`, message.residentKey);
  }
  return Object.freeze({ checks: Object.freeze(checks), evidence: Object.freeze(evidence) });
}

/** Only material already selected for this run; omit account/source identifiers. */
export async function loadTownDailyFactualLedger(
  db: QueryCtx['db'],
  run: Doc<'townDailyEditions'>,
) {
  const sources: Omit<TownDailyFactualEvidence, 'evidenceId'>[] = [];
  for (const id of run.sourceIds) {
    const source = await db.get(id);
    if (!source?.valid || source.createdAt !== run.cutoff) continue;
    let material: Record<string, unknown>;
    try {
      material = JSON.parse(source.material);
    } catch {
      continue;
    }
    if (!material || typeof material.nickname !== 'string') continue;
    if (source.type === 'privateMessage') {
      if (!source.residentKey || !run.participants.includes(source.residentKey)) continue;
      for (const actor of ['student', 'resident'] as const)
        if (typeof material[actor] === 'string')
          sources.push({
            channel: 'privateMessage',
            nickname: material.nickname,
            residentKey: source.residentKey,
            actor,
            text: material[actor] as string,
          });
    } else if (typeof material.text === 'string')
      sources.push({
        channel: source.type,
        nickname: material.nickname,
        actor: 'student',
        text: material.text,
      });
  }
  return buildTownDailyFactualLedger(run, sources);
}

/** A negative verdict may omit bindings, but its supplied rows must still be well formed. */
export function assertTownDailyFactualCheckFormat(input: unknown): void {
  if (!Array.isArray(input) || input.length > TOWN_DAILY_FACTUAL_CHECK_LIMIT) invalid();
  for (const raw of input as unknown[]) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) invalid();
    if (Object.getPrototypeOf(raw) !== Object.prototype && Object.getPrototypeOf(raw) !== null)
      invalid();
    const row = raw as Record<string, unknown>;
    if (
      Object.keys(row).length !== 4 ||
      !['checkId', 'evidenceId', 'quote', 'state'].every((key) =>
        Object.prototype.hasOwnProperty.call(row, key),
      ) ||
      typeof row.checkId !== 'string' ||
      typeof row.evidenceId !== 'string' ||
      typeof row.quote !== 'string' ||
      row.quote.length > 350 ||
      normalize(row.quote).length < 6 ||
      typeof row.state !== 'string' ||
      !['forum', 'private', 'completed', 'planned', 'ongoing', 'uncertain'].includes(row.state)
    )
      invalid();
  }
}

/** Exact identity/quote/state binding; semantic support remains the model's task. */
export function assertTownDailyFactualChecks(input: unknown, ledger: TownDailyFactualLedger): void {
  assertTownDailyFactualCheckFormat(input);
  const rows = input as Record<string, unknown>[];
  if (rows.length !== ledger.checks.length) invalid();
  const seen = new Set<string>();
  for (const row of rows) {
    const check = ledger.checks.find((item) => item.checkId === row.checkId);
    const evidence = ledger.evidence.find((item) => item.evidenceId === row.evidenceId);
    if (
      !check ||
      !evidence ||
      seen.has(row.checkId as string) ||
      !normalize(evidence.text).includes(normalize(row.quote as string))
    )
      invalid();
    seen.add(row.checkId as string);
    if (check!.kind === 'source_channel') {
      const channel =
        evidence!.channel === 'forumPost' || evidence!.channel === 'forumReply'
          ? 'forum'
          : evidence!.channel === 'privateMessage'
            ? 'private'
            : undefined;
      if (
        channel !== check!.claimedChannel ||
        row.state !== channel ||
        evidence!.nickname !== check!.nickname
      )
        rejected();
      if (
        channel === 'private' &&
        check!.residentKey &&
        /(?:告诉我|问我|向我|\b(?:told|asked) me\b)/iu.test(check!.text) &&
        evidence!.residentKey !== check!.residentKey
      )
        rejected();
    } else {
      if (!['story', 'nightChat'].includes(evidence!.channel)) rejected();
      if (check!.kind === 'completed_action' && row.state !== 'completed') rejected();
      if (
        check!.kind === 'heading' &&
        (!['completed', 'planned', 'ongoing', 'uncertain'].includes(row.state as string) ||
          (!check!.allowsUnperformed && !['completed', 'ongoing'].includes(row.state as string)))
      )
        rejected();
      const quote = normalize(row.quote as string);
      // A quote snipped from a future-only sentence is still future evidence.
      for (const clause of clauses(evidence!.text))
        if (
          normalize(clause).includes(quote) &&
          futureOnly.test(clause.trim()) &&
          (check!.kind === 'completed_action' ||
            (check!.kind === 'heading' && !check!.allowsUnperformed && !check!.reportsSpeech))
        )
          rejected();
    }
  }
}
