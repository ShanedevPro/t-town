import type { CharacterDefinition } from './styleBCharacters';
import type { SpritesheetData } from './spritesheets/types';

// New residents use a compact atlas: three independent walks, then three idles.
// Props are centred or omitted in walking art so right can mirror left safely.
function makeCompactResident(name: string, label: string, texture: string): CharacterDefinition {
  const frames: SpritesheetData['frames'] = {};
  const animations: Record<string, string[]> = {};
  const standingFrames: Record<string, string> = {};
  for (const [row, direction] of ['down', 'left', 'up'].entries()) {
    const idle = `${direction}_idle`;
    standingFrames[direction] = idle;
    frames[idle] = {
      frame: { x: row * 256, y: 768, w: 256, h: 256 },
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
  animations.right = animations.left;
  animations.right_idle = animations.left_idle;
  standingFrames.right = standingFrames.left;
  return {
    name,
    label,
    kind: 'npc',
    sampling: 'smooth',
    textureUrl: `/ai-town/assets/characters/residents/${texture}`,
    spritesheetData: { frames, animations, meta: { scale: '1' } },
    speed: 1000 / (120 * 60),
    mirroredDirections: ['right'],
    displaySize: 40,
    frameSize: 256,
    atlasSize: { width: 2048, height: 1024 },
    footBaseline: 240,
    standingFrames,
  };
}

export const jiahaoCharacter = makeCompactResident(
  'resident-jiahao-v1',
  '嘉豪',
  'jiahao-hd-v1.png',
);
export const xuyanCharacter = makeCompactResident('resident-xuyan-v1', '许言', 'xuyan-hd-v1.png');
export const tangmiCharacter = makeCompactResident(
  'resident-tangmi-v1',
  '唐蜜',
  'tangmi-hd-v1.png',
);
export const baiyizhouCharacter = makeCompactResident(
  'resident-baiyizhou-v1',
  '白一舟',
  'baiyizhou-hd-v1.png',
);
export const linxingCharacter = makeCompactResident(
  'resident-linxing-v1',
  '林醒',
  'linxing-hd-v1.png',
);
export const residentCharacters = [
  jiahaoCharacter,
  xuyanCharacter,
  tangmiCharacter,
  baiyizhouCharacter,
  linxingCharacter,
];
