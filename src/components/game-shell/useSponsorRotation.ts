import { useEffect, useState } from 'react';
import { getRotatingSponsorIndex, type SponsorCampaignView } from './sponsorBoard';
import { startSponsorMinuteTicker } from './sponsorClock';
import type { SponsorCampaignState } from './useSponsorCampaigns';

export type SponsorRotation = {
  campaigns: readonly SponsorCampaignView[];
  currentCampaign?: SponsorCampaignView;
  nextCampaign?: SponsorCampaignView;
};

export function useSponsorRotation(
  state: SponsorCampaignState,
  enabled: boolean,
): SponsorRotation | undefined {
  const [clock, setClock] = useState(Date.now);
  const [reducedMotion, setReducedMotion] = useState(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  const now =
    typeof document !== 'undefined' && document.visibilityState === 'hidden' ? clock : Date.now();
  const campaigns =
    state.status === 'error'
      ? []
      : state.campaigns.filter((campaign) => campaign.startsAt <= now && now < campaign.endsAt);
  const nextExpiry = Math.min(...campaigns.map((campaign) => campaign.endsAt));

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReducedMotion(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  useEffect(() => {
    if (enabled) return startSponsorMinuteTicker(() => setClock(Date.now()));
  }, [enabled]);
  useEffect(() => {
    if (!enabled || !Number.isFinite(nextExpiry) || document.visibilityState === 'hidden') return;
    const timer = setTimeout(
      () => setClock(Date.now()),
      Math.min(2_147_483_647, Math.max(1, nextExpiry - Date.now() + 1)),
    );
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') clearTimeout(timer);
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [enabled, nextExpiry, now]);

  if (!enabled) return undefined;
  const index = reducedMotion ? 0 : getRotatingSponsorIndex(campaigns.length, now);
  return {
    campaigns,
    currentCampaign: campaigns[index],
    nextCampaign:
      !reducedMotion && campaigns.length > 1
        ? campaigns[(index + 1) % campaigns.length]
        : undefined,
  };
}
