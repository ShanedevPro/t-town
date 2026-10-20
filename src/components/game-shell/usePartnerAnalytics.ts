import { useEffect, useState } from 'react';
import { useConvex } from 'convex/react';
import { api } from '../../../convex/_generated/api';
import type { Id } from '../../../convex/_generated/dataModel';
import type { PartnerMetricEvent, PartnerMetricsView } from '../../../data/partnerMetrics';
import { subscribePartnerEvents } from './partnerTelemetry';
import { getSponsorMinuteBucket, startSponsorMinuteTicker } from './sponsorClock';

export type PartnerAnalyticsState = {
  status: 'loading' | 'error' | 'ready';
  data?: PartnerMetricsView;
};

export function usePartnerAnalytics(enabled: boolean, open: boolean, locale: 'zh' | 'en') {
  const convex = useConvex();
  const [state, setState] = useState<PartnerAnalyticsState>({ status: 'loading' });
  const [minuteBucket, setMinuteBucket] = useState(getSponsorMinuteBucket);
  useEffect(() => {
    if (enabled && open) return startSponsorMinuteTicker(setMinuteBucket);
  }, [enabled, open]);
  useEffect(() => {
    if (!enabled || !open) {
      setState({ status: 'loading' });
      return;
    }
    const watch = convex.watchQuery(api.partnerMetrics.publicTotals, { locale, minuteBucket });
    const update = () => {
      try {
        const data = watch.localQueryResult();
        setState(data ? { status: 'ready', data } : { status: 'loading' });
      } catch {
        setState({ status: 'error' });
      }
    };
    const unsubscribe = watch.onUpdate(update);
    update();
    return unsubscribe;
  }, [convex, enabled, open, locale, minuteBucket]);

  useEffect(() => {
    if (
      !enabled ||
      navigator.doNotTrack === '1' ||
      (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl
    )
      return;
    let active = true;
    let busy = false;
    let retryAfter = 0;
    let ticket: { sessionId: Id<'partnerMetricSessions'>; expiresAt: number } | null = null;
    const key = `ttown-partner-ticket-v1:${convex.url}`;
    try {
      const value: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
      if (
        value &&
        typeof value === 'object' &&
        'sessionId' in value &&
        'expiresAt' in value &&
        typeof value.sessionId === 'string' &&
        typeof value.expiresAt === 'number' &&
        Number.isFinite(value.expiresAt) &&
        value.expiresAt > Date.now()
      ) {
        ticket = {
          sessionId: value.sessionId as Id<'partnerMetricSessions'>,
          expiresAt: value.expiresAt,
        };
      }
    } catch {
      /* Storage is optional; an in-memory ticket still works. */
    }
    const queue: PartnerMetricEvent[] = [];
    const flush = async () => {
      if (!active || busy || !queue.length || Date.now() < retryAfter) return;
      busy = true;
      try {
        if (!ticket || ticket.expiresAt <= Date.now()) {
          ticket = await convex.mutation(api.partnerMetrics.createSession, {});
          if (!active) return;
          if (!ticket) {
            queue.length = 0;
            retryAfter = Date.now() + 60_000;
            return;
          }
          try {
            localStorage.setItem(key, JSON.stringify(ticket));
          } catch {
            /* Optional storage. */
          }
        }
        const events = queue.splice(0, 12);
        const result = await convex.mutation(api.partnerMetrics.record, {
          sessionId: ticket.sessionId,
          events: events.map((event) => ({
            ...event,
            campaignId: event.campaignId as Id<'sponsorCampaigns'>,
          })),
        });
        if (result.expired) {
          ticket = null;
          try {
            localStorage.removeItem(key);
          } catch {
            /* Optional storage. */
          }
        }
      } catch {
        // Never block navigation or fabricate success. Drop the failed batch and back off.
        ticket = null;
        retryAfter = Date.now() + 60_000;
      } finally {
        busy = false;
      }
    };
    const unsubscribe = subscribePartnerEvents((event) => {
      if (
        queue.length < 24 &&
        !queue.some(
          (item) =>
            item.campaignId === event.campaignId &&
            item.kind === event.kind &&
            item.source === event.source,
        )
      )
        queue.push(event);
      if (event.kind !== 'impression') void flush();
    });
    const interval = window.setInterval(() => {
      void flush();
    }, 3000);
    return () => {
      active = false;
      unsubscribe();
      window.clearInterval(interval);
    };
  }, [convex, enabled]);
  return state;
}
