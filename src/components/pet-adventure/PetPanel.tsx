import { CompanionWelcome } from '../goldie/WelcomeArt';
import { questApi } from '../goldie/questApi';
import { useMutation, usePaginatedQuery, useQuery } from 'convex/react';
import { FormEvent, type ComponentProps, useEffect, useMemo, useRef, useState } from 'react';
import { pendingPetRequest, completePetRequest } from './requestLedger';
import { useTranslation } from 'react-i18next';
import { api } from '../../../convex/_generated/api';
import type { Id } from '../../../convex/_generated/dataModel';
import {
  PET_COLLECTIBLES,
  GATED_PET_ITEM_IDS,
  PET_EXCHANGE_VALUES,
  PET_ITEM_BY_ID,
  PET_SUPPLIES,
  petItemAssetPath,
  petHeroPath,
  venueForItem,
} from '../../../data/petAdventure/catalog';
import { PET_PRESETS, petSpecies, type PetSpecies } from '../../../data/petAdventure/game';
import { PET_DIRECTIONS, petAnimationPath } from '../../../data/petAdventure/animation';
import { petVenueLabel } from '../../../data/petAdventure/simulation';
import { petActionSummary, petMomentTitle, petMomentIconId } from '../../../data/petAdventure/copy';
import { PET_ITEM_COPY } from '../../../data/petAdventure/itemCopy';
import {
  WUDAOKOU_MAP,
  wudaokouRoute,
  wudaokouPercent,
} from '../../../data/petAdventure/wudaokouMap';
import type { CampusIdentityArgs } from '../game-shell/campusIdentity';
import { Icon, Modal } from '../game-shell/shared';
import './pet-adventure.css';
import './pet-reference.css';
import { PetHomeScene, PetArtIcon } from './PetScenes';
import { HomecomingJournal } from './HomecomingJournal';
import { PostcardImage } from './PostcardImage';
import { ItemConfirmation } from './ItemConfirmation';
import { TripPreparation } from './TripPreparation';
import { preparationErrorMessage } from './preparationError';
import {
  emptyTripDraft,
  readTripDraft,
  saveTripDraft,
  tripDepartureFields,
  type PetTripDraft,
} from './tripDraft';
import {
  PET_CATEGORY_ORDER,
  filterPetCollectibles,
  petCategoryLabel,
  petRarityLabel,
  petRaritySymbol,
} from '../../../data/petAdventure/presentation';

type PetTab = 'pet' | 'items' | 'journal' | 'chat' | 'watch' | 'settings' | 'prepare';

const copy = {
  en: {
    title: 'Pet Adventure',
    tabs: {
      pet: 'My Pet',
      items: 'My Items',
      journal: 'Adventure',
      chat: 'Chat',
      watch: 'Watch',
    },
    eggTitle: 'A new friend is waiting',
    eggBody: 'One mystery egg. One friend for all your little adventures.',
    openEgg: 'Open the egg',
    opening: 'The shell is cracking…',
    meet: 'Meet {{name}}',
    nameLabel: 'Name',
    personalityLabel: 'Personality note (optional)',
    startTogether: 'Meet your companion',
    energy: 'Energy',
    mood: 'Mood',
    level: 'Level {{level}}',
    coins: '{{coins}} coins',
    atHome: 'At home in THU Town',
    away: 'Exploring Wudaokou',
    walkStation: 'Walk to metro',
    prepare: 'Prepare trip',
    watchNow: 'Watch the trip',
    restHint: 'Resting at home restores energy.',
    publicEncounters: 'Meet other pets during trips',
    publicHint: 'Off by default. Both owners must opt in; private instructions are never shared.',
    departureTitle: 'Ready for Wudaokou?',
    returnAt: 'Returns {{time}}',
    instruction: 'Anything to tell your pet?',
    instructionPlaceholder: 'Optional — for example, take it easy and look for music.',
    pack: 'Pack up to two supplies',
    keepsake: 'Bring one keepsake (optional)',
    noKeepsake: 'No keepsake',
    spendCap: 'Coin spend cap',
    packHint: 'Packed supplies may be used; unused items return. Keepsakes are never consumed.',
    depart: 'Depart',
    back: 'Back',
    collection: 'Discovered: {{owned}}',
    collectible: 'Collection',
    supplies: 'Supplies',
    owned: 'Owned {{quantity}}',
    locked: 'Not discovered yet',
    sourceHint: 'Discover this through a real Wudaokou event.',
    buy: 'Buy',
    use: 'Use',
    exchange: 'Exchange surplus · +{{coins}}',
    firstCopy: 'Your first copy is protected.',
    journalEmpty: 'A little story will be waiting here when your pet returns.',
    activeTrip: 'Trip in progress',
    completeTrip: 'Returned',
    report: 'Read report',
    reportTitle: 'Travel report',
    memorableMoments: 'Memorable moments',
    finds: 'Finds',
    economy: 'Trip summary',
    noFinds: 'No item this time — the next trip has better odds.',
    chatEmpty: 'What shall we talk about today?',
    chatPlaceholder: 'Ask about a trip or share a thought…',
    send: 'Send',
    chatLimit: 'Up to 20 messages per day (UTC+8).',
    watchTitle: 'Wudaokou · live journal',
    watchReadOnly: 'A window into your pet’s day. New moments arrive as the trip unfolds.',
    noActiveTrip: 'Your pet is home. Start a trip at the THU metro entrance.',
    latestMoment: 'Latest recorded moment',
    nextMoment: 'The next moment appears as the trip continues.',
    loading: 'Loading your pet…',
    retry: 'Try again',
    close: 'Close',
  },
  zh: {
    title: '宠物旅行',
    tabs: { pet: '我的宠物', items: '我的道具', journal: '冒险', chat: '聊天', watch: '观看' },
    eggTitle: '一位新朋友正在等你',
    eggBody: '一枚神秘宠物蛋，一位陪你探索小镇的新朋友。',
    openEgg: '打开宠物蛋',
    opening: '蛋壳正在裂开…',
    meet: '认识 {{name}}',
    nameLabel: '想叫它什么名字？',
    personalityLabel: '性格补充（可选）',
    startTogether: '开始一起冒险',
    energy: '精力',
    mood: '心情',
    level: '{{level}} 级',
    coins: '{{coins}} 金币',
    atHome: '在清华小镇陪着你',
    away: '正在五道口探索',
    walkStation: '走到地铁站',
    prepare: '准备出发',
    watchNow: '看看旅程',
    restHint: '在家休息会恢复精力。',
    publicEncounters: '旅行中遇见其他宠物',
    publicHint: '默认关闭。双方主人都同意才会相遇，私人嘱咐绝不会公开。',
    departureTitle: '准备去五道口吗？',
    returnAt: '{{time}} 返回',
    instruction: '有什么想嘱咐它？',
    instructionPlaceholder: '可选，例如：慢慢来，留意音乐。',
    pack: '最多带两份补给',
    keepsake: '带一件纪念品（可选）',
    noKeepsake: '不带纪念品',
    spendCap: '金币消费上限',
    packHint: '带上的补给可能会使用，未使用的会归还；纪念品不会被消耗。',
    depart: '出发',
    back: '返回',
    collection: '已发现 {{owned}} 件',
    collectible: '收藏品',
    supplies: '补给',
    owned: '拥有 {{quantity}}',
    locked: '尚未发现',
    sourceHint: '通过真实的五道口事件发现。',
    buy: '购买',
    use: '使用',
    exchange: '兑换多余藏品 · +{{coins}}',
    firstCopy: '第一件会为你保留。',
    journalEmpty: '等它回来，这里就有第一段小故事啦。',
    activeTrip: '旅行中',
    completeTrip: '已归来',
    report: '阅读报告',
    reportTitle: '旅行报告',
    memorableMoments: '难忘时刻',
    finds: '带回的东西',
    economy: '旅行小结',
    noFinds: '这次没有道具，下次旅行的发现概率会更好。',
    chatEmpty: '今天想聊点什么？',
    chatPlaceholder: '问问旅程，或者分享一个想法…',
    send: '发送',
    chatLimit: '每天最多 20 条消息（UTC+8）。',
    watchTitle: '五道口 · 实时日志',
    watchReadOnly: '看看它的一天，新的小故事会随着旅程慢慢出现。',
    noActiveTrip: '宠物现在在家。请从清华地铁站开始旅行。',
    latestMoment: '最新记录',
    nextMoment: '旅行继续后，这里会出现下一段记录。',
    loading: '正在读取宠物…',
    retry: '重试',
    close: '关闭',
  },
};

