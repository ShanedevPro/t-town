import { useSchoolRegistry } from './SchoolRegistryContext';
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  filterRegistrationUniversities,
  getRegistrationUniversity,
  type RegistrationUniversityId,
} from '../../../shared/registrationUniversities';

const universityCopy = {
  zh: {
    label: '学校',
    placeholder: '请选择你的学校',
    search: '搜索学校名称或简称',
    empty: '没有找到匹配的学校',
    required: '请从列表中选择你的学校。',
    mismatch: '请使用所选学校的邮箱，或重新选择对应的学校。',
    invitation: '定向邀请',
  },
  en: {
    label: 'University',
    placeholder: 'Choose your university',
    search: 'Search name or abbreviation',
    empty: 'No matching universities',
    required: 'Please select your university from the list.',
    mismatch: 'Use an email from the selected university, or select the matching university.',
    invitation: 'By invitation',
  },
};

export function useUniversityCopy() {
  const { i18n } = useTranslation();
  const locale: 'en' | 'zh' = i18n.resolvedLanguage?.startsWith('en') ? 'en' : 'zh';
  return { locale, ...universityCopy[locale] };
}

export function UniversityPicker({
  value,
  onChange,
  error,
  invitationOption,
  disabled = false,
}: {
  value: RegistrationUniversityId | '';
  onChange: (id: RegistrationUniversityId) => void;
  error?: string;
  invitationOption?: { selected: boolean; onSelect: () => void };
  disabled?: boolean;
}) {
  const copy = useUniversityCopy();
  const registry = useSchoolRegistry();
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [above, setAbove] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(-1);
  const schools = useMemo(
    () =>
      registry
        ? registry.schools
            .filter(
              (s) =>
                s.registrationEnabled &&
                `${s.nameZh} ${s.nameEn} ${s.aliases.join(' ')}`
                  .toLowerCase()
                  .includes(query.trim().toLowerCase()),
            )
            .map((s) => ({
              id: s.schoolId as RegistrationUniversityId,
              zh: s.nameZh,
              en: s.nameEn,
              aliases: s.aliases,
            }))
        : filterRegistrationUniversities(query),
    [query, registry],
  );
  // Presentation route only: never pass this option to onChange as a school ID.
  const choices = [
    ...schools.map((school) => ({ ...school, kind: 'school' as const })),
    ...(invitationOption &&
    `${universityCopy.zh.invitation} ${universityCopy.en.invitation}`
      .toLowerCase()
      .includes(query.trim().toLowerCase())
      ? [
          {
            id: 'invitation',
            kind: 'invitation' as const,
            zh: universityCopy.zh.invitation,
            en: universityCopy.en.invitation,
          },
        ]
      : []),
  ];
  const selectedSchool = registry?.schools.find((s) => s.schoolId === value);
  const selected = selectedSchool
    ? { zh: selectedSchool.nameZh, en: selectedSchool.nameEn }
    : getRegistrationUniversity(value);

  useEffect(() => {
    if (open) search.current?.focus();
  }, [open]);
  useEffect(() => {
    if (open && choices[active])
      list.current
        ?.querySelector<HTMLElement>(`[data-university="${choices[active].id}"]`)
        ?.scrollIntoView({ block: 'nearest' });
  }, [open, active, choices]);
  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [open]);

  const close = (restoreFocus = false) => {
    setOpen(false);
    if (restoreFocus) trigger.current?.focus();
  };
  const choose = (choice: (typeof choices)[number]) => {
    if (disabled) return;
    if (choice.kind === 'invitation') invitationOption?.onSelect();
    else onChange(choice.id);
    close(true);
  };
  const show = () => {
    if (disabled) return;
    const rect = trigger.current?.getBoundingClientRect();
    setAbove(
      Boolean(rect && innerHeight - rect.bottom < 240 && rect.top > innerHeight - rect.bottom),
    );
    setQuery('');
    setActive(-1);
    setOpen(true);
  };
  const keyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close(true);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (choices.length)
        setActive((current) =>
          event.key === 'ArrowDown'
            ? (current + 1) % choices.length
            : (current <= 0 ? choices.length : current) - 1,
        );
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (choices[active]) choose(choices[active]);
    }
  };

  return (
    <div
      ref={root}
      className="relative grid min-w-0 gap-1 text-xs font-black"
      onBlur={(event) => {
        if (
          !(event.relatedTarget instanceof Node) ||
          !event.currentTarget.contains(event.relatedTarget)
        )
          close();
      }}
    >
      <label id={`${id}-label`} htmlFor={id}>
        {copy.label}
      </label>
      <button
        ref={trigger}
        id={id}
        type="button"
        role="combobox"
        aria-labelledby={`${id}-label`}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-controls={`${id}-list`}
        aria-required="true"
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : undefined}
        disabled={disabled}
        className="flex min-h-[52px] w-full items-center justify-between gap-3 border-4 border-[#24140d] bg-[#fff9dc] p-3 text-left font-system text-sm font-bold text-[#24140d] outline-none focus-visible:ring-4 focus-visible:ring-[#dca82a] sm:text-base"
        onClick={() => (open ? close() : show())}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            show();
          }
        }}
      >
        <span
          className={selected || invitationOption?.selected ? 'min-w-0' : 'min-w-0 text-[#65412a]'}
        >
          {invitationOption?.selected
            ? copy.invitation
            : (selected?.[copy.locale] ?? copy.placeholder)}
        </span>
        <span aria-hidden="true">▾</span>
      </button>
      <input type="hidden" name="universityId" value={invitationOption?.selected ? '' : value} />
      {open && (
        <div
          className={`absolute left-0 right-0 z-50 border-4 border-[#24140d] bg-[#fff9dc] shadow-[5px_5px_0_#5b3823] ${above ? 'bottom-full mb-1' : 'top-full mt-1'}`}
        >
          <div className="border-b-2 border-[#8a603d] p-2">
            <input
              ref={search}
              type="search"
              value={query}
              aria-label={copy.search}
              aria-controls={`${id}-list`}
              aria-activedescendant={choices[active] ? `${id}-${choices[active].id}` : undefined}
              placeholder={copy.search}
              autoComplete="off"
              className="min-h-[44px] w-full border-2 border-[#8a603d] bg-[#fff9dc] px-3 font-system text-sm font-bold text-[#24140d] outline-none focus-visible:ring-2 focus-visible:ring-[#dca82a]"
              onChange={(event) => {
                setQuery(event.target.value);
                setActive(0);
              }}
              onKeyDown={keyDown}
            />
          </div>
          <div
            ref={list}
            id={`${id}-list`}
            role="listbox"
            aria-labelledby={`${id}-label`}
            className="max-h-[min(16rem,36svh)] overflow-y-auto overscroll-contain"
          >
            {choices.map((school, index) => (
              <button
                key={school.id}
                id={`${id}-${school.id}`}
                type="button"
                role="option"
                aria-selected={
                  school.kind === 'invitation'
                    ? Boolean(invitationOption?.selected)
                    : !invitationOption?.selected && school.id === value
                }
                tabIndex={-1}
                data-university={school.id}
                className={`block min-h-[44px] w-full border-b-2 border-[#8a603d] px-3 py-2 text-left font-system text-sm font-bold last:border-b-0 ${school.kind === 'invitation' ? 'mt-1 border-t-2' : ''} ${active === index ? 'bg-[#dca82a]' : 'bg-[#fff9dc] hover:bg-[#fff0bd]'}`}
                onPointerDown={(event) => event.preventDefault()}
                onPointerMove={() => setActive(index)}
                onClick={() => choose(school)}
              >
                {school[copy.locale]}
              </button>
            ))}
            {!choices.length && (
              <p role="status" className="p-3 font-system text-sm text-[#65412a]">
                {copy.empty}
              </p>
            )}
          </div>
        </div>
      )}
      {error && (
        <p
          id={`${id}-error`}
          role="alert"
          className="m-0 font-system text-xs leading-relaxed text-[#8d2f24]"
        >
          {error}
        </p>
      )}
    </div>
  );
}
