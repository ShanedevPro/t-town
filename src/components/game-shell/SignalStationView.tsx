import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowCounterClockwise,
  Binoculars,
  ChatDots,
  Note,
  Chats,
  SlidersHorizontal,
  HandWaving,
  DotsThree,
  Plus,
  X,
  CheckCircle,
  Info,
} from '@phosphor-icons/react';
import { ConvexError } from 'convex/values';
import { Modal } from './shared';
import { PlayerPortrait } from './CharacterPortrait';
import { socialAssetPath } from './socialAssets';
import type { Id } from '../../../convex/_generated/dataModel';
import {
  SIGNAL_INTRO_MAX,
  SIGNAL_INTERESTS_MAX,
  SIGNAL_GREETING_MAX,
  parseSignalInterests,
  type SignalCard,
  type SignalIdentity,
  type SignalResponse,
  type SignalUniversity,
  type SignalDailyAllowance,
} from '../../../shared/signalDiscovery';
import './SocialSquarePanel.css';
import { usePageVisible } from './usePageVisible';
import type { SignalStationTab } from './signalStationNavigation';
export type { SignalStationTab } from './signalStationNavigation';

export type SignalTarget = {
  signalId?: Id<'campusSocialSignals'>;
  threadId?: Id<'campusSocialThreads'>;
  messageId?: Id<'campusSocialMessages'>;
};
export type SignalSafetyAction =
  | 'block'
  | 'harassment'
  | 'inappropriate'
  | 'identity'
  | 'spam'
  | 'other';
