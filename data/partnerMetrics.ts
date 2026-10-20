export type PartnerMetricEvent = {
  campaignId: string;
  kind: 'impression' | 'click' | 'open' | 'switch' | 'details';
  source: 'map' | 'panel';
};
export type PartnerMetricsView = {
  enabled: boolean;
  startedAt: number | null;
  updatedAt: number | null;
  impressions: number;
  clicks: number;
  interactions: number;
  rows: {
    campaignId: string;
    name: string;
    impressions: number;
    clicks: number;
    interactions: number;
  }[];
};
export const PARTNER_IMPRESSION_GAP_MS = 1000;
export const PARTNER_CLICK_GAP_MS = 1000;
