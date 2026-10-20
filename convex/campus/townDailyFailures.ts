import { v } from 'convex/values';
export const townDailyFailureCode = v.union(
  v.literal('timeout'),
  v.literal('provider'),
  v.literal('invalid_output'),
  v.literal('private_quotation'),
  v.literal('factual_mismatch'),
);
export type TownDailyFailureCode =
  | 'timeout'
  | 'provider'
  | 'invalid_output'
  | 'private_quotation'
  | 'factual_mismatch';
/** Inspect only a bounded message locally; persist/send only this closed-code vocabulary. */
export function classifyTownDailyFailure(error: unknown): TownDailyFailureCode {
  const message = (
    error instanceof Error ? error.message : typeof error === 'string' ? error : ''
  ).slice(0, 2048);
  if (/TOWN_DAILY_FACTUAL_REVIEW_REJECTED/.test(message)) return 'factual_mismatch';
  if (/TOWN_DAILY_FACTUAL_REVIEW_INVALID/.test(message)) return 'invalid_output';
  if (/TOWN_DAILY_PRIVATE_QUOTATION/.test(message)) return 'private_quotation';
  if (/timed?\s*out|timeout|AbortError|deadline exceeded|ETIMEDOUT/i.test(message))
    return 'timeout';
  if (
    /TOWN_DAILY_(?:CHAPTER_TITLE(?:_MISMATCH)?|PLAYER_AGENCY|INVENTED_FORUM_ACTION|REPEATED_CONTRIBUTION|QUOTE_(?:ATTRIBUTION|PROVENANCE_LIMIT)|OBJECT|KEYS|UNSAFE_TEXT|ARRAY|CAST|RESIDENT|SPEAKER|TRANSLATION_[A-Z_]+|REPORT_LENGTH|OUTPUT_LIMIT|MESSAGE_LIMIT|INCOMPLETE|STAGE)\b|LLM returned invalid JSON|Unexpected (?:token|end)|(?:JSON|[Rr]esponse).*?(?:invalid|parse|limit)|empty assistant content/.test(
      message,
    )
  )
    return 'invalid_output';
  return 'provider';
}
