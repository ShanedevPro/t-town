/** Tile coordinates use the existing 32px THU map; the pavilion is baked into its art. */
export const TOWN_TODAY_PAVILION = {
  anchor: { x: 4.6, y: 14.5 },
  readingTile: { x: 4, y: 14 },
  // Close the pond opening and the former route over the bridge facade/bank.
  blockedTiles: [
    { x: 10, y: 9 },
    { x: 9, y: 11 },
    { x: 10, y: 11 },
    { x: 11, y: 11 },
    { x: 8, y: 12 },
    { x: 7, y: 12 },
    { x: 7, y: 13 },
  ],
  newspaper: {
    path: '/ai-town/assets/town-daily/pavilion/newspaper-v1.png',
    // Crop transparent export padding at runtime; retain the original generated alpha.
    frame: { x: 326, y: 305, width: 682, height: 538 },
  },
  // Player logical (x,y) renders feet at (32*x+16, 32*y+32).
  // Row 10 therefore crosses at artwork y=352; row 11 hits the facade.
  // Continue west onto grass before turning south, not down the water's edge.
  walkableTiles: [
    { x: 12, y: 11 },
    { x: 12, y: 10 },
    { x: 11, y: 10 },
    { x: 10, y: 10 },
    { x: 9, y: 10 },
    { x: 8, y: 10 },
    { x: 8, y: 11 },
    { x: 7, y: 11 },
    { x: 6, y: 11 },
    { x: 6, y: 12 },
    { x: 6, y: 13 },
    { x: 6, y: 14 },
    { x: 5, y: 14 },
    { x: 4, y: 14 },
  ],
} as const;

type Position = { x: number; y: number };
export type PavilionVisit = { position: Position; inside: boolean };

/** Edge trigger with an exit margin: closing a panel cannot reopen the same visit. */
export function advancePavilionVisit(
  previous: PavilionVisit | undefined,
  position: Position,
  canOpen: boolean,
): { visit: PavilionVisit; open: boolean } {
  const within = (margin: number) =>
    position.x >= 3.75 - margin &&
    position.x <= 4.45 + margin &&
    position.y >= 13.65 - margin &&
    position.y <= 14.35 + margin;
  const inside = within(previous?.inside ? 0.35 : 0);
  const moved =
    previous &&
    Math.hypot(position.x - previous.position.x, position.y - previous.position.y) > 0.001;
  return {
    visit: { position: { ...position }, inside },
    open: Boolean(previous && moved && inside && !previous.inside && canOpen),
  };
}
