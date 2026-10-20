import type { EmotionMessage } from './showcaseInteraction';
import { ArrowLeft } from '@phosphor-icons/react';
import { getResidentArtwork, residentShowcaseBackground } from './residentArtwork';
import {
  InteractiveResidentFigure,
  ResidentActionBar,
  useResidentEmotion,
  type ShowcaseSession,
} from './InteractiveResidentFigure';

export function ResidentFace({ role, name }: { role: string; name: string }) {
  const art = getResidentArtwork(role);
  return art ? (
    <img className="qq-face" src={art.avatarUrl} alt={name} width={48} height={48} />
  ) : null;
}

export function ResidentShowcase({
  role,
  name,
  description,
  language,
  onBack,
  privateSession,
  npcMessages,
  livePrivateReplies = true,
}: {
  role: string;
  name: string;
  description: string;
  language: 'zh' | 'en';
  onBack: () => void;
  privateSession?: ShowcaseSession;
  npcMessages?: readonly EmotionMessage[];
  livePrivateReplies?: boolean;
}) {
  const art = getResidentArtwork(role);
  const emotion = useResidentEmotion(
    art?.interactive,
    privateSession,
    npcMessages,
    livePrivateReplies,
  );
  if (!art) return null;
  return (
    <aside
      className="qq-showcase"
      data-interactive={art.interactive ? 'true' : undefined}
      aria-label={language === 'zh' ? '人物形象' : 'Character showcase'}
      data-testid="resident-showcase"
    >
      <div className="qq-showcase-heading">
        <b>{language === 'zh' ? '人物形象' : 'Character showcase'}</b>
        <div className="qq-showcase-mobile-name">
          <strong>{name}</strong>
          <span>{description}</span>
        </div>
      </div>
      <div
        className="qq-showcase-art"
        style={{ backgroundImage: `url(${residentShowcaseBackground})` }}
      >
        {art.interactive ? (
          <InteractiveResidentFigure
            key={role}
            fallbackUrl={art.illustrationUrl}
            art={art.interactive}
            name={name}
            language={language}
            state={emotion.state}
            role={role}
          />
        ) : (
          <img
            src={art.illustrationUrl}
            alt={language === 'zh' ? `${name}的完整人物形象` : `Full-body illustration of ${name}`}
          />
        )}
      </div>
      {art.interactive && (
        <ResidentActionBar
          art={art.interactive}
          name={name}
          language={language}
          state={emotion.state}
          thinking={emotion.thinking}
          onAction={emotion.select}
        />
      )}
      <button className="qq-continue qq-raised" type="button" onClick={onBack}>
        <ArrowLeft size={20} />
        {language === 'zh' ? '继续聊天' : 'Continue chatting'}
      </button>
    </aside>
  );
}
