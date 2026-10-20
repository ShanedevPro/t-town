import { WelcomeArt } from './WelcomeArt';
import { FeedbackForm } from '../feedback/FeedbackForm';
import type { CampusIdentityArgs } from '../game-shell/campusIdentity';
import { useEffect, useId, useRef, useState } from 'react';
import ReactModal from 'react-modal';
import {
  GOLDIE_QUESTS,
  coreComplete,
  questComplete,
  questObjective,
  questStatus,
  questActionLabels,
  type QuestDefinition,
  type QuestId,
} from '../../../shared/goldieQuests';
import { PET_ITEM_BY_ID, petItemAssetPath } from '../../../data/petAdventure/catalog';
import { useGoldie, type GoldieContextValue } from './GoldieContext';
import { GoldiePortrait } from './GoldiePortrait';
import { goldieProfile } from './copy';
import './goldie-quests.css';

const asset = (path: string) => `${import.meta.env.BASE_URL.replace(/\/?$/, '/')}assets/${path}`;
function QuestIcon({ quest, complete = false }: { quest?: QuestDefinition; complete?: boolean }) {
  if (complete)
    return (
      <span className="gq-check" aria-hidden="true">
        ✓
      </span>
    );
  if (!quest)
    return (
      <svg className="gq-icon" viewBox="0 0 32 32" aria-hidden="true">
        <path
          d="M2 5h11l3 3 3-3h11v22H19l-3 2-3-2H2Z"
          fill="#fffbea"
          stroke="#684729"
          strokeWidth="2"
        />
        <path d="M16 8v20M5 9h7M5 13h7M20 9h7M20 13h7" stroke="#b8955b" strokeWidth="2" />
      </svg>
    );
  return (
    <img
      className="gq-icon"
      src={asset(`goldie/quest-icons/v1/${quest.id}.png`)}
      alt=""
      decoding="async"
    />
  );
}
function RewardItems({
  coins,
  items,
  english,
}: {
  coins: number;
  items: { itemId: string; quantity: number }[];
  english: boolean;
}) {
  const totals = new Map<string, number>();
  for (const item of items) totals.set(item.itemId, (totals.get(item.itemId) ?? 0) + item.quantity);
  return (
    <div className="gq-rewards">
      {coins > 0 && (
        <div className="gq-reward">
          <img src={asset('pet-adventure/ui/coin.png')} alt="" />
          <b>
            {english ? 'Coins' : '金币'} ×{coins}
          </b>
        </div>
      )}
      {[...totals].map(([itemId, quantity]) => {
        const item = PET_ITEM_BY_ID.get(itemId);
        return (
          <div className="gq-reward" key={itemId}>
            <img src={petItemAssetPath(itemId, 64)} alt="" />
            <b>
              {item ? (english ? item.nameEn : item.nameZh) : itemId} ×{quantity}
            </b>
          </div>
        );
      })}
    </div>
  );
}
function Profile({ guide }: { guide: GoldieContextValue }) {
  const i = guide.english ? 1 : 0;
  const graduation = guide.sheet === 'graduation';
  return (
    <div className="gq-profile" data-testid={graduation ? 'goldie-graduation' : 'goldie-profile'}>
      <GoldiePortrait pose="happy" />
      <h2>
        {graduation
          ? i
            ? 'Welcome to campus!'
            : '恭喜，报到完成！'
          : i
            ? 'Meet Goldie'
            : '认识小金'}
      </h2>
      <>
        {graduation && (
          <span className="gq-graduation-badge">✓ {i ? 'Reporting in' : '报到任务'} 4/4</span>
        )}
      </>
      <p>{goldieProfile.intro[i]}</p>
      <p>{goldieProfile.invitation[i]}</p>
      <div className="gq-qr-card">
        <img
          src={`${import.meta.env.BASE_URL.replace(/\/?$/, '/')}${goldieProfile.qr}`}
          width="200"
          height="200"
          alt={i ? 'T-Town project icon' : 'T-Town 项目图标'}
        />
        <b>{goldieProfile.name}</b>
      </div>
      <p>{goldieProfile.help[i]}</p>
      <button className="gq-primary" onClick={() => guide.setSheet(null)}>
        {i ? 'Explore campus' : '去校园逛逛'}
      </button>
    </div>
  );
}
const questArtwork: Record<QuestId, string> = {
  first_steps: 'first-steps',
  companion: 'mystery-egg',
  pavilion: 'pavilion',
  preparation: 'metro',
  care: 'care',
  greeting: 'greeting',
  card: 'card',
  forum: 'forum',
  departure: 'departure',
  homecoming: 'homecoming',
};
function QuestIllustration({ quest }: { quest: QuestDefinition }) {
  return (
    <div className="gq-illustration">
      <img
        src={asset(`goldie/quests/v1/${questArtwork[quest.id]}.png`)}
        alt=""
        decoding="async"
      />
    </div>
  );
}
export function GoldieGuide({
  hideFloatingBubble = false,
  identity = {},
}: {
  hideFloatingBubble?: boolean;
  identity?: CampusIdentityArgs;
  petEnabled?: boolean;
}) {
  const guide = useGoldie();
  const q = guide?.quests;
  const [tab, setTab] = useState<'core' | 'optional'>('core');
  const [selected, setSelected] = useState<QuestId>('companion');
  const [feedbackBusy, setFeedbackBusy] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const titleId = useId();
  const scrollRef = useRef<HTMLDivElement>(null);
  const journalScroll = useRef(0);
  const closeRef = useRef<HTMLButtonElement>(null);
  const lastSheet = useRef<GoldieContextValue['sheet']>(null);
  useEffect(() => {
    if (
      guide?.sheet === 'library' &&
      lastSheet.current !== 'library' &&
      lastSheet.current !== 'feedback' &&
      q
    ) {
      setSelected(q.state.tracked);
      setTab(GOLDIE_QUESTS.find((t) => t.id === q.state.tracked)?.core ? 'core' : 'optional');
    }
    if (guide?.sheet === 'library' && lastSheet.current === 'feedback')
      requestAnimationFrame(() => {
        if (scrollRef.current) scrollRef.current.scrollTop = journalScroll.current;
        closeRef.current?.focus();
      });
    lastSheet.current = guide?.sheet ?? null;
  }, [guide?.sheet, q?.state.tracked]);
  useEffect(() => {
    setFeedbackBusy(false);
  }, [guide?.accountKey]);
  const modalOpen = Boolean(guide?.loaded && q && guide.sheet);
  useEffect(() => {
    if (!modalOpen) return;
    // Actions can replace the modal body; keep focus inside after each transition.
    closeRef.current?.focus();
  }, [modalOpen, guide?.sheet, q?.receipt]);
  useEffect(() => {
    if (!modalOpen) return;
    const root = document.getElementById('root');
    if (!root) return;
    const previous = root.getAttribute('aria-hidden');
    root.setAttribute('aria-hidden', 'true');
    return () => {
      if (previous === null) root.removeAttribute('aria-hidden');
      else root.setAttribute('aria-hidden', previous);
    };
  }, [modalOpen]);
  if (!guide?.loaded || !q) return null;
  const c = (zh: string, en: string) => (guide.english ? en : zh);
  const i = guide.english ? 1 : 0;
  const state = q.state;
  const tasks = GOLDIE_QUESTS.filter((t) => t.core === (tab === 'core'));
  const current = tasks.find((t) => t.id === selected) ?? tasks[0];
  const tracked = GOLDIE_QUESTS.find((t) => t.id === state.tracked)!;
  const finished = questComplete(current, state.facts);
  const claimed = state.claimed.includes(current.id);
  const claimable = GOLDIE_QUESTS.filter(
    (t) => questComplete(t, state.facts) && !state.claimed.includes(t.id),
  );
  const coreCount = GOLDIE_QUESTS.filter((t) => t.core && questComplete(t, state.facts)).length;
  const allCoreClaimed = coreComplete(state);
  const objective = questObjective(state);
  const finishing = objective.finishing;
  const welcome = guide.sheet === 'welcome';
  const feedback = guide.sheet === 'feedback';
  const profile = guide.sheet === 'about' || guide.sheet === 'graduation';
  const close = async () => {
    if (feedbackBusy || guide.busy) return;
    if (welcome && !(await q.acknowledge('goldie'))) return;
    q.dismissReceipt();
    guide.setSheet(null);
  };
  return (
    <>
      {!guide.surface &&
        !guide.sheet &&
        !hideFloatingBubble &&
        guide.canStart &&
        !state.paused &&
        (!state.graduatedAt || !tracked.core) && (
          <aside
            className="gq-tracker"
            aria-label={c('当前报到任务', 'Current quest')}
            data-testid="goldie-quest-tracker"
          >
            <div className="gq-tracker-heading">
              <button onClick={guide.open}>
                <QuestIcon />
                {tracked.core
                  ? c('报到任务', 'Campus quests')
                  : c('校园趣事', 'Campus adventures')}{' '}
                <span>
                  {tracked.core
                    ? `${c('已完成', 'Done')} ${coreCount}/4`
                    : `${GOLDIE_QUESTS.filter((t) => !t.core && questComplete(t, state.facts)).length}/6`}
                </span>
              </button>
              <button
                aria-expanded={!collapsed}
                aria-label={c('收起或展开任务', 'Collapse or expand quest')}
                onClick={() => setCollapsed(!collapsed)}
              >
                {collapsed ? '+' : '⌄'}
              </button>
            </div>
            {!collapsed && (
              <>
                <b>{objective.title[i]}</b>
                <div className="gq-tracker-action">
                  <span>{objective.description[i]}</span>
                  <button
                    className="gq-primary"
                    onClick={() => guide.navigate(objective.destination)}
                  >
                    {objective.action[i]}
                  </button>
                </div>
              </>
            )}
          </aside>
        )}
      {q.notice && (
        <div className="gq-toast" role="status">
          <span className="gq-check">✓</span>
          {q.notice}
        </div>
      )}
      {guide.error && !guide.sheet && (
        <div className="gq-sync" role="status">
          <span>{c('任务进度待同步', 'Quest sync pending')}</span>
          <button onClick={guide.retry}>{c('重试', 'Retry')}</button>
        </div>
      )}
      {guide.sheet && (
        <ReactModal
          isOpen
          onRequestClose={() => {
            void close();
          }}
          onAfterOpen={() => closeRef.current?.focus()}
          shouldCloseOnOverlayClick={false}
          shouldReturnFocusAfterClose
          preventScroll
          ariaHideApp={false}
          aria={{ labelledby: titleId, modal: true }}
          overlayClassName="gq-overlay"
          className={`gq-journal ${profile ? 'gq-journal--profile' : ''} ${welcome ? 'gq-journal--welcome' : ''} ${feedback ? 'gq-journal--feedback' : ''} ${q.receipt ? 'gq-journal--receipt' : ''}`}
          bodyOpenClassName="ttown-modal-open"
          testId="goldie-quest-journal"
        >
          <header className={`gq-heading ${profile || q.receipt ? 'gq-heading--quiet' : ''}`}>
            <span className="gq-heading-book">
              <QuestIcon />
            </span>
            <h1 id={titleId}>
              {welcome
                ? c('初次见面', 'Hello from Goldie')
                : feedback
                  ? c('反馈问题', 'Feedback')
                  : q.receipt
                    ? c('小金的小礼物', 'A gift from Goldie')
                    : profile
                      ? c('小金 Goldie', 'Goldie')
                      : c('小金的任务簿', 'Goldie’s quest journal')}
            </h1>
            <button
              ref={closeRef}
              disabled={feedbackBusy || guide.busy}
              className="gq-close"
              aria-label={
                feedback ? c('关闭反馈', 'Close feedback') : c('关闭任务簿', 'Close quest journal')
              }
              onClick={() => {
                void close();
              }}
            >
              ×
            </button>
          </header>
          <div className="gq-scroll" ref={scrollRef}>
            {welcome ? (
              <section className="gq-welcome" data-testid="goldie-first-greeting">
                <WelcomeArt />
                <div className="gq-welcome-copy">
                  <span className="gq-welcome-eyebrow">
                    {c('小金 · 校园里的朋友', 'Goldie · Your campus friend')}
                  </span>
                  <h2>{c('欢迎来到小镇，我是小金！', 'Welcome to town! I’m Goldie.')}</h2>
                  <p>
                    {c(
                      '做完任务后，可以回来找我领小礼物，也可以攒着一起领。',
                      'Come back for a little gift after each quest, or collect a few rewards together.',
                    )}
                  </p>
                  <p>
                    {c(
                      '先认识伙伴，再看看小镇的新鲜事，最后为它准备一次旅行吧！',
                      'Meet your companion, discover what’s happening in town, then plan a trip together.',
                    )}
                  </p>
                  {claimable.length > 0 && (
                    <div className="gq-welcome-rewards">
                      <RewardItems
                        coins={claimable.length * 10}
                        items={claimable.flatMap((t) =>
                          t.item ? [{ itemId: t.item, quantity: 1 }] : [],
                        )}
                        english={guide.english}
                      />
                    </div>
                  )}
                  <button
                    className="gq-primary"
                    disabled={guide.busy || !state.facts.includes('goldie_met')}
                    onClick={() => {
                      void (async () => {
                        if (!(await q.acknowledge('goldie'))) return;
                        if (claimable.length) q.claim(claimable.map((t) => t.id));
                        else guide.setSheet('library');
                      })();
                    }}
                  >
                    {guide.busy || !state.facts.includes('goldie_met')
                      ? c('正在保存…', 'Saving…')
                      : claimable.length
                        ? c('领取见面礼', 'Collect welcome gifts')
                        : c('查看任务簿', 'Open quest journal')}
                  </button>
                </div>
              </section>
            ) : feedback ? (
              <FeedbackForm
                key={guide.accountKey}
                onBusy={setFeedbackBusy}
                identity={identity}
                accountKey={guide.accountKey}
                english={guide.english}
                screen="quest_journal"
                quest={state.tracked}
                onBack={() => guide.setSheet('library')}
              />
            ) : q.receipt ? (
              <div className="gq-receipt" data-testid="goldie-reward-receipt">
                <div className="gq-receipt-hero">
                  <GoldiePortrait />
                  <div>
                    <h2>
                      {q.receipt.questIds.length
                        ? c('奖励已领取', 'Rewards collected')
                        : c('奖励已经领取过啦', 'Already collected')}
                    </h2>
                    <p>
                      {c(
                        `完成了 ${q.receipt.questIds.length} 件任务`,
                        `${q.receipt.questIds.length} ${q.receipt.questIds.length === 1 ? 'quest' : 'quests'} completed`,
                      )}
                    </p>
                  </div>
                </div>
                <div className="gq-receipt-tasks">
                  {q.receipt.questIds.map((id) => (
                    <span key={id}>
                      <span className="gq-check" aria-hidden="true">
                        ✓
                      </span>
                      {GOLDIE_QUESTS.find((t) => t.id === id)!.title[i]}
                    </span>
                  ))}
                </div>
                <RewardItems
                  coins={q.receipt.coins}
                  items={q.receipt.items}
                  english={guide.english}
                />
                <small>
                  {c(
                    '金币和道具已放进你的背包',
                    'Coins and supplies have been added to your inventory',
                  )}
                </small>
                <button
                  className="gq-primary"
                  onClick={() => {
                    q.dismissReceipt();
                    if (!finishing) guide.navigate(objective.destination);
                  }}
                >
                  {finishing ? c('查看报到进度', 'Review reporting-in') : objective.action[i]}
                </button>
              </div>
            ) : profile ? (
              <Profile guide={guide} />
            ) : (
              <>
                <div className="gq-greeting">
                  <GoldiePortrait />
                  <p>
                    {allCoreClaimed && !state.graduatedAt
                      ? c(
                          '四件小事都完成啦！来办好报到，校园生活就开始了。',
                          'All four quests are done! Let’s finish reporting in.',
                        )
                      : claimable.length
                        ? c(
                            '奖励会在我这里等你，继续探索也没关系。',
                            'Your rewards will wait here while you keep exploring.',
                          )
                        : c(
                            '慢慢探索就好，每完成一件小事，都有一份小礼物。',
                            'Take your time. There’s a little gift for every small discovery.',
                          )}
                  </p>
                </div>
                <div
                  className="gq-tabs"
                  role="tablist"
                  aria-label={c('任务分类', 'Quest groups')}
                  onKeyDown={(event) => {
                    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
                    event.preventDefault();
                    const next =
                      event.key === 'Home'
                        ? 'core'
                        : event.key === 'End'
                          ? 'optional'
                          : tab === 'core'
                            ? 'optional'
                            : 'core';
                    setTab(next);
                    setSelected(next === 'core' ? q.state.tracked : 'care');
                    event.currentTarget.querySelectorAll('button')[next === 'core' ? 0 : 1].focus();
                  }}
                >
                  <button
                    role="tab"
                    tabIndex={tab === 'core' ? 0 : -1}
                    aria-selected={tab === 'core'}
                    onClick={() => {
                      setTab('core');
                      setSelected(q.state.tracked);
                    }}
                  >
                    {c('报到任务', 'Reporting in')}
                  </button>
                  <button
                    role="tab"
                    tabIndex={tab === 'optional' ? 0 : -1}
                    aria-selected={tab === 'optional'}
                    onClick={() => {
                      setTab('optional');
                      setSelected('care');
                    }}
                  >
                    {c('校园趣事', 'Campus adventures')}
                  </button>
                  <span>
                    {claimable.length > 0 && (
                      <small className="gq-pending-rewards">
                        {c('待领取', 'Ready')} ×{claimable.length} ·{' '}
                      </small>
                    )}
                    {tab === 'core' ? c('已完成', 'Completed') : c('自由探索', 'Optional')}{' '}
                    <b>
                      {tasks.filter((t) => questComplete(t, state.facts)).length}/{tasks.length}
                    </b>
                  </span>
                </div>
                <div className="gq-pages">
                  <nav className="gq-task-list" aria-label={c('任务列表', 'Quest list')}>
                    {tasks.map((task) => {
                      const done = questComplete(task, state.facts);
                      const paid = state.claimed.includes(task.id);
                      return (
                        <button
                          key={task.id}
                          aria-pressed={current.id === task.id}
                          className={`gq-task ${current.id === task.id ? 'is-selected' : ''}`}
                          onClick={() => setSelected(task.id)}
                        >
                          {done && !paid ? (
                            <svg className="gq-icon" viewBox="0 0 32 32" aria-hidden="true">
                              <path
                                d="M4 12h24v7H4zM6 19h20v11H6z"
                                fill="#d95a43"
                                stroke="#59341b"
                                strokeWidth="2"
                              />
                              <path
                                d="M13 12h6v18h-6z"
                                fill="#ffda68"
                                stroke="#59341b"
                                strokeWidth="2"
                              />
                              <path
                                d="M16 12C3 12 7-2 13 6l3 6 3-6c6-8 10 6-3 6Z"
                                fill="#ffda68"
                                stroke="#59341b"
                                strokeWidth="2"
                              />
                            </svg>
                          ) : (
                            <QuestIcon quest={task} complete={paid} />
                          )}
                          <b>{task.title[i]}</b>
                          <small className={done && !paid ? 'is-ready' : ''}>
                            {paid
                              ? c('已领取', 'Claimed')
                              : done
                                ? c('已完成·待领奖', 'Done · Reward ready')
                                : questStatus(task, state) === 'active'
                                  ? c('进行中', 'In progress')
                                  : c('稍后探索', 'Explore later')}
                          </small>
                        </button>
                      );
                    })}
                  </nav>
                  <section className="gq-detail" aria-label={current.title[i]}>
                    <div className="gq-detail-top">
                      <QuestIllustration key={current.id} quest={current} />
                      <div>
                        <h2>{current.title[i]}</h2>
                        <ul className="gq-checklist">
                          {current.checks.map((check) => (
                            <li key={check.fact}>
                              <span
                                className={
                                  state.facts.includes(check.fact) ? 'gq-check' : 'gq-empty-check'
                                }
                                aria-hidden="true"
                              >
                                {state.facts.includes(check.fact) ? '✓' : ''}
                              </span>
                              <span>{check.label[i]}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                    <p className="gq-description">{current.description[i]}</p>
                    <div className="gq-reward-heading">
                      {c('小金的小礼物', 'A little gift from Goldie')}
                    </div>
                    <div className="gq-reward-row">
                      <RewardItems
                        coins={10}
                        items={current.item ? [{ itemId: current.item, quantity: 1 }] : []}
                        english={guide.english}
                      />
                      {claimed ? (
                        <span className="gq-claimed">✓ {c('已领取', 'Claimed')}</span>
                      ) : finished ? (
                        <button
                          className="gq-primary"
                          disabled={guide.busy}
                          onClick={() => q.claim([current.id])}
                        >
                          {guide.busy
                            ? c('领取中…', 'Collecting…')
                            : q.near
                              ? c('领取奖励', 'Collect reward')
                              : c('去找小金', 'Visit Goldie')}
                        </button>
                      ) : (
                        <button
                          className="gq-primary"
                          onClick={() => {
                            q.track(current.id);
                            q.go(current.id);
                          }}
                        >
                          {questActionLabels[current.id][i]}
                        </button>
                      )}
                    </div>
                  </section>
                </div>
                <footer className="gq-footer">
                  <button className="gq-link" onClick={() => guide.setSheet('about')}>
                    {c('认识小金', 'Meet Goldie')} ›
                  </button>
                  <div className="gq-footer-actions">
                    <button
                      className="gq-link gq-feedback-link"
                      onClick={() => {
                        journalScroll.current = scrollRef.current?.scrollTop ?? 0;
                        guide.setSheet('feedback');
                      }}
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                        <path
                          d="M4 4h16v12H9l-5 4V4Z M8 8h8 M8 12h5"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.7"
                        />
                      </svg>
                      {c('反馈问题', 'Feedback')}
                    </button>
                    {claimable.length > 1 && (
                      <button
                        className="gq-secondary"
                        disabled={guide.busy}
                        onClick={() => q.claim(claimable.map((t) => t.id))}
                      >
                        {c('领取全部', 'Collect all')} ({claimable.length})
                      </button>
                    )}
                    {allCoreClaimed && !state.graduatedAt && (
                      <button className="gq-primary" disabled={guide.busy} onClick={q.graduate}>
                        {c('完成报到', 'Finish reporting in')}
                      </button>
                    )}
                  </div>
                </footer>
              </>
            )}
            {guide.error && !feedback && (
              <div className="gq-error" role="alert">
                <span>{guide.error}</span>
                <button className="gq-secondary" disabled={guide.busy} onClick={guide.retry}>
                  {c('重试', 'Retry')}
                </button>
              </div>
            )}
          </div>
        </ReactModal>
      )}
    </>
  );
}
