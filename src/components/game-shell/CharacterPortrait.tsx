import {
  defaultPortraitPreset,
  isPortraitPreset,
  portraitAsset,
} from '../../../shared/characterProfile';
import { createElement, type CSSProperties, type ReactNode } from 'react';
import { characters } from '../../../data/characters';
import { defaultStudentAppearance, resolveCharacterKey } from '../../../data/characterCatalog';
import { resolvePlayerMapCharacterKey } from '../../../data/portraits';
import { campusResidents } from '../../../data/campusResidents';
import { getResidentArtwork } from './residentArtwork';

export type CharacterPortraitSize = 'md' | 'lg';
export type CharacterPortraitVariant = 'compact' | 'profile' | 'picker';

export const CHARACTER_PORTRAIT_DISPLAY_SIZE: Record<CharacterPortraitSize, number> = {
  md: 48,
  lg: 64,
};

export const CHARACTER_PORTRAIT_FRAME_SIZE: Record<CharacterPortraitVariant, number> = {
  compact: 48,
  profile: 80,
  picker: 64,
};

type PortraitFrame = {
  x: number;
  y: number;
  w: number;
  h: number;
};

export type CharacterPortraitData = {
  requestedCharacterKey: string;
  resolvedCharacterKey: string;
  didFallback: boolean;
  textureUrl: string;
  frame: PortraitFrame;
  displaySize: number;
  scale: number;
  spriteStyle: CSSProperties;
  atlasWidth: number;
  atlasHeight: number;
  sampling?: 'pixel' | 'smooth';
};

const FALLBACK_CHARACTER_KEY = defaultStudentAppearance;

function resolvePortraitVariant(size: CharacterPortraitSize, variant?: CharacterPortraitVariant) {
  if (variant) return variant;
  return size === 'lg' ? 'picker' : 'compact';
}

function portraitSpriteStyle(
  textureUrl: string,
  frame: PortraitFrame,
  displaySize: number,
  atlasWidth: number,
  atlasHeight: number,
  sampling?: 'pixel' | 'smooth',
): CSSProperties {
  const scale = displaySize / frame.w;
  return {
    width: displaySize,
    height: displaySize,
    backgroundImage: `url("${textureUrl}")`,
    backgroundPosition: `${-frame.x * scale}px ${-frame.y * scale}px`,
    backgroundRepeat: 'no-repeat',
    backgroundSize: `${atlasWidth * scale}px ${atlasHeight * scale}px`,
    imageRendering: sampling === 'smooth' ? 'auto' : 'pixelated',
  };
}

function findPortraitCharacter(characterKey: string) {
  return (
    characters.find((character) => character.name === resolveCharacterKey(characterKey)) ??
    characters.find((character) => character.name === FALLBACK_CHARACTER_KEY)!
  );
}

export function getCharacterPortraitData(
  characterKey: string,
  size: CharacterPortraitSize = 'md',
): CharacterPortraitData {
  const character = findPortraitCharacter(characterKey);
  const frame = character.spritesheetData.frames[character.standingFrames.down].frame;
  const displaySize = CHARACTER_PORTRAIT_DISPLAY_SIZE[size];
  const scale = displaySize / frame.w;

  return {
    requestedCharacterKey: characterKey,
    resolvedCharacterKey: character.name,
    didFallback: character.name !== characterKey,
    textureUrl: character.textureUrl,
    frame: { ...frame },
    displaySize,
    scale,
    atlasWidth: character.atlasSize.width,
    atlasHeight: character.atlasSize.height,
    sampling: character.sampling,
    spriteStyle: portraitSpriteStyle(
      character.textureUrl,
      frame,
      displaySize,
      character.atlasSize.width,
      character.atlasSize.height,
      character.sampling,
    ),
  };
}

function PortraitFrame({
  name,
  decorative,
  variant,
  className,
  children,
  data,
}: {
  name: string;
  decorative: boolean;
  variant: CharacterPortraitVariant;
  className: string;
  children: ReactNode;
  data: Record<string, string | boolean | undefined>;
}) {
  const frameSize = CHARACTER_PORTRAIT_FRAME_SIZE[variant];

  return createElement(
    'span',
    {
      role: decorative ? undefined : 'img',
      'aria-label': decorative ? undefined : name,
      'aria-hidden': decorative || undefined,
      className:
        `ttown-portrait-frame inline-grid shrink-0 place-items-center border-[3px] border-[#24140d] bg-[#fff0bd] p-[3px] shadow-[3px_3px_0_rgba(36,20,13,.2)] ${className}`.trim(),
      style: {
        width: frameSize,
        height: frameSize,
        imageRendering: 'auto',
      },
      'data-portrait-variant': variant,
      ...data,
    },
    createElement(
      'span',
      {
        'aria-hidden': true,
        className: 'block h-full w-full overflow-hidden border-2 border-[#8a6849] bg-[#f1d49d]',
      },
      children,
    ),
  );
}

