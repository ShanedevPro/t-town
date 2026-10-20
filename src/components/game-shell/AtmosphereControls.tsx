import { useTranslation } from 'react-i18next';
import type { AtmosphereMode } from './atmosphere';

export function AtmosphereControls({
  mode,
  onChange,
}: {
  mode: AtmosphereMode;
  onChange: (mode: AtmosphereMode) => void;
}) {
  const { t } = useTranslation();
  return (
    <fieldset className="m-0 min-w-0 border-[3px] border-[#24140d] bg-[#fff9dc] p-3">
      <legend className="px-1 text-sm font-black">{t('gameShell.settings.atmosphere')}</legend>
      <div className="grid gap-1 sm:grid-cols-3">
        {(['auto', 'day', 'night'] as const).map((candidate) => (
          <button
            key={candidate}
            type="button"
            data-testid={`webgame-settings-atmosphere-${candidate}`}
            onClick={() => onChange(candidate)}
            aria-pressed={mode === candidate}
            className={`min-h-[44px] border-[3px] border-[#24140d] px-2 py-1 text-xs font-black outline-none focus-visible:ring-4 focus-visible:ring-[#dca82a] ${
              mode === candidate ? 'bg-[#dca82a]' : 'bg-[#fff0bd]'
            }`}
          >
            {t(`gameShell.settings.atmosphereModes.${candidate}`)}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
