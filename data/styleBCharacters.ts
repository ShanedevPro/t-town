import { npcPresets, studentPresets } from './characterCatalog';
import type { SpritesheetData } from './spritesheets/types';

export type CharacterDefinition = {
  name: string;
  label: string;
  kind: 'npc' | 'student';
  textureUrl: string;
  spritesheetData: SpritesheetData;
  speed: number;
  animationSpeeds?: Record<string, number>;
  mirroredDirections?: string[];
  displaySize: number;
  frameSize: number;
  sampling?: 'pixel' | 'smooth';
  atlasSize: { width: number; height: number };
  standingFrames: Record<string, string>;
  // Atlas-coordinate foot baseline. Ground position remains compatible with old sprites.
  footBaseline: number;
};

export function makeStyleBSpritesheet(): SpritesheetData {
  const frames: SpritesheetData['frames'] = {};
  const animations: Record<string, string[]> = {};
  ['down', 'left', 'right', 'up'].forEach((direction, row) => {
    for (let phase = 0; phase < 3; phase++) {
      frames[`${direction}_${phase}`] = {
        frame: { x: phase * 64, y: row * 64, w: 64, h: 64 },
        sourceSize: { w: 64, h: 64 },
        spriteSourceSize: { x: 0, y: 0 },
      };
    }
    animations[direction] = [0, 1, 2, 1].map((phase) => `${direction}_${phase}`);
  });
  return { frames, animations, meta: { scale: '1' } };
}

export const styleBCharacters: CharacterDefinition[] = [
  ...npcPresets.map((preset) => ({ preset, kind: 'npc' as const })),
  ...studentPresets.map((preset) => ({ preset, kind: 'student' as const })),
].map(({ preset: [name, slug, label], kind }) => ({
  name,
  label,
  kind,
  textureUrl: `/ai-town/assets/characters/style-b/${slug}.png`,
  spritesheetData: makeStyleBSpritesheet(),
  speed: 1000 / (160 * 60),
  displaySize: 40,
  frameSize: 64,
  atlasSize: { width: 192, height: 256 },
  standingFrames: { down: 'down_1', left: 'left_1', right: 'right_1', up: 'up_1' },
  footBaseline: 60,
}));
