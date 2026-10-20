import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  filterCampusDepartmentOptions,
  getCampusDepartmentDisplayName,
  getCampusDepartmentShortDisplayName,
  type CampusDepartmentLocale,
  type CampusDepartmentOption,
} from '../../data/campusDepartments';

export type DepartmentComboboxProps = {
  label: string;
  value: string;
  options: readonly CampusDepartmentOption[];
  browseOptions?: readonly CampusDepartmentOption[];
  locale: CampusDepartmentLocale;
  displayMode?: 'full' | 'short';
  required?: boolean;
  invalid?: boolean;
  placeholder?: string;
  description?: string;
  descriptionId?: string;
  onChange: (value: string) => void;
  onSelectOption: (option: CampusDepartmentOption) => void;
};

export function DepartmentCombobox({
  label,
  value,
  options,
  browseOptions,
  locale,
  displayMode = 'full',
  required = false,
  invalid = false,
  placeholder,
  description,
  descriptionId,
  onChange,
  onSelectOption,
}: DepartmentComboboxProps) {
  const { t } = useTranslation();
  const inputId = useId();
  const listboxId = `${inputId}-listbox`;
  const inputRef = useRef<HTMLInputElement>(null);
  const listboxRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [openAbove, setOpenAbove] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const filteredOptions = useMemo(() => {
    const availableOptions = value.trim() ? options : (browseOptions ?? options);
    return filterCampusDepartmentOptions(availableOptions, value);
  }, [browseOptions, options, value]);
  const hasSuggestions = options.length > 0;
  const activeOption =
    activeIndex >= 0 && activeIndex < filteredOptions.length ? filteredOptions[activeIndex] : null;

  useEffect(() => {
    if (!activeOption) return;
    listboxRef.current
      ?.querySelector<HTMLElement>(`[data-option-id="${activeOption.id}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [activeOption]);

  function openSuggestions() {
    if (!hasSuggestions) return;

    if (!open) {
      const inputRect = inputRef.current?.getBoundingClientRect();
      if (inputRect) {
        const availableBelow = window.innerHeight - inputRect.bottom;
        const availableAbove = inputRect.top;
        setOpenAbove(availableBelow < 260 && availableAbove > availableBelow);
      }
    }
    setOpen(true);
  }

  function closeSuggestions() {
    setOpen(false);
    setActiveIndex(-1);
  }

  function selectOption(option: CampusDepartmentOption) {
    onSelectOption(option);
    closeSuggestions();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown') {
      if (filteredOptions.length === 0) return;
      event.preventDefault();
      openSuggestions();
      setActiveIndex((current) =>
        current < 0 || current >= filteredOptions.length - 1 ? 0 : current + 1,
      );
      return;
    }

    if (event.key === 'ArrowUp') {
      if (filteredOptions.length === 0) return;
      event.preventDefault();
      openSuggestions();
      setActiveIndex((current) =>
        current <= 0 || current >= filteredOptions.length
          ? filteredOptions.length - 1
          : current - 1,
      );
      return;
    }

    if (event.key === 'Enter' && open && activeOption) {
      event.preventDefault();
      selectOption(activeOption);
      return;
    }

    if (event.key === 'Escape' && open) {
      event.preventDefault();
      event.stopPropagation();
      closeSuggestions();
      return;
    }

    if (event.key === 'Tab') {
      closeSuggestions();
    }
  }

  return (
    <div
      className="grid min-w-0 self-start gap-1 text-xs font-black"
      onBlur={(event) => {
        const nextTarget = event.relatedTarget;
        if (!(nextTarget instanceof Node) || !event.currentTarget.contains(nextTarget)) {
          closeSuggestions();
        }
      }}
    >
      <label htmlFor={inputId}>{label}</label>
      <div className="relative">
        <input
          ref={inputRef}
          id={inputId}
          role="combobox"
          type="text"
          value={value}
          autoComplete="off"
          placeholder={placeholder}
          required={required}
          aria-invalid={invalid || undefined}
          aria-autocomplete="list"
          aria-haspopup="listbox"
          aria-expanded={open && hasSuggestions}
          aria-controls={hasSuggestions ? listboxId : undefined}
          aria-activedescendant={activeOption ? `${listboxId}-${activeOption.id}` : undefined}
          aria-describedby={description ? descriptionId : undefined}
          className="w-full min-w-0 border-4 border-[#24140d] bg-[#fff9dc] p-3 font-system text-sm font-bold text-[#24140d] outline-none focus-visible:ring-4 focus-visible:ring-[#dca82a] sm:text-base"
          onFocus={openSuggestions}
          onClick={openSuggestions}
          onChange={(event) => {
            onChange(event.target.value);
            setActiveIndex(-1);
            openSuggestions();
          }}
          onKeyDown={handleKeyDown}
        />
        {open && hasSuggestions && (
          <div
            ref={listboxRef}
            id={listboxId}
            role="listbox"
            aria-label={t('profile.departmentSuggestions')}
            className={`absolute left-0 right-0 z-50 max-h-[min(16rem,40vh)] overflow-y-auto border-4 border-[#24140d] bg-[#fff9dc] shadow-[5px_5px_0_#5b3823] ${
              openAbove ? 'bottom-full mb-1' : 'top-full mt-1'
            }`}
          >
            {filteredOptions.length > 0 ? (
              filteredOptions.map((option, index) => {
                const selected = activeIndex === index;
                return (
                  <button
                    key={option.id}
                    id={`${listboxId}-${option.id}`}
                    data-option-id={option.id}
                    type="button"
                    role="option"
                    tabIndex={-1}
                    aria-selected={selected}
                    className={`block min-h-[44px] w-full border-b-2 border-[#8a603d] px-3 py-2 text-left font-system text-sm font-bold last:border-b-0 ${
                      selected
                        ? 'bg-[#dca82a] text-[#24140d]'
                        : 'bg-[#fff9dc] text-[#24140d] hover:bg-[#fff0bd]'
                    }`}
                    onPointerDown={(event) => event.preventDefault()}
                    onPointerMove={() => setActiveIndex(index)}
                    onClick={() => selectOption(option)}
                  >
                    {displayMode === 'short'
                      ? getCampusDepartmentShortDisplayName(option, locale)
                      : getCampusDepartmentDisplayName(option, locale)}
                  </button>
                );
              })
            ) : (
              <p className="p-3 font-system text-sm font-bold text-[#65412a]" role="status">
                {t('profile.departmentNoResults')}
              </p>
            )}
          </div>
        )}
      </div>
      {description && (
        <p id={descriptionId} className="m-0 text-[11px] font-black leading-relaxed text-[#65412a]">
          {description}
        </p>
      )}
    </div>
  );
}
