import { useEffect, useState } from 'react';
import { useConvex } from 'convex/react';
import { api } from '../../../convex/_generated/api';
import { logDevelopmentError } from '../../userFacingErrors';
import type { GameShellLanguage } from './copy';
import type { CampusIdentityArgs } from '../../../convex/campus/identity';
import type { SponsorCampaignView } from './sponsorBoard';
import { getSponsorMinuteBucket, startSponsorMinuteTicker } from './sponsorClock';

export type SponsorCampaignState = {
  status: 'loading' | 'ready' | 'error';
  campaigns: SponsorCampaignView[];
};

type ScopedCampaignState = SponsorCampaignState & { scope: string };

export function useSponsorCampaigns(
  locale: GameShellLanguage,
  enabled: boolean,
  campusIdentityArgs: CampusIdentityArgs = {},
): SponsorCampaignState {
  return useCampaignQuery(locale, enabled, campusIdentityArgs);
}

export function usePublicSponsorCampaigns(
  locale: GameShellLanguage,
  enabled: boolean,
): SponsorCampaignState {
  return useCampaignQuery(locale, enabled);
}

function useCampaignQuery(
  locale: GameShellLanguage,
  enabled: boolean,
  identity?: CampusIdentityArgs,
): SponsorCampaignState {
  const convex = useConvex();
  const isPublic = identity === undefined;
  const simulatedEmail = identity?.simulatedEmail;
  const tokenIdentifier = identity?.tokenIdentifier;
  const scope = JSON.stringify([isPublic, locale, simulatedEmail, tokenIdentifier]);
  const [minuteBucket, setMinuteBucket] = useState(getSponsorMinuteBucket);
  // Reopening after a suspended tab must not subscribe with an obsolete clock.
  const queryMinuteBucket =
    enabled && document.visibilityState !== 'hidden' ? getSponsorMinuteBucket() : minuteBucket;
  const [state, setState] = useState<ScopedCampaignState>({
    scope,
    status: enabled ? 'loading' : 'ready',
    campaigns: [],
  });

  useEffect(() => {
    if (enabled) return startSponsorMinuteTicker(setMinuteBucket);
  }, [enabled]);

  useEffect(() => {
    if (!enabled) {
      setState({ scope, status: 'ready', campaigns: [] });
      return;
    }
    let active = true;
    let unsubscribe: () => void = () => undefined;
    const fail = (error: unknown) => {
      logDevelopmentError('sponsor-campaign-query', error);
      setState({ scope, status: 'error', campaigns: [] });
    };
    try {
      const args = { locale, minuteBucket: queryMinuteBucket };
      const watch = isPublic
        ? convex.watchQuery(api.sponsors.getPublicActiveSponsorCampaigns, args)
        : convex.watchQuery(api.sponsors.getActiveSponsorCampaigns, {
            ...args,
            simulatedEmail,
            tokenIdentifier,
          });
      const update = () => {
        if (!active) return;
        try {
          const result = watch.localQueryResult();
          const now = Date.now();
          setState((previous) => {
            // Keep only the last successful list for this language and identity
            // while the next minute's subscription receives its first value.
            if (result === undefined) {
              return previous.scope === scope && previous.status === 'ready'
                ? {
                    ...previous,
                    campaigns: previous.campaigns.filter(
                      (campaign) => campaign.startsAt <= now && now < campaign.endsAt,
                    ),
                  }
                : { scope, status: 'loading', campaigns: [] };
            }
            return {
              scope,
              status: 'ready',
              campaigns: result
                .filter((campaign) => campaign.startsAt <= now && now < campaign.endsAt)
                .map((campaign) => ({
                  id: campaign.campaignId,
                  sponsorName: campaign.sponsorName,
                  artworkUrl: campaign.artworkUrl ?? undefined,
                  posterUrl: campaign.posterUrl,
                  metricsEnabled: campaign.metricsEnabled,
                  headline: campaign.headline,
                  body: campaign.body,
                  ctaLabel: campaign.ctaLabel,
                  ctaUrl: campaign.ctaUrl,
                  startsAt: campaign.startsAt,
                  endsAt: campaign.endsAt,
                })),
            };
          });
        } catch (error) {
          fail(error);
        }
      };
      unsubscribe = watch.onUpdate(update);
      update();
    } catch (error) {
      fail(error);
    }
    return () => {
      active = false;
      unsubscribe();
    };
  }, [
    convex,
    enabled,
    isPublic,
    locale,
    queryMinuteBucket,
    scope,
    simulatedEmail,
    tokenIdentifier,
  ]);

  // Remove an expired campaign even if it ends between query minute boundaries.
  useEffect(() => {
    if (!enabled || state.scope !== scope || !state.campaigns.length) return;
    const nextExpiry = Math.min(...state.campaigns.map((campaign) => campaign.endsAt));
    const removeExpired = () => {
      const now = Date.now();
      setState((previous) => ({
        ...previous,
        campaigns: previous.campaigns.filter((campaign) => now < campaign.endsAt),
      }));
    };
    const timer =
      document.visibilityState !== 'hidden'
        ? setTimeout(
            removeExpired,
            Math.min(2_147_483_647, Math.max(1, nextExpiry - Date.now() + 1)),
          )
        : undefined;
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') clearTimeout(timer);
      else removeExpired();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [enabled, scope, state.scope, state.campaigns]);

  if (!enabled) return { status: 'ready', campaigns: [] };
  if (state.scope !== scope) return { status: 'loading', campaigns: [] };
  return { status: state.status, campaigns: state.campaigns };
}
