// Deterministic visual/interaction fixture. Never imported by the game.
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { SignalStationView } from '../../../src/components/game-shell/SignalStationView';
import type { SignalCard, SignalResponse, SignalDailyAllowance } from '../../../shared/signalDiscovery';
import type { Id } from '../../../convex/_generated/dataModel';
import '../../../src/index.css';
import i18n from '../../../src/i18n';
const params = new URLSearchParams(location.search);
const en = params.get('lang') === 'en';
void i18n.changeLanguage(en ? 'en' : 'zh');
const id = (v: string) => v as Id<'campusSocialSignals'>;
const threadId = (v: string) => v as Id<'campusSocialThreads'>;
const profile = {
  nickname: '阿澄',
  avatar: 'student-yellow-hoodie',
  universityId: 'thu_town',
  universityName: '清华大学',
};
const mine: SignalCard = {
  signalId: id('my-card'),
  profile,
  introduction: '最近想认识几个能一起看电影、散步的人。',
  interests: ['电影', '摄影', '散步', '周末有空'],
  status: 'active',
  visibility: 'visible',
  published: true,
  deleted: false,
  updatedAt: 1,
};
const demoCards: SignalCard[] = [
  {
    ...mine,
    signalId: id('mumu'),
    profile: {
      nickname: '木木',
      avatar: 'student-forest-overshirt',
      universityId: 'bnu',
      universityName: '北京师范大学',
    },
    introduction: '想找个周末一起逛展的人，\n看完可以喝杯咖啡。',
    interests: ['看展', '咖啡', '散步', '周末有空'],
  },
  {
    ...mine,
    signalId: id('zhou'),
    profile: {
      nickname: '小周',
      avatar: 'student-blue-varsity',
      universityId: 'buaa',
      universityName: '北京航空航天大学',
    },
    introduction: '周末带相机出去走走。',
    interests: ['摄影', '散步'],
  },
  {
    ...mine,
    signalId: id('man'),
    profile: {
      nickname: '小满',
      avatar: 'student-coral-cardigan',
      universityId: 'ruc',
      universityName: '中国人民大学',
    },
    introduction: '一起找家安静的咖啡馆。',
    interests: [],
  },
];
function Fixture() {
  const [allowance, setAllowance] = useState<SignalDailyAllowance>({
    dateKey: '2026-09-29', resetsAt: Date.parse('2026-09-29T16:00:00Z'),
    skips: {used:10-Number(params.get('skip-remaining')??10),limit:10,remaining:Number(params.get('skip-remaining')??10)},
    interests: {used:3-Number(params.get('interest-remaining')??3),limit:3,remaining:Number(params.get('interest-remaining')??3)},
  });
  const [myCard, setMyCard] = useState<SignalCard | null>(
    params.has('no-card')
      ? null
      : params.get('view') === 'edit'
        ? { ...mine, interests: [] }
        : mine,
  );
  const [cards] = useState(params.has('empty') ? [] : demoCards);
  const [filter, setFilter] = useState<string[]>([]);
  const [skipped, setSkipped] = useState<SignalCard | null>(null);
  const [responses, setResponses] = useState<SignalResponse[]>(
    demoCards.map((c, i) => ({
      threadId: threadId('request-' + i),
      incoming: params.get('view') !== 'sent',
      profile: c.profile,
      introduction: i === 0 ? '也喜欢电影，想认识你。' : '想和你认识一下',
      interests: i === 0 ? ['电影', '散步'] : ['摄影'],
      greeting: i === 0 ? '最近有什么好看的电影推荐吗？' : null,
      canGreet: false,
      status: (params.get('view') === 'sent'
        ? ['pending', 'active', 'withdrawn']
        : ['pending', 'pending', 'active'])[i] as SignalResponse['status'],
      createdAt: Date.now() - i * 86400000,
      lastMessageAt: 1,
      latestMessage: null,
      unread: false,
    })),
  );
  const [open, setOpen] = useState(true);
  const [notice, setNotice] = useState('');
  return (
    <div>
      <div
        style={{
          position: 'fixed',
          inset: 0,
          background:
            '#3a613c url(/ai-town/assets/tsinghua/tsinghua_core_tileset.png) center 45% / cover no-repeat',
        }}
      />
      <header
        style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          height: 75,
          background: '#7c4728',
          color: '#fff',
          padding: '12px 20px',
          font: 'bold 30px monospace',
          border: '4px solid #2b1b0f',
        }}
      >
        THU Town
      </header>
      <footer
        style={{
          position: 'fixed',
          bottom: 0,
          left: 0,
          right: 0,
          height: 82,
          display: 'flex',
          justifyContent: 'center',
          gap: 7,
          padding: 10,
          background: '#7c4728',
          border: '4px solid #2b1b0f',
        }}
      >
        {['通讯录', '信号台', '小镇今日'].map((t) => (
          <button
            key={t}
            style={{
              background: '#fff0d5',
              border: '2px solid #20160d',
              width: '22%',
              fontWeight: 700,
            }}
            onClick={() => setOpen(true)}
          >
            {t}
          </button>
        ))}
      </footer>
      {notice && (
        <p role="status" style={{ position: 'fixed', top: 80, left: 20, color: 'white' }}>
          {notice}
        </p>
      )}
      {open && (
        <SignalStationView
          dailyAllowance={allowance}
          accountKey="visual-fixture"
          profile={profile}
          en={en}
          myCard={myCard}
          cards={cards}
          responses={responses}
          selectedUniversities={filter}
          onFilter={setFilter}
          universities={[
            { id: 'thu_town', name: '清华大学' },
            { id: 'bnu', name: '北京师范大学' },
            { id: 'buaa', name: '北京航空航天大学' },
            { id: 'ruc', name: '中国人民大学' },
          ]}
          loading={false}
          hasMore={false}
          onMore={() => {}}
          onSave={async (introduction, interestsText) => {
            if (params.has('slow-save')) await new Promise(resolve => setTimeout(resolve, 700));
            const saved = {
              ...mine,
              introduction,
              interests: interestsText.split(/[,，]/).filter(Boolean),
            };
            setMyCard(saved);
            return saved;
          }}
          onPause={async (paused) =>
            setMyCard((c) => (c ? { ...c, status: paused ? 'paused' : 'active' } : null))
          }
          onDelete={async () => setMyCard(null)}
          onSkip={async (signalId) => {
            setSkipped(cards.find((c) => c.signalId === signalId) ?? null);
            setAllowance(old=>({...old,skips:{...old.skips,used:old.skips.used+1,remaining:old.skips.remaining-1}}));
          }}
          onUndo={async () => skipped}
          onInterest={async () => {
            setAllowance(old=>({...old,interests:{...old.interests,used:old.interests.used+1,remaining:old.interests.remaining-1}}));
            return { threadId: threadId('fixture-sent'), status: 'pending' };
          }}
          onGreeting={async () => ({ status: 'pending' })}
          onResolve={async (id, action) =>
            setResponses((old) =>
              old.map((r) =>
                r.threadId === id
                  ? {
                      ...r,
                      status:
                        action === 'accept'
                          ? 'active'
                          : action === 'decline'
                            ? 'declined'
                            : 'withdrawn',
                    }
                  : r,
              ),
            )
          }
          onSeen={async () => {}}
          onSafety={async () => setNotice('已完成')}
          onChat={(id) => {
            setNotice('通讯录 → 同学: ' + id);
            setOpen(false);
          }}
          onClose={() => setOpen(false)}
          initialTab={
            params.get('view') === 'edit' || params.get('view') === 'mine'
              ? 'mine'
              : params.get('view') === 'received' || params.get('view') === 'sent'
                ? 'responses'
                : 'discover'
          }
          initialSent={params.get('view') === 'sent'}
          initialEditing={params.get('view') === 'edit'}
        />
      )}
    </div>
  );
}
createRoot(document.getElementById('root')!).render(<Fixture />);
