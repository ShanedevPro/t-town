// Presentation-only fixture. Live backend acceptance runs separately in the real game.
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  GoldieContext,
  type GoldieContextValue,
} from '../../../src/components/goldie/GoldieContext';
import { GoldieGuide } from '../../../src/components/goldie/GoldieGuide';
import { CompanionWelcome } from '../../../src/components/goldie/WelcomeArt';
import { Modal } from '../../../src/components/game-shell/shared';
import '../../../src/components/pet-adventure/pet-adventure.css';
import '../../../src/components/pet-adventure/pet-reference.css';
import { initialQuestState, type QuestFact, type QuestReceipt } from '../../../shared/goldieQuests';
import '../../../src/index.css';
import '../../../src/i18n';
function Fixture() {
  const mode = new URLSearchParams(location.search).get('surface') ?? 'core';
  const [sheet, setSheet] = useState<GoldieContextValue['sheet']>(
    mode === 'tracker' || mode === 'companion'
      ? null
      : mode === 'greeting'
        ? 'welcome'
        : mode === 'graduation'
          ? 'graduation'
          : 'library',
  );
  const [state, setState] = useState({
    ...initialQuestState(),
    coins: 20,
    companionWelcomeSeenAt: 1,
    goldieWelcomeSeenAt: 1,
    companion: { species: 'cat', name: '小橘' },
    facts: ['moved', 'goldie_met', 'pet_named', 'pavilion_read', 'pet_cared'] as QuestFact[],
    claimed: ['first_steps', 'companion'] as ReturnType<typeof initialQuestState>['claimed'],
    tracked: (mode === 'optional'
      ? 'care'
      : mode === 'tracker'
        ? 'preparation'
        : 'pavilion') as ReturnType<typeof initialQuestState>['tracked'],
  });
  const [companionOpen, setCompanionOpen] = useState(mode === 'companion');
  const [receipt, setReceipt] = useState<QuestReceipt | null>(
    mode === 'reward'
      ? {
          requestId: 'fixture',
          questIds: ['pavilion'],
          coins: 10,
          items: [{ itemId: 'wdk-rice-ball', quantity: 1 }],
          claimedAt: 1,
        }
      : null,
  );
  const no = () => {};
  const guide: GoldieContextValue = {
    state: null,
    accountKey: 'fixture',
    universityId: 'thu_town',
    active: true,
    visible: true,
    canStart: true,
    loaded: true,
    surface: companionOpen ? 'pet' : null,
    sheet,
    facts: {},
    error: '',
    busy: false,
    english: false,
    emit: no,
    report: no,
    pause: () => setState((s) => ({ ...s, paused: true })),
    resume: () => setState((s) => ({ ...s, paused: false })),
    retry: no,
    navigate: no,
    locate: async () => {},
    open: () => setSheet('library'),
    setSheet,
    replay: no,
    start: no,
    returnToGoldie: no,
    approachGoldie: no,
    quests: {
      state,
      near: true,
      acknowledge: async () => true,
      marker: '?',
      receipt,
      notice: '',
      track: (tracked) => setState((s) => ({ ...s, tracked })),
      go: () => setSheet(null),
      claim: (ids) => {
        setSheet('library');
        setReceipt({
          requestId: 'fixture',
          questIds: ids,
          coins: ids.length * 10,
          items: [],
          claimedAt: 1,
        });
      },
      graduate: () => setSheet('graduation'),
      read: no,
      dismissReceipt: () => setReceipt(null),
    },
  };
  return (
    <GoldieContext.Provider value={guide}>
      <main
        style={{
          height: '100dvh',
          position: 'relative',
          overflow: 'hidden',
          background:
            '#738b48 url(/ai-town/assets/tsinghua/tsinghua_core_tileset.png) center center / cover',
          fontFamily: 'sans-serif',
        }}
      >
        <header
          style={{
            height: 70,
            background: '#60391f',
            border: '5px solid #352217',
            color: '#fff5da',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0 24px',
          }}
        >
          <b style={{ fontSize: 28 }}>THU Town</b>
          <button aria-label="菜单" onClick={guide.open}>
            ☰
          </button>
        </header>
        <GoldieGuide />
        {companionOpen && (
          <Modal
            title="认识新伙伴"
            onClose={() => setCompanionOpen(false)}
            size="wide"
            panelClassName="pet-panel-window pet-reference"
            panelStyle={{ width: 'calc(100vw - 24px)', maxWidth: '660px', minWidth: 0 }}
          >
            <CompanionWelcome
              name="小橘"
              species="cat"
              english={false}
              busy={false}
              error=""
              onContinue={() => {
                setCompanionOpen(false);
                setSheet('welcome');
              }}
            />
          </Modal>
        )}
        <nav
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            height: 78,
            display: 'flex',
            justifyContent: 'center',
            gap: 14,
            background: '#60391f',
            padding: 12,
          }}
        >
          {['通讯录', '信号台', '小镇今日', '宠物'].map((label) => (
            <button
              key={label}
              style={{
                width: 200,
                border: '2px solid #3f2b1b',
                background: '#fff5d7',
                fontWeight: 700,
                color: '#492e19',
              }}
            >
              {label}
            </button>
          ))}
        </nav>
      </main>
    </GoldieContext.Provider>
  );
}
createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Fixture />
  </React.StrictMode>,
);
