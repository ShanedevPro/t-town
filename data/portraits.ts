import {
  defaultStudentAppearance,
  isStudentAppearance,
  resolveCharacterKey,
} from './characterCatalog';

// Compatibility with portrait IDs in saved profiles. The old images are retired.
const legacyPlayerPortraits = [
  { id: 'avatar-01', characterKey: 'f1' },
  { id: 'avatar-02', characterKey: 'f2' },
  { id: 'avatar-03', characterKey: 'f3' },
  { id: 'avatar-04', characterKey: 'f4' },
  { id: 'avatar-05', characterKey: 'f1' },
  { id: 'avatar-06', characterKey: 'f2' },
  { id: 'avatar-07', characterKey: 'f5' },
  { id: 'avatar-08', characterKey: 'f6' },
  { id: 'avatar-09', characterKey: 'f7' },
  { id: 'avatar-10', characterKey: 'f8' },
  { id: 'avatar-11', characterKey: 'f5' },
  { id: 'avatar-12', characterKey: 'f6' },
] as const;

export type PlayerPortraitId = (typeof legacyPlayerPortraits)[number]['id'];

export function isPlayerPortraitId(value: string | null | undefined): value is PlayerPortraitId {
  return legacyPlayerPortraits.some((portrait) => portrait.id === value);
}

export function resolvePlayerMapCharacterKey(
  portraitId: string | null | undefined,
  avatar: string | null | undefined,
): string {
  // A newly chosen preset always wins over an old portrait override.
  if (isStudentAppearance(avatar)) return avatar;
  const legacyPortrait = legacyPlayerPortraits.find((portrait) => portrait.id === portraitId);
  const resolved = resolveCharacterKey(legacyPortrait?.characterKey ?? avatar ?? '');
  return isStudentAppearance(resolved) ? resolved : defaultStudentAppearance;
}
