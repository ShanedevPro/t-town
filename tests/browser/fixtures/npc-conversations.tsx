// Uses the real Contacts component with synthetic reactive data. No backend or LLM calls.
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ConvexProvider, type ConvexReactClient } from 'convex/react';
import { getFunctionName, type FunctionReference } from 'convex/server';
import { ContactsPanel } from '../../../src/components/game-shell/ContactsPanel';
import {
  GoldieContext,
  type GoldieContextValue,
} from '../../../src/components/goldie/GoldieContext';
import { GOLDIE_NPC_ROLE, newGoldieProgress } from '../../../shared/goldie';
import { getGovernanceNpcDescriptionsForUniversity } from '../../../convex/campus/npcs';
import type { CampusNpcRole as GovernanceNpcRole } from '../../../data/campusResidents';
import type { Doc, Id } from '../../../convex/_generated/dataModel';
import type { GameId } from '../../../convex/aiTown/ids';
import '../../../src/index.css';
import '../../../src/components/game-shell/contacts.css';
import i18n from '../../../src/i18n';

void i18n.changeLanguage(new URLSearchParams(location.search).get('lang') ?? 'zh');
const roster = getGovernanceNpcDescriptionsForUniversity('thu_town');
const listeners = new Set<() => void>();
const calls: string[] = [];
const subscriptions = new Map<string, number>();
const empty: never[] = [];
const now = Date.now();
const withGoldie = new URLSearchParams(location.search).has('goldie');
const selectedNpc = withGoldie ? roster.find((npc) => npc.role === GOLDIE_NPC_ROLE)! : roster[0];
const participants = [selectedNpc, roster.find((npc) => npc.role !== selectedNpc.role)!].map(
  (npc, i) => ({
    playerId: `p:${i}`,
    name: npc.name,
    role: npc.role,
    character: npc.character,
  }),
);
const lines = [
  '图书馆晚点关门，我赞成。不过得先问问值班老师。',
  '我已经列好三个时间方案了。咖啡还没凉。',
  '你连喝咖啡都有时间表吗？😂',
  '没有。那是我唯一坚持保留的制度空白。',
];
let publicConversation = {
  id: 'c:10',
  status: 'active',
  participants,
  typingPlayerId: 'p:1' as string | null,
  messages: lines.map((text, index) => ({
    _id: `public-${index}`,
    author: `p:${index % 2}`,
    authorName: participants[index % 2].name,
    text,
    createdAt: now + index * 1000,
  })),
};
let session = {
  _id: 'private-session',
  worldId: 'fixture-world',
  universityId: 'thu_town',
  npcRole: selectedNpc.role,
  targetPlayerId: 'p:0',
  status: 'active',
  preferredLanguage: 'zh',
  createdAt: now,
  updatedAt: now,
};
let privateMessages = [
  {
    _id: 'private-0',
    author: 'student',
    authorName: 'QA Student',
    text: '你好，Tessa！',
    createdAt: now,
  },
  {
    _id: 'private-1',
    author: 'npc',
    authorName: 'Tessa Hua',
    text: '来啦。今天有什么新鲜事？',
    createdAt: now + 1,
  },
];
function read(path: string) {
  switch (path) {
    case 'messages:npcConversation':
      return publicConversation;
    case 'townDaily:getChatDisclosure':
      return { enabled: false, accepted: false, version: 'fixture' };
    case 'campusNpcChats:latestSessionForNpc':
      return session;
    case 'campusNpcChats:listMessages':
      return privateMessages;
    case 'campusProposalDrafts:listForSession':
      return empty;
    default:
      return null;
  }
}
const client = {
  watchQuery(reference: FunctionReference<'query'>) {
    const path = getFunctionName(reference);
    return {
      localQueryResult: () => read(path),
      localQueryLogs: () => empty,
      journal: () => undefined,
      onUpdate: (callback: () => void) => {
        listeners.add(callback);
        subscriptions.set(path, (subscriptions.get(path) ?? 0) + 1);
        return () => {
          listeners.delete(callback);
          subscriptions.set(path, (subscriptions.get(path) ?? 1) - 1);
        };
      },
    };
  },
  async mutation(reference: FunctionReference<'mutation'>) {
    calls.push(getFunctionName(reference));
    if (getFunctionName(reference) === 'campusNpcChats:endSession') {
      session = { ...session, status: 'ended' };
      listeners.forEach((callback) => callback());
    }
    return null;
  },
  async action(reference: FunctionReference<'action'>, args: { text?: string }) {
    calls.push(getFunctionName(reference));
    if (args.text) {
      privateMessages = [
        ...privateMessages,
        {
          _id: `private-${privateMessages.length}`,
          author: 'student',
          authorName: 'QA Student',
          text: args.text,
          createdAt: Date.now(),
        },
      ];
      listeners.forEach((callback) => callback());
    }
    return { status: 'completed' };
  },
  logger: { logVerbose() {}, log() {}, warn() {}, error() {} },
} as unknown as ConvexReactClient;

