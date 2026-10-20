import { useAction } from 'convex/react';
import { api } from '../../../convex/_generated/api';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useBoardContacts, type BoardContactView } from '../game-shell/BoardContacts';
import { COMMUNITY_QR } from '../../../data/communityQr';

export function BetaApplicationGroup({
  context = 'application',
}: {
  context?: 'application' | 'welcome' | 'waitlist';
}) {
  const { i18n } = useTranslation();
  const downloadQr = useAction(api.blackboard.downloadGroupQr);
  const contact = useBoardContacts(i18n.resolvedLanguage?.startsWith('en') ? 'en' : 'zh', true);
  return (
    <BetaApplicationGroupCard
      contact={contact}
      context={context}
      downloadQr={async () => {
        if (contact?.wechat?.qrUrl === COMMUNITY_QR.path) {
          if (Date.now() >= COMMUNITY_QR.expiresAt) throw new Error('Group QR expired.');
          const response = await fetch(COMMUNITY_QR.path, { credentials: 'omit' });
          if (!response.ok) throw new Error('Group QR unavailable.');
          return response.blob();
        }
        const result = await downloadQr({});
        return new Blob([result.bytes], { type: result.contentType });
      }}
    />
  );
}

export function BetaApplicationGroupCard({
  contact,
  downloadQr,
  context = 'application',
}: {
  contact: BoardContactView;
  context?: 'application' | 'welcome' | 'waitlist';
  downloadQr?: () => Promise<Blob>;
}) {
  const { t } = useTranslation();
  const [status, setStatus] = useState<'idle' | 'downloading' | 'saved' | 'failed'>('idle');
  const [failedImage, setFailedImage] = useState('');
  const [expired, setExpired] = useState(false);
  const request = useRef<AbortController>();
  const qr = contact?.wechat;
  useEffect(() => {
    setStatus('idle');
    setExpired(Boolean(qr?.expiresAt && qr.expiresAt <= Date.now()));
    const timer = qr?.expiresAt
      ? setTimeout(
          () => setExpired(true),
          Math.min(Math.max(qr.expiresAt - Date.now(), 0), 2_147_483_647),
        )
      : undefined;
    return () => {
      clearTimeout(timer);
      request.current?.abort();
      request.current = undefined;
    };
  }, [qr?.qrUrl, qr?.expiresAt]);
  const available = qr && !expired && (!qr.expiresAt || qr.expiresAt > Date.now());

  async function download() {
    if (!available || status === 'downloading') return;
    const controller = new AbortController();
    request.current = controller;
    setStatus('downloading');
    const timer = setTimeout(() => controller.abort(), 15_000);
    try {
      const image = downloadQr
        ? downloadQr()
        : fetch(qr.qrUrl, { signal: controller.signal, credentials: 'omit' }).then((response) => {
            if (!response.ok) throw new Error('download failed');
            return response.blob();
          });
      const blob = await Promise.race([
        image,
        new Promise<never>((_, reject) => {
          controller.signal.addEventListener(
            'abort',
            () => reject(new Error('download cancelled')),
            { once: true },
          );
        }),
      ]);
      const extensions: Record<string, string> = {
        'image/png': 'png',
        'image/jpeg': 'jpg',
        'image/webp': 'webp',
      };
      const extension = extensions[blob.type.split(';')[0]];
      if (
        !extension ||
        !blob.size ||
        blob.size > 10 * 1024 * 1024 ||
        (qr.expiresAt && qr.expiresAt <= Date.now())
      ) {
        throw new Error('invalid QR image');
      }
      if (controller.signal.aborted || request.current !== controller) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `T-Town-WeChat-QR.${extension}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
      setStatus('saved');
    } catch {
      if (request.current === controller) setStatus('failed');
    } finally {
      clearTimeout(timer);
    }
  }

  return (
    <section
      className="text-[#24140d] grid justify-items-center gap-3 border-[3px] border-[#24140d] bg-[#fff9dc] p-3 text-center"
      aria-label={t('entry.betaGroupTitle')}
    >
      {context !== 'welcome' && <h2 className="m-0 text-lg font-black">{t('entry.betaGroupTitle')}</h2>}
      <p className="m-0 text-sm leading-relaxed">
        {t(
          context === 'waitlist'
            ? 'waitlist.groupHint'
            : context === 'welcome'
              ? 'entry.welcomeGroupHint'
              : 'entry.betaGroupHint',
        )}
      </p>
      {available ? (
        <>
          {failedImage !== qr.qrUrl ? (
            <img
              src={qr.qrUrl}
              width={208}
              height={208}
              className="max-w-full object-contain"
              alt={t('entry.betaGroupQrAlt')}
              onError={() => setFailedImage(qr.qrUrl)}
            />
          ) : (
            <p role="alert">{t('entry.betaGroupImageFailed')}</p>
          )}
          <button
            type="button"
            onClick={() => void download()}
            disabled={status === 'downloading'}
            className="min-h-[44px] border-[3px] border-[#24140d] bg-[#f8dfad] px-4 py-2 font-bold disabled:opacity-60"
          >
            {t(status === 'downloading' ? 'entry.betaGroupDownloading' : 'entry.betaGroupDownload')}
          </button>
          <a
            href={qr.qrUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm text-[#176c91] underline"
          >
            {t('entry.betaGroupOpen')}
          </a>
          <p className="m-0 text-xs leading-relaxed">{t('entry.betaGroupScanHint')}</p>
          <p role="status" className="m-0 text-xs">
            {status === 'saved'
              ? t('entry.betaGroupSaved')
              : status === 'failed'
                ? t('entry.betaGroupDownloadFailed')
                : ''}
          </p>
        </>
      ) : (
        <p className="m-0 text-sm">
          {t(context === 'waitlist' ? 'waitlist.qrUnavailable' : 'entry.betaGroupUnavailable')}
        </p>
      )}
    </section>
  );
}
