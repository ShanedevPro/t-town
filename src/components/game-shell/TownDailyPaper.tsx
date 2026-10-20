import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import ReactModal from 'react-modal';
import { CaretDown, X } from '@phosphor-icons/react';
import { findResident } from '../../../data/campusResidents';
import type { TownDailyEditionView } from '../../../shared/townDaily';
import { getResidentArtwork } from './residentArtwork';
import './TownDailyPaper.css';

type Language = 'zh' | 'en';
type Tab = 'headlines' | 'briefs' | 'night';
export type TownDailyStatus = 'loading' | 'ready' | 'empty' | 'generating' | 'failed';
export type EditionDate = { id: string; dateKey: string };
const tabs: Tab[] = ['headlines', 'briefs', 'night'];
const copy = {
  zh: {
    masthead: '小镇日报',
    headlines: '头条',
    briefs: '短讯',
    night: '夜谈',
    close: '关闭小镇日报',
    dates: '选择日期',
    more: '更早的报纸',
    loading: '正在翻开报纸…',
    empty: '第一期报纸还未出版。',
    generating: '这一期正在准备中，晚些时候再来看。',
    failed: '这一期暂未出版，请晚些时候再来。',
    noBriefs: '这一期没有短讯。',
    noNight: '这一期没有夜谈记录。',
    cast: '本期夜谈人物',
  },
  en: {
    masthead: 'Town Daily',
    headlines: 'Headlines',
    briefs: 'Briefs',
    night: 'Night Chat',
    close: 'Close Town Daily',
    dates: 'Choose edition',
    more: 'Earlier editions',
    loading: 'Opening the paper…',
    empty: 'The first edition has not been published yet.',
    generating: 'This edition is being prepared. Come back a little later.',
    failed: 'This edition is not available yet. Please check back later.',
    noBriefs: 'No briefs in this edition.',
    noNight: 'No Night Chat in this edition.',
    cast: 'This edition’s Night Chat participants',
  },
};

function dateLabel(dateKey: string, language: Language, year = false) {
  return new Intl.DateTimeFormat(language === 'zh' ? 'zh-CN' : 'en-GB', {
    month: 'short',
    day: 'numeric',
    ...(year ? { year: 'numeric' as const } : {}),
    timeZone: 'Asia/Shanghai',
  }).format(new Date(`${dateKey}T12:00:00+08:00`));
}

function Portrait({ residentKey }: { residentKey: string }) {
  const artwork = getResidentArtwork(residentKey);
  return artwork ? <img className="town-paper-portrait" src={artwork.avatarUrl} alt="" /> : null;
}

