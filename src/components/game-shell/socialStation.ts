import { THU_MAP_PROPS } from '../../../convex/campus/mapProps';
import { socialAssetPath } from './socialAssets';

export const SOCIAL_POST_CATEGORIES = ['buddy', 'interest', 'career', 'new_friends'] as const;
export type SocialPostCategory = (typeof SOCIAL_POST_CATEGORIES)[number];

export type SocialStationState = {
  eligible: boolean;
  hasActiveCard?: boolean;
  responseActivityCount?: number;
  activePostCategory: SocialPostCategory | null;
  pendingThreadCount: number;
  unreadMessageCount: number;
};

export const IDLE_SOCIAL_STATION_STATE: SocialStationState = {
  eligible: false,
  activePostCategory: null,
  pendingThreadCount: 0,
  unreadMessageCount: 0,
};

export type SocialStationAssets = {
  idle: string;
  categories: Record<SocialPostCategory, string>;
  envelope: string;
  waves: readonly [string, string];
};

export type SocialStationConfig = {
  /** @deprecated Use assets.idle. Kept while older map renderers migrate. */
  assetPath: string;
  assets: SocialStationAssets;
  tile: { x: number; y: number };
  approachTile: { x: number; y: number };
  alternateApproachTiles: readonly { x: number; y: number }[];
  interactionRadius: number;
};

const STATION_ASSETS: SocialStationAssets = {
  idle: socialAssetPath('signal-station/station-idle.png'),
  categories: {
    buddy: socialAssetPath('signal-station/station-buddy.png'),
    interest: socialAssetPath('signal-station/station-friends.png'),
    career: socialAssetPath('signal-station/station-networking.png'),
    new_friends: socialAssetPath('signal-station/station-dating.png'),
  },
  envelope: socialAssetPath('signal-station/station-envelope.png'),
  waves: [
    socialAssetPath('signal-station/station-wave-a.png'),
    socialAssetPath('signal-station/station-wave-b.png'),
  ],
};

const SOCIAL_STATIONS: Record<string, SocialStationConfig> = {
  thu_town: {
    assetPath: STATION_ASSETS.idle,
    assets: STATION_ASSETS,
    tile: THU_MAP_PROPS.signalStation.anchor,
    approachTile: { x: 20, y: 22 },
    alternateApproachTiles: [
      { x: 21, y: 22 },
      { x: 19, y: 22 },
      { x: 22, y: 22 },
    ],
    interactionRadius: 1.75,
  },
  pku_town: {
    assetPath: STATION_ASSETS.idle,
    assets: STATION_ASSETS,
    tile: { x: 23.5, y: 31.5 },
    approachTile: { x: 23, y: 32 },
    alternateApproachTiles: [
      { x: 24, y: 32 },
      { x: 22, y: 32 },
      { x: 25, y: 32 },
    ],
    interactionRadius: 1.75,
  },
  default_town: {
    assetPath: STATION_ASSETS.idle,
    assets: STATION_ASSETS,
    tile: { x: 19.5, y: 18.5 },
    approachTile: { x: 19, y: 21 },
    alternateApproachTiles: [],
    interactionRadius: 1.35,
  },
};

export function getSocialStationConfig(universityId: string): SocialStationConfig {
  return SOCIAL_STATIONS[universityId] ?? SOCIAL_STATIONS.default_town;
}

export function getSocialStationApproachDestination({
  station,
  playerPosition,
  isPositionAvailable,
}: {
  station: SocialStationConfig;
  playerPosition: { x: number; y: number };
  isPositionAvailable: (position: { x: number; y: number }) => boolean;
}) {
  return [station.approachTile, ...station.alternateApproachTiles]
    .filter(isPositionAvailable)
    .sort(
      (left, right) =>
        Math.hypot(left.x - playerPosition.x, left.y - playerPosition.y) -
        Math.hypot(right.x - playerPosition.x, right.y - playerPosition.y),
    )[0];
}

export function getSocialStationCategory(
  state: SocialStationState | undefined,
): SocialPostCategory | null {
  const category = state?.activePostCategory;
  return category && SOCIAL_POST_CATEGORIES.includes(category) ? category : null;
}

export type SocialStationApproachProgress = 'open' | 'wait' | 'failed';

export function decideSocialStationApproachProgress({
  playerPosition,
  targetPosition,
  interactionRadius,
  movePending,
  hasPathfinding,
}: {
  playerPosition: { x: number; y: number };
  targetPosition: { x: number; y: number };
  interactionRadius: number;
  movePending: boolean;
  hasPathfinding: boolean;
}): SocialStationApproachProgress {
  const distance = Math.hypot(
    playerPosition.x - targetPosition.x,
    playerPosition.y - targetPosition.y,
  );
  if (distance <= interactionRadius) return 'open';
  if (movePending || hasPathfinding) return 'wait';
  return 'failed';
}
