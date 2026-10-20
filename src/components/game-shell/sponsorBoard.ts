import { PKU_UNIVERSITY_ID, THU_UNIVERSITY_ID } from '../../../convex/campus/config';

import { THU_MAP_PROPS } from '../../../convex/campus/mapProps';

export const SPONSOR_BOARD_ASSET_URL =
  '/ai-town/assets/sponsor-board/campus-supporters-board-garden-v3.webp';
export const SPONSOR_BOARD_ROTATION_MS = 60_000;
export const SPONSOR_BOARD_DISPLAY_WIDTH = 76;
export const SPONSOR_BOARD_DISPLAY_HEIGHT = 56;
export const SPONSOR_BOARD_ARTWORK_FRAME = {
  x: -22,
  y: -28,
  width: 44,
  height: 15,
} as const;

export type SponsorBoardPlacement = {
  x: number;
  y: number;
};

const SPONSOR_BOARD_PLACEMENTS: Record<string, SponsorBoardPlacement> = {
  // Keep sponsor messages discoverable without competing with the central
  // lawn, NPC cluster, or Social Station. The smaller board sits in a clear
  // northeast-grove pocket. Its solid base leaves the grove entrance open.
  [THU_UNIVERSITY_ID]: THU_MAP_PROPS.sponsorBoard.anchor,
  // PKU uses the quiet southeast-garden edge above the perimeter path rather
  // than standing on the path itself.
  [PKU_UNIVERSITY_ID]: { x: 34, y: 33.5 },
};

export type SponsorCampaignView = {
  id: string;
  sponsorName: string;
  artworkUrl?: string;
  posterUrl?: string;
  metricsEnabled?: boolean;
  headline: string;
  body: string;
  ctaLabel?: string;
  ctaUrl?: string;
  startsAt: number;
  endsAt: number;
};

export function resolveSponsorBoardFeature(value: unknown): boolean {
  return value === 'true';
}

export function getSponsorBoardPlacement(universityId: string): SponsorBoardPlacement | undefined {
  return SPONSOR_BOARD_PLACEMENTS[universityId];
}

export function getRotatingSponsorIndex(
  campaignCount: number,
  elapsedMilliseconds: number,
): number {
  if (!Number.isFinite(campaignCount) || campaignCount <= 1) return 0;
  const elapsed = Number.isFinite(elapsedMilliseconds) ? Math.max(0, elapsedMilliseconds) : 0;
  return Math.floor(elapsed / SPONSOR_BOARD_ROTATION_MS) % Math.floor(campaignCount);
}

export function isSafeSponsorCtaUrl(value?: string): boolean {
  if (!value) return false;
  try {
    const url = new URL(value);
    return Boolean(url.protocol === 'https:' && url.hostname && !url.username && !url.password);
  } catch {
    return false;
  }
}
