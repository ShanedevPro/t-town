// Real tour controller and UI; synthetic progress API, no game writes.
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ConvexProvider, type ConvexReactClient } from 'convex/react';
import {
  newGoldieProgress,
  transitionGoldie,
  type GoldieCommand,
  type GoldieProgress,
} from '../../../shared/goldie';
import { GoldieContext } from '../../../src/components/goldie/GoldieContext';
import { GoldieGuide } from '../../../src/components/goldie/GoldieGuide';
import { useGoldieController } from '../../../src/components/goldie/useGoldieController';
import { Modal } from '../../../src/components/game-shell/shared';
import '../../../src/index.css';
import i18n from '../../../src/i18n';
const params = new URLSearchParams(location.search);
void i18n.changeLanguage(params.get('lang') ?? 'zh');
const stored = sessionStorage.getItem('tour-fixture-server');
let progress: GoldieProgress | null = stored
  ? JSON.parse(stored)
  : params.has('legacy')
    ? { ...newGoldieProgress(), stepId: 'proposalSave', revision: 12 }
    : null;
const listeners = new Set<() => void>();
const empty: never[] = [];
let offline = false;
const seen = new Set<string>();
const client = {
  watchQuery() {
    return {
      localQueryResult: () => progress,
      localQueryLogs: () => empty,
      journal: () => undefined,
      onUpdate: (cb: () => void) => {
        listeners.add(cb);
        return () => listeners.delete(cb);
      },
    };
  },
  async mutation(
    _ref: unknown,
    args: { expectedRevision: number; requestId: string; command: GoldieCommand },
  ) {
    await new Promise((resolve) => setTimeout(resolve, 250));
    if (offline) throw new Error('Synthetic offline');
    if (seen.has(args.requestId)) return progress;
    if ((progress?.revision ?? -1) !== args.expectedRevision) throw new Error('Revision conflict');
    progress = transitionGoldie(progress, args.command, Date.now());
    seen.add(args.requestId);
    sessionStorage.setItem('tour-fixture-server', JSON.stringify(progress));
    listeners.forEach((cb) => cb());
    return progress;
  },
  logger: { logVerbose() {}, log() {}, warn() {}, error() {} },
} as unknown as ConvexReactClient;
function Review() {
  const [surface, setSurface] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const guide = useGoldieController({
    accountKey: 'tour-fixture',
    universityId: 'thu_town',
    campusIdentityArgs: {},
    available: true,
    canStart: true,
    surface,
    navigate: setSurface,
    locate: async () => true,
    returnToGoldie() {},
    approachGoldie() {},
  });
  return (
    <GoldieContext.Provider value={guide}>
      <main
        style={{ position: 'relative', minHeight: '100dvh', background: '#344a38', padding: 16 }}
      >
        <button
          onClick={() => {
            offline = !offline;
            setFailed(offline);
          }}
        >
          Network: {failed ? 'offline' : 'online'}
        </button>
        <button onClick={guide.open}>Goldie help</button>
        <button onClick={() => guide.emit({ type: 'social_draft_saved' })}>
          Simulate gameplay event
        </button>
        <output data-testid="tour-state">
          {guide.state?.stepId} / {guide.state?.status} / {surface ?? 'map'}
        </output>
        <GoldieGuide />
        {surface && (
          <Modal title={surface} onClose={() => setSurface(null)}>
            <p>Empty fixture panel. No data or actions are required to continue.</p>
            <button data-goldie-target="social-board">Square</button>
            <button data-goldie-target="social-messages">Messages</button>
            <button data-goldie-target="social-compose">My card</button>
            <button data-goldie-target="campus-life-officer">Campus Life Officer</button>
          </Modal>
        )}
      </main>
    </GoldieContext.Provider>
  );
}
createRoot(document.getElementById('root')!).render(
  <ConvexProvider client={client}>
    <Review />
  </ConvexProvider>,
);