const controls = {
  finish() {
    publicConversation = { ...publicConversation, status: 'ended', typingPlayerId: null };
    listeners.forEach((callback) => callback());
  },
  append(text = '下次带上你的咖啡时间表。') {
    publicConversation = {
      ...publicConversation,
      typingPlayerId: null,
      messages: [
        ...publicConversation.messages,
        {
          _id: `public-${publicConversation.messages.length}`,
          author: 'p:0',
          authorName: 'Tessa Hua',
          text,
          createdAt: Date.now(),
        },
      ],
    };
    listeners.forEach((callback) => callback());
  },
  stats: () => ({
    calls,
    subscriptions: Object.fromEntries(subscriptions),
    goldieFacts,
    goldieEvents,
  }),
};
const goldieFacts: Record<string, boolean> = {};
const goldieEvents: unknown[] = [];
const noop = () => {};
const guide: GoldieContextValue = {
  state: { ...newGoldieProgress(), stepId: 'meet' },
  accountKey: 'fixture-student',
  universityId: 'thu_town',
  active: true,
  visible: false,
  canStart: true,
  loaded: true,
  surface: 'contacts',
  sheet: null,
  facts: {},
  error: '',
  busy: false,
  english: false,
  report: (step, ready) => {
    goldieFacts[step] = ready;
  },
  emit: (event) => {
    goldieEvents.push(event);
  },
  pause: noop,
  resume: noop,
  retry: noop,
  navigate: noop,
  locate: async () => {},
  open: noop,
  setSheet: noop,
  replay: noop,
  start: noop,
  returnToGoldie: noop,
  approachGoldie: noop,
};
Object.assign(window, { npcConversationFixture: controls });

function Fixture() {
  const [selectedRole, setSelectedRole] = useState<GovernanceNpcRole>(selectedNpc.role);
  const [observed, setObserved] = useState<string | undefined>(
    new URLSearchParams(location.search).has('private') ? undefined : 'c:10',
  );
  const [open, setOpen] = useState(true);
  return (
    <ConvexProvider client={client}>
      <GoldieContext.Provider value={withGoldie ? guide : null}>
        <main style={{ minHeight: '100dvh', background: '#283e25' }}>
          {open ? (
            <ContactsPanel
              worldId={'fixture-world' as Id<'worlds'>}
              universityId="thu_town"
              currentProfile={
                {
                  _id: 'fixture-student',
                  nickname: 'QA Student',
                  avatar: 'f1',
                  universityId: 'thu_town',
                } as Doc<'studentProfiles'>
              }
              campusIdentityArgs={{}}
              npcViews={roster.map((npc, i) => ({
                universityId: 'thu_town',
                role: npc.role,
                playerId: `p:${i}` as GameId<'players'>,
                name: npc.name,
                character: npc.character,
                portraitKey: npc.role,
              }))}
              npcRosterStatus="ready"
              interaction={{ kind: 'idle' }}
              selectedContactRole={selectedRole}
              setSelectedContactRole={setSelectedRole}
              observedConversationId={observed}
              onStopObserving={() => setObserved(undefined)}
              onApproachNpc={() => setObserved(undefined)}
              onClose={() => setOpen(false)}
              onConversationEnded={() => {}}
            />
          ) : (
            <p>Conversation viewer closed.</p>
          )}
        </main>
      </GoldieContext.Provider>
    </ConvexProvider>
  );
}
createRoot(document.getElementById('root')!).render(<Fixture />);
