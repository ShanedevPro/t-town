// Controlled visual fixture only. Does not call the backend or write player data.
import React, { type ComponentProps } from 'react';
import { createRoot } from 'react-dom/client';
import { HomecomingJournal } from '../../../src/components/pet-adventure/HomecomingJournal';
import { POSTCARD_ASSETS } from '../../../data/petAdventure/postcards';
import { sceneDefinition } from '../../../data/petAdventure/postcardScenes';
import { Modal } from '../../../src/components/game-shell/shared';
import '../../../src/index.css';
import '../../../src/i18n';
import '../../../src/components/pet-adventure/pet-adventure.css';
import '../../../src/components/pet-adventure/pet-reference.css';
const asset = POSTCARD_ASSETS.find((a) => a.id === new URLSearchParams(location.search).get('id'))!;
const scene = sceneDefinition(asset.sceneKey)!;
const event = {
  _id: 'controlled-event',
  actionId: scene.actions[0],
  venue: scene.venue,
  description: scene.en,
  descriptionZh: scene.zh,
  grantedItemIds: [],
};
const report = {
  trip: {
    _id: 'controlled-trip',
    startedAt: Date.UTC(2026, 8, 28, 12),
    lootGrantedItemIds: [],
    eventCoinReward: 0,
  },
  events: [event],
  photoEventId: event._id,
  postcard: {
    assetId: asset.id,
    assetVersion: asset.version,
    mode: 'illustration',
    species: asset.species,
    sceneKey: asset.sceneKey,
    eventId: event._id,
    selectionVersion: 'fixture-only',
  },
  encounters: [],
  testPostcard: false,
} as unknown as NonNullable<ComponentProps<typeof HomecomingJournal>['report']>;
const root = createRoot(document.getElementById('root')!);
root.render(
  <main>
    <p>Controlled artwork fixture — not a saved player journey.</p>
    <Modal
      title="Pet Adventure"
      onClose={() => {}}
      size="wide"
      panelClassName="pet-panel-window pet-reference pet-homecoming-window"
      bodyClassName="pet-panel-body"
      panelStyle={{ width: 'calc(100vw - 24px)', maxWidth: '1224px' }}
      testId="controlled-postcard"
    >
      <nav className="pet-tabs">
        <button>My Pet</button>
        <button>My Items</button>
        <button aria-current="page">Adventure</button>
      </nav>
      <HomecomingJournal
        report={report}
        species={asset.species}
        petName={asset.species}
        language="en"
        activeTrip={false}
        onBack={() => {}}
        onPrepare={() => {}}
        onAsk={() => {}}
        onItems={() => {}}
      />
    </Modal>
  </main>,
);
if (import.meta.hot) import.meta.hot.dispose(() => root.unmount());