/** A real UI, shared by the live feature and its visual fixture. No sample data enters this component. */
export function TownDailyPaper({
  edition,
  status,
  language,
  editions = [],
  canLoadMore = false,
  loadingMore = false,
  onSelectEdition,
  onLoadMore,
  onClose,
}: {
  edition: TownDailyEditionView | null;
  status: TownDailyStatus;
  language: Language;
  editions?: EditionDate[];
  canLoadMore?: boolean;
  loadingMore?: boolean;
  onSelectEdition?: (id: string) => void;
  onLoadMore?: () => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<Tab>('headlines');
  const [datesOpen, setDatesOpen] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const dateRef = useRef<HTMLDivElement>(null);
  const dateButtonRef = useRef<HTMLButtonElement>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const uid = useId();
  const t = copy[language];
  const dateOptions =
    edition && !editions.some((d) => d.id === edition.id)
      ? [{ id: edition.id, dateKey: edition.dateKey }, ...editions]
      : editions;

  useEffect(() => {
    bodyRef.current?.scrollTo({ top: 0 });
  }, [tab, edition?.id]);
  useEffect(() => {
    if (!datesOpen) return;
    const closeOutside = (event: PointerEvent) => {
      if (!dateRef.current?.contains(event.target as Node)) setDatesOpen(false);
    };
    document.addEventListener('pointerdown', closeOutside);
    dateRef.current
      ?.querySelector<HTMLButtonElement>('[aria-selected="true"], [role="option"]')
      ?.focus();
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [datesOpen]);

  function tabKeys(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next: number | undefined;
    if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
    if (event.key === 'ArrowLeft') next = (index + tabs.length - 1) % tabs.length;
    if (event.key === 'Home') next = 0;
    if (event.key === 'End') next = tabs.length - 1;
    if (next === undefined) return;
    event.preventDefault();
    setTab(tabs[next]);
    tabRefs.current[next]?.focus();
  }

  function dateKeys(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setDatesOpen(false);
      dateButtonRef.current?.focus();
      return;
    }
    const options = [
      ...(dateRef.current?.querySelectorAll<HTMLButtonElement>('[role="option"]') ?? []),
    ];
    const current = options.indexOf(document.activeElement as HTMLButtonElement);
    const next =
      event.key === 'ArrowDown'
        ? (current + 1) % options.length
        : event.key === 'ArrowUp'
          ? (current - 1 + options.length) % options.length
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? options.length - 1
              : undefined;
    if (next !== undefined) {
      event.preventDefault();
      options[next]?.focus();
    }
  }

  return (
    <ReactModal
      isOpen
      ariaHideApp={false}
      aria={{ labelledby: `${uid}-title`, modal: true }}
      onAfterOpen={() => closeRef.current?.focus({ preventScroll: true })}
      onRequestClose={onClose}
      shouldCloseOnEsc
      shouldCloseOnOverlayClick={false}
      shouldReturnFocusAfterClose
      preventScroll
      bodyOpenClassName="ttown-modal-open"
      htmlOpenClassName="ttown-modal-open"
      overlayClassName="town-paper-overlay"
      className="town-paper"
      testId="webgame-modal-town-daily"
    >
      <header className="town-paper-header">
        <div className="town-paper-masthead">
          <img
            className="town-paper-emblem"
            src={`${import.meta.env.BASE_URL.replace(/\/?$/, '/')}assets/town-daily/gate.png`}
            alt=""
          />
          <h1 id={`${uid}-title`}>{t.masthead}</h1>
        </div>
        <div ref={dateRef} className="town-paper-dates">
          <button
            ref={dateButtonRef}
            className="town-paper-date-button"
            type="button"
            aria-label={t.dates}
            aria-haspopup="listbox"
            aria-expanded={datesOpen}
            aria-controls={`${uid}-dates`}
            disabled={!dateOptions.length}
            onClick={() => setDatesOpen(!datesOpen)}
          >
            {edition ? dateLabel(edition.dateKey, language) : t.dates}
            <CaretDown size={17} weight="fill" />
          </button>
          {datesOpen && (
            <div className="town-paper-date-menu" onKeyDown={dateKeys}>
              <div role="listbox" id={`${uid}-dates`} aria-label={t.dates}>
                {dateOptions.map((date) => (
                  <button
                    type="button"
                    role="option"
                    key={date.id}
                    aria-selected={date.id === edition?.id}
                    onClick={() => {
                      onSelectEdition?.(date.id);
                      setDatesOpen(false);
                      dateButtonRef.current?.focus();
                    }}
                  >
                    {dateLabel(date.dateKey, language, true)}
                  </button>
                ))}
              </div>
              {(canLoadMore || loadingMore) && (
                <button
                  type="button"
                  className="town-paper-date-more"
                  disabled={loadingMore}
                  onClick={onLoadMore}
                >
                  {loadingMore ? t.loading : t.more}
                </button>
              )}
            </div>
          )}
        </div>
        <button
          ref={closeRef}
          type="button"
          className="town-paper-close"
          onClick={onClose}
          aria-label={t.close}
        >
          <X size={28} weight="light" />
        </button>
      </header>

      <div className="town-paper-tabs" role="tablist" aria-label={t.masthead}>
        {tabs.map((name, index) => (
          <button
            key={name}
            ref={(el) => {
              tabRefs.current[index] = el;
            }}
            type="button"
            role="tab"
            id={`${uid}-${name}`}
            aria-controls={`${uid}-panel`}
            aria-selected={tab === name}
            tabIndex={tab === name ? 0 : -1}
            data-testid={`town-paper-tab-${name}`}
            onClick={() => setTab(name)}
            onKeyDown={(e) => tabKeys(e, index)}
          >
            {t[name]}
          </button>
        ))}
      </div>

      <div
        ref={bodyRef}
        className={`town-paper-body town-paper-body--${tab}`}
        role="tabpanel"
        id={`${uid}-panel`}
        aria-labelledby={`${uid}-${tab}`}
        tabIndex={0}
        data-testid="town-paper-body"
        aria-busy={status === 'loading'}
      >
        {!edition ? (
          <p role="status" className="town-paper-status">
            {t[status === 'ready' ? 'empty' : status]}
          </p>
        ) : (
          <>
            {tab === 'headlines' && (
              <article className="town-paper-headline">
                {edition.headline.kicker?.[language] && (
                  <p className="town-paper-kicker">{edition.headline.kicker[language]}</p>
                )}
                <h2>{edition.headline.title[language]}</h2>
                {edition.headline.subtitle?.[language] && (
                  <p className="town-paper-subtitle">{edition.headline.subtitle[language]}</p>
                )}
                <div className="town-paper-prose">
                  {edition.headline.paragraphs[language].map((paragraph, i) => (
                    <p key={i}>{paragraph}</p>
                  ))}
                </div>
              </article>
            )}
            {tab === 'briefs' &&
              (edition.briefs.length ? (
                edition.briefs.map((brief, i) => (
                  <article className="town-paper-brief" key={i}>
                    {brief.kicker?.[language] && (
                      <p className="town-paper-kicker">{brief.kicker[language]}</p>
                    )}
                    <h2>{brief.title[language]}</h2>
                    <div className="town-paper-prose">
                      {brief.paragraphs[language].map((paragraph, p) => (
                        <p key={p}>{paragraph}</p>
                      ))}
                    </div>
                  </article>
                ))
              ) : (
                <p role="status" className="town-paper-status">
                  {t.noBriefs}
                </p>
              ))}
            {tab === 'night' && (
              <>
                <div className="town-paper-night-heading">
                  <h2>{edition.title[language]}</h2>
                  <time>20:00</time>
                </div>
                {edition.messages.length ? (
                  <ol className="town-paper-transcript" aria-label={t.night}>
                    {edition.messages.map((message, i) => (
                      <li className="town-paper-message" key={`${edition.id}-${i}`}>
                        <Portrait residentKey={message.residentKey} />
                        <div className="town-paper-message-content">
                          <h3>
                            {findResident(message.residentKey)?.fullName ?? message.residentKey}
                          </h3>
                          <p>{message.text[language]}</p>
                        </div>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p role="status" className="town-paper-status">
                    {t.noNight}
                  </p>
                )}
              </>
            )}
          </>
        )}
      </div>
      {edition && tab === 'headlines' && edition.participants.length > 0 && (
        <footer className="town-paper-cast" aria-label={t.cast} data-testid="town-paper-cast">
          {edition.participants.map((residentKey) => (
            <figure key={residentKey}>
              <Portrait residentKey={residentKey} />
              <figcaption>{findResident(residentKey)?.fullName ?? residentKey}</figcaption>
            </figure>
          ))}
        </footer>
      )}
    </ReactModal>
  );
}
