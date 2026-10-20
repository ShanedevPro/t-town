import { BoardContacts, type BoardContactView } from './BoardContacts';
import { useTranslation } from 'react-i18next';
import { useEffect, useRef, useState } from 'react';
import { isSafeSponsorCtaUrl, type SponsorCampaignView } from './sponsorBoard';
import type { SponsorCampaignState } from './useSponsorCampaigns';
import type { PartnerAnalyticsState } from './usePartnerAnalytics';
import { PartnerViewabilityGate, reportPartnerEvent } from './partnerTelemetry';
import { Modal, type ModalName } from './shared';
import './SupporterThanks.css';
import { partnerPosterUrl } from '../../../data/partnerPosters';
import { PartnerBusinessContact } from './PartnerBusinessContact';

export function SponsorPanel({
  setModal,
  state,
  contact,
  selectedCampaignId,
  analytics,
}: {
  setModal: (modal: ModalName) => void;
  state: SponsorCampaignState;
  contact?: BoardContactView;
  selectedCampaignId?: string;
  analytics?: PartnerAnalyticsState;
}) {
  const { t, i18n } = useTranslation();
  const en = !!i18n.resolvedLanguage?.startsWith('en');
  const [currentId, setCurrentId] = useState(selectedCampaignId);
  const current =
    state.status === 'ready'
      ? (state.campaigns.find((c) => c.id === currentId) ?? state.campaigns[0])
      : undefined;
  const opened = useRef(false);
  useEffect(() => {
    if (!opened.current && current?.metricsEnabled) {
      opened.current = true;
      reportPartnerEvent({ campaignId: current.id, kind: 'open', source: 'panel' });
    }
  }, [current?.id, current?.metricsEnabled]);
  return (
    <Modal
      title={t('gameShell.sponsors.title')}
      onClose={() => setModal(null)}
      wide
      panelStyle={{ maxWidth: 960, maxHeight: 'min(88dvh, 820px)' }}
      panelClassName="blackboard-modal partner-blackboard"
      testId="webgame-modal-sponsors"
    >
      {state.status === 'ready' ? (
        <SupporterThanks
          campaigns={state.campaigns}
          selectedCampaignId={selectedCampaignId}
          track
          onSelect={setCurrentId}
        />
      ) : (
        <p role={state.status === 'error' ? 'alert' : 'status'}>
          {t(
            state.status === 'error'
              ? 'gameShell.sponsors.fallbackBody'
              : 'gameShell.sponsors.loading',
          )}
        </p>
      )}
      {analytics && (
        <PartnerStats
          state={analytics}
          en={en}
          onDetails={() => {
            if (current?.metricsEnabled)
              reportPartnerEvent({ campaignId: current.id, kind: 'details', source: 'panel' });
          }}
        />
      )}
      <div className="partner-contact-footer">
        <BoardContacts contact={contact ?? null} />
      </div>
    </Modal>
  );
}