function requestId(prefix: string) {
  const random =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random()}`;
  return `${prefix}:${random}`;
}

function errorMessage(error: unknown) {
  if (error instanceof Error) return error.message.replace(/^\[CONVEX [^\]]+\]\s*/u, '');
  return 'Something went wrong. Please try again.';
}

function formatReturn(timestamp: number, language: 'en' | 'zh') {
  return new Intl.DateTimeFormat(language === 'zh' ? 'zh-CN' : 'en', {
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Shanghai',
  }).format(timestamp);
}

function PetButton({
  children,
  onClick,
  type = 'button',
  disabled,
  secondary = false,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  type?: 'button' | 'submit';
  disabled?: boolean;
  secondary?: boolean;
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`pet-button ${secondary ? 'pet-button--secondary' : ''}`}
    >
      {children}
    </button>
  );
}

export function PetPanel({
  accountKey,
  onClose,
  campusIdentityArgs,
  worldId,
  nearMetro,
  playerPosition,
  homeRequest = 0,
  onWalkToMetro,
  preparationRequest = 0,
  onPreparationRequestConsumed,
  fromEntryIntro = false,
  welcomePending = false,
  onAcknowledgeWelcome,
  onMeetGoldie,
}: {
  accountKey?: string;
  onClose: () => void;
  campusIdentityArgs: CampusIdentityArgs;
  worldId?: Id<'worlds'>;
  nearMetro: boolean;
  playerPosition?: { x: number; y: number };
  homeRequest?: number;
  onWalkToMetro: () => void;
  preparationRequest?: number;
  onPreparationRequestConsumed?: () => void;
  fromEntryIntro?: boolean;
  welcomePending?: boolean;
  onAcknowledgeWelcome?: () => Promise<boolean>;
  onMeetGoldie?: () => void;
}) {
  const { i18n } = useTranslation();
  const language: 'en' | 'zh' = i18n.resolvedLanguage?.startsWith('zh') ? 'zh' : 'en';
  const c = copy[language];
  const home = useQuery(api.petAdventure.getHome, campusIdentityArgs);
  const savedPlan = useQuery(questApi.plan, campusIdentityArgs);
  const savePlan = useMutation(questApi.savePlan);
  const openEgg = useMutation(api.petAdventure.openEgg);
  const finishNaming = useMutation(api.petAdventure.finishNaming);
  const togglePublicEncounters = useMutation(api.petAdventure.togglePublicEncounters);
  const startTrip = useMutation(api.petAdventure.startTrip);
  const buySupply = useMutation(api.petAdventure.buySupply);
  const useSupply = useMutation(api.petAdventure.useSupplyAtHome);
  const exchangeSurplus = useMutation(api.petAdventure.exchangeSurplus);
  const sendChatMessage = useMutation(api.petAdventure.sendChatMessage);
  const markReportRead = useMutation(api.petAdventure.markReportRead);
  const renamePet = useMutation(api.petAdventure.renamePet);
  const updatePersonality = useMutation(api.petAdventure.updatePersonality);
  const [tab, setTab] = useState<PetTab>('pet');
  const previousHomeRequest = useRef(homeRequest);
  useEffect(() => {
    if (previousHomeRequest.current !== homeRequest) {
      previousHomeRequest.current = homeRequest;
      setTab('pet');
    }
  }, [homeRequest]);
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [reveal, setReveal] = useState(false);
  const departure = tab === 'prepare';
  const [selectedReportId, setSelectedReportId] = useState<Id<'petTrips'>>();
  const [selectedEventId, setSelectedEventId] = useState<Id<'petTripEvents'>>();
  const [tripDraft, setTripDraft] = useState<PetTripDraft>(emptyTripDraft);
  const [inventoryItemId, setInventoryItemId] = useState('');
  const journal = usePaginatedQuery(
    api.petAdventure.listJournal,
    tab === 'journal' ? campusIdentityArgs : 'skip',
    { initialNumItems: 10 },
  );
  const requestScope = `${import.meta.env.VITE_CONVEX_URL}:${accountKey || JSON.stringify(campusIdentityArgs)}`;
  const chatRecoveryKey = `ttown.pet-chat-recovery.v1:${requestScope}`;
  useEffect(() => {
    try {
      const value: unknown = JSON.parse(sessionStorage.getItem(chatRecoveryKey) ?? 'null');
      sessionStorage.removeItem(chatRecoveryKey);
      const saved =
        value && typeof value === 'object' ? (value as Record<string, unknown>) : undefined;
      if (saved?.chat === true) {
        setSelectedReportId(
          typeof saved.tripId === 'string' ? (saved.tripId as Id<'petTrips'>) : undefined,
        );
        setSelectedEventId(
          typeof saved.eventId === 'string' ? (saved.eventId as Id<'petTripEvents'>) : undefined,
        );
        setTab('chat');
      }
    } catch {
      /* Storage is optional; server sessions retain their exact context. */
    }
  }, [chatRecoveryKey]);
  useEffect(() => {
    const preserve = () => {
      try {
        if (tab === 'chat')
          sessionStorage.setItem(
            chatRecoveryKey,
            JSON.stringify({ chat: true, tripId: selectedReportId, eventId: selectedEventId }),
          );
        else sessionStorage.removeItem(chatRecoveryKey);
      } catch {
        /* Private browsing can deny storage. */
      }
    };
    window.addEventListener('beforeunload', preserve);
    return () => window.removeEventListener('beforeunload', preserve);
  }, [chatRecoveryKey, tab, selectedReportId, selectedEventId]);
  const stableRequest = (key: string) =>
    pendingPetRequest(requestScope, key, () => requestId('pet'));

  const activeHome = home?.enabled ? home : undefined;
  const pet = activeHome?.pet;
  const activeTrip = activeHome?.activeTrip;
  const draftKey = pet
    ? `ttown.pet-trip-draft.v1:${import.meta.env.VITE_CONVEX_URL}:${pet._id}`
    : '';
  const loadedDraftKey = useRef('');
  const editedDraft = useRef(false);
  const loadedServerPlan = useRef('');
  const planBaseRevision = useRef<number | null>(null);
  useEffect(() => {
    if (draftKey && loadedDraftKey.current !== draftKey) {
      loadedDraftKey.current = draftKey;
      editedDraft.current = false;
      planBaseRevision.current = readTripDraft(draftKey).planRevision ?? null;
      setTripDraft(readTripDraft(draftKey));
    }
  }, [draftKey]);
  useEffect(() => {
    if (!draftKey || savedPlan === undefined || loadedServerPlan.current === draftKey) return;
    loadedServerPlan.current = draftKey;
    if (planBaseRevision.current === null) planBaseRevision.current = savedPlan?.revision ?? 0;
    if (!editedDraft.current && savedPlan && !readTripDraft(draftKey).instruction.trim()) {
      const restored = {
        instruction: savedPlan.instruction,
        spendCap: savedPlan.spendCap,
        keepsakeAcquisitionId: savedPlan.keepsakeAcquisitionId,
        publicEncounters: savedPlan.publicEncounters,
        packedSupplyItemIds: [],
      };
      planBaseRevision.current = savedPlan.revision;
      setTripDraft(restored);
      saveTripDraft(draftKey, { ...restored, planRevision: savedPlan.revision });
    }
  }, [draftKey, savedPlan]);
  const updateDraft = (draft: PetTripDraft) => {
    editedDraft.current = true;
    setTripDraft(draft);
    if (draftKey) {
      saveTripDraft(draftKey, { ...draft, planRevision: planBaseRevision.current ?? 0 });
    }
  };
  const selectedReport = useQuery(
    api.petAdventure.getReport,
    selectedReportId ? { tripId: selectedReportId, ...campusIdentityArgs } : 'skip',
  );
  const observer = useQuery(
    api.petAdventure.getObserver,
    activeTrip && tab === 'watch' ? { tripId: activeTrip._id, ...campusIdentityArgs } : 'skip',
  );
  const chat = usePaginatedQuery(
    api.petAdventure.listChatMessages,
    tab === 'chat'
      ? { ...campusIdentityArgs, tripId: selectedReportId, eventId: selectedEventId }
      : 'skip',
    { initialNumItems: 30 },
  );
  const chatMessages = [...chat.results].reverse();
  const automaticHomecomingRead = useRef<Id<'petTrips'>>();

  useEffect(() => {
    if (!activeTrip && tab === 'watch' && activeHome) {
      const returned = activeHome.recentTrips.find((trip) => trip?.status === 'settled')?._id;
      automaticHomecomingRead.current = returned;
      setSelectedReportId(returned);
      setTab('journal');
    }
  }, [activeTrip, tab, activeHome]);
  useEffect(() => {
    if (
      tab !== 'journal' ||
      !selectedReportId ||
      automaticHomecomingRead.current !== selectedReportId ||
      selectedReport?.trip.status !== 'settled' ||
      selectedReport.trip.narrativeStatus !== 'ready'
    )
      return;
    automaticHomecomingRead.current = undefined;
    // The natural Watch transition is also a real report view. Wait for the
    // ready narrative rather than acknowledging its preceding loading state.
    if (!selectedReport.trip.reportReadAt)
      void markReportRead({
        tripId: selectedReportId,
        requestId: requestId('read'),
        ...campusIdentityArgs,
      }).catch(() => {
        // Explicit Adventure/album opening retains the existing retry route.
      });
  }, [tab, selectedReportId, selectedReport, markReportRead, campusIdentityArgs]);
  useEffect(() => {
    if (!preparationRequest || !activeHome) return;
    // Station requests are one-shot, including requests received while away.
    // Never replay a stale request on return or when Pet is opened again.
    onPreparationRequestConsumed?.();
    if (nearMetro && pet?.adoptionStatus === 'named' && !activeTrip) {
      setTab('prepare');
    }
  }, [
    preparationRequest,
    activeHome,
    nearMetro,
    pet?.adoptionStatus,
    activeTrip,
    onPreparationRequestConsumed,
  ]);

  const pendingAction = useRef(false);
  const run = async (key: string, action: () => Promise<unknown>, success = '') => {
    if (busy || pendingAction.current) return false;
    pendingAction.current = true;
    setBusy(key);
    setError('');
    setNotice('');
    try {
      await action();
      completePetRequest(requestScope, key);
      if (success) setNotice(success);
      return true;
    } catch (caught) {
      setError(
        departure
          ? preparationErrorMessage(
              caught,
              language,
              key.startsWith('save-plan:') ? 'save-plan' : 'depart',
            )
          : errorMessage(caught),
      );
      return false;
    } finally {
      pendingAction.current = false;
      setBusy('');
    }
  };

  const openSavedEgg = () =>
    run('egg', async () => {
      await openEgg({ requestId: stableRequest('egg'), ...campusIdentityArgs });
      setReveal(true);
    });

  const chooseCompanion = (species: PetSpecies) =>
    run('egg', async () => {
      await openEgg({ requestId: stableRequest('egg'), species, ...campusIdentityArgs });
      setReveal(false);
    });

  const openAdventure = () => {
    setError('');
    setSelectedEventId(undefined);
    if (activeTrip) setTab('watch');
    else {
      const latest = activeHome?.recentTrips.find((trip) => trip?.status === 'settled');
      setSelectedReportId(latest?._id);
      setTab(latest ? 'journal' : 'prepare');
      if (latest)
        void markReportRead({
          tripId: latest._id,
          requestId: requestId('read'),
          ...campusIdentityArgs,
        }).catch(() => {});
    }
  };

  const tabs: Array<{ id: PetTab; label: string; disabled?: boolean }> = [
    { id: 'pet', label: c.tabs.pet },
    { id: 'items', label: c.tabs.items, disabled: pet?.adoptionStatus !== 'named' },
    { id: 'journal', label: c.tabs.journal, disabled: pet?.adoptionStatus !== 'named' },
  ];

  const leaveWelcome = async (meetGoldie: boolean) => {
    if (busy || pendingAction.current) return;
    pendingAction.current = true;
    setBusy('welcome');
    setError('');
    try {
      const saved = await onAcknowledgeWelcome?.();
      if (!saved) {
        setError(language === 'zh' ? '暂时未能保存，请重试。' : 'Could not save. Please retry.');
        return;
      }
      onClose();
      if (meetGoldie) onMeetGoldie?.();
    } catch {
      setError(language === 'zh' ? '暂时未能保存，请重试。' : 'Could not save. Please retry.');
    } finally {
      pendingAction.current = false;
      setBusy('');
    }
  };
  if (welcomePending && pet?.adoptionStatus === 'named')
    return (
      <PetSurface
        playfield={false}
        title={language === 'zh' ? '认识新伙伴' : 'Meet your companion'}
        onClose={() => {
          void leaveWelcome(false);
        }}
        size="wide"
        testId="webgame-modal-pet"
        panelClassName="pet-panel-window pet-reference"
        panelStyle={{ width: 'calc(100vw - 24px)', maxWidth: '660px', minWidth: 0 }}
      >
        <CompanionWelcome
          name={pet.name}
          species={pet.species}
          english={language === 'en'}
          busy={Boolean(busy)}
          error={error}
          onContinue={() => {
            void leaveWelcome(true);
          }}
        />
      </PetSurface>
    );

  return (
    <PetSurface
      playfield={tab === 'watch'}
      dismissible={!fromEntryIntro || pet?.adoptionStatus === 'named'}
      title={c.title}
      onClose={onClose}
      size="wide"
      bodyClassName="pet-panel-body"
      panelClassName={`pet-panel-window pet-reference${departure ? ' pet-panel-window--preparation' : ''}${tab === 'journal' && selectedReportId ? ' pet-homecoming-window' : ''}${tab === 'watch' ? ' pet-panel-window--watch' : ''}`}
      panelStyle={{
        width: 'calc(100vw - 24px)',
        maxWidth:
          tab === 'watch'
            ? '1440px'
            : tab === 'journal' && selectedReportId
              ? 'min(1224px, max(760px, calc((100dvh - 390px) * 1.8)))'
              : '960px',
        minWidth: 0,
      }}
      testId="webgame-modal-pet"
      scrollResetKey={`${tab}:${selectedReportId ?? ''}:${departure}:${pet?.adoptionStatus}`}
    >
      <nav className="pet-tabs" aria-label={c.title}>
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            disabled={item.disabled}
            aria-current={
              tab === item.id ||
              (item.id === 'pet' &&
                (tab === 'settings' || (tab === 'chat' && !selectedReportId))) ||
              (item.id === 'journal' &&
                (['watch', 'prepare'].includes(tab) ||
                  (tab === 'chat' && Boolean(selectedReportId))))
                ? 'page'
                : undefined
            }
            onClick={() => {
              if (item.id === 'journal') {
                openAdventure();
                return;
              }
              setTab(item.id);
              setSelectedReportId(undefined);
              setSelectedEventId(undefined);
              setError('');
            }}
          >
            {item.label}
          </button>
        ))}
      </nav>
      {activeHome?.timing?.timingProfile === 'local-5m' && !departure && (
        <p className="pet-test-mode">
          {language === 'zh' ? '本地测试 · 5 分钟旅程' : 'Local test · 5-minute trips'}
        </p>
      )}
      {['chat', 'settings'].includes(tab) && (
        <button
          className="pet-back-link"
          type="button"
          onClick={() => setTab(tab === 'chat' && selectedReportId ? 'journal' : 'pet')}
        >
          ← {c.back}
        </button>
      )}
      {error && (
        <div className="pet-notice pet-notice--error" role="alert">
          {error}
        </div>
      )}
      {notice && (
        <div className="pet-notice" role="status">
          {notice}
        </div>
      )}
      {home === undefined && <PetLoading text={c.loading} />}
      {home && !home.enabled && (
        <div className="pet-empty">
          <p>Pet Adventure is not enabled on this local backend.</p>
        </div>
      )}
      {activeHome &&
        tab === 'pet' &&
        !pet &&
        (fromEntryIntro ? (
          <CompanionSelection
            language={language}
            busy={Boolean(busy)}
            onChoose={(species) => {
              void chooseCompanion(species);
            }}
          />
        ) : (
          <EggAdoption
            copy={c}
            busy={busy === 'egg'}
            onOpen={() => {
              void openSavedEgg();
            }}
          />
        ))}
      {activeHome && tab === 'pet' && pet?.adoptionStatus === 'revealed' && (
        <NamingCard
          species={pet.species}
          initialName={pet.name}
          initialPersonality={pet.personality}
          language={language}
          revealing={reveal}
          busy={Boolean(busy)}
          copy={c}
          onSubmit={(name, personality) => {
            void run(`name:${name}:${personality}`, () =>
              finishNaming({
                name,
                personality,
                requestId: stableRequest(`name:${name}:${personality}`),
                ...campusIdentityArgs,
              }),
            );
          }}
        />
      )}
      {activeHome && tab === 'pet' && pet?.adoptionStatus === 'named' && !departure && (
        <PetHomeScene
          pet={pet}
          away={Boolean(activeTrip)}
          nearMetro={nearMetro}
          copy={c}
          language={language}
          onChat={() => {
            setSelectedReportId(undefined);
            setSelectedEventId(undefined);
            setTab('chat');
          }}
          onSettings={() => setTab('settings')}
          onPrimary={() => {
            if (activeTrip) setTab('watch');
            else if (!nearMetro) onWalkToMetro();
            else setTab('prepare');
          }}
          onSupplies={() => {
            setInventoryItemId('wdk-rice-ball');
            setTab('items');
          }}
        />
      )}
      {activeHome &&
        tab === 'prepare' &&
        pet?.adoptionStatus === 'named' &&
        departure &&
        !activeTrip && (
          <TripPreparation
            onSavePlan={(input) =>
              run(`save-plan:${JSON.stringify(input)}`, async () => {
                if (!worldId || !playerPosition) throw new Error('The campus is still loading.');
                const saved = await savePlan({
                  ...campusIdentityArgs,
                  worldId,
                  reportedPosition: playerPosition,
                  instruction: input.instruction,
                  spendCap: input.spendCap,
                  publicEncounters: input.publicEncounters,
                  keepsakeAcquisitionId: input.keepsakeAcquisitionId as
                    | Id<'petItemAcquisitions'>
                    | undefined,
                  expectedRevision: planBaseRevision.current ?? savedPlan?.revision ?? 0,
                  requestId: stableRequest(`save-plan:${JSON.stringify(input)}`),
                });
                planBaseRevision.current = saved.revision;
                saveTripDraft(draftKey, { ...input, planRevision: saved.revision });
                editedDraft.current = false;
                setNotice(
                  language === 'zh'
                    ? '旅行计划已保存，稍后可以继续。'
                    : 'Travel plan saved. You can return to it later.',
                );
              })
            }
            onRestorePlan={
              savedPlan
                ? () => {
                    const restored = {
                      instruction: savedPlan.instruction,
                      spendCap: savedPlan.spendCap,
                      publicEncounters: savedPlan.publicEncounters,
                      keepsakeAcquisitionId: savedPlan.keepsakeAcquisitionId,
                      packedSupplyItemIds: [],
                    };
                    planBaseRevision.current = savedPlan.revision;
                    updateDraft(restored);
                    editedDraft.current = false;
                    setError('');
                    setNotice(language === 'zh' ? '已恢复保存的计划。' : 'Saved plan restored.');
                  }
                : undefined
            }
            draft={tripDraft}
            onDraftChange={updateDraft}
            home={activeHome}
            ready={Boolean(worldId) && nearMetro}
            nearMetro={nearMetro}
            onWalkToStation={onWalkToMetro}
            language={language}
            busy={Boolean(busy)}
            onBack={() => setTab(selectedReportId ? 'journal' : 'pet')}
            onDepart={(input) =>
              run(`depart:${JSON.stringify(input)}`, async () => {
                if (!worldId) throw new Error('The THU world is still loading.');
                await startTrip({
                  worldId,
                  reportedPosition: playerPosition,
                  ...tripDepartureFields(input),
                  keepsakeAcquisitionId: input.keepsakeAcquisitionId as
                    | Id<'petItemAcquisitions'>
                    | undefined,
                  language,
                  requestId: stableRequest(`depart:${JSON.stringify(input)}`),
                  ...campusIdentityArgs,
                });
                updateDraft(emptyTripDraft());
                setTab('watch');
                // The committed trip now owns the state. Show its actual station exit;
                // Watch remains an optional action when the player opens Pet again.
                onClose();
              })
            }
          />
        )}
      {activeHome && tab === 'items' && (
        <InventoryView
          initialItemId={inventoryItemId}
          onPackKeepsake={(id) => {
            updateDraft({ ...tripDraft, keepsakeAcquisitionId: id });
            setNotice(
              language === 'zh'
                ? '已加入下次旅行草稿，出发前仍可更改。'
                : 'Added to your next-trip draft. You can change it before departure.',
            );
          }}
          home={activeHome}
          copy={c}
          language={language}
          busy={busy}
          identity={campusIdentityArgs}
          onReport={(tripId) => {
            setSelectedReportId(tripId);
            setTab('journal');
          }}
          actionError={error}
          onBuy={(itemId) =>
            run(`buy:${itemId}`, () =>
              buySupply({
                itemId,
                quantity: 1,
                requestId: stableRequest(`buy:${itemId}`),
                ...campusIdentityArgs,
              }),
            )
          }
          onUse={(itemId) =>
            run(`use:${itemId}`, () =>
              useSupply({
                itemId,
                requestId: stableRequest(`use:${itemId}`),
                ...campusIdentityArgs,
              }),
            )
          }
          onExchange={(acquisitionId) =>
            run(`exchange:${acquisitionId}`, () =>
              exchangeSurplus({
                acquisitionId,
                requestId: stableRequest(`exchange:${acquisitionId}`),
                ...campusIdentityArgs,
              }),
            )
          }
        />
      )}
      {activeHome &&
        tab === 'journal' &&
        !selectedReportId &&
        journal.status === 'LoadingFirstPage' && <PetLoading text={c.loading} />}
      {activeHome &&
        tab === 'journal' &&
        !selectedReportId &&
        journal.status !== 'LoadingFirstPage' && (
          <JournalList
            trips={journal.results}
            copy={c}
            language={language}
            onOpen={(tripId) => {
              if (tripId === activeTrip?._id) {
                setTab('watch');
                return;
              }
              setSelectedReportId(tripId);
              void run('read-report', () =>
                markReportRead({ tripId, requestId: requestId('read'), ...campusIdentityArgs }),
              );
            }}
          />
        )}
      {activeHome && tab === 'journal' && !selectedReportId && journal.status === 'CanLoadMore' && (
        <PetButton secondary onClick={() => journal.loadMore(10)}>
          {language === 'zh' ? '更早的旅程' : 'Earlier trips'}
        </PetButton>
      )}
      {activeHome && tab === 'journal' && selectedReportId && (
        <HomecomingJournal
          key={selectedReportId}
          report={selectedReport}
          species={pet?.species ?? 'capybara'}
          petName={pet?.name ?? 'Kapi'}
          language={language}
          onBack={() => setSelectedReportId(undefined)}
          activeTrip={!!activeTrip}
          onPrepare={() => setTab(activeTrip ? 'watch' : 'prepare')}
          onAsk={() => {
            setSelectedEventId(selectedReport?.postcard?.eventId);
            setTab('chat');
          }}
          onItems={(itemId) => {
            setInventoryItemId(itemId ?? selectedReport?.trip.lootGrantedItemIds[0] ?? '');
            setTab('items');
          }}
        />
      )}
      {activeHome && tab === 'chat' && pet && (
        <ChatView
          petName={pet.name}
          focusLabel={
            selectedReport
              ? `${language === 'zh' ? '五道口' : 'Wudaokou'} · ${new Date(selectedReport.trip.startedAt).toLocaleDateString(language === 'zh' ? 'zh-CN' : 'en', { timeZone: 'Asia/Shanghai' })} · ${selectedReport.events.find((event) => event._id === selectedEventId)?.[language === 'zh' ? 'descriptionZh' : 'description'] || (language === 'zh' ? '整段旅程' : 'This trip')}`
              : undefined
          }
          aboutTrip={Boolean(selectedReportId)}
          messages={chatMessages}
          loading={chat.status === 'LoadingFirstPage'}
          onLoadOlder={chat.status === 'CanLoadMore' ? () => chat.loadMore(30) : undefined}
          copy={c}
          busy={
            Boolean(busy) ||
            chat.status === 'LoadingFirstPage' ||
            chatMessages.at(-1)?.author === 'owner'
          }
          onSend={(text) =>
            run(`chat:${selectedReportId ?? ''}:${selectedEventId ?? ''}:${text}`, () =>
              sendChatMessage({
                sessionId: chat.results[0]?.sessionId,
                text,
                language,
                tripId: selectedReportId,
                eventId: selectedEventId,
                requestId: stableRequest(
                  `chat:${selectedReportId ?? ''}:${selectedEventId ?? ''}:${text}`,
                ),
                ...campusIdentityArgs,
              }),
            )
          }
        />
      )}
      {activeHome && tab === 'watch' && (
        <>
          <WatchView
            observer={observer}
            copy={c}
            language={language}
            species={pet?.species}
            onBack={onClose}
            onAsk={(eventId) => {
              setSelectedReportId(activeTrip?._id);
              setSelectedEventId(eventId);
              setTab('chat');
            }}
          />
          <details className="pet-watch-consent-control">
            <summary aria-label={language === 'zh' ? '旅程选项' : 'Adventure options'}>⋯</summary>
            <PetButton
              secondary
              onClick={() => {
                setSelectedReportId(undefined);
                setTab('journal');
              }}
            >
              {language === 'zh' ? '过去的旅程' : 'Previous trips'}
            </PetButton>
            {activeTrip?.publicEncounters && (
              <PetButton
                secondary
                disabled={Boolean(busy)}
                onClick={() => {
                  void run('withdraw-encounters', () =>
                    togglePublicEncounters({
                      enabled: false,
                      requestId: stableRequest('withdraw-encounters'),
                      ...campusIdentityArgs,
                    }),
                  );
                }}
              >
                {language === 'zh' ? '本次旅程不再结伴' : 'Stop encounters for this trip'}
              </PetButton>
            )}
          </details>
        </>
      )}
      {pet && tab === 'settings' && (
        <PetSettings
          key={pet._id}
          pet={pet}
          language={language}
          busy={Boolean(busy)}
          onSave={(name, personality) =>
            run(`settings:${name}:${personality}`, async () => {
              await renamePet({
                name,
                requestId: stableRequest(`rename:${name}`),
                ...campusIdentityArgs,
              });
              completePetRequest(requestScope, `rename:${name}`);
              await updatePersonality({
                personality,
                language,
                requestId: stableRequest(`personality:${personality}`),
                ...campusIdentityArgs,
              });
              completePetRequest(requestScope, `personality:${personality}`);
              setTab('pet');
            })
          }
        />
      )}
    </PetSurface>
  );
}

function PetSurface({
  playfield,
  ...props
}: ComponentProps<typeof Modal> & { playfield: boolean }) {
  const region = useRef<HTMLElement>(null);
  useEffect(() => {
    if (playfield) region.current?.querySelector<HTMLButtonElement>('button')?.focus();
    const close = (event: KeyboardEvent) => {
      if (props.dismissible !== false && event.key === 'Escape' && !event.defaultPrevented) props.onClose();
    };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [playfield, props.onClose, props.dismissible]);
  if (!playfield) return <Modal {...props} />;
  return (
    <section
      ref={region}
      role="region"
      aria-label={props.title}
      data-testid={props.testId}
      className={`${props.panelClassName} pet-playfield-surface`}
    >
      <div className={props.bodyClassName}>{props.children}</div>
    </section>
  );
}

function PetLoading({ text }: { text: string }) {
  return (
    <div className="pet-loading" role="status">
      <span className="pet-paw-loader" aria-hidden="true">
        <Icon name="pet" className="h-8 w-8" />
      </span>
      {text}
    </div>
  );
}

function CompanionSelection({
  language,
  busy,
  onChoose,
}: {
  language: 'zh' | 'en';
  busy: boolean;
  onChoose: (species: PetSpecies) => void;
}) {
  const [selected, setSelected] = useState<PetSpecies | null>(null);
  const zh = language === 'zh';
  const labels = zh
    ? { cat: '猫咪', dog: '小狗', fox: '小狐狸', capybara: '水豚' }
    : { cat: 'Cat', dog: 'Dog', fox: 'Fox', capybara: 'Capybara' };
  return (
    <section className="pet-companion-selection" data-testid="intro-companion-selection">
      <h2>{zh ? '谁会陪你一起探索？' : 'Who will explore with you?'}</h2>
      <div
        className="pet-companion-choices"
        role="group"
        aria-label={zh ? '选择伙伴' : 'Choose a companion'}
      >
        {petSpecies.map((species) => (
          <button
            type="button"
            className="pet-companion-choice"
            key={species}
            aria-pressed={selected === species}
            disabled={busy}
            onClick={() => setSelected(species)}
          >
            <img src={petHeroPath(species)} alt="" />
            <strong>{labels[species]}</strong>
            <span>
              {(zh ? PET_PRESETS[species].traits : PET_PRESETS[species].traitsEn).join(' · ')}
            </span>
          </button>
        ))}
      </div>
      <PetButton
        disabled={!selected || busy}
        onClick={() => {
          if (selected) onChoose(selected);
        }}
      >
        {busy
          ? zh
            ? '正在相遇…'
            : 'Meeting your friend…'
          : zh
            ? '就是它了'
            : 'Choose this companion'}
      </PetButton>
    </section>
  );
}

function EggAdoption({
  copy: c,
  busy,
  onOpen,
}: {
  copy: typeof copy.en;
  busy: boolean;
  onOpen: () => void;
}) {
  return (
    <section className="pet-egg-card">
      <div className={`pet-egg ${busy ? 'pet-egg--opening' : ''}`} aria-hidden="true">
        <span className="pet-egg-glow" />
        <img src="/ai-town/assets/pet-adventure/ui/mystery-egg-pixel-v1.png" alt="" />
      </div>
      <div>
        <h2>{c.eggTitle}</h2>
        <p>{c.eggBody}</p>
        <div className="pet-egg-friends" aria-hidden="true">
          {(['cat', 'dog', 'fox', 'capybara'] as const).map((species) => (
            <img key={species} src={petHeroPath(species)} alt="" />
          ))}
        </div>
        <PetButton onClick={onOpen} disabled={busy}>
          {busy ? c.opening : c.openEgg}
        </PetButton>
      </div>
    </section>
  );
}

function NamingCard({
  species,
  initialName,
  initialPersonality,
  language,
  revealing,
  busy,
  copy: c,
  onSubmit,
}: {
  species: PetSpecies;
  initialName: string;
  initialPersonality: string;
  language: 'en' | 'zh';
  revealing: boolean;
  busy: boolean;
  copy: typeof copy.en;
  onSubmit: (name: string, personality: string) => void;
}) {
  const preset = PET_PRESETS[species];
  const [name, setName] = useState(
    language === 'en' && initialName === preset.defaultName ? preset.defaultNameEn : initialName,
  );
  const [personality] = useState(
    language === 'en' && initialPersonality === preset.personality
      ? preset.personalityEn
      : initialPersonality,
  );
  return (
    <section className={`pet-naming-card ${revealing ? 'pet-naming-card--reveal' : ''}`}>
      <div className="pet-reveal-art">
        <span className="pet-reveal-rays" aria-hidden="true" />
        <img src={petHeroPath(species)} alt={name} />
      </div>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit(name, personality);
        }}
      >
        <h2>
          {c.meet.replace(
            '{{name}}',
            language === 'zh' ? preset.defaultName : preset.defaultNameEn,
          )}
        </h2>
        <label>
          {c.nameLabel}
          <input
            value={name}
            onChange={(event) => setName(Array.from(event.target.value).slice(0, 20).join(''))}
            autoFocus
          />
        </label>
        <PetButton type="submit" disabled={busy || !name.trim()}>
          {c.startTogether}
        </PetButton>
      </form>
    </section>
  );
}

type HomeState = NonNullable<ReturnType<typeof useQuery<typeof api.petAdventure.getHome>>>;

function PetSettings({
  pet,
  language,
  busy,
  onSave,
}: {
  pet: NonNullable<Extract<HomeState, { enabled: true }>['pet']>;
  language: 'en' | 'zh';
  busy: boolean;
  onSave: (name: string, personality: string) => Promise<boolean>;
}) {
  const [name, setName] = useState(pet.name);
  const [personality, setPersonality] = useState(pet.personality);
  const c = copy[language];
  return (
    <form
      className="pet-departure-card"
      onSubmit={(event) => {
        event.preventDefault();
        void onSave(name, personality);
      }}
    >
      <label>
        {c.nameLabel}
        <input
          value={name}
          onChange={(event) => setName(Array.from(event.target.value).slice(0, 20).join(''))}
        />
      </label>
      <label>
        {c.personalityLabel}
        <textarea
          rows={4}
          value={personality}
          onChange={(event) =>
            setPersonality(Array.from(event.target.value).slice(0, 500).join(''))
          }
        />
      </label>
      <small>
        {Array.from(personality).length}/500 ·{' '}
        {language === 'zh'
          ? '会影响聊天和下一趟旅行，已出发的旅程不会改变。'
          : 'Shapes chat and future trips. A trip already underway keeps its original personality.'}
      </small>
      <div className="pet-item-actions">
        <PetButton type="submit" disabled={busy || !name.trim()}>
          {language === 'zh' ? '保存' : 'Save'}
        </PetButton>
        <PetButton
          secondary
          onClick={() =>
            setPersonality(
              language === 'zh'
                ? PET_PRESETS[pet.species].personality
                : PET_PRESETS[pet.species].personalityEn,
            )
          }
        >
          {language === 'zh' ? '恢复默认性格' : 'Restore default personality'}
        </PetButton>
      </div>
    </form>
  );
}

function InventoryView({
  home,
  copy: c,
  language,
  busy,
  identity,
  initialItemId,
  actionError,
  onPackKeepsake,
  onReport,
  onBuy,
  onUse,
  onExchange,
}: {
  home: Extract<HomeState, { enabled: true }>;
  copy: typeof copy.en;
  language: 'en' | 'zh';
  busy: string;
  identity: CampusIdentityArgs;
  initialItemId: string;
  onPackKeepsake: (id: Id<'petItemAcquisitions'>) => void;
  onReport: (id: Id<'petTrips'>) => void;
  actionError: string;
  onBuy: (itemId: string) => Promise<boolean | undefined>;
  onUse: (itemId: string) => Promise<boolean | undefined>;
  onExchange: (id: Id<'petItemAcquisitions'>) => Promise<boolean | undefined>;
}) {
  const [selectedId, setSelectedId] = useState(
    initialItemId ||
      (window.innerWidth >= 600
        ? (home.inventory?.find(
            (entry) =>
              entry.totalAcquired > 0 && PET_ITEM_BY_ID.get(entry.itemId)?.kind === 'collectible',
          )?.itemId ?? '')
        : ''),
  );
  const [category, setCategory] = useState(
    PET_SUPPLIES.some((item) => item.id === initialItemId) ? 'supplies' : 'all',
  );
  const [page, setPage] = useState(0);
  const itemButtons = useRef(new Map<string, HTMLButtonElement>());
  const gridScroll = useRef(0);
  const detailHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (selectedId && window.matchMedia('(max-width: 599px)').matches)
      detailHeading.current?.focus();
  }, [selectedId]);
  const [confirmation, setConfirmation] = useState<'buy' | 'use' | 'exchange'>();
  const history = usePaginatedQuery(
    api.petAdventure.listAcquisitions,
    selectedId && selectedId !== 'wallet' ? { itemId: selectedId, ...identity } : 'skip',
    { initialNumItems: 10 },
  );
  const inventory = new Map((home.inventory ?? []).map((entry) => [entry.itemId, entry]));
  const selected = PET_ITEM_BY_ID.get(selectedId);
  const walletSelected = selectedId === 'wallet';
  const selectedInventory = inventory.get(selectedId);
  const acquisitions = (home.acquisitions ?? []).filter(
    (entry) => entry.itemId === selectedId && entry.status === 'available',
  );
  const exchangeValue = PET_EXCHANGE_VALUES[selectedId];
  const exchangeCandidate = acquisitions.length > 1 ? acquisitions[0] : undefined;
  const collectibles = filterPetCollectibles(PET_COLLECTIBLES, {
    language,
    query: '',
    category: ['all', 'collectibles', 'special'].includes(category) ? 'all' : category,
    discovery: 'owned',
    discoveredIds: new Set(
      (home.inventory ?? [])
        .filter((entry) => entry.totalAcquired > 0)
        .map((entry) => entry.itemId),
    ),
  }).filter((item) => category !== 'special' || !item.repeatable);
  // The wallet is a presentation tile, never a catalog item or an acquisition.
  const items = [
    ...(['all', 'currency'].includes(category) ? ['wallet' as const] : []),
    ...(['supplies', 'currency'].includes(category) ? [] : collectibles),
    ...(['all', 'supplies'].includes(category) ? PET_SUPPLIES : []),
  ];
  const categoryLabel = (value: string) =>
    value === 'all'
      ? language === 'zh'
        ? '全部道具'
        : 'All items'
      : value === 'collectibles'
        ? c.collectible
        : value === 'supplies'
          ? c.supplies
          : value === 'currency'
            ? language === 'zh'
              ? '金币'
              : 'Coins'
            : value === 'special'
              ? language === 'zh'
                ? '特殊收藏'
                : 'Special finds'
              : petCategoryLabel(value, language);
  const discovered = selected?.kind === 'consumable' || (selectedInventory?.totalAcquired ?? 0) > 0;
  const words = selected ? PET_ITEM_COPY[selected.id] : undefined;
  const hasEffect =
    selected?.useEffect &&
    (((selected.useEffect.energy ?? 0) > 0 && (home.pet?.energy ?? 100) < 100) ||
      ((selected.useEffect.mood ?? 0) > 0 && (home.pet?.mood ?? 100) < 100));
  const choose = (id: string) => {
    const previous = selectedId;
    const scrollBody = (itemButtons.current.get(id || previous)?.closest('.ttown-modal-scroll') ??
      detailHeading.current?.closest('.ttown-modal-scroll')) as HTMLElement | null;
    if (id && !previous) gridScroll.current = scrollBody?.scrollTop ?? 0;
    setSelectedId(id);
    setConfirmation(undefined);
    if (!id)
      requestAnimationFrame(() => {
        itemButtons.current.get(previous)?.focus({ preventScroll: true });
        if (scrollBody) scrollBody.scrollTop = gridScroll.current;
      });
  };
  return (
    <section
      className={`pet-inventory${selected || walletSelected ? ' pet-inventory--selected' : ''}`}
    >
      <div className="pet-inventory-tools">
        <label className="pet-category-select">
          {language === 'zh' ? '分类' : 'Category'}
          <select
            value={category}
            onChange={(event) => {
              setCategory(event.target.value);
              setPage(0);
              choose('');
            }}
          >
            {['all', 'collectibles', 'supplies', 'currency', ...PET_CATEGORY_ORDER, 'special'].map(
              (value) => (
                <option key={value} value={value}>
                  {categoryLabel(value)}
                </option>
              ),
            )}
          </select>
        </label>
        <h2>{c.collection.replace('{{owned}}', String(home.collection?.discovered ?? 0))}</h2>
      </div>
      <div
        className={`pet-inventory-layout ${selected || walletSelected ? 'pet-inventory-layout--detail' : ''}`}
      >
        <div className="pet-item-grid">
          {items.length === 0 && (
            <div className="pet-inventory-empty" role="status">
              <p>
                {language === 'zh'
                  ? '新的发现会随旅程来到这里。'
                  : 'Your discoveries will find a home here after a trip.'}
              </p>
              <PetButton
                secondary
                onClick={() => {
                  setCategory('all');
                  setPage(0);
                }}
              >
                {language === 'zh' ? '清除筛选' : 'Reset filters'}
              </PetButton>
            </div>
          )}
          {items.slice(page * 12, (page + 1) * 12).map((item) => {
            if (item === 'wallet')
              return (
                <button
                  key="wallet"
                  type="button"
                  aria-pressed={walletSelected}
                  ref={(element) => {
                    if (element) itemButtons.current.set('wallet', element);
                    else itemButtons.current.delete('wallet');
                  }}
                  aria-label={c.coins.replace('{{coins}}', String(home.owner?.availableCoins ?? 0))}
                  onClick={() => choose('wallet')}
                >
                  <img src="/ai-town/assets/pet-adventure/ui/coin.png" alt="" />
                  <small>{home.owner?.availableCoins ?? 0}</small>
                </button>
              );
            const count = inventory.get(item.id)?.availableQuantity ?? 0;
            const known =
              item.kind === 'consumable' || (inventory.get(item.id)?.totalAcquired ?? 0) > 0;
            return (
              <button
                key={item.id}
                ref={(element) => {
                  if (element) itemButtons.current.set(item.id, element);
                  else itemButtons.current.delete(item.id);
                }}
                type="button"
                aria-pressed={selectedId === item.id}
                aria-label={
                  known
                    ? `${language === 'zh' ? item.nameZh : item.nameEn} ×${count}`
                    : `${petCategoryLabel(item.category, language)} · ${GATED_PET_ITEM_IDS.has(item.id) ? (language === 'zh' ? '尚未开放' : 'Locked') : language === 'zh' ? '未发现的收藏' : 'Undiscovered collectible'} ${PET_COLLECTIBLES.findIndex((entry) => entry.id === item.id) + 1}`
                }
                className={!known ? 'pet-item--locked' : ''}
                onClick={() => choose(item.id)}
              >
                <img src={petItemAssetPath(item.id, 128)} alt="" />
                <span className="sr-only">
                  {known
                    ? language === 'zh'
                      ? item.nameZh
                      : item.nameEn
                    : GATED_PET_ITEM_IDS.has(item.id)
                      ? language === 'zh'
                        ? '未开放'
                        : 'Locked'
                      : '???'}
                </span>
                <span className="pet-grid-rarity" aria-hidden="true">
                  {petRaritySymbol(item.rarity)}
                </span>
                <small>×{count}</small>
              </button>
            );
          })}
          {items.length > 12 && (
            <div className="pet-grid-pagination">
              <button
                type="button"
                disabled={page === 0}
                onClick={() => setPage(page - 1)}
                aria-label={language === 'zh' ? '上一页' : 'Previous page'}
              >
                ‹
              </button>
              <span>
                {page + 1} / {Math.ceil(items.length / 12)}
              </span>
              <button
                type="button"
                disabled={(page + 1) * 12 >= items.length}
                onClick={() => setPage(page + 1)}
                aria-label={language === 'zh' ? '下一页' : 'Next page'}
              >
                ›
              </button>
            </div>
          )}
        </div>
        {walletSelected && (
          <aside className="pet-item-detail pet-wallet-detail">
            <button className="pet-back-link" type="button" onClick={() => choose('')}>
              ← {c.back}
            </button>
            <img src="/ai-town/assets/pet-adventure/ui/coin.png" alt="" />
            <h3 ref={detailHeading} tabIndex={-1}>
              {language === 'zh' ? '金币' : 'Coins'}
            </h3>
            <p className="pet-currency-balance">{home.owner?.availableCoins ?? 0}</p>
            <p>
              {language === 'zh'
                ? '可用于购买补给和旅途消费。'
                : 'Available for supplies and adventures.'}
            </p>
          </aside>
        )}
        {selected && (
          <aside className="pet-item-detail">
            <button className="pet-back-link" type="button" onClick={() => choose('')}>
              ← {c.back}
            </button>
            <img
              className={!discovered ? 'pet-undiscovered-art' : ''}
              src={petItemAssetPath(selected.id, 128)}
              alt=""
            />
            <p className={`pet-rarity pet-rarity--${selected.rarity}`}>
              <span aria-hidden="true">{petRaritySymbol(selected.rarity)}</span>{' '}
              {petRarityLabel(selected.rarity, language)}
            </p>
            <h3 ref={detailHeading} tabIndex={-1}>
              {discovered ? (language === 'zh' ? selected.nameZh : selected.nameEn) : c.locked}
            </h3>
            <p>
              {GATED_PET_ITEM_IDS.has(selected.id)
                ? language === 'zh'
                  ? '跨校园内容尚未开放。'
                  : 'Cross-campus adventures are not open yet.'
                : words
                  ? language === 'zh'
                    ? discovered
                      ? words.descriptionZh
                      : words.hintZh
                    : discovered
                      ? words.descriptionEn
                      : words.hintEn
                  : c.sourceHint}
            </p>
            {selected.kind === 'collectible' && discovered && (
              <p className="pet-item-venue">⌖ {petVenueLabel(venueForItem(selected), language)}</p>
            )}
            {selected.carryStoryline && discovered && (
              <PetButton
                secondary
                disabled={!acquisitions[0]}
                onClick={() => acquisitions[0] && onPackKeepsake(acquisitions[0]._id)}
              >
                {language === 'zh' ? '下次带上' : 'Bring next time'}
              </PetButton>
            )}
            {discovered && history.results.length > 0 && (
              <details>
                <summary>{language === 'zh' ? '获得记录' : 'Acquisition history'}</summary>
                {history.results.map((entry) => (
                  <p key={entry._id}>
                    {new Date(entry.acquiredAt).toLocaleDateString(
                      language === 'zh' ? 'zh-CN' : 'en',
                    )}{' '}
                    ·{' '}
                    {entry.tripId ? (
                      <button
                        type="button"
                        className="pet-back-link"
                        onClick={() => onReport(entry.tripId!)}
                      >
                        {c.report}
                      </button>
                    ) : language === 'zh' ? (
                      '初次见面礼物'
                    ) : (
                      'Welcome gift'
                    )}
                  </p>
                ))}
                {history.status === 'CanLoadMore' && (
                  <PetButton secondary onClick={() => history.loadMore(10)}>
                    {language === 'zh' ? '更多' : 'More'}
                  </PetButton>
                )}
              </details>
            )}
            {selected.kind === 'consumable' && (
              <div className="pet-item-actions">
                <p
                  className="pet-purchase-price"
                  aria-label={
                    language === 'zh'
                      ? `价格 ${selected.priceCoins ?? 0} 金币`
                      : `Price ${selected.priceCoins ?? 0} coins`
                  }
                >
                  <span>{language === 'zh' ? '价格' : 'Price'}</span>
                  <PetArtIcon name="coin" />
                  <strong>{selected.priceCoins ?? 0}</strong>
                </p>
                <PetButton
                  onClick={() => setConfirmation('buy')}
                  disabled={
                    Boolean(busy) || (home.owner?.availableCoins ?? 0) < (selected.priceCoins ?? 0)
                  }
                >
                  {c.buy}
                </PetButton>
                {selected.useEffect && (
                  <PetButton
                    secondary
                    onClick={() => setConfirmation('use')}
                    disabled={
                      Boolean(busy) ||
                      !hasEffect ||
                      (selectedInventory?.availableQuantity ?? 0) < 1 ||
                      Boolean(home.activeTrip)
                    }
                  >
                    {c.use}
                  </PetButton>
                )}
              </div>
            )}
            {exchangeValue && discovered && (
              <div className="pet-item-actions">
                <PetButton
                  onClick={() => setConfirmation('exchange')}
                  disabled={!exchangeCandidate || Boolean(busy)}
                >
                  {c.exchange.replace('{{coins}}', String(exchangeValue))}
                </PetButton>
                <small>{c.firstCopy}</small>
              </div>
            )}
            {confirmation && (
              <ItemConfirmation
                title={
                  language === 'zh'
                    ? { buy: '确认购买', use: '确认使用', exchange: '确认兑换' }[confirmation]
                    : { buy: 'Confirm purchase', use: 'Confirm use', exchange: 'Confirm exchange' }[
                        confirmation
                      ]
                }
                name={language === 'zh' ? selected.nameZh : selected.nameEn}
                actionLabel={
                  confirmation === 'buy'
                    ? c.buy
                    : confirmation === 'use'
                      ? c.use
                      : language === 'zh'
                        ? '兑换'
                        : 'Exchange'
                }
                image={petItemAssetPath(selected.id, 128)}
                language={language}
                error={actionError}
                onCancel={() => setConfirmation(undefined)}
                onConfirm={() =>
                  confirmation === 'buy'
                    ? onBuy(selected.id)
                    : confirmation === 'use'
                      ? onUse(selected.id)
                      : exchangeCandidate
                        ? onExchange(exchangeCandidate._id)
                        : Promise.resolve(false)
                }
              >
                {confirmation === 'use' ? (
                  <p>
                    {`${c.energy} +${Math.min(selected.useEffect?.energy ?? 0, 100 - (home.pet?.energy ?? 100))} · ${c.mood} +${Math.min(selected.useEffect?.mood ?? 0, 100 - (home.pet?.mood ?? 100))}`}
                  </p>
                ) : (
                  <p className="pet-confirm-cost">
                    <span>
                      {confirmation === 'buy'
                        ? language === 'zh'
                          ? '花费'
                          : 'Cost'
                        : language === 'zh'
                          ? '获得'
                          : 'Receive'}
                    </span>
                    <PetArtIcon name="coin" />
                    <strong>{confirmation === 'buy' ? selected.priceCoins : exchangeValue}</strong>
                  </p>
                )}
                {confirmation !== 'use' && (
                  <p className="pet-confirm-wallet">
                    <span>{language === 'zh' ? '持有' : 'You have'}</span>
                    <PetArtIcon name="coin" />
                    {home.owner?.availableCoins ?? 0}
                  </p>
                )}
              </ItemConfirmation>
            )}
          </aside>
        )}
      </div>
    </section>
  );
}

function JournalList({
  trips,
  copy: c,
  language,
  onOpen,
}: {
  trips: NonNullable<Extract<HomeState, { enabled: true }>['recentTrips']>;
  copy: typeof copy.en;
  language: 'en' | 'zh';
  onOpen: (id: Id<'petTrips'>) => void;
}) {
  if (!trips.length)
    return (
      <div className="pet-empty pet-empty--journal">
        <span aria-hidden="true">
          <Icon name="issue" className="h-8 w-8" />
        </span>
        <p>{c.journalEmpty}</p>
      </div>
    );
  return (
    <section className="pet-journal-list">
      {trips.map((trip) => (
        <article key={trip!._id}>
          <div className="pet-trip-stamp">
            <PostcardImage
              postcard={trip!.postcard}
              language={language}
              thumbnail
              fallback={
                <span aria-hidden="true">
                  <Icon name={trip!.status === 'running' ? 'play' : 'pet'} className="h-8 w-8" />
                </span>
              }
            />
            <small>
              {new Intl.DateTimeFormat(language === 'zh' ? 'zh-CN' : 'en', {
                month: 'short',
                day: 'numeric',
                timeZone: 'Asia/Shanghai',
              }).format(trip!.startedAt)}
            </small>
          </div>
          <div>
            <p className="pet-eyebrow">
              {trip!.status === 'running' ? c.activeTrip : c.completeTrip}
            </p>
            <h3>{language === 'zh' ? '五道口' : 'Wudaokou'}</h3>
            <p>
              {trip!.status === 'running'
                ? c.returnAt.replace('{{time}}', formatReturn(trip!.dueAt, language))
                : language === 'zh'
                  ? `${trip!.lootGrantedItemIds.length} 件发现${trip!.eventCoinReward ? ` · 帮助奖励 +${trip!.eventCoinReward} 金币` : ''}`
                  : `${trip!.lootGrantedItemIds.length} ${trip!.lootGrantedItemIds.length === 1 ? 'find' : 'finds'}${trip!.eventCoinReward ? ` · Help reward +${trip!.eventCoinReward} coins` : ''}`}
            </p>
          </div>
          <PetButton secondary onClick={() => onOpen(trip!._id)}>
            {trip!.status === 'running'
              ? language === 'zh'
                ? '看看旅程'
                : 'Watch trip'
              : c.report}
          </PetButton>
        </article>
      ))}
    </section>
  );
}

function ChatView({
  petName,
  focusLabel,
  aboutTrip,
  messages,
  loading,
  copy: c,
  busy,
  onSend,
  onLoadOlder,
}: {
  petName: string;
  focusLabel?: string;
  aboutTrip: boolean;
  messages: Array<{ _id: Id<'petChatMessages'>; author: 'owner' | 'pet'; text: string }>;
  loading: boolean;
  copy: typeof copy.en;
  busy: boolean;
  onSend: (text: string) => Promise<boolean>;
  onLoadOlder?: () => void;
}) {
  const [text, setText] = useState('');
  const messageList = useRef<HTMLDivElement>(null);
  const lastMessageId = messages.at(-1)?._id;
  useEffect(() => {
    const list = messageList.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [lastMessageId]);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const message = text.trim();
    if (!message || busy) return;
    if (await onSend(message)) setText('');
  };
  return (
    <section className="pet-chat">
      {focusLabel && <p className="pet-chat-focus">{focusLabel}</p>}
      <div ref={messageList} className="pet-chat-messages" aria-live="polite">
        {onLoadOlder && (
          <PetButton secondary onClick={onLoadOlder}>
            {c === copy.zh ? '更早的消息' : 'Earlier messages'}
          </PetButton>
        )}
        {loading && (
          <p className="pet-chat-loading" role="status">
            {c === copy.zh ? '正在打开聊天记录…' : 'Loading your conversation…'}
          </p>
        )}
        {!loading && messages.length === 0 && (
          <div className="pet-empty">
            <span aria-hidden="true">
              <Icon name="chat" className="h-8 w-8" />
            </span>
            <p>{c.chatEmpty}</p>
          </div>
        )}
        {messages.map((message) => (
          <article
            key={message._id}
            className={
              message.author === 'owner'
                ? 'pet-chat-message pet-chat-message--owner'
                : 'pet-chat-message'
            }
          >
            <b>{message.author === 'owner' ? (c === copy.zh ? '你' : 'You') : petName}</b>
            <p>{message.text}</p>
          </article>
        ))}
        {messages.at(-1)?.author === 'owner' && (
          <p role="status">
            {c === copy.zh ? '正在想怎么回答你…' : 'Thinking about your message…'}
          </p>
        )}
      </div>
      {aboutTrip && (
        <div
          className="pet-chat-prompts"
          aria-label={c === copy.zh ? '聊聊旅程' : 'Trip conversation starters'}
        >
          {(c === copy.zh
            ? ['这趟旅行最难忘的是什么？', '下次想带什么再去看看？']
            : ['What was your favourite moment?', 'What would you bring next time?']
          ).map((prompt) => (
            <PetButton
              key={prompt}
              secondary
              disabled={busy}
              onClick={() => {
                setText(prompt);
                document.getElementById('pet-chat-input')?.focus();
              }}
            >
              {prompt}
            </PetButton>
          ))}
        </div>
      )}
      <form
        onSubmit={(event) => {
          void submit(event);
        }}
      >
        <label className="sr-only" htmlFor="pet-chat-input">
          {c.chatPlaceholder}
        </label>
        <textarea
          id="pet-chat-input"
          rows={2}
          value={text}
          onChange={(event) => setText(Array.from(event.target.value).slice(0, 800).join(''))}
          placeholder={c.chatPlaceholder}
        />
        <PetButton type="submit" disabled={busy || !text.trim()}>
          {c.send}
        </PetButton>
      </form>
      <small>{c.chatLimit}</small>
    </section>
  );
}

function WatchView({
  observer,
  copy: c,
  language,
  species,
  onBack,
  onAsk,
}: {
  observer: ReturnType<typeof useQuery<typeof api.petAdventure.getObserver>>;
  copy: typeof copy.en;
  language: 'en' | 'zh';
  species?: PetSpecies;
  onBack: () => void;
  onAsk: (eventId: Id<'petTripEvents'>) => void;
}) {
  const [clockNow, setClockNow] = useState(Date.now());
  const mapScroll = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; left: number; top: number }>();
  const lastVenue = observer?.events.at(-1)?.venue;
  useEffect(() => {
    const frame = mapScroll.current;
    if (!frame) return;
    const point = lastVenue ? WUDAOKOU_MAP.venueAnchors[lastVenue] : WUDAOKOU_MAP.stationSpawn;
    const center = () =>
      frame.scrollTo({
        left: (point.x / WUDAOKOU_MAP.gridSize.width) * frame.scrollWidth - frame.clientWidth / 2,
        top: (point.y / WUDAOKOU_MAP.gridSize.height) * frame.scrollHeight - frame.clientHeight / 2,
      });
    center();
    const resize = new ResizeObserver(center);
    resize.observe(frame);
    return () => resize.disconnect();
  }, [lastVenue, observer?.trip?._id]);
  const serverClock = useRef({ server: Date.now(), received: performance.now() });
  useEffect(() => {
    if (observer) serverClock.current = { server: observer.serverNow, received: performance.now() };
  }, [observer]);
  useEffect(() => {
    const tick = () =>
      setClockNow(serverClock.current.server + performance.now() - serverClock.current.received);
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, []);
  if (!observer?.trip) return <PetLoading text={c.loading} />;
  const zh = language === 'zh';
  const latest = observer.events.at(-1);
  const minutes = Math.max(0, Math.ceil((observer.trip.dueAt - clockNow) / 60000));
  const time =
    minutes >= 60
      ? `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`
      : `${minutes}m`;
  return (
    <section className="pet-watch pet-watch--reference">
      <header className="pet-watch-heading">
        <button type="button" onClick={onBack}>
          ← {zh ? '校园' : 'Campus'}
        </button>
        <strong>{zh ? '五道口' : 'Wudaokou'}</strong>
        <span>
          <PetArtIcon name="clock" />
          {zh ? `${time} 后回家` : `Home in ${time}`}
          {observer.trip.timingProfile === 'local-5m' && <small>{zh ? '测试' : 'test'}</small>}
        </span>
      </header>
      <div className="pet-watch-world">
        <div
          className="pet-watch-scroll"
          ref={mapScroll}
          tabIndex={0}
          aria-label={zh ? '拖动查看五道口' : 'Pan the Wudaokou map'}
          onPointerDown={(e) => {
            if (e.pointerType !== 'mouse') return;
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = {
              x: e.clientX,
              y: e.clientY,
              left: e.currentTarget.scrollLeft,
              top: e.currentTarget.scrollTop,
            };
          }}
          onPointerMove={(e) => {
            if (!drag.current) return;
            e.currentTarget.scrollLeft = drag.current.left + drag.current.x - e.clientX;
            e.currentTarget.scrollTop = drag.current.top + drag.current.y - e.clientY;
          }}
          onPointerUp={() => {
            drag.current = undefined;
          }}
          onPointerCancel={() => {
            drag.current = undefined;
          }}
        >
          <div className="pet-watch-map">
            <img src={WUDAOKOU_MAP.image} alt={zh ? '五道口夜景' : 'Wudaokou at night'} />
            <div className="pet-watch-route">
              {species && (
                <WatchPetSprite species={species} events={observer.events} language={language} />
              )}
            </div>
            {WUDAOKOU_MAP.foregroundMasks.map((mask) => (
              <img
                key={mask.id}
                className="pet-watch-foreground"
                src={WUDAOKOU_MAP.image}
                alt=""
                aria-hidden="true"
                style={{ clipPath: `polygon(${mask.polygon})` }}
              />
            ))}
          </div>
        </div>
        <div
          className="pet-watch-windows"
          aria-label={zh ? '已记录时刻' : 'Recorded decision windows'}
        >
          <b>{observer.events.length} / 6</b>
          {Array.from({ length: 6 }, (_, step) => (
            <span key={step} data-recorded={observer.events.some((event) => event.step === step)} />
          ))}
        </div>
        <div className="pet-watch-event" aria-live="polite">
          {latest ? (
            <img src={petItemAssetPath(petMomentIconId(latest.venue), 64)} alt="" />
          ) : (
            <PetArtIcon name="train" />
          )}
          <div>
            <strong>
              {latest
                ? petMomentTitle(
                    latest.actionId,
                    latest.venue,
                    language,
                    observer.trip.contentVersion,
                  )
                : zh
                  ? '刚刚抵达'
                  : 'Just arrived'}
            </strong>
            <p>
              {latest
                ? (zh ? latest.descriptionZh : latest.description) ||
                  petActionSummary(latest.actionId, language)
                : c.nextMoment}
            </p>
          </div>
          {latest && (
            <button
              type="button"
              onClick={() => onAsk(latest._id)}
              aria-label={zh ? '聊聊这一刻' : 'Ask about this moment'}
            >
              <PetArtIcon name="chat" />
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

function WatchPetSprite({
  species,
  events,
  language,
}: {
  species: PetSpecies;
  events: NonNullable<ReturnType<typeof useQuery<typeof api.petAdventure.getObserver>>>['events'];
  language: 'en' | 'zh';
}) {
  const latest = events.at(-1),
    previous = events.at(-2);
  const element = useRef<HTMLImageElement>(null);
  const avatar = useRef<HTMLDivElement>(null);
  const route = useMemo(
    () =>
      wudaokouRoute(
        previous ? WUDAOKOU_MAP.venueAnchors[previous.venue] : WUDAOKOU_MAP.stationSpawn,
        latest ? WUDAOKOU_MAP.venueAnchors[latest.venue] : WUDAOKOU_MAP.stationSpawn,
      ),
    [previous?.venue, latest?.venue],
  );
  useEffect(() => {
    const images: Array<HTMLImageElement> = [];
    for (const mode of ['idle', 'walk'])
      for (const direction of PET_DIRECTIONS)
        for (let frame = 0; frame < 4; frame++) {
          const image = new Image();
          image.src = petAnimationPath(species, mode as 'idle' | 'walk', direction, frame);
          images.push(image);
        }
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    let animation = 0,
      lastSource = '';
    const draw = () => {
      if (!element.current || !avatar.current) return;
      const progress =
        !latest || preference.matches
          ? 1
          : Math.min(1, Math.max(0, (Date.now() - latest.occurredAt) / 8000));
      const distance = progress * Math.max(0, route.length - 1),
        index = Math.min(route.length - 1, Math.floor(distance));
      const a = route[index],
        b = route[Math.min(index + 1, route.length - 1)];
      const point = {
        x: a.x + (b.x - a.x) * (distance - index),
        y: a.y + (b.y - a.y) * (distance - index),
      };
      const position = wudaokouPercent(point);
      avatar.current.style.left = position.left;
      avatar.current.style.top = position.top;
      const moving = progress < 1 && route.length > 1;
      const direction = !moving
        ? 'front'
        : Math.abs(b.x - a.x) > Math.abs(b.y - a.y)
          ? b.x > a.x
            ? 'right'
            : 'left'
          : b.y < a.y
            ? 'back'
            : 'front';
      const frame = moving ? Math.floor(distance / 1.1) % 4 : 0;
      const source = petAnimationPath(species, moving ? 'walk' : 'idle', direction, frame);
      if (source !== lastSource) {
        element.current.src = source;
        lastSource = source;
      }
      if (moving) animation = requestAnimationFrame(draw);
    };
    const update = () => {
      cancelAnimationFrame(animation);
      draw();
    };
    update();
    preference.addEventListener('change', update);
    return () => {
      cancelAnimationFrame(animation);
      preference.removeEventListener('change', update);
    };
  }, [species, route, latest?.occurredAt]);
  return (
    <div ref={avatar} className="pet-watch-avatar" style={wudaokouPercent(route.at(-1)!)}>
      <img className="pet-foot-ring" src="/ai-town/assets/pet-adventure/ui/ring.png" alt="" />
      <img
        ref={element}
        className="pet-watch-companion"
        src={petAnimationPath(species, 'idle', 'front', 0)}
        alt={language === 'zh' ? '最近记录的位置' : 'Last recorded location'}
      />
    </div>
  );
}
