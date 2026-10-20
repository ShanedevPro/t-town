import { useEffect, useId, useRef, useState } from 'react';
import ReactModal from 'react-modal';
import { useTranslation } from 'react-i18next';
import { getRegistrationUniversity } from '../../../shared/registrationUniversities';
import {
  EMAIL_ISSUE_NOTE_LIMIT,
  EMAIL_ISSUE_SUPPORT_EMAIL,
} from '../../../shared/emailIssueReports';
import {
  EmailIssueSubmissionError,
  resolveEmailIssueUrl,
  submitEmailIssue,
} from './emailIssueSubmission';
import './email-issue.css';

export function EmailIssueDialog({
  domain,
  university,
  onClose,
}: {
  domain: string;
  university: string;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const titleId = useId();
  const descriptionId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  const busyRef = useRef(false);
  const requestId = useRef(crypto.randomUUID());
  const [note, setNote] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'success'>('idle');
  const [error, setError] = useState('');
  const [copyMessage, setCopyMessage] = useState('');
  const locale = i18n.resolvedLanguage?.startsWith('en') ? 'en' : 'zh';
  const schoolName =
    getRegistrationUniversity(university)?.[locale] ?? t('entry.emailIssue.schoolUnknown');

  // Entry has one active dialog. Own this attribute explicitly, matching the
  // existing game dialogs and avoiding react-modal's global app-hide counter.
  useEffect(() => {
    const root = document.getElementById('root');
    root?.setAttribute('aria-hidden', 'true');
    return () => root?.removeAttribute('aria-hidden');
  }, []);

  async function submit() {
    if (busyRef.current || state === 'success') return;
    busyRef.current = true;
    setState('sending');
    setError('');
    try {
      const url = resolveEmailIssueUrl({
        convexUrl: import.meta.env.VITE_CONVEX_URL,
        explicitUrl: import.meta.env.VITE_TTOWN_BETA_API_URL,
      });
      await submitEmailIssue(url, {
        universityId: university,
        domain,
        note,
        locale,
        requestId: requestId.current,
      });
      setState('success');
    } catch (err) {
      setError(
        err instanceof EmailIssueSubmissionError && err.reason === 'rate_limited'
          ? 'entry.emailIssue.rateLimited'
          : 'entry.emailIssue.failed',
      );
      setState('idle');
    } finally {
      busyRef.current = false;
    }
  }

  async function copyEmail() {
    try {
      await navigator.clipboard.writeText(EMAIL_ISSUE_SUPPORT_EMAIL);
      setCopyMessage('entry.emailIssue.copied');
    } catch {
      setCopyMessage('entry.emailIssue.copyFailed');
    }
  }

  return (
    <ReactModal
      isOpen
      ariaHideApp={false}
      aria={{ labelledby: titleId, describedby: descriptionId, modal: true }}
      onAfterOpen={() => closeRef.current?.focus()}
      onRequestClose={onClose}
      shouldCloseOnOverlayClick={false}
      shouldReturnFocusAfterClose
      preventScroll
      bodyOpenClassName="email-issue-modal-open"
      htmlOpenClassName="email-issue-modal-open"
      overlayClassName="email-issue-overlay"
      className="email-issue-dialog"
      testId="email-issue-dialog"
    >
      <div className="email-issue-surface">
        <header className="email-issue-header">
          <h2 id={titleId}>{t('entry.emailIssue.title')}</h2>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            className="email-issue-close"
            aria-label={t('entry.emailIssue.close')}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path
                d="M7 7h3v3H7zM10 10h4v4h-4zM14 14h3v3h-3zM14 7h3v3h-3zM7 14h3v3H7z"
                fill="currentColor"
              />
            </svg>
          </button>
        </header>
        <p id={descriptionId} className="email-issue-description">
          {t('entry.emailIssue.description')}
        </p>
        <dl className="email-issue-summary">
          <div>
            <dt>{t('entry.emailIssue.school')}</dt>
            <dd>{schoolName}</dd>
          </div>
          <div>
            <dt>{t('entry.emailIssue.domain')}</dt>
            <dd>@{domain}</dd>
          </div>
        </dl>
        {state === 'success' ? (
          <div className="email-issue-success">
            <p role="status">{t('entry.emailIssue.success')}</p>
            <button type="button" className="email-issue-submit" onClick={onClose}>
              {t('entry.emailIssue.done')}
            </button>
          </div>
        ) : (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              event.stopPropagation();
              void submit();
            }}
            className="email-issue-form"
          >
            <label htmlFor={`${titleId}-note`}>{t('entry.emailIssue.note')}</label>
            <textarea
              id={`${titleId}-note`}
              value={note}
              maxLength={EMAIL_ISSUE_NOTE_LIMIT}
              onChange={(event) => setNote(event.target.value)}
              placeholder={t('entry.emailIssue.placeholder')}
              disabled={state === 'sending'}
              rows={3}
            />
            {error && (
              <p role="alert" className="email-issue-error">
                {t(error)}
              </p>
            )}
            <button type="submit" className="email-issue-submit" disabled={state === 'sending'}>
              {t(
                state === 'sending'
                  ? 'entry.emailIssue.sending'
                  : error
                    ? 'entry.emailIssue.retry'
                    : 'entry.emailIssue.submit',
              )}
            </button>
          </form>
        )}
        <footer className="email-issue-footer">
          <div>
            <p>{t('entry.emailIssue.contact')}</p>
            <span className="email-issue-address">{EMAIL_ISSUE_SUPPORT_EMAIL}</span>
          </div>
          <button type="button" className="email-issue-copy" onClick={() => void copyEmail()}>
            {t('entry.emailIssue.copy')}
          </button>
          {copyMessage && (
            <p role="status" className="email-issue-copy-message">
              {t(copyMessage)}
            </p>
          )}
        </footer>
      </div>
    </ReactModal>
  );
}
