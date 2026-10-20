import { PlayerPortrait } from './CharacterPortrait';

export function SocialPortrait({
  portraitPresetId,portraitUrl,
  characterKey,
  name,
  size = 'card',
  className = '',
}: {
  portraitPresetId?: string;portraitUrl?: string;
  characterKey: string;
  name: string;
  size?: 'card' | 'detail' | 'hero';
  className?: string;
}) {
  return (
    <PlayerPortrait portraitPresetId={portraitPresetId} portraitUrl={portraitUrl}
      characterKey={characterKey}
      name={name}
      size={size === 'card' ? 'md' : 'lg'}
      className={className}
    />
  );
}
