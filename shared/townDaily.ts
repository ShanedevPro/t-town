/** Public contract. Never add source IDs, account IDs or private excerpts here. */
export type TownDailyBilingualText = { zh: string; en: string };
export type TownDailyReportView = {
  kicker?: TownDailyBilingualText;
  title: TownDailyBilingualText;
  subtitle?: TownDailyBilingualText;
  paragraphs: { zh: string[]; en: string[] };
};
export type TownDailyEditionView = {
  id: string;
  dateKey: string;
  title: TownDailyBilingualText;
  participants: string[];
  headline: TownDailyReportView;
  briefs: Array<Omit<TownDailyReportView, 'subtitle'>>;
  messages: Array<{ residentKey: string; text: TownDailyBilingualText }>;
  publishedAt: number;
};
export type TownDailyEditionSummary = Pick<TownDailyEditionView, 'id' | 'dateKey'>;
export type TownDailyEditionResult = {
  edition: TownDailyEditionView | null;
  status: 'ready' | 'empty' | 'generating' | 'failed';
  enabled: boolean;
};
export type TownDailyChatDisclosure = { enabled: boolean; accepted: boolean; version: string };
export const TOWN_DAILY_DISCLOSURE_VERSION = 'town-daily-2026-09-28-v1';
