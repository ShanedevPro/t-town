import { getCampusNightArtwork } from '../../../src/components/game-shell/campusNightArtwork';
import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Stage, useApp, useTick } from '@pixi/react';
import { Container, Sprite, utils } from 'pixi.js';
import { Viewport } from 'pixi-viewport';
import { ConvexProvider, type ConvexReactClient } from 'convex/react';
import { getFunctionName } from 'convex/server';
import { World } from '../../../convex/aiTown/world';
import { WorldMap } from '../../../convex/aiTown/worldMap';
import { PlayerDescription } from '../../../convex/aiTown/playerDescription';
import { parseGameId } from '../../../convex/aiTown/ids';
import { toSerializedCampusWorldMap } from '../../../convex/campus/worldMaps';
import type { Id } from '../../../convex/_generated/dataModel';
import { PixiGame } from '../../../src/components/PixiGame';
import { SponsorPanel } from '../../../src/components/game-shell/SponsorPanel';
import { useSponsorRotation } from '../../../src/components/game-shell/useSponsorRotation';
import {
  useSponsorCampaigns,
  usePublicSponsorCampaigns,
} from '../../../src/components/game-shell/useSponsorCampaigns';
import type { SponsorCampaignView } from '../../../src/components/game-shell/sponsorBoard';
import type { ServerGame } from '../../../src/hooks/serverGame';
import '../../../src/index.css';
import i18n from '../../../src/i18n';
import {
  PARTNER_POSTERS,
  partnerPosterUrl,
  type PartnerPosterKey,
} from '../../../data/partnerPosters';
import type { PartnerMetricEvent, PartnerMetricsView } from '../../../data/partnerMetrics';
import { usePartnerAnalytics } from '../../../src/components/game-shell/usePartnerAnalytics';

const posters = new URLSearchParams(location.search).has('posters');
const posterOrder: PartnerPosterKey[] = [
  'tsinghua-xlab',
  'wjark',
  'alibaba-cloud',
  'ai-lanjinghui',
  'atox',
];
const posterCampaigns = posterOrder.map((key) => ({
  id: key,
  sponsorName: PARTNER_POSTERS[key].name,
  headline: PARTNER_POSTERS[key].headline,
  body: PARTNER_POSTERS[key].introduction,
  posterUrl: partnerPosterUrl(key),
  artworkUrl: '/ai-town/assets/examples/partner.svg',
  ctaUrl: PARTNER_POSTERS[key].website,
  startsAt: 0,
  endsAt: Number.MAX_SAFE_INTEGER,
  metricsEnabled: true,
}));
const metricEvents: PartnerMetricEvent[] = [];
// All statistics in this explicit local QA fixture are in-memory test data, never production.
const metrics: PartnerMetricsView = {
  enabled: true,
  startedAt: Date.now(),
  updatedAt: Date.now(),
  impressions: 0,
  interactions: 0,
  clicks: 0,
  rows: posterCampaigns.map((campaign) => ({
    campaignId: campaign.id,
    name: campaign.sponsorName,
    impressions: 0,
    interactions: 0,
    clicks: 0,
  })),
};
if (posters) void i18n.changeLanguage('zh');

