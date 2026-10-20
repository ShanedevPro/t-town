import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useConvex } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { api } from '../../../convex/_generated/api';
import { getSponsorMinuteBucket, startSponsorMinuteTicker } from './sponsorClock';
import { logDevelopmentError } from '../../userFacingErrors';
import './BoardContacts.css';
import { COMMUNITY_QR } from '../../../data/communityQr';

export type BoardContactView = FunctionReturnType<typeof api.blackboard.getPublicContacts>;
export function useBoardContacts(locale: 'zh' | 'en', enabled: boolean) {
  const convex = useConvex();
  const [minuteBucket, setMinuteBucket] = useState(getSponsorMinuteBucket);
  const [contact, setContact] = useState<BoardContactView>(null);
  // Opening after a long pause must use the current bucket immediately.
  const queryMinuteBucket = enabled ? getSponsorMinuteBucket() : minuteBucket;
  useEffect(() => {
    if (enabled) return startSponsorMinuteTicker(setMinuteBucket);
  }, [enabled]);
  useEffect(() => {
    if (!enabled) {
      setContact(null);
      return;
    }
    let active = true;
    let unsubscribe = () => {};
    try {
      const watch = convex.watchQuery(api.blackboard.getPublicContacts, {
        locale,
        minuteBucket: queryMinuteBucket,
      });
      const update = () => {
        if (!active) return;
        try {
          setContact(watch.localQueryResult() ?? null);
        } catch (error) {
          setContact(null);
          logDevelopmentError('blackboard-contacts', error);
        }
      };
      unsubscribe = watch.onUpdate(update);
      update();
    } catch (error) {
      setContact(null);
      logDevelopmentError('blackboard-contacts', error);
    }
    return () => {
      active = false;
      unsubscribe();
    };
  }, [convex, locale, enabled, queryMinuteBucket]);
  return contact;
}
export function BoardContacts({
  contact,
  locale,
}: {
  contact: BoardContactView;
  locale?: 'zh' | 'en';
}) {
  const { t, i18n } = useTranslation(undefined, { lng: locale });
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [failedQr, setFailedQr] = useState<string>();
  const [previewQr, setPreviewQr] = useState<string>();
  useEffect(() => {
    setCopyState('idle');
  }, [contact?.email]);
  useEffect(() => {
    if (copyState === 'idle') return;
    const timer = setTimeout(() => setCopyState('idle'), 2500);
    return () => clearTimeout(timer);
  }, [copyState]);
  if (!contact) return null;
  const cropPreview = previewQr === contact.wechat?.qrUrl;
  const crop = COMMUNITY_QR.preview;
  return (
    <section className="board-contacts" aria-label={t('blackboardContact.title')}>
      <h2>{t('blackboardContact.title')}</h2>
      <div className="board-contact-methods">
        {contact.email && (
          <div className="board-contact-method">
            <ContactIcon kind="email" />
            <div className="board-contact-copy">
              <h3>{t('blackboardContact.email')}</h3>
              <a href={`mailto:${encodeURIComponent(contact.email)}`}>{contact.email}</a>
              <span role="status" className="board-contact-status">
                {copyState === 'copied'
                  ? t('blackboardContact.copied')
                  : copyState === 'failed'
                    ? t('blackboardContact.copyFailed')
                    : ''}
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                void (async () => {
                  try {
                    await navigator.clipboard.writeText(contact.email!);
                    setCopyState('copied');
                  } catch {
                    setCopyState('failed');
                  }
                })();
              }}
            >
              {t('blackboardContact.copy')}
            </button>
          </div>
        )}
        {contact.wechat && (
          <details className="board-contact-method board-contact-wechat" key={contact.wechat.qrUrl}>
            <summary>
              <ContactIcon kind="wechat" />
              <span className="board-contact-copy">
                <strong>{contact.wechat.title}</strong>
                <span>{t('blackboardContact.wechatHint')}</span>
              </span>
              <span className="board-contact-qr-toggle">
                {t('blackboardContact.viewQr')}
                <svg
                  aria-hidden="true"
                  className="board-contact-chevron"
                  width="12"
                  height="12"
                  viewBox="0 0 12 12"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                >
                  <path d="m2 4 4 4 4-4" />
                </svg>
              </span>
            </summary>
            <div className="board-contact-qr">
              {failedQr === contact.wechat.qrUrl ? (
                <p role="alert">{t('blackboardContact.qrFailed')}</p>
              ) : (
                <a
                  href={contact.wechat.qrUrl}
                  className={
                    cropPreview
                      ? 'board-contact-qr-image board-contact-qr-image-cropped'
                      : 'board-contact-qr-image'
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={t('blackboardContact.openQr')}
                >
                  <img
                    src={contact.wechat.qrUrl}
                    alt={t('blackboardContact.qrAlt', { name: contact.wechat.title })}
                    width="184"
                    height="184"
                    style={
                      cropPreview
                        ? {
                            position: 'absolute',
                            width: `${(crop.sourceWidth / crop.size) * 100}%`,
                            maxWidth: 'none',
                            height: 'auto',
                            left: `${(-crop.x / crop.size) * 100}%`,
                            top: `${(-crop.y / crop.size) * 100}%`,
                          }
                        : undefined
                    }
                    onLoad={(event) => {
                      const image = event.currentTarget;
                      if (
                        contact.wechat?.expiresAt === COMMUNITY_QR.expiresAt &&
                        image.naturalWidth === crop.sourceWidth &&
                        image.naturalHeight === crop.sourceHeight
                      ) {
                        setPreviewQr(contact.wechat.qrUrl);
                      }
                    }}
                    onError={() => setFailedQr(contact.wechat!.qrUrl)}
                  />
                </a>
              )}
              <a href={contact.wechat.qrUrl} target="_blank" rel="noopener noreferrer">
                {t('blackboardContact.openQr')}
              </a>
              <span>{t('blackboardContact.saveHint')}</span>
              {contact.wechat.expiresAt && (
                <span className="board-contact-expiry">
                  {(locale ?? i18n.resolvedLanguage)?.startsWith('en')
                    ? 'Valid before '
                    : '有效期至 '}
                  {new Date(contact.wechat.expiresAt).toLocaleDateString(
                    (locale ?? i18n.resolvedLanguage)?.startsWith('en') ? 'en-GB' : 'zh-CN',
                    { timeZone: 'Asia/Shanghai', month: 'long', day: 'numeric' },
                  )}
                </span>
              )}
            </div>
          </details>
        )}
      </div>
    </section>
  );
}
function ContactIcon({ kind }: { kind: 'email' | 'wechat' }) {
  return (
    <svg
      className="board-contact-icon"
      width="32"
      height="32"
      viewBox="0 0 32 32"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinejoin="round"
    >
      {kind === 'email' ? (
        <>
          <path d="M3 6h26v20H3z" />
          <path d="m3 7 13 10L29 7" />
        </>
      ) : (
        <>
          <path d="M24 13c0-6-5-10-11-10S2 7 2 12c0 3 2 6 5 8l-1 4 5-2" />
          <path d="M30 22c0-5-4-8-9-8s-9 3-9 8 4 8 9 8l4-1 4 2-1-4c1-1 2-3 2-5Z" />
          <path d="M8 11h2m6 0h2m0 10h1m5 0h1" />
        </>
      )}
    </svg>
  );
}
