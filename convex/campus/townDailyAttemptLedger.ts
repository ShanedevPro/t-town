export type TownDailyPrimaryStage = 'story' | 'editor' | 'translate' | 'verify';
export type TownDailyComplexStage = TownDailyPrimaryStage | 'titleRepair';
export type TownDailyComplexStageAttempts = Record<TownDailyComplexStage, number>;
export type TownDailyPrimaryAttemptCap = 3 | 4;
export type TownDailyPrimaryAttemptCaps =
  | TownDailyPrimaryAttemptCap
  | Partial<Record<TownDailyPrimaryStage, TownDailyPrimaryAttemptCap>>;

const COMPLEX_STAGES: readonly TownDailyComplexStage[] = [
  'story',
  'editor',
  'translate',
  'verify',
  'titleRepair',
];
const SIGNATURE_PATTERN = /^[0-9a-f]{16}$/;
const MAX_REJECTED_SIGNATURES = 2;

export function emptyComplexStageAttempts(): TownDailyComplexStageAttempts {
  return { story: 0, editor: 0, translate: 0, verify: 0, titleRepair: 0 };
}

function isComplexStage(stage: string): stage is TownDailyComplexStage {
  return COMPLEX_STAGES.includes(stage as TownDailyComplexStage);
}

function validLedger(counters: TownDailyComplexStageAttempts): boolean {
  return COMPLEX_STAGES.every((stage) => {
    const count = counters[stage];
    return Number.isInteger(count) && count >= 0 && count <= (stage === 'titleRepair' ? 1 : 4);
  });
}

/** Missing legacy ledgers have no inferred balance; the caller owns legacy accounting. */
export function currentComplexAttempts(
  stage: string,
  counters?: TownDailyComplexStageAttempts,
): number | undefined {
  if (!isComplexStage(stage) || counters === undefined) return undefined;
  if (!counters || !validLedger(counters)) throw new Error('TOWN_DAILY_ATTEMPT_LEDGER_INVALID');
  return counters[stage];
}

/** Reserve one physical request without resetting another stage or a previous revision. */
export function incrementComplexAttempt(
  stage: string,
  counters: TownDailyComplexStageAttempts | undefined,
  primaryCap: TownDailyPrimaryAttemptCap = 4,
): TownDailyComplexStageAttempts | null {
  if (
    !isComplexStage(stage) ||
    !counters ||
    !validLedger(counters) ||
    (primaryCap !== 3 && primaryCap !== 4)
  )
    return null;
  const cap = stage === 'titleRepair' ? 1 : primaryCap;
  if (counters[stage] >= cap) return null;
  return { ...counters, [stage]: counters[stage] + 1 };
}

/** Eligibility only: source validity, rejection status and new-content checks belong to the caller. */
export function canReviseRejectedDaily(
  run: {
    stage: string;
    complexStageAttempts?: TownDailyComplexStageAttempts;
    factualRevisions?: number;
  },
  caps: TownDailyPrimaryAttemptCaps = 4,
): boolean {
  const counters = run.complexStageAttempts;
  const revisions = run.factualRevisions ?? 0;
  if (
    run.stage !== 'verify' ||
    !counters ||
    !validLedger(counters) ||
    !caps ||
    (typeof caps !== 'number' && typeof caps !== 'object') ||
    !Number.isInteger(revisions) ||
    revisions < 0 ||
    revisions >= 2
  )
    return false;
  return (['editor', 'translate', 'verify'] as const).every((stage) => {
    const cap = typeof caps === 'number' ? caps : (caps?.[stage] ?? 4);
    return (cap === 3 || cap === 4) && counters[stage] < cap;
  });
}

/** Retain every prior rejected signature; never discard one to make room for another attempt. */
export function appendRejectedDailySignature(
  rejected: readonly string[] | undefined,
  signature: string,
): string[] | null {
  if (
    typeof signature !== 'string' ||
    !SIGNATURE_PATTERN.test(signature) ||
    (rejected !== undefined &&
      (!Array.isArray(rejected) ||
        rejected.length > MAX_REJECTED_SIGNATURES ||
        rejected.some((value) => typeof value !== 'string' || !SIGNATURE_PATTERN.test(value))))
  )
    return null;
  const previous = [...new Set(rejected ?? [])];
  if (previous.includes(signature)) return previous;
  if (previous.length >= MAX_REJECTED_SIGNATURES) return null;
  return [...previous, signature];
}

/** A bounded, non-security content identity. It does not establish factual support. */
export function townDailyContentSignature(content: unknown): string {
  const active = new Set<object>();
  let characters = 0;
  let nodes = 0;
  const invalid = () => {
    throw new Error('TOWN_DAILY_CONTENT_SIGNATURE_INVALID');
  };
  const chunk = (value: string): string => {
    characters += value.length;
    if (characters > 262_144) invalid();
    return value;
  };
  const canonical = (value: unknown, depth = 0): string => {
    if (++nodes > 20_000 || depth > 64) invalid();
    if (value === null) return chunk('null');
    if (typeof value === 'string') {
      if (value.length > 262_144) invalid();
      return chunk(JSON.stringify(value.replace(/\s+/gu, ' ').trim()));
    }
    if (typeof value === 'boolean') return chunk(String(value));
    if (typeof value === 'number') {
      if (!Number.isFinite(value)) invalid();
      return chunk(JSON.stringify(value));
    }
    if (!value || typeof value !== 'object' || active.has(value)) return invalid();
    const prototype = Object.getPrototypeOf(value);
    if (!Array.isArray(value) && prototype !== Object.prototype && prototype !== null)
      return invalid();
    active.add(value);
    let result: string;
    if (Array.isArray(value)) {
      if (value.length > 20_000) invalid();
      const entries = Array.from(
        value,
        (entry, index) =>
          (index ? chunk(',') : '') + canonical(entry === undefined ? null : entry, depth + 1),
      );
      result = chunk('[') + entries.join('') + chunk(']');
    } else {
      const object = value as Record<string, unknown>;
      const entries = Object.keys(object)
        .filter((key) => object[key] !== undefined)
        .sort()
        .map(
          (key, index) =>
            (index ? chunk(',') : '') +
            chunk(JSON.stringify(key)) +
            chunk(':') +
            canonical(object[key], depth + 1),
        );
      result = chunk('{') + entries.join('') + chunk('}');
    }
    active.delete(value);
    return result;
  };
  const text = canonical(content);
  let first = 0xdeadbeef;
  let second = 0x41c6ce57;
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index);
    first = Math.imul(first ^ code, 2_654_435_761);
    second = Math.imul(second ^ code, 1_597_334_677);
  }
  first =
    Math.imul(first ^ (first >>> 16), 2_246_822_507) ^
    Math.imul(second ^ (second >>> 13), 3_266_489_909);
  second =
    Math.imul(second ^ (second >>> 16), 2_246_822_507) ^
    Math.imul(first ^ (first >>> 13), 3_266_489_909);
  return (first >>> 0).toString(16).padStart(8, '0') + (second >>> 0).toString(16).padStart(8, '0');
}
