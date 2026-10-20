import { useEffect, useRef, useState } from 'react';
import { HandPalm, HandTap, HandsClapping, Sparkle, SmileyWink } from '@phosphor-icons/react';
import { usePrivateNpcStatus } from '../characterStatus';
import {
  ShowcaseEmotionTracker,
  type EmotionMessage,
  type InteractiveArtwork,
  type ShowcaseAction,
  type ShowcaseState,
} from './showcaseInteraction';
import type { NpcEmotion } from '../../../shared/residentEmotion';
export type ShowcaseSession = { id: string; worldId: string; targetPlayerId: string };
const icons = {
  head: HandPalm,
  shoulder: HandTap,
  highfive: HandsClapping,
  compliment: Sparkle,
  tease: SmileyWink,
};

export function useResidentEmotion(
  art: InteractiveArtwork | undefined,
  session: ShowcaseSession | undefined,
  messages: readonly EmotionMessage[] | undefined,
  live: boolean,
) {
  const tracker = useRef(new ShowcaseEmotionTracker());
  const [mood, setMood] = useState<NpcEmotion>('neutral');
  const status = usePrivateNpcStatus(session?.worldId ?? '', session?.targetPlayerId ?? '');
  const thinking = Boolean(art && session && live && status === 'thinking');
  useEffect(() => {
    setMood(tracker.current.observe(session?.id, messages, live));
  }, [session?.id, messages, live]);
  useEffect(() => {
    if (!art) return;
    const images = Object.values(art.states).map((url) => {
      const image = new Image();
      image.src = url;
      return image;
    });
    return () => {
      for (const image of images) image.src = '';
    };
  }, [art]);
  return {
    state: (thinking ? 'thinking' : mood) as ShowcaseState,
    thinking,
    select: (action: ShowcaseAction) => {
      if (!thinking && art) setMood(tracker.current.select(art.actions[action].state));
    },
  };
}

export function InteractiveResidentFigure({
  art,
  fallbackUrl,
  state,
  role,
  name,
  language,
}: {
  art: InteractiveArtwork;
  fallbackUrl: string;
  state: ShowcaseState;
  role: string;
  name: string;
  language: 'zh' | 'en';
}) {
  const [failed, setFailed] = useState<Set<string>>(new Set());
  const requested = art.states[state];
  const normal = art.states.neutral;
  const src = !failed.has(requested) ? requested : !failed.has(normal) ? normal : fallbackUrl;
  return (
    <img
      src={src}
      data-testid="resident-figure"
      data-resident={role}
      data-state={state}
      alt={language === 'zh' ? `${name}的完整人物形象` : `Full-body illustration of ${name}`}
      onError={() => setFailed((previous) => new Set(previous).add(src))}
    />
  );
}

export function ResidentActionBar({
  art,
  name,
  language,
  state,
  thinking,
  onAction,
}: {
  art: InteractiveArtwork;
  name: string;
  language: 'zh' | 'en';
  state: ShowcaseState;
  thinking: boolean;
  onAction: (action: ShowcaseAction) => void;
}) {
  const announcement =
    state === 'thinking'
      ? language === 'zh'
        ? `${name}正在想怎么回复你。`
        : `${name} is thinking about a reply.`
      : (Object.values(art.actions).find((action) => action.state === state)?.announcement[
          language
        ] ?? (language === 'zh' ? `${name}恢复平常的神情。` : `${name} looks relaxed again.`));
  return (
    <>
      <div
        className="qq-resident-actions"
        role="group"
        aria-label={language === 'zh' ? '互动' : 'Interact'}
        data-testid="resident-actions"
      >
        {(Object.keys(art.actions) as ShowcaseAction[]).map((action) => {
          const Icon = icons[action];
          const item = art.actions[action];
          return (
            <button
              type="button"
              key={action}
              data-action={action}
              disabled={thinking}
              aria-pressed={state === item.state}
              onClick={() => onAction(action)}
            >
              <span className="qq-resident-action-icon">
                <Icon size={24} />
              </span>
              <span>{item.label[language]}</span>
            </button>
          );
        })}
      </div>
      <span
        className="qq-interaction-announcement"
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        {announcement}
      </span>
    </>
  );
}
