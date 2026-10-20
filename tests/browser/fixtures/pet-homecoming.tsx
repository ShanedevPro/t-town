// Supplementary extreme-state layout only. Never writes to the game or invents player rewards.
import React, { useState, type ComponentProps } from 'react';
import { createRoot } from 'react-dom/client';
import { Modal } from '../../../src/components/game-shell/shared';
import '../../../src/index.css';
import '../../../src/i18n';
import '../../../src/components/pet-adventure/pet-adventure.css';
import '../../../src/components/pet-adventure/pet-reference.css';
import { HomecomingJournal } from '../../../src/components/pet-adventure/HomecomingJournal';
const mode = new URLSearchParams(location.search).get('mode');
const report = { trip: { startedAt: Date.UTC(2026,8,27,12), narrativeTitle: mode === 'long' ? 'A very long title for a tiny adventure with our wonderful companion' : undefined, narrative: mode === 'long' ? 'I watched the street from a quiet cafe window and took a little break. '.repeat(5) : undefined, lootGrantedItemIds: mode === 'long' ? ['wdk-ramen-sticker','wdk-idea-napkin','wdk-menu-recommendation','wdk-friendship-bracelet'] : [], growth: {knowledge:3,charm:2,creativity:1}, eventCoinReward: 0 }, events: [], encounters: [], testPostcard: false } as unknown as NonNullable<ComponentProps<typeof HomecomingJournal>['report']>;
function Fixture() {
  const [open,setOpen] = useState(true);
  const [action,setAction] = useState('Supplementary fixture');
  return <main><p>{action}</p>{open && <Modal title="Pet Adventure" onClose={() => setOpen(false)} size="wide" panelClassName="pet-panel-window pet-reference pet-homecoming-window" bodyClassName="pet-panel-body" panelStyle={{width:'calc(100vw - 24px)',maxWidth:'1224px'}} testId="homecoming-fixture"><nav className="pet-tabs"><button>My Pet</button><button>My Items</button><button aria-current="page">Adventure</button></nav><HomecomingJournal report={mode === 'loading' ? undefined : report} species="fox" petName="A very long pet name for a wrapping check" language="en" onAsk={() => setAction('chat')} onBack={() => setAction('album')} onPrepare={() => setAction('prepare')} onItems={() => setAction('item')} activeTrip={false} /></Modal>}</main>;
}
const root = createRoot(document.getElementById('root')!);
root.render(<Fixture />);
if (import.meta.hot) import.meta.hot.dispose(() => root.unmount());