type Snapshot = SponsorCampaignView[] | 'loading' | 'error';
let snapshot: Snapshot = posters ? posterCampaigns : [];
const listeners = new Set<() => void>();
const queries: { name: string; locale: string; minuteBucket: number }[] = [];
const client = {
  url: 'https://local-partner-fixture.invalid',
  mutation: async (reference: any, args: any) => {
    if (posters && getFunctionName(reference) === 'partnerMetrics:createSession')
      return { sessionId: 'local-ticket', expiresAt: Date.now() + 86400000 };
    if (posters && getFunctionName(reference) === 'partnerMetrics:record') {
      for (const event of args.events as PartnerMetricEvent[]) {
        metricEvents.push(event);
        const row = metrics.rows.find((r) => r.campaignId === event.campaignId)!;
        if (event.kind === 'impression') {
          row.impressions++;
          metrics.impressions++;
        } else {
          row.interactions++;
          metrics.interactions++;
        }
        if (event.kind === 'click') {
          row.clicks++;
          metrics.clicks++;
        }
      }
      metrics.updatedAt = Date.now();
      listeners.forEach((fn) => fn());
      return { accepted: args.events.length, expired: false };
    }
    throw new Error('Network writes forbidden in fixture');
  },
  watchQuery: (reference: any, args: any) => {
    queries.push({ name: getFunctionName(reference), ...args });
    return {
      localQueryResult: () => {
        if (getFunctionName(reference) === 'partnerMetrics:publicTotals')
          return structuredClone(metrics);
        if (snapshot === 'error') throw new Error('Synthetic query failure');
        return snapshot === 'loading'
          ? undefined
          : snapshot.map((c) => ({ ...c, campaignId: c.id }));
      },
      onUpdate: (callback: () => void) => {
        listeners.add(callback);
        return () => listeners.delete(callback);
      },
    };
  },
} as unknown as ConvexReactClient;
const map = new WorldMap(toSerializedCampusWorldMap('thu_town'));
const playerId = parseGameId('players', 'p:0');
const world = new World({
  nextId: 2,
  agents: [{ id: 'a:0', playerId }],
  conversations: [],
  players: [
    { id: playerId, position: { x: 33, y: 9 }, facing: { dx: 0, dy: 1 }, speed: 0, lastInput: 0 },
  ],
});
const game: ServerGame = {
  world,
  worldMap: map,
  agentDescriptions: new Map(),
  playerDescriptions: new Map([
    [
      playerId,
      new PlayerDescription({
        playerId,
        name: '林校长',
        description: '',
        character: 'npc-president',
      }),
    ],
  ]),
};
let viewport: Viewport | undefined;
const visitor = new URLSearchParams(location.search).get('mode') === 'visitor';
function Probe() {
  const app = useApp();
  useTick(() => {
    const next = app.stage.children.find((c) => c instanceof Viewport) as Viewport | undefined;
    if (next && next !== viewport) {
      viewport = next;
      viewport.setZoom(3);
      viewport.moveCenter(1088, 320);
    }
  });
  return null;
}
const children = (node: Container): Container[] => [
  node,
  ...node.children.flatMap((c) => children(c as Container)),
];
function Review() {
  const [locale, setLocale] = useState<'zh' | 'en'>('zh');
  const [enabled, setEnabled] = useState(true);
  const [, redraw] = useState(0);
  const [selected, setSelected] = useState<string>();
  const [open, setOpen] = useState(false);
  const [opens, setOpens] = useState(0);
  const analytics = usePartnerAnalytics(posters, open, locale);
  const [size, setSize] = useState({
    width: Math.min(1000, innerWidth - 24),
    height: Math.min(600, innerHeight - 170),
  });
  const formalState = useSponsorCampaigns(locale, !visitor);
  const visitorState = usePublicSponsorCampaigns(locale, visitor);
  const state = visitor ? visitorState : formalState;
  const rotation = useSponsorRotation(state, enabled);
  useEffect(() => {
    const resize = () =>
      setSize({ width: Math.min(1000, innerWidth - 24), height: Math.min(600, innerHeight - 170) });
    window.addEventListener('resize', resize);
    (window as any).rotationFixture = {
      set: (value: Snapshot) => {
        snapshot = value;
        listeners.forEach((fn) => fn());
      },
      setEnabled,
      open: () => setOpen(true),
      metrics: () => ({ events: metricEvents, totals: metrics }),
      panAway: () => viewport?.moveCenter(0, 0),
      panBack: () => viewport?.moveCenter(1088, 320),
      close: () => setOpen(false),
      locale: (lang: 'zh' | 'en') => {
        setLocale(lang);
        void i18n.changeLanguage(lang);
      },
      visibility: (hidden: boolean) => {
        Object.defineProperty(document, 'hidden', { configurable: true, value: hidden });
        Object.defineProperty(document, 'visibilityState', {
          configurable: true,
          value: hidden ? 'hidden' : 'visible',
        });
        document.dispatchEvent(new Event('visibilitychange'));
      },
      queries: () => queries,
      textureDiagnostics: () =>
        Object.entries(utils.TextureCache)
          .filter(([key]) => key.includes('fixture-artwork'))
          .map(([key, texture]) => ({
            key,
            valid: texture.valid,
            baseValid: texture.baseTexture.valid,
            width: texture.width,
            height: texture.height,
          })),
      inspect: () => {
        const entities = viewport?.getChildByName('campus-entities') as Container | undefined;
        const board = entities?.getChildByName('sponsor-board') as Container | undefined;
        return board
          ? {
              z: board.zIndex,
              point: board.toGlobal({ x: 0, y: -20 }),
              images: children(board)
                .filter((n) => n instanceof Sprite)
                .map((n) => {
                  const s = n as Sprite;
                  return {
                    name: s.name,
                    url:
                      (s.texture.baseTexture.resource as any)?.url ?? s.texture.textureCacheIds[0],
                    width: s.width,
                    height: s.height,
                    x: s.x,
                    y: s.y,
                  };
                }),
              entityOrder: (board.parent as Container).children.map((n) => ({
                name: n.name,
                z: n.zIndex,
              })),
              viewport: { x: viewport!.x, y: viewport!.y },
            }
          : undefined;
      },
      place: (y: number) => {
        world.players.get(playerId)!.position.y = y;
        redraw((n) => n + 1);
      },
    };
    return () => window.removeEventListener('resize', resize);
  }, []);
  return (
    <main
      className="webgame-app"
      style={{ padding: 12, background: '#263e30', color: '#fff0bd', minHeight: '100dvh' }}
    >
      <h1>
        {posters
          ? '伙伴海报 · 本地测试数据 · 未连接线上'
          : 'Stage A rotation — local real Pixi rendering'}
      </h1>
      <output
        data-testid="rotation-state"
        style={{ display: 'block', overflowWrap: 'anywhere', maxWidth: '100%' }}
      >
        {JSON.stringify({
          status: state.status,
          current: rotation?.currentCampaign?.id,
          next: rotation?.nextCampaign?.id,
          ids: rotation?.campaigns.map((c) => c.id),
          selected,
          opens,
          enabled,
          locale,
        })}
      </output>
      <Stage
        width={size.width}
        height={size.height}
        options={{ backgroundColor: 0x263e30, antialias: false }}
      >
        <ConvexProvider client={client}>
          <PixiGame
            nightArtworkUrl={getCampusNightArtwork('thu_town', map)}
            streetlightIntensity={1}
            game={{ ...game }}
            worldId={'fixture-world' as Id<'worlds'>}
            engineId={'fixture-engine' as Id<'engines'>}
            universityId="thu_town"
            width={size.width}
            height={size.height}
            historicalTime={undefined}
            viewMode={visitor ? 'visitor-overview' : 'player'}
            setSelectedElement={() => undefined}
            sponsorBoardEnabled
            sponsorRotation={rotation}
            onOpenSponsorBoard={(id) => {
              setSelected(id);
              setOpen(true);
              setOpens((n) => n + 1);
            }}
          />
          <Probe />
        </ConvexProvider>
      </Stage>
      {open && (
        <SponsorPanel
          setModal={() => setOpen(false)}
          selectedCampaignId={selected}
          state={state}
          contact={
            new URLSearchParams(location.search).has('community')
              ? {
                  email: 'support@example.invalid',
                  wechat: {
                    title: 'T-Town 微信交流群',
                    qrUrl: '/ai-town/tests/browser/fixtures/partner-community-qr.jpg',
                    expiresAt: Date.parse('2026-09-23T00:00:00+08:00'),
                  },
                }
              : { email: 'qa@example.com', wechat: undefined }
          }
          analytics={posters ? analytics : undefined}
        />
      )}
    </main>
  );
}
const root = createRoot(document.getElementById('root')!);
root.render(
  <ConvexProvider client={client}>
    <Review />
  </ConvexProvider>,
);
if (import.meta.hot) import.meta.hot.dispose(() => root.unmount());
