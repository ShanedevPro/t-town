import React, { FormEvent, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { PET_ITEMS, petItemAssetPath, petPortraitPath } from '../../../data/petAdventure/catalog';
import { petActionSummary } from '../../../data/petAdventure/copy';
import { WUDAOKOU_MAP, wudaokouVenuePercent } from '../../../data/petAdventure/wudaokouMap';
import { Modal } from '../../../src/components/game-shell/shared';
import '../../../src/index.css';
import '../../../src/components/pet-adventure/pet-adventure.css';
import '../../../src/i18n';

type Stage = 'egg' | 'name' | 'home';
type Tab = 'pet' | 'items' | 'journal' | 'chat' | 'watch';

const fixtureEvents = [
  { venue: 'night_market' as const, actionId: 'notice_market_lanterns', time: '08:00' },
  { venue: 'cafe' as const, actionId: 'help_cafe_recycle', time: '10:00' },
  { venue: 'music_stage' as const, actionId: 'listen_to_rehearsal', time: '12:00' },
];

function Button({ children, onClick, secondary = false, type = 'button' }: {
  children: React.ReactNode;
  onClick?: () => void;
  secondary?: boolean;
  type?: 'button' | 'submit';
}) {
  return <button type={type} onClick={onClick} className={`pet-button ${secondary ? 'pet-button--secondary' : ''}`}>{children}</button>;
}

function PetAdventureFixture() {
  const params = new URLSearchParams(location.search);
  const [stage, setStage] = useState<Stage>(params.get('stage') === 'home' ? 'home' : 'egg');
  const [tab, setTab] = useState<Tab>((params.get('tab') as Tab) || 'pet');
  const [departure, setDeparture] = useState(false);
  const [tripActive, setTripActive] = useState(params.get('tab') === 'watch');
  const [tripComplete, setTripComplete] = useState(params.get('tab') === 'journal');
  const [name, setName] = useState('Momo');
  const [selectedItem, setSelectedItem] = useState(PET_ITEMS[0].id);
  const selected = PET_ITEMS.find((item) => item.id === selectedItem) ?? PET_ITEMS[0];
  const tabs: Array<{ id: Tab; label: string }> = [
    { id: 'pet', label: 'My Pet' },
    { id: 'items', label: 'My Items' },
    { id: 'journal', label: 'Travel Journal' },
    { id: 'chat', label: 'Chat' },
    { id: 'watch', label: 'Watch' },
  ];

  function finishName(event: FormEvent) {
    event.preventDefault();
    if (name.trim()) setStage('home');
  }

  return (
    <main className="webgame-app min-h-screen bg-[#263e30]">
      <Modal
        title="Pet Adventure"
        onClose={() => undefined}
        size="wide"
        panelClassName="pet-panel-window"
        bodyClassName="pet-panel-body"
        panelStyle={{ width: 'calc(100vw - 24px)', maxWidth: '1120px', minWidth: 0 }}
        testId="pet-adventure-fixture"
      >
        <nav className="pet-tabs" aria-label="Pet Adventure">
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              disabled={stage !== 'home' || (item.id === 'watch' && !tripActive)}
              aria-current={tab === item.id ? 'page' : undefined}
              onClick={() => { setTab(item.id); setDeparture(false); }}
            >
              {item.label}
            </button>
          ))}
        </nav>

        {stage === 'egg' && (
          <section className="pet-egg-card">
            <div className="pet-egg" aria-hidden="true"><span className="pet-egg-glow" /><img src="/ai-town/assets/pet-adventure/ui/mystery-egg.png" alt="" /></div>
            <div><p className="pet-eyebrow">T-TOWN COMPANION</p><h2>A new friend is waiting</h2><p>Open one mystery egg. Your companion is saved before the reveal, so every meeting is permanent.</p><Button onClick={() => setStage('name')}>Open the egg</Button></div>
          </section>
        )}

        {stage === 'name' && (
          <section className="pet-naming-card pet-naming-card--reveal">
            <div className="pet-reveal-art"><span className="pet-reveal-rays" aria-hidden="true" /><img src={petPortraitPath('cat')} alt="Calico cat" /></div>
            <form onSubmit={finishName}><p className="pet-eyebrow">MEET MOMO</p><h2>Curious · Independent</h2><label>What should we call your pet?<input aria-label="Pet name" value={name} onChange={(event) => setName(event.target.value)} /></label><label>Personality note (optional)<textarea rows={3} defaultValue="Loves quiet corners and tiny discoveries." /></label><Button type="submit">Start our adventure</Button></form>
          </section>
        )}

        {stage === 'home' && tab === 'pet' && !departure && (
          <section className="pet-home-grid">
            <div className="pet-hero-card"><div className="pet-hero-art"><img src={petPortraitPath('cat')} alt={name} /><span className={tripActive ? 'pet-status-dot pet-status-dot--away' : 'pet-status-dot'} /></div><div className="pet-hero-copy"><p className="pet-eyebrow">{tripActive ? 'Exploring Wudaokou' : 'At home in THU Town'}</p><h2>{name}</h2><p>Loves quiet corners and tiny discoveries.</p><div className="pet-traits"><span>Curious</span><span>Independent</span><span>Level 1</span></div></div></div>
            <div className="pet-stats-card"><FixtureMeter label="Energy" value={86} tone="energy" /><FixtureMeter label="Mood" value={74} tone="mood" /><p className="pet-soft-copy">Energy recovers automatically at home. There is no daily-care penalty.</p><Button onClick={() => tripActive ? setTab('watch') : setDeparture(true)}>{tripActive ? 'Watch the trip' : 'Prepare 12-hour trip'}</Button></div>
            <label className="pet-setting-card"><span><b>Meet other pets during trips</b><small>Off by default. Both owners must opt in.</small></span><input type="checkbox" /></label>
          </section>
        )}

        {stage === 'home' && tab === 'pet' && departure && (
          <section className="pet-departure-card">
            <button className="pet-back-link" type="button" onClick={() => setDeparture(false)}>← Back</button>
            <p className="pet-eyebrow">THU METRO · WUDAOKOU</p><h2>Ready for Wudaokou?</h2><p>12 hours · returns tonight at 20:00</p>
            <label>Anything to tell your pet?<textarea rows={3} defaultValue="Take it easy and look for music." /></label>
            <div className="pet-departure-options"><label>Pack up to two supplies<select defaultValue="rice"><option value="rice">Rice Ball ×2</option></select></label><label>Coin spend cap<select defaultValue="5"><option value="0">0 coins</option><option value="5">5 coins</option></select></label></div>
            <p className="pet-soft-copy">Coins are never random trip rewards. Only listed help events or surplus exchanges can grant them.</p>
            <Button onClick={() => { setTripActive(true); setDeparture(false); setTab('watch'); }}>Depart</Button>
          </section>
        )}

        {stage === 'home' && tab === 'items' && (
          <section className="pet-inventory"><div className="pet-section-heading"><div><p className="pet-eyebrow">MY ITEMS</p><h2>4 / 74 discovered</h2></div><div className="pet-section-switch"><button type="button" aria-pressed="true">Collectibles</button><button type="button" aria-pressed="false">Supplies</button></div></div><div className="pet-inventory-layout"><div className="pet-item-grid">{PET_ITEMS.map((item, index) => <button key={item.id} type="button" aria-pressed={selectedItem === item.id} className={index > 3 ? 'pet-item--locked' : ''} onClick={() => setSelectedItem(item.id)}><img src={petItemAssetPath(item.id, 64)} alt="" /><span>{index > 3 ? '???' : item.nameEn}</span></button>)}</div><aside className="pet-item-detail"><img src={petItemAssetPath(selected.id, 128)} alt="" /><p className="pet-eyebrow">{selected.rarity}</p><h3>{selected.nameEn}</h3><p>Discover this through a real Wudaokou event.</p></aside></div></section>
        )}

        {stage === 'home' && tab === 'journal' && (
          tripComplete ? <FixtureReport /> : <section className="pet-journal-list"><article><div className="pet-trip-stamp"><span>🚇</span><small>Today</small></div><div><p className="pet-eyebrow">Trip in progress</p><h3>Wudaokou</h3><p>Returns tonight at 20:00</p></div><Button secondary onClick={() => setTab('watch')}>Watch</Button></article></section>
        )}

        {stage === 'home' && tab === 'chat' && (
          <section className="pet-chat"><div className="pet-chat-messages"><article className="pet-chat-message"><b>{name}</b><p>I remember helping at the cafe. It felt good, and that specific event earned 5 coins.</p></article><article className="pet-chat-message pet-chat-message--owner"><b>You</b><p>What should we explore next?</p></article></div><form onSubmit={(event) => event.preventDefault()}><textarea aria-label="Chat message" rows={2} placeholder="Ask about a trip or share a thought…" /><Button type="submit">Send</Button></form><small>Up to 20 messages per day (UTC+8).</small></section>
        )}

        {stage === 'home' && tab === 'watch' && (
          <section className="pet-watch"><div className="pet-watch-map"><img src={WUDAOKOU_MAP.image} alt="Wudaokou" /><div className="pet-watch-route" aria-hidden="true">{fixtureEvents.map((event) => <span key={event.venue} style={wudaokouVenuePercent(event.venue)}>🐾</span>)}</div><div className="pet-watch-progress"><b>50%</b><div><span style={{ width: '50%' }} /></div></div></div><div className="pet-watch-copy"><p className="pet-eyebrow">WUDAOKOU · LIVE JOURNAL</p><h2>Music Stage</h2><p>{petActionSummary('listen_to_rehearsal', 'en')}</p><div className="pet-notice">Watching is read-only. The pet returns only after the full 12 hours.</div><ol>{fixtureEvents.map((event) => <li key={event.venue}><span>{event.time}</span><b>{event.venue.replaceAll('_', ' ')}</b></li>)}</ol><Button onClick={() => { setTripActive(false); setTripComplete(true); setTab('journal'); }}>Complete preview trip</Button></div></section>
        )}
      </Modal>
    </main>
  );
}

