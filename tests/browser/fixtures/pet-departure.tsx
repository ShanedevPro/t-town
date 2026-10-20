// Controlled UI states only; never creates trips or alters player saves.
import React, { useState, type ComponentProps } from 'react';
import { createRoot } from 'react-dom/client';
import { Modal } from '../../../src/components/game-shell/shared';
import { TripPreparation } from '../../../src/components/pet-adventure/TripPreparation';
import { readTripDraft, saveTripDraft } from '../../../src/components/pet-adventure/tripDraft';
import '../../../src/index.css';
import '../../../src/i18n';
import '../../../src/components/pet-adventure/pet-adventure.css';
import '../../../src/components/pet-adventure/pet-reference.css';

const params = new URLSearchParams(location.search);
const language = params.get('lang') === 'zh' ? 'zh' : 'en';
const key = 'pet-departure-ui-fixture';
const fast = params.has('fast');
const home = {
  enabled: true,
  serverNow: Date.UTC(2026, 8, 28, params.has('closed') ? 11 : 13),
  timing: { timingProfile: fast ? 'local-5m' : 'normal', durationMs: fast ? 300_000 : 28_800_000 },
  owner: { availableCoins: 85 },
  acquisitions: [],
} as unknown as ComponentProps<typeof TripPreparation>['home'];

function Fixture() {
  const [open, setOpen] = useState(true);
  const [nearMetro, setNearMetro] = useState(params.has('at'));
  const [draft, setDraft] = useState(() => readTripDraft(key));
  const [walks, setWalks] = useState(0);
  const [departures, setDepartures] = useState(0);
  const [error, setError] = useState('');
  return (
    <main>
      <output data-testid="walks">{walks}</output>
      <output data-testid="departures">{departures}</output>
      <button
        onClick={() => {
          setNearMetro(true);
          setOpen(true);
        }}
      >
        Simulate arrival
      </button>
      <button onClick={() => setOpen(true)}>Reopen preparation</button>
      {open && (
        <Modal
          title={language === 'zh' ? '宠物旅行' : 'Pet Adventure'}
          onClose={() => setOpen(false)}
          size="wide"
          panelClassName="pet-panel-window pet-reference pet-panel-window--preparation"
          bodyClassName="pet-panel-body"
          panelStyle={{ width: 'calc(100vw - 24px)', maxWidth: '960px' }}
          testId="departure-fixture"
        >
          <nav className="pet-tabs">
            <button>My Pet</button>
            <button>My Items</button>
            <button aria-current="page">Adventure</button>
          </nav>
          {error && <p role="alert">{error}</p>}
          <TripPreparation
            home={home}
            nearMetro={nearMetro}
            ready={nearMetro && !params.has('loading')}
            language={language}
            busy={false}
            draft={draft}
            onDraftChange={(value) => {
              setDraft(value);
              saveTripDraft(key, value);
            }}
            onBack={() => setOpen(false)}
            onWalkToStation={
              params.has('no-walk')
                ? undefined
                : () => {
                    setWalks((n) => n + 1);
                    setOpen(false);
                  }
            }
            onDepart={async () => {
              setDepartures((n) => n + 1);
              await new Promise((resolve) => setTimeout(resolve, 350));
              if (params.has('fail')) {
                setError('Recoverable departure error');
                return false;
              }
              setOpen(false);
              return true;
            }}
          />
        </Modal>
      )}
    </main>
  );
}
const root = createRoot(document.getElementById('root')!);
root.render(<Fixture />);
if (import.meta.hot) import.meta.hot.dispose(() => root.unmount());
