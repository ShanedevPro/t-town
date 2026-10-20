import { useTranslation } from 'react-i18next';
import {
  characterLabel,
  resolveCharacterKey,
  studentPresets,
} from '../../../data/characterCatalog';
import { CharacterPortrait } from '../game-shell/CharacterPortrait';

export function StudentAppearancePicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (id: string) => void;
}) {
  const { i18n } = useTranslation();
  const language = i18n.resolvedLanguage ?? 'en';
  const selectedValue = resolveCharacterKey(value);
  const selectedLabel = characterLabel(selectedValue, language);
  return (
    <fieldset className="grid gap-3 border-4 border-[#24140d] bg-[#fff9dc] p-3 text-[#24140d] md:col-span-2">
      <legend className="px-2 text-xs font-black">{language.startsWith('zh') ? '地图形象' : 'Map appearance'}</legend>
      <div
        className="grid h-28 grid-cols-[minmax(0,1fr)_96px_minmax(0,1fr)] items-center gap-3 border-b border-[#d8d0b5] pb-3"
        data-testid="student-appearance-preview"
        aria-live="polite"
      >
        <span className="col-start-2 grid h-24 w-24 place-items-center">
          <CharacterPortrait
            characterKey={selectedValue}
            name={selectedLabel}
            size="lg"
            className="origin-center scale-125"
          />
        </span>
        <strong className="min-w-0 break-words text-sm leading-5">{selectedLabel}</strong>
      </div>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        {studentPresets.map(([id]) => {
          const label = characterLabel(id, language);
          return (
            <button
              key={id}
              type="button"
              aria-pressed={selectedValue === id}
              aria-label={label}
              onClick={() => onChange(id)}
              data-appearance-id={id}
              className={`grid min-h-[106px] place-items-center gap-1 border-[3px] p-1 outline-none focus-visible:ring-4 focus-visible:ring-[#dca82a] ${selectedValue === id ? 'border-[#2f7d4f] bg-[#dff0c9]' : 'border-[#24140d] bg-[#fff0bd]'}`}
            >
              <CharacterPortrait characterKey={id} name={label} size="lg" />
              <span className="text-center text-[10px] leading-tight">{label}</span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