// Shared with the unsaved admin preview; preview never records analytics.
export function SupporterThanks({
  campaigns,
  locale,
  selectedCampaignId,
  track = false,
  onSelect,
}: {
  campaigns: readonly SponsorCampaignView[];
  locale?: 'zh' | 'en';
  selectedCampaignId?: string;
  track?: boolean;
  onSelect?: (id: string) => void;
}) {
  const { t, i18n } = useTranslation(undefined, { lng: locale });
  const en = !!(locale ?? i18n.resolvedLanguage)?.startsWith('en');
  const [selected, setSelected] = useState(selectedCampaignId);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [paused, setPaused] = useState(false);
  const [visible, setVisible] = useState(() => document.visibilityState === 'visible');
  const [reducedMotion, setReducedMotion] = useState(
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const motion = () => setReducedMotion(media.matches);
    const visibility = () => setVisible(document.visibilityState === 'visible');
    media.addEventListener('change', motion);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      media.removeEventListener('change', motion);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, []);
  useEffect(() => {
    setSelected(selectedCampaignId);
  }, [selectedCampaignId]);
  const index = Math.max(
    0,
    campaigns.findIndex((item) => item.id === selected),
  );
  const campaign = campaigns[index];
  const hasBusinessContact = campaign?.posterUrl === partnerPosterUrl('alibaba-cloud');
  const next = campaigns[(index + 1) % campaigns.length];
  const nextUrl = next?.posterUrl ?? next?.artworkUrl;
  useEffect(() => {
    if (nextUrl) {
      const preload = new Image();
      preload.src = nextUrl;
    }
  }, [nextUrl]);
  useEffect(() => {
    if (campaigns.length < 2 || hovered || focused || paused || !visible || reducedMotion) return;
    const timer = window.setTimeout(() => {
      if (!next) return;
      setSelected(next.id);
      onSelect?.(next.id);
      // Automatic rotation is not a click. The slide's visibility gate records views.
    }, 6000);
    return () => window.clearTimeout(timer);
  }, [campaigns.length, next?.id, hovered, focused, paused, visible, reducedMotion, onSelect]);
  const move = (target: number) => {
    if (target === index) return;
    const next = campaigns[target];
    setSelected(next.id);
    onSelect?.(next.id);
    if (track && next.metricsEnabled)
      reportPartnerEvent({ campaignId: next.id, kind: 'switch', source: 'panel' });
  };
  return (
    <section className="supporter-thanks" aria-label={en ? 'T-Town partners' : 'T-Town 伙伴'}>
      <h2>{en ? 'T-Town partners' : 'T-Town 伙伴'}</h2>
      {!campaign ? (
        <p role="status">{t('gameShell.sponsors.emptyBody')}</p>
      ) : (
        <div
          className={`partner-carousel${hasBusinessContact ? ' partner-carousel-with-contact' : ''}`}
          data-campaign-id={campaign.id}
          data-selected="true"
          onPointerEnter={(event) => {
            if (event.pointerType === 'mouse') setHovered(true);
          }}
          onPointerLeave={() => setHovered(false)}
          onFocusCapture={() => setFocused(true)}
          onBlurCapture={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
          }}
        >
          <PartnerSlide
            key={`${campaign.id}:${campaign.posterUrl ?? campaign.artworkUrl}`}
            campaign={campaign}
            track={track}
            en={en}
          />
          {hasBusinessContact && <PartnerBusinessContact key={campaign.id} en={en} />}
          {campaigns.length > 1 && (
            <nav
              className="partner-carousel-controls"
              aria-label={en ? 'Partner carousel' : '伙伴海报切换'}
            >
              {campaigns.map((item, itemIndex) => (
                <button
                  key={item.id}
                  className="partner-carousel-dot"
                  type="button"
                  onClick={() => move(itemIndex)}
                  aria-label={en ? `Show ${item.sponsorName}` : `查看${item.sponsorName}`}
                  aria-current={index === itemIndex ? 'true' : undefined}
                >
                  <span aria-hidden="true" />
                </button>
              ))}
              {!reducedMotion && (
                <button
                  className="partner-carousel-pause"
                  type="button"
                  onClick={() => setPaused(!paused)}
                  aria-label={
                    paused
                      ? en
                        ? 'Resume carousel'
                        : '继续轮播'
                      : en
                        ? 'Pause carousel'
                        : '暂停轮播'
                  }
                >
                  <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
                    {paused ? (
                      <path d="M3 2 10 6 3 10Z" />
                    ) : (
                      <path d="M3 2v8M9 2v8" stroke="currentColor" strokeWidth="2" />
                    )}
                  </svg>
                </button>
              )}
            </nav>
          )}
        </div>
      )}
    </section>
  );
}