export function signalError(error: unknown, en: boolean) {
  const code =
    error instanceof ConvexError && typeof error.data === 'object' && error.data
      ? (error.data as { code?: string }).code
      : '';
  const messages: Record<string, [string, string]> = {
    CARD_REQUIRED: [
      '先发布一张自己的卡片，再表达兴趣。',
      'Publish your card before sending interest.',
    ],
    CARD_UNAVAILABLE: ['这张卡片暂时不可用，请看看其他同学。', 'This card is no longer available.'],
    CARD_HIDDEN: ['卡片正在审核或暂不可展示。', 'Your card is under review or unavailable.'],
    INTRO_INVALID: [
      '请填写不超过180字的交友介绍。',
      'Write an introduction of up to 180 characters.',
    ],
    INTERESTS_INVALID: [
      '兴趣内容过长：总共最多120字，每项最多24字。',
      'Use up to 120 characters in total and 24 per interest.',
    ],
    REQUEST_COOLDOWN: [
      '暂时不能再次联系这位同学，请过几天再试。',
      'Please wait a few days before contacting this student again.',
    ],
    GREETING_RESTRICTED: [
      '接受前请不要留下联系方式或链接。',
      'Keep contact details and links for after acceptance.',
    ],
    THREAD_UNAVAILABLE: ['这段联系暂时不可用。', 'This conversation is unavailable.'],
    THREAD_NOT_ACTIVE: ['请在对方接受后聊天。', 'Chat becomes available after acceptance.'],
    MESSAGE_RESTRICTED: [
      '请移除链接或重复内容后重试。',
      'Remove links or repeated content and try again.',
    ],
    UNIVERSITY_CLOSED: ['这所高校暂未开放。', 'This university is not open yet.'],
    DAILY_SKIP_LIMIT: ['今天的左滑次数已用完，明天北京时间00:00恢复。', 'No left swipes left today. Resets at midnight Beijing time.'],
    DAILY_INTEREST_LIMIT: ['今天的想认识次数已用完，明天北京时间00:00恢复。', 'No new requests left today. Resets at midnight Beijing time.'],
  };
  return (
    messages[code ?? '']?.[en ? 1 : 0] ??
    (en ? 'Could not complete this action. Please try again.' : '操作失败，请稍后再试。')
  );
}
export const signalMaterials = {
  '--signal-paper': `url("${socialAssetPath('textures/parchment.png')}")`,
  '--signal-wood': `url("${socialAssetPath('textures/walnut.png')}")`,
} as CSSProperties;
export function SignalIdentityRow({
  profile,
  compact = false,
  badge,
}: {
  profile: SignalIdentity;
  compact?: boolean;
  badge?: ReactNode;
}) {
  return (
    <div className={`signal-identity ${compact ? 'signal-identity--compact' : ''}`}>
      <div className="signal-avatar">
        <PlayerPortrait
          portraitPresetId={profile.portraitPresetId} portraitUrl={profile.portraitUrl} characterKey={profile.avatar}
          name={profile.nickname}
          variant="profile"
        />
      </div>
      <div className="signal-person">
        <strong>{profile.nickname}</strong>
        <span className="signal-university-line">
          {profile.universityName}
          {badge}
        </span>
      </div>
    </div>
  );
}
export function SignalInterests({ values }: { values: string[] }) {
  return values.length ? (
    <div className="signal-interests">
      {values.map((t) => (
        <span key={t}>{t}</span>
      ))}
    </div>
  ) : null;
}
export function SignalSafetyDialog({
  target,
  onClose,
  onAction,
  en,
}: {
  target: SignalTarget;
  onClose: () => void;
  onAction: (target: SignalTarget, action: SignalSafetyAction) => Promise<void>;
  en: boolean;
}) {
  const [reason, setReason] = useState<Exclude<SignalSafetyAction, 'block'>>('harassment');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmBlock, setConfirmBlock] = useState(false);
  async function run(action: SignalSafetyAction) {
    setBusy(true);
    setError('');
    try {
      await onAction(target, action);
      onClose();
    } catch (e) {
      setError(signalError(e, en));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title={en ? 'Report or block' : '举报或屏蔽'}
      onClose={onClose}
      dialogClassName="signal-dialog signal-small-dialog"
      panelClassName="signal-panel"
      bodyClassName="signal-subbody"
      panelStyle={signalMaterials}
      closeIcon={<X />}
    >
      {error && (
        <p role="alert" className="signal-error">
          {error}
        </p>
      )}
      <label>
        {en ? 'Report reason' : '举报原因'}
        <select value={reason} onChange={(e) => setReason(e.target.value as typeof reason)}>
          {(['harassment', 'inappropriate', 'identity', 'spam', 'other'] as const).map((r, i) => (
            <option value={r} key={r}>
              {
                (en
                  ? ['Harassment', 'Inappropriate content', 'Identity', 'Spam', 'Other']
                  : ['骚扰', '不当内容', '身份问题', '垃圾信息', '其他'])[i]
              }
            </option>
          ))}
        </select>
      </label>
      <button
        className="signal-button signal-button--primary"
        disabled={busy}
        onClick={() => void run(reason)}
      >
        {en ? 'Submit report' : '提交举报'}
      </button>
      <button
        className="signal-button"
        disabled={busy}
        onClick={() => (confirmBlock ? void run('block') : setConfirmBlock(true))}
      >
        {confirmBlock
          ? en
            ? 'Confirm block'
            : '确认屏蔽此人'
          : en
            ? 'Block this person'
            : '屏蔽此人'}
      </button>
      {confirmBlock && (
        <p className="signal-muted">
          {en ? 'You will no longer see or contact each other.' : '屏蔽后，将不再互相展示或联系。'}
        </p>
      )}
    </Modal>
  );
}
export type SignalStationProps = {
  accountKey: string;
  profile: SignalIdentity;
  en: boolean;
  cards: SignalCard[];
  myCard: SignalCard | null | undefined;
  dailyAllowance?: SignalDailyAllowance;
  dailyAllowanceLoading?: boolean;
  responses: SignalResponse[] | undefined;
  universities: SignalUniversity[];
  selectedUniversities: string[];
  onFilter: (ids: string[]) => void;
  loading: boolean;
  hasMore: boolean;
  onMore: () => void;
  onSave: (intro: string, interests: string) => Promise<SignalCard>;
  onPause: (paused: boolean) => Promise<unknown>;
  onDelete: () => Promise<unknown>;
  onSkip: (id: SignalCard['signalId']) => Promise<unknown>;
  onUndo: () => Promise<SignalCard | null>;
  onInterest: (
    id: SignalCard['signalId'],
  ) => Promise<{ threadId: SignalResponse['threadId']; status: string }>;
  onGreeting: (id: SignalResponse['threadId'], body: string) => Promise<{ status: string }>;
  onResolve: (
    id: SignalResponse['threadId'],
    action: 'accept' | 'decline' | 'withdraw',
  ) => Promise<unknown>;
  onSeen: (incoming: boolean, through: number) => Promise<unknown>;
  onSafety: (target: SignalTarget, action: SignalSafetyAction) => Promise<void>;
  onChat: (id: SignalResponse['threadId'], draft?: string) => void;
  onClose: () => void;
  activeTab?: SignalStationTab;
  onTabChange?: (tab: SignalStationTab) => void;
  renderForum?: (active: boolean) => ReactNode;
  forumUnread?: number;
  initialTab?: SignalStationTab;
  initialSent?: boolean;
  initialEditing?: boolean;
};
export function SignalStationView(p: SignalStationProps) {
  const { en } = p;
  const t = (zh: string, english: string) => (en ? english : zh);
  const [localTab, setLocalTab] = useState<SignalStationTab>(p.initialTab ?? 'discover');
  const tab = p.activeTab ?? localTab;
  const activeTabRef = useRef(tab);
  activeTabRef.current = tab;
  const setTab = (next: SignalStationTab) => {
    setLocalTab(next);
    p.onTabChange?.(next);
  };
  const [forumVisited, setForumVisited] = useState(tab === 'forum');
  const pageVisible = usePageVisible();
  useEffect(() => {
    if (tab === 'forum') setForumVisited(true);
  }, [tab]);
  const [sent, setSent] = useState(p.initialSent ?? false);
  const [editing, setEditing] = useState(p.initialEditing ?? false);
  const [intro, setIntro] = useState(p.myCard?.introduction ?? '');
  const [interests, setInterests] = useState<string[]>(p.myCard?.interests ?? []);
  const [interestInput, setInterestInput] = useState('');
  const [interestError, setInterestError] = useState('');
  const interestInputRef = useRef<HTMLInputElement>(null);
  const composingInterest = useRef(false);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [error, setError] = useState('');
  const [dismissed, setDismissed] = useState(new Set<string>());
  const [pinned, setPinned] = useState<SignalCard | null>(null);
  const [canUndo, setCanUndo] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [allowanceOpen, setAllowanceOpen] = useState(false);
  const allowanceRef = useRef<HTMLDivElement>(null);
  const allowanceButtonRef = useRef<HTMLButtonElement>(null);
  const allowanceId = useId();
  useEffect(() => { setAllowanceOpen(false); }, [tab]);
  useEffect(() => {
    if (!allowanceOpen) return;
    const outside = (event: Event) => {
      if (!allowanceRef.current?.contains(event.target as Node)) setAllowanceOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing) return;
      event.preventDefault();
      event.stopPropagation();
      setAllowanceOpen(false);
      allowanceButtonRef.current?.focus();
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside, true);
    document.addEventListener('keydown', escape, true);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('focusin', outside, true);
      document.removeEventListener('keydown', escape, true);
    };
  }, [allowanceOpen]);
  const [filterDraft, setFilterDraft] = useState(p.selectedUniversities);
  const [safety, setSafety] = useState<SignalTarget | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  type Interest = { threadId: SignalResponse['threadId']; profile: SignalIdentity; status: string };
  const [lastInterest, setLastInterest] = useState<Interest | null>(null);
  const [greeting, setGreeting] = useState<Interest | null>(null);
  const [greetingText, setGreetingText] = useState('');
  const [offset, setOffset] = useState(0);
  const pointer = useRef<{ x: number; y: number } | null>(null);
  const skipLimited = p.dailyAllowance?.skips.remaining === 0;
  const interestLimited = p.dailyAllowance?.interests.remaining === 0;
  const quotaDayRef = useRef(p.dailyAllowance?.dateKey);
  useEffect(() => {
    if (quotaDayRef.current && p.dailyAllowance?.dateKey && quotaDayRef.current !== p.dailyAllowance.dateKey) setError('');
    quotaDayRef.current = p.dailyAllowance?.dateKey;
  }, [p.dailyAllowance?.dateKey]);
  const current =
    pinned && !dismissed.has(pinned.signalId)
      ? pinned
      : p.cards.find((c) => !dismissed.has(c.signalId));
  const draftKey = `ttown:signal-card:v3:${p.accountKey}`;
  const seenRef = useRef('');
  useEffect(() => {
    if (tab === 'discover' && !current && p.hasMore && !p.loading) p.onMore();
  }, [tab, current, p.hasMore, p.loading, p.onMore]);
  useEffect(() => {
    if (!editing) return;
    try {
      localStorage.setItem(draftKey, JSON.stringify({ intro, interests, interestInput }));
    } catch {
      /* Storage can be unavailable. */
    }
  }, [editing, intro, interests, interestInput, draftKey]);
  useEffect(() => {
    if (
      tab !== 'responses' ||
      !pageVisible ||
      document.visibilityState !== 'visible' ||
      !p.responses
    )
      return;
    const key = `${sent}:${p.responses.map((r) => `${r.threadId}:${r.status}:${r.responseUnread}:${r.greeting ?? ''}`).join('|')}`;
    if (seenRef.current === key) return;
    seenRef.current = key;
    void p.onSeen(!sent, Date.now()).catch(() => {
      if (seenRef.current === key) seenRef.current = '';
    });
  }, [tab, sent, p.responses, p.onSeen, pageVisible]);
  async function run(action: () => Promise<void>) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (e) {
      setError(signalError(e, en));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }
  function edit() {
    const value = {
      intro: p.myCard?.introduction ?? '',
      interests: p.myCard?.interests ?? [],
      interestInput: '',
    };
    try {
      const stored = JSON.parse(localStorage.getItem(draftKey) ?? 'null') as {
        intro?: unknown;
        interests?: unknown;
        interestInput?: unknown;
      } | null;
      if (stored && typeof stored.intro === 'string') {
        value.intro = stored.intro;
        if (typeof stored.interests === 'string') {
          // Carry forward drafts from the original comma-separated editor.
          try {
            value.interests = parseSignalInterests(stored.interests);
          } catch {
            value.interests = [];
            value.interestInput = stored.interests;
          }
        } else if (
          Array.isArray(stored.interests) &&
          stored.interests.every((tag) => typeof tag === 'string')
        ) {
          value.interests = stored.interests as string[];
          value.interestInput =
            typeof stored.interestInput === 'string' ? stored.interestInput : '';
        }
      }
    } catch {
      /* Start from saved card. */
    }
    setIntro(value.intro);
    setInterests(value.interests);
    setInterestInput(value.interestInput);
    setInterestError('');
    composingInterest.current = false;
    setEditing(true);
    setTab('mine');
  }
  function collectInterests() {
    try {
      const values = parseSignalInterests([...interests, interestInput].join('，'));
      setInterestError('');
      return values;
    } catch {
      setInterestError(
        t(
          '兴趣内容过长：总共最多120字，每项最多24字。',
          'Use up to 120 characters in total and 24 per interest.',
        ),
      );
      return null;
    }
  }
  function addInterest() {
    if (busyRef.current || composingInterest.current || !interestInput.trim()) return;
    const values = collectInterests();
    if (!values) return;
    setInterests(values);
    setInterestInput('');
    interestInputRef.current?.focus();
  }
  async function swipe(direction: 'skip' | 'interest') {
    if (!current || busyRef.current) return;
    if (p.dailyAllowanceLoading) return;
    if (direction === 'skip' ? skipLimited : interestLimited) return;
    const card = current;
    if (direction === 'interest' && (!p.myCard?.published || p.myCard.visibility !== 'visible')) {
      setPinned(card);
      edit();
      return;
    }
    await run(async () => {
      if (direction === 'skip') {
        await p.onSkip(card.signalId);
        setCanUndo(true);
      } else {
        const result = await p.onInterest(card.signalId);
        setLastInterest({ ...result, profile: card.profile });
      }
      setDismissed((old) => new Set(old).add(card.signalId));
      setPinned(null);
      setOffset(0);
    });
  }
  function chooseTab(next: typeof tab) {
    if (next === 'responses' && tab !== 'responses') {
      const receivedUnread = p.responses?.some((r) => r.incoming && r.responseUnread);
      const sentUnread = p.responses?.some((r) => !r.incoming && r.responseUnread);
      if (receivedUnread || sentUnread) setSent(!receivedUnread && Boolean(sentUnread));
    }
    setTab(next);
    setError('');
    setFilterOpen(false);
  }
  const statusLabel = (status: SignalResponse['status']) =>
    ({
      pending: t('等待回应', 'Awaiting reply'),
      active: t('已接受', 'Accepted'),
      declined: t('暂未接受', 'Declined'),
      withdrawn: t('已撤回', 'Withdrawn'),
      expired: t('已过期', 'Expired'),
      closed: t('已结束', 'Closed'),
      blocked: t('已屏蔽', 'Blocked'),
    })[status];
  const card = (c: SignalCard, mine = false): ReactNode => (
    <article className={`signal-card ${mine ? 'signal-card--mine' : ''}`}>
      {mine && (
        <div className="signal-card-state">
          <span
            className={
              c.visibility === 'visible' && c.status === 'active' ? 'signal-active-dot' : ''
            }
          >
            {c.visibility !== 'visible'
              ? t('审核中 / 暂不可展示', 'Under review / unavailable')
              : c.status === 'active'
                ? t('展示中', 'Visible')
                : t('已暂停', 'Paused')}
          </span>
        </div>
      )}
      {!mine && (
        <button
          type="button"
          aria-label={t('更多操作', 'More actions')}
          className="signal-card-more"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => setSafety({ signalId: c.signalId })}
        >
          <DotsThree weight="bold" size={30} />
        </button>
      )}
      <SignalIdentityRow profile={c.profile} />
      <p className="signal-intro">{c.introduction}</p>
      <SignalInterests values={c.interests} />
    </article>
  );
  return (
    <>
      <Modal
        title={t('信号台', 'Signal Station')}
        onClose={p.onClose}
        dialogClassName={`signal-dialog ${tab === 'responses' || tab === 'forum' ? 'signal-dialog--responses' : ''}`}
        overlayClassName="signal-overlay"
        panelClassName="signal-panel"
        bodyClassName="signal-body signal-body--hub"
        panelStyle={signalMaterials}
        testId="webgame-modal-social-square"
        closeIcon={<X size={29} weight="bold" />}
      >
        <nav className="signal-tabs" aria-label={t('信号台导航', 'Signal Station navigation')}>
          {(['discover', 'responses', 'mine', 'forum'] as const).map((key, index) => {
            const Icon = [Binoculars, ChatDots, Note, Chats][index];
            return (
              <button
                key={key}
                type="button"
                aria-pressed={tab === key}
                data-testid={`signal-tab-${key}`}
                className={tab === key ? 'is-active' : ''}
                onClick={() => chooseTab(key)}
              >
                <Icon size={28} weight="bold" />
                <span>
                  {
                    [
                      t('发现', 'Discover'),
                      t('回应', 'Responses'),
                      t('我的卡片', 'My card'),
                      t('论坛', 'Forum'),
                    ][index]
                  }
                  {((key === 'responses' && p.responses?.some((r) => r.responseUnread)) ||
                    (key === 'forum' && (p.forumUnread ?? 0) > 0)) && (
                    <span
                      className="signal-unread-dot"
                      aria-label={t('有未读更新', 'Unread updates')}
                    />
                  )}
                </span>
              </button>
            );
          })}
        </nav>
        {error && (
          <div className="signal-error" role="alert">
            {error}
            <button aria-label={t('关闭提示', 'Dismiss')} onClick={() => setError('')}>
              <X />
            </button>
          </div>
        )}
        <div
          className="signal-tab-panel"
          hidden={tab !== 'discover'}
          data-testid="signal-panel-discover"
        >
          <div className="signal-discover-toolbar">
            {p.dailyAllowance && (
              <div className="signal-allowance-control" ref={allowanceRef}>
                <button
                  ref={allowanceButtonRef}
                  className="signal-allowance-trigger"
                  data-testid="signal-allowance-trigger"
                  type="button"
                  aria-label={t('查看今日剩余次数', 'View daily allowance')}
                  aria-expanded={allowanceOpen}
                  aria-controls={allowanceId}
                  onClick={() => setAllowanceOpen((open) => !open)}
                >
                  <Info size={24} aria-hidden="true" />
                </button>
                {allowanceOpen && (
                  <div id={allowanceId} className="signal-allowance-popover" role="status">
                    <p className="signal-daily-allowance" data-testid="signal-daily-allowance">
                      {t(`今日剩余：左滑 ${p.dailyAllowance.skips.remaining} · 想认识 ${p.dailyAllowance.interests.remaining}`,
                        `Today: ${p.dailyAllowance.skips.remaining} left swipes · ${p.dailyAllowance.interests.remaining} hellos`)}
                    </p>
                    <p>{t('每日北京时间00:00恢复', 'Resets daily at midnight Beijing time')}</p>
                  </div>
                )}
              </div>
            )}
            <button
              className="signal-filter-trigger"
              type="button"
              aria-label={t('学校筛选', 'Filter universities')}
              aria-expanded={filterOpen}
              onClick={() => {
                setFilterDraft(p.selectedUniversities);
                setFilterOpen(true);
              }}
            >
              <SlidersHorizontal size={30} />
            </button>
          </div>
          <div className="signal-discover">
            {(skipLimited || interestLimited) && !error && <p className="signal-quota-notice" role="status">
              {skipLimited && interestLimited ? t('今天的左滑和想认识次数已用完。', 'Both daily allowances are used up.') :
                skipLimited ? t('今天的左滑次数已用完。', 'No left swipes left today.') : t('今天的想认识次数已用完。', 'No new requests left today.')}
              {' '}{t('明天北京时间00:00恢复。', 'Resets at midnight Beijing time.')}
            </p>}
            {current ? (
              <div
                className="signal-card-stack"
                tabIndex={0}
                role="group"
                aria-label={t('左右滑动卡片', 'Swipe card left or right')}
                style={{ transform: `translateX(${offset}px) rotate(${offset / 30}deg)` }}
                onKeyDown={(e) => {
                  if (e.target !== e.currentTarget) return;
                  if (['ArrowLeft', 'ArrowRight'].includes(e.key)) {
                    e.preventDefault();
                    void swipe(e.key === 'ArrowLeft' ? 'skip' : 'interest');
                  }
                }}
                onPointerDown={(e) => {
                  if (busy || (e.target as HTMLElement).closest('button')) return;
                  pointer.current = { x: e.clientX, y: e.clientY };
                  e.currentTarget.setPointerCapture(e.pointerId);
                }}
                onPointerMove={(e) => {
                  if (!pointer.current) return;
                  const x = e.clientX - pointer.current.x;
                  if (Math.abs(x) > Math.abs(e.clientY - pointer.current.y))
                    setOffset(Math.max(-180, Math.min(180, x)));
                }}
                onPointerCancel={() => {
                  pointer.current = null;
                  setOffset(0);
                }}
                onPointerUp={() => {
                  pointer.current = null;
                  if (Math.abs(offset) >= 80) void swipe(offset < 0 ? 'skip' : 'interest');
                  setOffset(0);
                }}
              >
                {card(current)}
              </div>
            ) : (
              <div className="signal-empty">
                <Binoculars size={48} />
                <h3>
                  {p.loading
                    ? t('正在寻找同学…', 'Finding students…')
                    : t('暂时没有更多卡片', 'You’re all caught up')}
                </h3>
                <p>
                  {t(
                    '过一会儿再来，或者调整学校筛选。',
                    'Check back later or change your university filter.',
                  )}
                </p>
                {p.hasMore && (
                  <button className="signal-button" disabled={p.loading} onClick={p.onMore}>
                    {t('继续看看', 'Keep looking')}
                  </button>
                )}
              </div>
            )}
            <div className="signal-swipe-actions">
              <button
                className="signal-undo"
                aria-label={t('撤销上次跳过', 'Undo last skip')}
                disabled={!canUndo || busy}
                onClick={() =>
                  void run(async () => {
                    const restored = await p.onUndo();
                    if (restored) {
                      setDismissed((old) => {
                        const next = new Set(old);
                        next.delete(restored.signalId);
                        return next;
                      });
                      setPinned(restored);
                    }
                    setCanUndo(false);
                  })
                }
              >
                <ArrowCounterClockwise size={27} weight="bold" />
              </button>
              <button
                className="signal-swipe"
                disabled={!current || busy || p.dailyAllowanceLoading || skipLimited}
                onClick={() => void swipe('skip')}
              >
                <span>
                  <ArrowLeft size={42} weight="bold" />
                </span>
                <b>{t('先跳过', 'Skip for now')}</b>
              </button>
              <button
                className="signal-swipe signal-swipe--interest"
                disabled={!current || busy || p.myCard === undefined || p.dailyAllowanceLoading || interestLimited}
                onClick={() => void swipe('interest')}
              >
                <span>
                  <HandWaving size={43} weight="fill" />
                </span>
                <b>{t('想认识', 'Say hello')}</b>
              </button>
            </div>
            {lastInterest && (
              <div className="signal-success" role="status">
                <CheckCircle size={20} weight="fill" />
                <span>
                  {lastInterest.status === 'active'
                    ? t('你们已经认识啦', 'You’re connected')
                    : t('已表达兴趣', 'Interest sent')}
                </span>
                <button
                  onClick={() =>
                    lastInterest.status === 'active'
                      ? p.onChat(lastInterest.threadId)
                      : (setGreetingText(''), setGreeting(lastInterest))
                  }
                >
                  {lastInterest.status === 'active'
                    ? t('去聊天', 'Open chat')
                    : t('补一句招呼', 'Add a greeting')}
                </button>
                <button aria-label={t('关闭提示', 'Dismiss')} onClick={() => setLastInterest(null)}>
                  <X />
                </button>
              </div>
            )}
          </div>
        </div>
        <div
          className="signal-tab-panel"
          hidden={tab !== 'responses'}
          data-testid="signal-panel-responses"
        >
          <div className="signal-responses">
            <div className="signal-response-tabs">
              {[false, true].map((value) => (
                <button
                  key={String(value)}
                  aria-pressed={sent === value}
                  className={sent === value ? 'is-active' : ''}
                  onClick={() => setSent(value)}
                >
                  {value ? t('发出的', 'Sent') : t('收到的', 'Received')}
                  {p.responses?.some((r) => r.incoming !== value && r.responseUnread) && (
                    <span
                      className="signal-unread-count"
                      aria-label={t('未读更新', 'Unread updates')}
                    >
                      {p.responses.filter((r) => r.incoming !== value && r.responseUnread).length}
                    </span>
                  )}
                </button>
              ))}
            </div>
            <p className="signal-muted">
              {sent
                ? t('在这里查看你表达过的兴趣', 'See the interest you’ve sent')
                : t('接受后，即可在通讯录聊天', 'Accept to chat in Contacts')}
            </p>
            {!p.responses ? (
              <p className="signal-empty">{t('加载中…', 'Loading…')}</p>
            ) : !p.responses.some((r) => r.incoming !== sent) ? (
              <p className="signal-empty">
                {sent
                  ? t('还没有表达过兴趣，去发现看看吧。', 'No requests sent yet. Explore Discover.')
                  : t('暂时还没有收到回应。', 'No requests received yet.')}
              </p>
            ) : (
              p.responses
                .filter((r) => r.incoming !== sent)
                .map((r) => (
                  <article
                    key={r.threadId}
                    className="signal-response-row"
                    data-status={r.status}
                    data-sent={sent}
                    data-testid="signal-response-row"
                  >
                    <SignalIdentityRow
                      profile={r.profile}
                      compact
                      badge={
                        sent ? (
                          <span className={`signal-status signal-status--${r.status}`}>
                            {statusLabel(r.status)}
                          </span>
                        ) : undefined
                      }
                    />
                    {(r.status === 'pending' || sent) && (
                      <div className="signal-response-copy">
                        <strong>
                          {r.introduction || t('想和你认识一下', 'Would like to meet you')}
                        </strong>
                        {r.greeting && <p>{r.greeting}</p>}
                      </div>
                    )}
                    <button
                      className="signal-row-more"
                      aria-label={t('更多操作', 'More actions')}
                      onClick={() => setSafety({ threadId: r.threadId })}
                    >
                      <DotsThree size={29} weight="bold" />
                    </button>
                    <div className="signal-response-actions">
                      {!sent && r.status === 'pending' && <SignalInterests values={r.interests} />}
                      {r.status !== 'pending' && !sent ? (
                        <span className={`signal-status signal-status--${r.status}`}>
                          {statusLabel(r.status)}
                        </span>
                      ) : null}
                      {r.status === 'pending' && !sent && (
                        <>
                          <button
                            className="signal-button"
                            disabled={busy}
                            onClick={() =>
                              void run(async () => {
                                await p.onResolve(r.threadId, 'decline');
                              })
                            }
                          >
                            {t('暂不接受', 'Decline')}
                          </button>
                          <button
                            className="signal-button signal-button--primary"
                            disabled={busy}
                            onClick={() =>
                              void run(async () => {
                                await p.onResolve(r.threadId, 'accept');
                              })
                            }
                          >
                            {t('接受', 'Accept')}
                          </button>
                        </>
                      )}
                      {r.status === 'pending' && sent && (
                        <>
                          {r.canGreet && (
                            <button
                              className="signal-text-button"
                              onClick={() => {
                                setGreetingText('');
                                setGreeting({
                                  threadId: r.threadId,
                                  profile: r.profile,
                                  status: r.status,
                                });
                              }}
                            >
                              {t('补一句招呼', 'Add a greeting')}
                            </button>
                          )}
                          <button
                            className="signal-button"
                            disabled={busy}
                            onClick={() =>
                              void run(async () => {
                                await p.onResolve(r.threadId, 'withdraw');
                              })
                            }
                          >
                            {t('撤回', 'Withdraw')}
                          </button>
                        </>
                      )}
                      {r.status === 'active' && (
                        <button
                          className="signal-button signal-button--primary"
                          onClick={() => p.onChat(r.threadId)}
                        >
                          {t('去通讯录聊天', 'Chat in Contacts')}
                          <ArrowRight size={20} />
                        </button>
                      )}
                    </div>
                  </article>
                ))
            )}
          </div>
        </div>
        <div className="signal-tab-panel" hidden={tab !== 'mine'} data-testid="signal-panel-mine">
          {editing ? (
            <form
              className="signal-editor"
              onSubmit={(e) => {
                e.preventDefault();
                if (composingInterest.current) return;
                const values = collectInterests();
                if (!values) return;
                void run(async () => {
                  // Keep a typed final interest when the user goes straight to Save.
                  await p.onSave(intro, values.join('，'));
                  setInterests(values);
                  setInterestInput('');
                  try {
                    localStorage.removeItem(draftKey);
                  } catch {
                    /* Storage may be disabled. */
                  }
                  setEditing(false);
                  if (pinned && activeTabRef.current === 'mine') setTab('discover');
                });
              }}
            >
              <button
                type="button"
                className="signal-text-button"
                onClick={() => setEditing(false)}
              >
                <ArrowLeft size={19} />
                {t('我的卡片', 'My card')}
              </button>
              <h2>
                {p.myCard?.published ? t('编辑卡片', 'Edit card') : t('创建卡片', 'Create card')}
              </h2>
              <div className="signal-editor-identity">
                <SignalIdentityRow profile={p.profile} compact />
                <small>{t('使用游戏资料', 'Uses your game profile')}</small>
              </div>
              <label htmlFor="signal-intro">{t('交友介绍', 'Social introduction')}</label>
              <textarea
                id="signal-intro"
                aria-describedby="signal-intro-help"
                required
                maxLength={SIGNAL_INTRO_MAX}
                value={intro}
                onChange={(e) => setIntro(e.target.value)}
                rows={3}
                autoFocus
              />
              <p id="signal-intro-help" className="signal-muted">
                {t(
                  '写一点你的日常，再说说想认识谁、一起做什么。',
                  'Share a little about your everyday life, who you’d like to meet, and what you’d enjoy doing together.',
                )}
              </p>
              <label htmlFor="signal-interests">
                {t('兴趣标签（选填）', 'Interests (optional)')}
              </label>
              {interests.length > 0 && (
                <ul
                  className="signal-interest-editor-list"
                  aria-label={t('已添加的兴趣', 'Added interests')}
                >
                  {interests.map((tag) => (
                    <li key={tag}>
                      <span>{tag}</span>
                      <button
                        type="button"
                        aria-label={t(`移除标签 ${tag}`, `Remove interest ${tag}`)}
                        disabled={busy}
                        onClick={() => {
                          setInterests((values) => values.filter((value) => value !== tag));
                          setInterestError('');
                          interestInputRef.current?.focus();
                        }}
                      >
                        <X size={17} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <div className="signal-interest-entry">
                <input
                  id="signal-interests"
                  ref={interestInputRef}
                  maxLength={SIGNAL_INTERESTS_MAX}
                  value={interestInput}
                  disabled={busy}
                  aria-invalid={!!interestError}
                  aria-describedby={interestError ? 'signal-interest-error' : undefined}
                  onChange={(e) => {
                    setInterestInput(e.target.value);
                    setInterestError('');
                  }}
                  onCompositionStart={() => {
                    composingInterest.current = true;
                  }}
                  onCompositionEnd={() => {
                    composingInterest.current = false;
                  }}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter') return;
                    e.preventDefault();
                    if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return;
                    addInterest();
                  }}
                  placeholder={t('输入一个兴趣', 'Enter an interest')}
                />
                <button
                  type="button"
                  className="signal-button"
                  disabled={busy || !interestInput.trim()}
                  onClick={addInterest}
                >
                  <Plus size={18} />
                  {t('添加', 'Add')}
                </button>
              </div>
              {interestError && (
                <p id="signal-interest-error" role="alert" className="signal-error">
                  {interestError}
                </p>
              )}
              <p className="signal-muted">{t('也可以留空。', 'You can leave this blank.')}</p>
              <div className="signal-editor-footer">
                <button
                  type="button"
                  className="signal-button"
                  disabled={busy}
                  onClick={() => setEditing(false)}
                >
                  {t('取消', 'Cancel')}
                </button>
                <button
                  className="signal-button signal-button--primary"
                  disabled={busy || !intro.trim()}
                >
                  {busy
                    ? t('保存中…', 'Saving…')
                    : p.myCard?.published
                      ? t('保存修改', 'Save changes')
                      : t('发布卡片', 'Publish card')}
                </button>
              </div>
            </form>
          ) : (
            <div className="signal-mine">
              {p.myCard === undefined ? (
                <p className="signal-empty">{t('加载中…', 'Loading…')}</p>
              ) : !p.myCard?.published ? (
                <div className="signal-empty">
                  <Note size={48} />
                  <h3>{t('让想认识的人了解你', 'Help new friends get to know you')}</h3>
                  <p>
                    {t(
                      '说说你自己，以及想一起做什么。兴趣选填。',
                      'Introduce yourself and what you’d enjoy doing together. Interests are optional.',
                    )}
                  </p>
                  <button className="signal-button signal-button--primary" onClick={edit}>
                    {p.myCard && !p.myCard.deleted
                      ? t('继续编辑', 'Continue editing')
                      : t('创建卡片', 'Create card')}
                  </button>
                </div>
              ) : (
                <>
                  {card(p.myCard, true)}
                  <div className="signal-mine-actions">
                    <button className="signal-button signal-button--primary" onClick={edit}>
                      {t('编辑卡片', 'Edit card')}
                    </button>
                    <div className="signal-pause-action">
                      <button
                        className="signal-button"
                        disabled={busy || p.myCard.visibility !== 'visible'}
                        onClick={() =>
                          void run(async () => {
                            await p.onPause(p.myCard?.status === 'active');
                          })
                        }
                      >
                        {p.myCard.status === 'active'
                          ? t('暂停展示', 'Pause card')
                          : t('恢复展示', 'Resume card')}
                      </button>
                      <details
                        className="signal-pause-help"
                        onKeyDown={(event) => {
                          if (event.key === 'Escape') {
                            event.currentTarget.open = false;
                            event.currentTarget.querySelector('summary')?.focus();
                            event.stopPropagation();
                          }
                        }}
                      >
                        <summary aria-label={t('关于暂停展示', 'About pausing your card')}>
                          <Info size={20} weight="bold" />
                        </summary>
                        <p>
                          {t(
                            '暂停后不再被推荐，已有联系会保留。',
                            'Pausing stops recommendations. Existing connections stay.',
                          )}
                        </p>
                      </details>
                    </div>
                  </div>
                  <button className="signal-text-button" onClick={() => setConfirmDelete(true)}>
                    {t('删除卡片', 'Delete card')}
                  </button>
                </>
              )}
            </div>
          )}
        </div>
        <div
          className="signal-tab-panel signal-tab-panel--forum"
          hidden={tab !== 'forum'}
          data-testid="signal-panel-forum"
        >
          {(forumVisited || tab === 'forum') && p.renderForum?.(tab === 'forum')}
        </div>
      </Modal>
      {filterOpen && (
        <Modal
          title={t('学校筛选', 'Universities')}
          onClose={() => setFilterOpen(false)}
          dialogClassName="signal-dialog signal-filter-dialog"
          overlayClassName="signal-filter-overlay"
          panelClassName="signal-panel"
          bodyClassName="signal-subbody"
          panelStyle={signalMaterials}
          closeIcon={<X size={25} />}
        >
          <p className="signal-muted">{t('可多选', 'Select several')}</p>
          <label className="signal-checkbox">
            <input
              type="checkbox"
              checked={!filterDraft.length}
              onChange={() => setFilterDraft([])}
            />
            {t('全部已开放高校', 'All open universities')}
          </label>
          <div className="signal-school-grid">
            {p.universities.map((u) => (
              <label key={u.id} className="signal-checkbox">
                <input
                  type="checkbox"
                  checked={filterDraft.includes(u.id)}
                  onChange={() =>
                    setFilterDraft((old) =>
                      old.includes(u.id) ? old.filter((id) => id !== u.id) : [...old, u.id],
                    )
                  }
                />
                {u.name}
              </label>
            ))}
          </div>
          <div className="signal-editor-footer">
            <button className="signal-button" onClick={() => setFilterDraft([])}>
              {t('重置', 'Reset')}
            </button>
            <button
              className="signal-button signal-button--primary"
              onClick={() => {
                p.onFilter(filterDraft);
                setDismissed(new Set());
                setPinned(null);
                setFilterOpen(false);
              }}
            >
              {t('应用', 'Apply')}
            </button>
          </div>
        </Modal>
      )}
      {greeting && (
        <Modal
          title={t('补一句招呼', 'Add a greeting')}
          onClose={() => setGreeting(null)}
          dialogClassName="signal-dialog signal-small-dialog"
          panelClassName="signal-panel"
          bodyClassName="signal-subbody"
          panelStyle={signalMaterials}
          closeIcon={<X size={25} />}
        >
          <div className="signal-greeting-sent">
            <CheckCircle weight="fill" size={26} />
            {t(
              `已向${greeting.profile.nickname}表达兴趣`,
              `Interest sent to ${greeting.profile.nickname}`,
            )}
          </div>
          <SignalIdentityRow profile={greeting.profile} compact />
          <label htmlFor="signal-greeting">{t('招呼（选填）', 'Greeting (optional)')}</label>
          <textarea
            id="signal-greeting"
            rows={3}
            maxLength={SIGNAL_GREETING_MAX}
            value={greetingText}
            onChange={(e) => setGreetingText(e.target.value)}
            autoFocus
          />
          <p className="signal-muted">
            {t('对方接受后，再到通讯录聊天。', 'After acceptance, continue in Contacts.')}
          </p>
          {error && (
            <p role="alert" className="signal-error">
              {error}
            </p>
          )}
          <div className="signal-editor-footer">
            <button className="signal-button" disabled={busy} onClick={() => setGreeting(null)}>
              {t('暂时不写', 'Skip')}
            </button>
            <button
              className="signal-button signal-button--primary"
              disabled={busy || !greetingText.trim()}
              onClick={() =>
                void run(async () => {
                  const result = await p.onGreeting(greeting.threadId, greetingText);
                  if (result.status === 'active') p.onChat(greeting.threadId, greetingText);
                  setGreeting(null);
                  setLastInterest(null);
                })
              }
            >
              {t('发送招呼', 'Send greeting')}
            </button>
          </div>
        </Modal>
      )}
      {safety && (
        <SignalSafetyDialog
          target={safety}
          onClose={() => setSafety(null)}
          onAction={async (target, action) => {
            await p.onSafety(target, action);
            if (action === 'block' && target.signalId)
              setDismissed((old) => new Set(old).add(target.signalId!));
          }}
          en={en}
        />
      )}
      {confirmDelete && (
        <Modal
          title={t('删除卡片', 'Delete card')}
          onClose={() => setConfirmDelete(false)}
          dialogClassName="signal-dialog signal-small-dialog"
          panelClassName="signal-panel"
          bodyClassName="signal-subbody"
          panelStyle={signalMaterials}
          closeIcon={<X />}
        >
          <p>
            {t(
              '删除后会撤回待处理的联系，已接受的聊天会保留。',
              'Pending requests will be canceled. Accepted chats remain available.',
            )}
          </p>
          <div className="signal-editor-footer">
            <button className="signal-button" onClick={() => setConfirmDelete(false)}>
              {t('取消', 'Cancel')}
            </button>
            <button
              className="signal-button signal-button--primary"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await p.onDelete();
                  try {
                    localStorage.removeItem(draftKey);
                  } catch {
                    /* Storage may be disabled. */
                  }
                  setConfirmDelete(false);
                })
              }
            >
              {t('确认删除', 'Delete card')}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
