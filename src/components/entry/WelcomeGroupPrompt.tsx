import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { BetaApplicationGroup } from './BetaApplicationGroup';

/** Optional welcome shortcut: the town is already usable underneath it. */
export function WelcomeGroupPrompt({
  children,
  hidden = false,
}: {
  children?: ReactNode;
  hidden?: boolean;
}) {
  const { t } = useTranslation();
  const [dismissed, setDismissed] = useState(false);
  const [expanded, setExpanded] = useState(false);
  if (dismissed) return null;
  return (
    <aside
      hidden={hidden}
      aria-label={t('entry.welcomeGroupLabel')}
      className="fixed bottom-[calc(var(--ttown-dock-height,88px)+16px)] left-3 z-30 max-h-[calc(100dvh-200px)] w-[min(320px,calc(100vw-24px))] overflow-y-auto border-[3px] border-[#24140d] bg-[#fff9dc] p-2 text-[#24140d] shadow-[4px_4px_0_rgba(36,20,13,.25)]"
    >
      <div className="flex items-center gap-1">
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
          className="min-h-[44px] flex-1 px-2 text-left text-sm font-bold"
        >
          {t('entry.welcomeGroupLabel')}
        </button>
        <button
          type="button"
          aria-label={t('entry.welcomeGroupDismiss')}
          onClick={() => setDismissed(true)}
          className="min-h-[44px] min-w-[44px] text-xl"
        >
          ×
        </button>
      </div>
      {expanded && (children ?? <BetaApplicationGroup context="welcome" />)}
    </aside>
  );
}
