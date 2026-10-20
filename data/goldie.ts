import type { ISpritesheetData } from 'pixi.js';
export const GOLDIE_TEXTURE = '/assets/goldie/v2/standing.png';
export const GOLDIE_FRAME_SIZE = 48;
export const GOLDIE_FOOT_BASELINE = 47;
export const GOLDIE_STANDING = {
  down: 'standing',
  left: 'standing',
  right: 'standing',
  up: 'standing',
};
const directions = ['down', 'left', 'right', 'up'];
export const goldieSpritesheet: ISpritesheetData = {
  frames: {
    standing: {
      frame: { x: 0, y: 0, w: GOLDIE_FRAME_SIZE, h: GOLDIE_FRAME_SIZE },
      sourceSize: { w: GOLDIE_FRAME_SIZE, h: GOLDIE_FRAME_SIZE },
      spriteSourceSize: { x: 0, y: 0 },
    },
  },
  animations: Object.fromEntries(directions.map((direction) => [direction, ['standing']])),
  meta: { scale: '1' },
};

export const GOLDIE_WAVE_TEXTURE = '/assets/goldie/v3/wave.png';
const poses = ['standing', 'anticipation', 'raised', 'outward', 'inward', 'rest'];
export const goldieWaveSpritesheet: ISpritesheetData = {
  frames: Object.fromEntries(
    poses.map((pose, i) => [
      pose,
      {
        frame: { x: i * 48, y: 0, w: 48, h: 48 },
        sourceSize: { w: 48, h: 48 },
        spriteSourceSize: { x: 0, y: 0 },
      },
    ]),
  ),
  animations: Object.fromEntries(directions.map((direction) => [direction, poses])),
  meta: { scale: '1' },
};