function PartnerSlide({
  campaign,
  track,
  en,
}: {
  campaign: SponsorCampaignView;
  track: boolean;
  en: boolean;
}) {
  const image = useRef<HTMLImageElement>(null);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const url = campaign.posterUrl ?? campaign.artworkUrl;
  useEffect(() => {
    if (!loaded || failed || !track || !campaign.metricsEnabled || !image.current) return;
    const gate = new PartnerViewabilityGate();
    let visible = false;
    const observer = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting && entry.intersectionRatio >= 0.5;
        if (!visible) gate.sample(false, performance.now());
      },
      { threshold: [0, 0.5, 1] },
    );
    observer.observe(image.current);
    const sample = () => {
      const now = Date.now();
      if (
        gate.sample(
          visible &&
            document.visibilityState === 'visible' &&
            now >= campaign.startsAt &&
            now < campaign.endsAt,
          performance.now(),
        )
      )
        reportPartnerEvent({ campaignId: campaign.id, kind: 'impression', source: 'panel' });
    };
    const timer = window.setInterval(sample, 250);
    document.addEventListener('visibilitychange', sample);
    return () => {
      observer.disconnect();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', sample);
    };
  }, [
    campaign.id,
    campaign.metricsEnabled,
    campaign.startsAt,
    campaign.endsAt,
    loaded,
    failed,
    track,
  ]);
  const content = (
    <>
      {campaign.posterUrl && !loaded && !failed && (
        <span className="partner-poster-loading" role="status">
          {en ? 'Loading poster…' : '海报加载中…'}
        </span>
      )}
      {url && !failed && (
        <img
          ref={image}
          src={url}
          width="2172"
          height="724"
          alt={`${campaign.sponsorName} · ${campaign.headline} · ${campaign.body}`}
          className={campaign.posterUrl ? 'partner-poster' : 'partner-logo'}
          decoding="async"
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
        />
      )}
      {(!campaign.posterUrl || failed) && (
        <div className="partner-poster-fallback">
          <strong>{campaign.sponsorName}</strong>
          <span>{campaign.headline}</span>
          <p>{campaign.body}</p>
        </div>
      )}
    </>
  );
  const click = () => {
    if (track && campaign.metricsEnabled)
      reportPartnerEvent({ campaignId: campaign.id, kind: 'click', source: 'panel' });
  };
  return isSafeSponsorCtaUrl(campaign.ctaUrl) ? (
    <a
      className="partner-poster-link"
      href={campaign.ctaUrl}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`${campaign.sponsorName} · ${en ? 'Visit website (opens in a new tab)' : '访问官网（在新标签页打开）'}`}
      onClick={click}
      onAuxClick={(event) => {
        if (event.button === 1) click();
      }}
    >
      {content}
    </a>
  ) : (
    <div className="partner-poster-link">{content}</div>
  );
}

function PartnerStats({
  state,
  en,
  onDetails,
}: {
  state: PartnerAnalyticsState;
  en: boolean;
  onDetails: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const data = state.data;
  if (state.status === 'ready' && !data?.enabled) return null;
  if (!data || state.status !== 'ready')
    return (
      <p className="partner-stats-status" role="status">
        {state.status === 'error'
          ? en
            ? 'Statistics temporarily unavailable'
            : '统计暂时无法加载'
          : en
            ? 'Loading statistics…'
            : '统计加载中…'}
      </p>
    );
  const number = (value: number) => value.toLocaleString(en ? 'en-US' : 'zh-CN');
  const date = (value: number) =>
    new Date(value).toLocaleString(en ? 'en-GB' : 'zh-CN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  return (
    <section className="partner-stats" aria-label={en ? 'Partner statistics' : '伙伴统计'}>
      <div className="partner-stats-summary">
        <div className="partner-stats-values">
          <span>
            {en ? 'Views' : '浏览'} <strong>{number(data.impressions)}</strong>
            {en ? '' : ' 次'}
          </span>
          <span>
            {en ? 'Clicks' : '点击'} <strong>{number(data.interactions)}</strong>
            {en ? '' : ' 次'}
          </span>
        </div>
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls="partner-metric-details"
          onClick={() => {
            if (!expanded) onDetails();
            setExpanded(!expanded);
          }}
        >
          {expanded ? (en ? 'Hide' : '收起') : en ? 'Details' : '详情'}{' '}
          <span aria-hidden="true">{expanded ? '−' : '+'}</span>
        </button>
      </div>
      {expanded && (
        <div id="partner-metric-details" className="partner-metric-details">
          <p>
            {en ? 'All public partners · Cumulative since ' : '全部公开伙伴 · 累计统计始于 '}
            {data.startedAt ? date(data.startedAt) : '—'}
          </p>
          <table>
            <caption className="sr-only">
              {en ? 'Cumulative partner statistics' : '各伙伴累计效果'}
            </caption>
            <thead>
              <tr>
                <th scope="col">{en ? 'Partner' : '伙伴'}</th>
                <th scope="col">{en ? 'Views' : '浏览次数'}</th>
                <th scope="col">{en ? 'Clicks' : '点击次数'}</th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((row) => (
                <tr key={row.campaignId}>
                  <th scope="row">{row.name}</th>
                  <td>{number(row.impressions)}</td>
                  <td>{number(row.interactions)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>
            {en
              ? 'Views: at least half the map logo or poster visible for one second. Clicks include opening the board, manually switching partners, opening details and visiting websites; not unique people. Automatic rotation is not a click.'
              : '浏览：地图商标或海报至少一半可见满 1 秒。点击：打开黑板报、手动切换伙伴、展开详情及访问官网；不代表独立人数。自动轮播不计点击。'}
          </p>
          <p>
            {en ? 'Latest record: ' : '最后记录：'}
            {data.updatedAt ? date(data.updatedAt) : '—'}
          </p>
        </div>
      )}
    </section>
  );
}
