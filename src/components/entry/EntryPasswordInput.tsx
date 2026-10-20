import { useId, useState } from 'react';
import { Eye, EyeSlash } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { NEW_PASSWORD_MIN_LENGTH, passwordCharacterCount } from './passwordGuidance';

export function EntryPasswordInput({
  label,
  value,
  onChange,
  autoComplete,
  invalid = false,
  showGuidance = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: 'new-password' | 'current-password';
  invalid?: boolean;
  showGuidance?: boolean;
}) {
  const { t } = useTranslation();
  const inputId = useId();
  const hintId = `${inputId}-hint`;
  const [visible, setVisible] = useState(false);
  const count = passwordCharacterCount(value);

  return (
    <div className="grid min-w-0 gap-1 text-xs font-black">
      <label htmlFor={inputId}>{label}</label>
      <div className="relative grid min-w-0">
        <input
          id={inputId}
          className="min-w-0 border-4 border-[#24140d] bg-[#fff9dc] p-3 pr-14 font-system text-sm font-bold text-[#24140d] outline-none focus-visible:ring-4 focus-visible:ring-[#dca82a] sm:text-base"
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          autoComplete={autoComplete}
          autoCapitalize="none"
          spellCheck={false}
          required
          aria-invalid={invalid || undefined}
          aria-describedby={showGuidance ? hintId : undefined}
        />
        <button
          type="button"
          className="absolute right-1 top-1 flex h-[calc(100%-8px)] min-h-[44px] w-11 items-center justify-center text-[#65412a] hover:bg-[#dca82a]/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-[#65412a]"
          aria-label={t(visible ? 'entry.hidePassword' : 'entry.showPassword')}
          aria-controls={inputId}
          onClick={() => setVisible((previous) => !previous)}
        >
          {visible ? <EyeSlash size={20} weight="bold" aria-hidden /> : <Eye size={20} weight="bold" aria-hidden />}
        </button>
      </div>
      {showGuidance && (
        <div id={hintId} className="grid gap-1 font-system font-normal leading-relaxed text-[#65412a]">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <span className={invalid && count < NEW_PASSWORD_MIN_LENGTH ? 'font-bold text-[#a34036]' : 'font-bold'}>
              {t('entry.passwordMinimum', { minimum: NEW_PASSWORD_MIN_LENGTH })}
            </span>
            <span className="tabular-nums">{t('entry.passwordCharacterCount', { count })}</span>
          </div>
        </div>
      )}
    </div>
  );
}
