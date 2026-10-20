import { useEffect, useState } from 'react';
import { HourglassMedium } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { EntryShell } from './EntryFlow';
import './entry-loading.css';

export function EntryLoadingScreen() {
  const { t } = useTranslation();
  const [takingLonger, setTakingLonger] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setTakingLonger(true), 8000);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <EntryShell>
      <section className="entry-loading-screen" aria-label={t('entry.loadingTitle')}>
        <div className="entry-loading-panel">
          <div role="status" aria-live="polite" aria-atomic="true">
            <HourglassMedium
              className="entry-loading-hourglass"
              size={48}
              weight="duotone"
              aria-hidden="true"
              shapeRendering="crispEdges"
            />
            <h1 className="entry-loading-title">{t('entry.loadingTitle')}</h1>
          </div>
          <div className="entry-loading-recovery">
            {takingLonger && (
              <>
                <p>{t('entry.loadingLongWait')}</p>
                <button type="button" onClick={() => window.location.reload()}>
                  {t('entry.loadingRetry')}
                </button>
              </>
            )}
          </div>
        </div>
      </section>
    </EntryShell>
  );
}
