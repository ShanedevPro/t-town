import { parseOutput, parsePaperZh } from './townDailyValidation';

/** Normalize harmless title formatting locally; never spend another provider request. */
export async function prepareTownPaper(raw: string, context: string): Promise<string> {
  const source = JSON.parse(context);
  const paper = parsePaperZh(parseOutput(raw), source.events?.minor?.length ?? 0);
  return JSON.stringify(paper);
}
