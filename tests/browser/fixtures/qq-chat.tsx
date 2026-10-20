// Visual/interaction fixture only. Never used by the game or sent to a backend.
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ConvexProvider, type ConvexReactClient } from 'convex/react';
import { getFunctionName, type FunctionReference } from 'convex/server';
import { ContactsPanel } from '../../../src/components/game-shell/ContactsPanel';
import { GoldieContext } from '../../../src/components/goldie/GoldieContext';
import { getActiveCampusNpcs } from '../../../convex/campus/npcs';
import type { CampusNpcRole } from '../../../data/campusResidents';
import type { Doc, Id } from '../../../convex/_generated/dataModel';
import type { NpcInteractionState } from '../../../src/components/game-shell/npcInteraction';
import type { GameId } from '../../../convex/aiTown/ids';
import '../../../src/index.css';
import '../../../src/components/game-shell/contacts.css';
import i18n from '../../../src/i18n';
const params = new URLSearchParams(location.search);
void i18n.changeLanguage(params.get('lang') ?? 'zh');
const roster = getActiveCampusNpcs('thu_town');
const empty: never[] = [];
const listeners = new Set<() => void>();
const calls: string[] = [];
const now = new Date();
now.setHours(10, 32, 0, 0);
const sessions = Object.fromEntries(
  roster.map((npc, i) => [
    npc.role,
    {
      _id: `qq-session-${i}`,
      worldId: 'fixture-world',
      universityId: 'thu_town',
      npcRole: npc.role,
      targetPlayerId: `p:${i}`,
      status: params.has('start') || params.has('archived') ? 'ended' : 'active',
      preferredLanguage: 'zh',
      createdAt: now.getTime(),
      updatedAt: now.getTime(),
    },
  ]),
);
let memory: {
  notes: { name: string; interest: string; topic: string; shared: string };
  notebookText?: string;
} = {
  notes: {
    name: params.has('legacy') ? '小王' : '',
    interest: params.has('legacy') ? 'AI' : '',
    topic: '',
    shared: '',
  },
};
type Message = {
  _id: string;
  author: string;
  authorName: string;
  text: string;
  createdAt: number;
  stickerId?: string;
  emotion?: unknown;
};
const transcripts: Record<string, Message[]> = Object.fromEntries(
  roster.map((npc, i) => [
    `qq-session-${i}`,
    [
      {
        _id: 'm1',
        author: 'npc',
        authorName: npc.name,
        text:
          i18n.language === 'en'
            ? 'You found me! How was your day?'
            : '终于来找我啦？今天过得怎么样？',
        createdAt: now.getTime(),
      },
      {
        _id: 'm2',
        author: 'student',
        authorName: i18n.language === 'en' ? 'Me' : '我',
        text:
          i18n.language === 'en'
            ? 'Just finished class. I wanted someone to talk to.'
            : '刚下课，想找个人聊聊。',
        createdAt: now.getTime() + 60000,
      },
      {
        _id: 'm3',
        emotion: params.get('initial-emotion') ?? undefined,
        author: 'npc',
        authorName: npc.name,
        ...(params.has('panda-preview') ? { stickerId: 'panda-no-comment' } : {}),
        text: params.has('panda-preview')
          ? ''
          : i18n.language === 'en'
            ? 'Take a seat and tell me. I am listening.'
            : '那就坐一会儿，慢慢说，我听着。',
        createdAt: now.getTime() + 60000,
      },
    ],
  ]),
);
if (params.has('empty')) for (const id of Object.keys(transcripts)) transcripts[id] = [];
let actionMode: 'success' | 'failure' | 'pending' = 'success';
let resolvePending: ((result: unknown) => void) | undefined;
let rejectPending: ((error: Error) => void) | undefined;
let turn: { status: 'pending'; phase: 'thinking' | 'searching'; sessionId: string } | null = null;
const notify = () => listeners.forEach((f) => f());
function read(path: string, args: Record<string, unknown> = {}) {
  if (path === 'campusDiscovery:contacts')
    return params.has('no-students')
      ? []
      : [
          {
            threadId: 'fixture-peer-thread',
            profile: {
              nickname: '小周',
              avatar: 'student-mint-sweatshirt',
              universityName: '清华大学',
            },
            latestMessage: '明天一起去图书馆吗？',
            unread: false,
          },
        ];
  if (path === 'campusDiscovery:messages')
    return {
      page: [
        {
          messageId: 'peer-message',
          body: '明天一起去图书馆吗？',
          fromMe: false,
          createdAt: now.getTime(),
        },
      ],
      isDone: true,
      continueCursor: '',
    };
  if (path === 'campusNpcChats:latestSessionForNpc' && params.has('new')) return null;
  if (path === 'campusNpcChats:latestSessionForNpc' && params.has('loading')) return undefined;
  if (path === 'campusNpcChats:latestSessionForNpc') return sessions[String(args.npcRole)] ?? null;

  if (path === 'campusNpcChats:listMessages') return transcripts[String(args.sessionId)] ?? empty;
  if (path === 'townDaily:getChatDisclosure')
    return { enabled: params.has('disclosure'), accepted: false, version: 'fixture' };
  if (path === 'campusNpcChats:getPrivateMemory') return memory;
  if (path === 'campusNpcChats:getTurnForRequest') return turn?.sessionId === args.sessionId ? turn : null;
  if (path === 'campusProposalDrafts:listForSession') return empty;
  return null;
}
const client = {
  watchQuery(ref: FunctionReference<'query'>, args: Record<string, unknown>) {
    const path = getFunctionName(ref);
    return {
      localQueryResult: () => read(path, args),
      localQueryLogs: () => empty,
      journal: () => undefined,
      onUpdate: (f: () => void) => {
        listeners.add(f);
        return () => listeners.delete(f);
      },
    };
  },
  async mutation(ref: FunctionReference<'mutation'>, args: Record<string, unknown>) {
    await Promise.resolve();
    const path = getFunctionName(ref);
    calls.push(path);
    if (path.endsWith('endSession')) {
      if (params.has('end-failure')) throw new Error('Fixture ending failure');
      const s = Object.values(sessions).find((s) => s._id === args.sessionId)!;
      sessions[s.npcRole] = { ...s, status: 'ended' };
    }
    if (path.endsWith('savePrivateNotebook')) {
      if (params.has('note-failure')) throw new Error('Fixture notebook failure');
      memory = { ...memory, notebookText: String(args.text) };
    }
    if (path.endsWith('savePrivateMemory')) memory = { notes: args.notes as typeof memory.notes };
    if (path.endsWith('acknowledgeChatDisclosure')) return null;
    if (path.endsWith('cancelStudentTurn')) {
      turn = null;
      resolvePending?.({ status: 'cancelled' });
      resolvePending = undefined;
    }
    notify();
    return null;
  },
  async action(
    ref: FunctionReference<'action'>,
    args: { sessionId: string; text?: string; stickerId?: string },
  ) {
    calls.push(getFunctionName(ref));
    if (actionMode === 'failure') throw new Error('Fixture failed reply');
    if (actionMode === 'pending') {
      turn = { status: 'pending', phase: 'thinking', sessionId: args.sessionId };
      notify();
      return new Promise((resolve, reject) => {
        resolvePending = resolve;
        rejectPending = reject;
      });
    }
    if (args.text || args.stickerId)
      transcripts[args.sessionId] = [
        ...transcripts[args.sessionId],
        {
          _id: `m${Date.now()}`,
          author: 'student',
          authorName: i18n.language === 'en' ? 'Me' : '我',
          text: args.text ?? '',
          stickerId: args.stickerId,
          createdAt: Date.now(),
        },
      ];
    notify();
    return { status: 'completed' };
  },
  logger: { logVerbose() {}, log() {}, warn() {}, error() {} },
} as unknown as ConvexReactClient;
Object.assign(window, {
  qqFixture: {
    calls,
    fail: () => {
      turn = null;
      rejectPending?.(new Error('Fixture failed reply'));
      rejectPending = undefined;
      resolvePending = undefined;
      notify();
    },
    setPhase: (phase: 'thinking' | 'searching') => {
      if (turn) turn = { ...turn, phase };
      notify();
    },
    setMode: (mode: typeof actionMode) => {
      actionMode = mode;
    },
    reply: (id = 'qq-session-0', emotion?: unknown, messageId = `reply-${Date.now()}`) => {
      turn = null;
      transcripts[id] = [
        ...transcripts[id],
        {
          _id: messageId,
          emotion,
          author: 'npc',
          authorName: roster.find((npc) => npc.role === Object.values(sessions).find((session) => session._id === id)?.npcRole)?.name ?? '居民',
          text: '我还在听，接着说吧。',
          createdAt: Date.now(),
        },
      ];
      resolvePending?.({ status: 'completed' });
      resolvePending = undefined;
      notify();
    },
    long: (id = 'qq-session-0') => {
      transcripts[id] = Array.from({ length: 60 }, (_, i) => ({
        _id: `long-${i}`,
        author: i % 2 ? 'student' : 'npc',
        authorName: i % 2 ? '我' : '嘉豪',
        text: `聊天记录 ${i} · 慢慢说，我在听。`,
        createdAt: now.getTime() + i * 60000,
      }));
      notify();
    },
    refresh: notify,
    session: () => sessions,
    transcripts: () => transcripts,
  },
});
function Fixture() {
  const [role, setRole] = useState<CampusNpcRole>(
    (params.get('resident') ?? 'resident:jiahao') as CampusNpcRole,
  );
  const [open, setOpen] = useState(true);
  const [interaction, setInteraction] = useState<NpcInteractionState>({ kind: 'idle' });
  return (
    <ConvexProvider client={client}>
      <GoldieContext.Provider value={null}>
        <main
          style={{
            minHeight: '100dvh',
            backgroundImage: 'url(/ai-town/assets/entry/thu-town-pixel.webp)',
            backgroundSize: 'cover',
          }}
        >
          {open ? (
            <ContactsPanel
              worldId={'fixture-world' as Id<'worlds'>}
              universityId="thu_town"
              currentProfile={
                {
                  _id: 'fixture-student',
                  nickname: '我',
                  avatar: 'student-yellow-hoodie',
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
              interaction={interaction}
              selectedContactRole={role}
              observedConversationId={params.has('public') ? 'fixture-public' : undefined}
              setSelectedContactRole={setRole}
              onCancelApproach={() => setInteraction({ kind: 'idle' })}
              onApproachNpc={(npc) => {
                if (params.has('approach')) {
                  setInteraction({
                    kind: 'approaching',
                    npc,
                    destination: { x: 1, y: 1 },
                    movePending: true,
                  });
                  return;
                }
                if (params.has('approach-failure')) {
                  setInteraction({ kind: 'failed', npc, message: '暂时找不到路径，请重试。' });
                  return;
                }
                const s = sessions[role];
                sessions[role] = { ...s, status: 'active' };
                notify();
              }}
              onOpenGoldie={() => {}}
              onClose={() => setOpen(false)}
              onConversationEnded={() => {}}
            />
          ) : (
            <button onClick={() => setOpen(true)}>Open Contacts</button>
          )}
        </main>
      </GoldieContext.Provider>
    </ConvexProvider>
  );
}
createRoot(document.getElementById('root')!).render(<Fixture />);
