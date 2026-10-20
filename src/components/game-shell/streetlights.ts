import { THU_UNIVERSITY_ID } from '../../../convex/campus/config';

export const STREETLIGHT_ASSETS = {
  ground: '/ai-town/assets/streetlights/ground-light-v1.png',
} as const;

export type StreetlightPlacement = {
  id: string;
  head: { x: number; y: number };
  ground: { x: number; y: number };
  lit: {
    asset: string;
    origin: { x: number; y: number };
    offsetX: number;
    /** Glass-only masks in the original 96px reference crop. */
    glass: readonly (readonly number[])[];
  };
};

// Coordinates are in 32px map tiles, measured against tsinghua_core_map_v1.
const THU_STREETLIGHTS: readonly StreetlightPlacement[] = [
  {
    id: 'auditorium-west',
    head: { x: 448 / 32, y: 287 / 32 },
    ground: { x: 449 / 32, y: 325 / 32 },
    lit: {
      asset: '/ai-town/assets/streetlights/auditorium-west-on-v2.png',
      origin: { x: 400 / 32, y: 244 / 32 },
      offsetX: -1,
      glass: [
        [44, 41, 48, 42, 48, 46, 46, 46, 44, 44],
        [49, 42, 53, 41, 53, 44, 52, 46, 50, 46, 49, 44],
      ],
    },
  },
  {
    id: 'lawn-southwest',
    head: { x: 358 / 32, y: 983 / 32 },
    ground: { x: 359 / 32, y: 1024 / 32 },
    lit: {
      asset: '/ai-town/assets/streetlights/lawn-southwest-on-v2.png',
      origin: { x: 310 / 32, y: 944 / 32 },
      offsetX: 0,
      glass: [
        [45, 37, 48, 38, 48, 42, 47, 42, 45, 40],
        [49, 38, 54, 36, 54, 39, 52, 42, 50, 42, 49, 40],
      ],
    },
  },
  {
    id: 'south-gate-west',
    head: { x: 226 / 32, y: 1127 / 32 },
    ground: { x: 227 / 32, y: 1177 / 32 },
    lit: {
      asset: '/ai-town/assets/streetlights/south-gate-west-on-v2.png',
      origin: { x: 178 / 32, y: 1096 / 32 },
      offsetX: 0,
      glass: [
        [44, 27, 48, 28, 48, 33, 46, 33, 44, 30],
        [49, 28, 53, 27, 53, 30, 51, 33, 49, 33],
      ],
    },
  },
];
const NO_STREETLIGHTS: readonly StreetlightPlacement[] = [];

export function getStreetlightPlacements(universityId: string | undefined, tileSetUrl: string) {
  // Never place THU lights on an unrelated map or a future map version.
  return universityId === THU_UNIVERSITY_ID &&
    tileSetUrl === '/ai-town/assets/tsinghua/tsinghua_core_tileset.png'
    ? THU_STREETLIGHTS
    : NO_STREETLIGHTS;
}
