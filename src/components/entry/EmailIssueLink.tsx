import { useSchoolRegistry } from './SchoolRegistryContext';
import { useTranslation } from 'react-i18next';
import { useEffect, useId, useRef, useState } from 'react';
import { EmailIssueDialog } from './EmailIssueDialog';
import { shouldOfferRegistrationEmailReport } from './emailReportDraft';

export function RegistrationEmailHelp({ email, university }: { email: string; university: string }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    function dismiss(event: PointerEvent) {
      if (document.querySelector('[data-testid="email-issue-dialog"]')) return;
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      // The report dialog owns Escape while it is open.
      if (document.querySelector('[data-testid="email-issue-dialog"]')) return;
      setOpen(false);
      buttonRef.current?.focus();
    }
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="font-system">
      <button
        ref={buttonRef}
        type="button"
        aria-label={t('entry.emailHelpLabel')}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
        className="email-help-toggle"
      >
        <svg viewBox="0 0 20 20" width="16" height="16" fill="none" aria-hidden="true">
          <circle cx="10" cy="10" r="8" stroke="currentColor" strokeWidth="1.5" />
          <path d="M10 9v5" stroke="currentColor" strokeWidth="1.5" />
          <circle cx="10" cy="6" r="1" fill="currentColor" />
        </svg>
      </button>
      {open && (
        <div id={panelId} className="email-help-panel" role="region" aria-label={t('entry.emailHelpLabel')}>
          <p>{t('entry.emailHelpBody')}</p>
          <p>{t('entry.emailHelpReport')}</p>
          <RegistrationEmailReport email={email} university={university} />
        </div>
      )}
    </div>
  );
}

export function RegistrationEmailReport({
  email,
  university = '',
}: {
  email: string;
  university?: string;
}) {
  const { t } = useTranslation();
  const registry = useSchoolRegistry();
  const [open, setOpen] = useState(false);
  if (!shouldOfferRegistrationEmailReport(email, university, registry)) return null;
  const domain = email.trim().toLowerCase().split('@')[1];
  return (
    <>
      <button
        type="button"
        onClick={(event) => {
          // Safari pointer clicks do not focus buttons automatically.
          event.currentTarget.focus();
          setOpen(true);
        }}
        className="inline-flex min-h-[44px] w-fit max-w-full items-center py-1 font-system text-xs font-medium leading-relaxed text-[#65412a] underline decoration-[#65412a]/50 underline-offset-4 outline-none hover:text-[#24140d] focus-visible:ring-2 focus-visible:ring-[#dca82a]"
      >
        {t('entry.emailReportIssue')}
      </button>
      {open && (
        <EmailIssueDialog domain={domain} university={university} onClose={() => setOpen(false)} />
      )}
    </>
  );
}
