export type PetDirection = 'front' | 'back' | 'left' | 'right';
export const PET_DIRECTIONS: PetDirection[] = ['front', 'back', 'left', 'right'];
export const PET_FRAME_SIZE = 64;
export const PET_FOOT_BASELINE = 60;
// Character.tsx places visible human feet 16px below the world location center.
export const PET_GROUND_OFFSET = 16;
// A short stride suits the pets' small legs. Bound catch-up cadence to avoid
// a frantic animation while the follower closes a large gap.
export function advancePetWalkPhase(phase: number, travel: number, seconds: number) {
  const stride = 0.14;
  const distance = travel >= 0 && travel < 2 ? travel : 0;
  return (phase + Math.min(distance, stride * 10 * Math.max(0, seconds)) / stride) % 4;
}
export function petAnimationPath(
  species: string,
  mode: 'idle' | 'walk',
  direction: PetDirection,
  frame: number,
) {
  return `/ai-town/assets/pet-adventure/pets/${species}/${mode}/${direction}/${frame}.png?v=walk-v2.2`;
}