export function CharacterPortrait({
  characterKey,
  name,
  ariaLabel,
  size = 'md',
  variant,
  decorative = false,
  className = '',
}: {
  characterKey: string;
  name: string;
  ariaLabel?: string;
  size?: CharacterPortraitSize;
  variant?: CharacterPortraitVariant;
  decorative?: boolean;
  className?: string;
}) {
  const portrait = getCharacterPortraitData(characterKey, size);
  const resident = campusResidents.find(
    (resident) => resident.character === portrait.resolvedCharacterKey,
  );
  const avatar = resident && getResidentArtwork(resident.key);
  const resolvedVariant = resolvePortraitVariant(size, variant);
  const imageSize = CHARACTER_PORTRAIT_FRAME_SIZE[resolvedVariant] - 16;
  const accessibleName =
    ariaLabel?.trim() || name.trim() || `${portrait.resolvedCharacterKey} character portrait`;

  return createElement(PortraitFrame, {
    name: accessibleName,
    decorative,
    variant: resolvedVariant,
    className,
    data: {
      'data-character-key': portrait.resolvedCharacterKey,
      'data-character-fallback': portrait.didFallback || undefined,
    },
    children: avatar
      ? createElement('img', {
          src: avatar.avatarUrl,
          alt: '',
          'aria-hidden': true,
          className: 'block h-full w-full object-cover',
          width: imageSize,
          height: imageSize,
          style: { imageRendering: 'auto' },
          'data-resident-avatar': resident.key,
        })
      : createElement('span', {
          'aria-hidden': true,
          className: 'block',
          style: portraitSpriteStyle(
            portrait.textureUrl,
            portrait.frame,
            imageSize,
            portrait.atlasWidth,
            portrait.atlasHeight,
            portrait.sampling,
          ),
        }),
  });
}

export function PlayerPortrait({
  portraitId,
  portraitPresetId,
  portraitUrl,
  characterKey,
  name,
  size = 'md',
  variant,
  decorative = false,
  className = '',
}: {
  portraitId?: string | null;
  portraitPresetId?: string;
  portraitUrl?: string;
  characterKey: string;
  name: string;
  size?: CharacterPortraitSize;
  variant?: CharacterPortraitVariant;
  decorative?: boolean;
  className?: string;
}) {
  const image =
    portraitUrl ??
    (isPortraitPreset(portraitPresetId)
      ? `${import.meta.env.BASE_URL.replace(/\/?$/, '/')}${portraitAsset(portraitPresetId)}`
      : undefined);
  if (image)
    return createElement('img', {
      src: image,
      alt: decorative ? '' : name,
      onError: (event: { currentTarget: HTMLImageElement }) => {
        const fallback = `${import.meta.env.BASE_URL.replace(/\/?$/, '/')}${portraitAsset(defaultPortraitPreset)}`;
        if (!event.currentTarget.src.endsWith(portraitAsset(defaultPortraitPreset)))
          event.currentTarget.src = fallback;
      },
      width: size === 'lg' ? 72 : 48,
      height: size === 'lg' ? 72 : 48,
      className: `player-pixel-portrait ${className}`,
      style: {
        objectFit: 'cover',
        imageRendering: portraitUrl ? 'auto' : 'pixelated',
        border: '2px solid #5b3823',
        background: '#fff5d4',
        flexShrink: 0,
      },
    });
  return createElement(CharacterPortrait, {
    characterKey: resolvePlayerMapCharacterKey(portraitId, characterKey),
    name,
    size,
    variant,
    decorative,
    className,
  });
}

export function NpcPortrait({
  role,
  characterKey,
  name,
  size = 'md',
  variant,
  decorative = false,
  className = '',
}: {
  universityId: string;
  role: string;
  characterKey: string;
  name: string;
  size?: CharacterPortraitSize;
  variant?: CharacterPortraitVariant;
  decorative?: boolean;
  className?: string;
}) {
  return createElement(CharacterPortrait, {
    characterKey: resolveCharacterKey(characterKey, role),
    name,
    size,
    variant,
    decorative,
    className,
  });
}
