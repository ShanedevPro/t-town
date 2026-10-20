import type { CharacterDefinition } from './styleBCharacters';
import type { SpritesheetData } from './spritesheets/types';

const directions = ['down', 'left', 'up', 'right'] as const;
function guest(slug: string, label: string): CharacterDefinition {
  const frames: SpritesheetData['frames'] = {};
  const animations: Record<string, string[]> = {};
  const standingFrames: Record<string, string> = {};
  for (const [row, direction] of directions.entries()) {
    const idle = `${direction}_idle`;
    standingFrames[direction] = idle;
    frames[idle] = {
      frame: { x: row * 256, y: 1024, w: 256, h: 256 },
      sourceSize: { w: 256, h: 256 },
      spriteSourceSize: { x: 0, y: 0 },
    };
    animations[idle] = [idle];
    animations[direction] = Array.from({ length: 8 }, (_, phase) => {
      const key = `${direction}_walk_${phase}`;
      frames[key] = {
        frame: { x: phase * 256, y: row * 256, w: 256, h: 256 },
        sourceSize: { w: 256, h: 256 },
        spriteSourceSize: { x: 0, y: 0 },
      };
      return key;
    });
  }
  return {
    name: `guest-${slug}-v1`,
    label,
    kind: 'npc',
    textureUrl: `/ai-town/assets/characters/guests/${slug}-hd-v2.png`,
    spritesheetData: { frames, animations, meta: { scale: '1' } },
    speed: 1000 / (120 * 60),
    mirroredDirections: [],
    sampling: 'smooth',
    displaySize: 40,
    frameSize: 256,
    atlasSize: { width: 2048, height: 1280 },
    footBaseline: 240,
    standingFrames,
  };
}
export const guestCharacters = [
  guest('elon-musk', '马斯克'),
  guest('sherlock-holmes', '福尔摩斯'),
  guest('lin-daiyu', '林黛玉'),
  guest('sun-wukong', '孙悟空'),
];