function FixtureMeter({ label, value, tone }: { label: string; value: number; tone: string }) {
  return <div className="pet-meter"><div><b>{label}</b><span>{value}/100</span></div><div className="pet-meter-track"><span className={`pet-meter-fill pet-meter-fill--${tone}`} style={{ width: `${value}%` }} /></div></div>;
}

function FixtureReport() {
  return <section className="pet-report"><header><p className="pet-eyebrow">TRAVEL REPORT</p><h2>A day in Wudaokou</h2><p>I brought home the little things that really happened.</p></header><div className="pet-report-grid"><section><h3>Memorable moments</h3>{fixtureEvents.map((event, index) => <article key={event.venue}><span>{index + 1}</span><div><b>{event.venue.replaceAll('_', ' ')}</b><p>{petActionSummary(event.actionId, 'en')}</p></div></article>)}</section><section><h3>Finds</h3><div className="pet-report-finds"><div><img src={petItemAssetPath('wdk-cat-coaster', 64)} alt="" /><span>Cat Coaster</span></div></div><h3>Trip summary</h3><p>Specific help event: +5 coins</p><p>Energy 86 → 64 · Mood 74 → 80</p></section></div></section>;
}

const root = createRoot(document.getElementById('root')!);
root.render(<PetAdventureFixture />);
if (import.meta.hot) import.meta.hot.dispose(() => root.unmount());
