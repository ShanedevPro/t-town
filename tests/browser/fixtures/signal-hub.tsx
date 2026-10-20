// Local QA harness: real controllers/APIs, separate synthetic identities, no game world writes.
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ConvexProvider, ConvexReactClient, useQuery } from 'convex/react';
import { api } from '../../../convex/_generated/api';
import type { Id } from '../../../convex/_generated/dataModel';
import { BottomDock } from '../../../src/components/GameShell';
import { SocialSquarePanel } from '../../../src/components/game-shell/SocialSquarePanel';
import { StudentContactsPanel } from '../../../src/components/game-shell/StudentContactsPanel';
import {
  resolvePanelEntry,
  type SignalStationTab,
} from '../../../src/components/game-shell/signalStationNavigation';
import type { ModalName } from '../../../src/components/game-shell/shared';
import '../../../src/index.css';
import i18n from '../../../src/i18n';

type Setup = {
  backend: string;
  adminKey: string;
  email: string;
  lang: string;
  profile: { _id: string; nickname: string; avatar: string; universityId: string };
};
declare global {
  interface Window {
    startSignalHubQA: (setup: Setup) => Promise<void>;
  }
}
const identity = {};
function Fixture({ profile }: Pick<Setup, 'profile'>) {
  const [modal, setModal] = useState<ModalName>(null);
  const [tab, setTab] = useState<SignalStationTab>('discover');
  const [thread, setThread] = useState<Id<'campusSocialThreads'>>();
  const [pets, setPets] = useState(false);
  const overflowBadge = new URLSearchParams(location.search).has('overflow-badge');
  const forumUnread = useQuery(api.campusForum.unreadCount, identity) ?? 0;
  const station = useQuery(api.campusDiscovery.stationState, identity);
  const open = (destination: ModalName) => {
    const entry = resolvePanelEntry(destination);
    if (entry.signalTab) setTab(entry.signalTab);
    setModal(entry.modal);
  };
  return (
    <>
      <div
        style={{
          position: 'fixed',
          inset: 0,
          background:
            '#415c34 url(/ai-town/assets/tsinghua/tsinghua_core_tileset.png) center / cover',
        }}
      />
      <div style={{ position: 'fixed', top: 0, padding: 8, background: '#fffbea' }}>
        <button data-testid="qa-legacy-forum" onClick={() => open('forum')}>
          Legacy Forum entry
        </button>
        <button data-testid="qa-toggle-pets" onClick={() => setPets(!pets)}>
          Toggle pets
        </button>
        <span data-testid="qa-forum-unread">{forumUnread}</span>
        <span data-testid="qa-response-unread">{station?.responseActivityCount ?? 0}</span>
      </div>
      <BottomDock
        t={i18n.t}
        setModal={open}
        activeModal={modal}
        hasNew={false}
        petEnabled={pets}
        forumUnread={overflowBadge ? 60 : forumUnread}
        signalUnread={overflowBadge ? 60 : (station?.responseActivityCount ?? 0)}
        studentUnread={station?.unreadMessageCount ?? 0}
      />
      {modal === 'socialSquare' && (
        <SocialSquarePanel
          accountKey={profile._id}
          profile={profile}
          campusIdentityArgs={identity}
          activeTab={tab}
          onTabChange={setTab}
          forumUnread={forumUnread}
          onClose={() => open(null)}
          onOpenStudentChat={(id) => {
            setThread(id);
            open('contacts');
          }}
        />
      )}
      {modal === 'contacts' && (
        <StudentContactsPanel
          accountKey={profile._id}
          identity={identity}
          initialThreadId={thread}
          onResidents={() => open(null)}
          onDiscover={() => open('socialSquare')}
          onClose={() => open(null)}
        />
      )}
    </>
  );
}
window.startSignalHubQA = async (setup) => {
  if (!['localhost', '127.0.0.1'].includes(new URL(setup.backend).hostname))
    throw new Error('Local QA only');
  await i18n.changeLanguage(setup.lang);
  const client = new ConvexReactClient(setup.backend) as ConvexReactClient & {
    setAdminAuth: (key: string, identity: Record<string, string | boolean>) => void;
  };
  client.setAdminAuth(setup.adminKey, {
    subject: setup.email,
    issuer: 'https://signal-hub.local',
    tokenIdentifier: `simulated:${setup.email}`,
    email: setup.email,
    emailVerified: true,
  });
  createRoot(document.getElementById('root')!).render(
    <ConvexProvider client={client}>
      <Fixture profile={setup.profile} />
    </ConvexProvider>,
  );
};
