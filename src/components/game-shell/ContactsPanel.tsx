import './contacts.css';
import './qq-chat.css';
import './contactTheme.css';
import {
  ArrowLeft,
  User,
  SignOut,
  BookOpen,
  ClipboardText,
  Clock,
  ArrowClockwise,
  ChatCircle,
  ImageSquare,
  Chats,
} from '@phosphor-icons/react';

import { ContactsSections, StudentContactsPanel } from './StudentContactsPanel';
import type { ComponentProps } from 'react';
import type { CSSProperties } from 'react';
import { ResidentFace, ResidentShowcase } from './ResidentShowcase';
import { usePrivateReplyIndicator } from '../characterStatus';
import { GoldiePortrait } from '../goldie/GoldiePortrait';
import { useGoldie, useGoldieEvent, useGoldieReady } from '../goldie/GoldieContext';
import { GOLDIE_NPC_ROLE } from '../../../shared/goldie';
import { useAction, useMutation, useQuery } from 'convex/react';
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { FunctionReturnType } from 'convex/server';
import { useTranslation } from 'react-i18next';
import { api } from '../../../convex/_generated/api';
import { Doc, Id } from '../../../convex/_generated/dataModel';
import type { CampusNpcChatSessionView } from '../../../convex/campusNpcChats';
import { getActiveCampusNpcs } from '../../../convex/campus/npcs';
import {
  getResidentDisplayName,
  type CampusNpcDescription,
  type CampusNpcRole,
} from '../../../data/campusResidents';

import { toUserFacingError } from '../../userFacingErrors';
import { type CampusIdentityArgs } from './campusIdentity';
import {
  createChatRequestId,
  readStoredChatDraft,
  removeStoredChatDraft,
  writeStoredChatDraft,
} from './chatDraft';
import {
  getGovernanceNpcDisplayCopy,
  normalizeGameShellLanguage,
  type GameShellLanguage,
} from './copy';
import { type CampusNpcView, type NpcInteractionState } from './npcInteraction';
import { Modal, PixelButton } from './shared';
import { TypewriterText } from './TypewriterText';
import { ChatExpressionPicker, ChatSticker, PrivateNpcNotebook } from './ChatExtras';

import { stickerMeaning } from '../../../data/chatStickers';
import { getResidentArtwork } from './residentArtwork';
import { QQProfile, QQHistory } from './QQSupportingViews';
import {
  formatChatTime,
  getChatMessageLayout,
  isFollowingLatest,
  shouldSendChatOnEnter,
  type ChatScrollPosition,
} from './chatInteraction';

export const CONTACT_MESSAGE_MAX_LENGTH = 800;
type PublicNpcConversation = NonNullable<FunctionReturnType<typeof api.messages.npcConversation>>;
type ChatMessage = Omit<
  FunctionReturnType<typeof api.campusNpcChats.listMessages>[number],
  '_id' | 'author'
> & { _id: string; author: string };

function getContactRoster(universityId: string) {
  const descriptions = getActiveCampusNpcs(universityId);
  return descriptions;
}

function ResidentContactsPanel({
  onStudents,
  worldId,
  universityId,
  currentProfile,
  campusIdentityArgs,
  npcViews,
  npcRosterStatus,
  interaction,
  selectedContactRole,
  setSelectedContactRole,
  observedConversationId,
  onStopObserving,
  onApproachNpc,
  onOpenGoldie,
  onCancelApproach,
  onClose,
  onConversationEnded,
}: {
  onStudents: () => void;
  worldId: Id<'worlds'>;
  universityId: string;
  currentProfile?: Doc<'studentProfiles'> | null;
  campusIdentityArgs: CampusIdentityArgs;
  npcViews: readonly CampusNpcView[];
  npcRosterStatus: 'loading' | 'ready' | 'error';
  interaction: NpcInteractionState;
  selectedContactRole: CampusNpcRole;
  setSelectedContactRole: (role: CampusNpcRole) => void;
  observedConversationId?: string;
  onStopObserving?: () => void;
  onApproachNpc: (npc: CampusNpcView) => void;
  onOpenGoldie?: () => void;
  onCancelApproach?: () => void;
  onClose: () => void;
  onConversationEnded: () => void;
}) {
  const { t, i18n } = useTranslation();
  const language = normalizeGameShellLanguage(i18n.resolvedLanguage);
  const [notebookOpen, setNotebookOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [ending, setEnding] = useState(false);
  const endingRef = useRef(false);
  const [endError, setEndError] = useState('');
  const [detailMode, setDetailMode] = useState<'profile' | 'history'>('profile');
  const [mobileView, setMobileView] = useState<'list' | 'chat' | 'character'>(
    observedConversationId || interaction.kind !== 'idle' ? 'chat' : 'list',
  );
  const scrollPositions = useRef(new Map<string, ChatScrollPosition>());
  const [viewport, setViewport] = useState({
    height: window.innerHeight,
    top: 0,
    left: 0,
    width: window.innerWidth,
  });

  const lastVisibleSessionId = useRef<string | null>(null);
  const contactRoster = getContactRoster(universityId);

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const update = () =>
      setViewport({
        height: viewport.height,
        top: viewport.offsetTop,
        left: viewport.offsetLeft,
        width: viewport.width,
      });
    update();
    viewport.addEventListener('resize', update);
    viewport.addEventListener('scroll', update);
    window.addEventListener('resize', update);
    return () => {
      viewport.removeEventListener('resize', update);
      viewport.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, []);

  useEffect(() => {
    if (interaction.kind === 'approaching') setMobileView('chat');
  }, [interaction.kind]);

  useEffect(() => {
    setDetailMode('profile');
    setProfileOpen(false);
    setHistoryOpen(false);
    setNotebookOpen(false);
    setConfirmEnd(false);
  }, [selectedContactRole]);

  const selectedContact =
    contactRoster.find((contact) => contact.role === selectedContactRole) ?? contactRoster[0];
  useEffect(() => {
    if (!contactRoster.some((contact) => contact.role === selectedContactRole)) {
      setDetailMode('profile');
      setSelectedContactRole(contactRoster[0].role);
    }
  }, [contactRoster, selectedContactRole, setSelectedContactRole]);
  const selectedNpcView = npcViews.find((npc) => npc.role === selectedContact.role);
  const watching = Boolean(observedConversationId);
  const publicConversation = useQuery(
    api.messages.npcConversation,
    observedConversationId
      ? { worldId, conversationId: observedConversationId, ...campusIdentityArgs }
      : 'skip',
  );
  const privateSession = useQuery(
    api.campusNpcChats.latestSessionForNpc,
    currentProfile && !watching
      ? {
          worldId,
          universityId,
          npcRole: selectedContact.role,
          ...campusIdentityArgs,
        }
      : 'skip',
  );
  const endPrivateSession = useMutation(api.campusNpcChats.endSession);

  const activePrivateSession = privateSession?.status === 'active' ? privateSession : null;
  const endedPrivateSession = privateSession?.status === 'ended' ? privateSession : null;
  useEffect(() => {
    // Arrival reopens this modal after the map has finished approaching. Show
    // the new conversation on mobile; the roster Back button still works.
    if (activePrivateSession?._id) setMobileView((view) => (view === 'character' ? view : 'chat'));
  }, [activePrivateSession?._id]);
  const privateSessionLoading = Boolean(
    currentProfile && !watching && privateSession === undefined,
  );
  const publicConversationLoading = watching && publicConversation === undefined;
  const isApproachingSelected =
    interaction.kind === 'approaching' && interaction.npc.role === selectedContact.role;
  const canInvite = Boolean(currentProfile && selectedNpcView && !isApproachingSelected);
  const showActiveConversation = Boolean(activePrivateSession);
  const isGoldieContact = !watching && selectedContact.role === GOLDIE_NPC_ROLE;
  useGoldieReady(
    'meet',
    isGoldieContact && npcRosterStatus === 'ready' && !privateSessionLoading,
    isGoldieContact ? 'npc-start' : 'campus-life-officer',
  );
  useGoldieReady(
    'npcReply',
    isGoldieContact && Boolean(activePrivateSession),
    isGoldieContact ? (activePrivateSession ? 'npc-composer' : 'npc-start') : 'campus-life-officer',
  );
  useGoldieReady(
    'endChat',
    isGoldieContact && !privateSessionLoading,
    isGoldieContact ? 'npc-end' : 'campus-life-officer',
  );

  useGoldieEvent(isGoldieContact && activePrivateSession ? { type: 'npc_opened' } : null);
  const showPreviousConversation =
    !showActiveConversation &&
    !isApproachingSelected &&
    !(interaction.kind === 'failed' && interaction.npc.role === selectedContact.role) &&
    detailMode === 'history' &&
    Boolean(endedPrivateSession);
  const sourcePrivateSessionId = privateSession?._id;

  const messages = useQuery(
    api.campusNpcChats.listMessages,
    sourcePrivateSessionId ? { sessionId: sourcePrivateSessionId, ...campusIdentityArgs } : 'skip',
  );
  const chatMessages: ChatMessage[] | undefined = publicConversation
    ? publicConversation.messages.map((message) => ({
        ...message,
        turnId: undefined,
        emotion: undefined,
        stickerId: undefined,
        searchResult: undefined,
      }))
    : messages;
  const latestMessage = chatMessages?.at(-1);
  const showcaseNpcMessages = useMemo(
    () =>
      activePrivateSession && sourcePrivateSessionId === activePrivateSession._id
        ? messages?.filter((message) => message.author === 'npc')
        : undefined,
    [activePrivateSession?._id, sourcePrivateSessionId, messages],
  );

  useEffect(() => {
    if (showActiveConversation && activePrivateSession?._id) {
      lastVisibleSessionId.current = activePrivateSession._id;
    }
  }, [activePrivateSession?._id, showActiveConversation]);

  useEffect(() => {
    if (
      !showActiveConversation &&
      endedPrivateSession?._id &&
      endedPrivateSession._id === lastVisibleSessionId.current
    ) {
      setDetailMode('history');
    }
  }, [endedPrivateSession?._id, showActiveConversation]);

  function onStartConversation() {
    if (!currentProfile || !selectedNpcView) return;
    onApproachNpc(selectedNpcView);
  }

  async function onLeaveConversation() {
    if (!activePrivateSession || endingRef.current) return;
    endingRef.current = true;
    setEnding(true);
    setEndError('');
    try {
      await endPrivateSession({ sessionId: activePrivateSession._id, ...campusIdentityArgs });
      setConfirmEnd(false);
      setDetailMode('history');
      onConversationEnded();
    } catch {
      setEndError(t('gameShell.contacts.conversationActionFailed'));
    } finally {
      endingRef.current = false;
      setEnding(false);
    }
  }
  const panelStyle = {
    '--qq-viewport-height': `${viewport.height}px`,
    '--qq-viewport-top': `${viewport.top}px`,
    '--qq-viewport-left': `${viewport.left}px`,
    '--qq-viewport-width': `${viewport.width}px`,
  } as CSSProperties;
  const notebookAvailable = Boolean(privateSession && currentProfile && !watching);
  const failedApproach =
    interaction.kind === 'failed' && interaction.npc.role === selectedContact.role
      ? interaction
      : null;

  return (
    <Modal
      title={t('gameShell.contacts.title')}
      titleContent={
        <>
          <span className="qq-desktop-title">{t('gameShell.contacts.title')}</span>
          <span className="qq-mobile-title">
            {mobileView === 'list'
              ? t('gameShell.contacts.title')
              : mobileView === 'character'
                ? language === 'zh'
                  ? `${selectedContact.name}的形象`
                  : `${selectedContact.name}'s look`
                : language === 'zh'
                  ? `与${selectedContact.name}聊天`
                  : `Chat with ${selectedContact.name}`}
          </span>
        </>
      }
      headerLeading={
        mobileView !== 'list' && (
          <button
            type="button"
            className="qq-mobile-back"
            data-testid="webgame-contact-back-list"
            onClick={() => setMobileView(mobileView === 'character' ? 'chat' : 'list')}
          >
            <ArrowLeft size={19} />
            <span>
              {mobileView === 'character'
                ? language === 'zh'
                  ? '返回聊天'
                  : 'Back to chat'
                : t('gameShell.contacts.title')}
            </span>
          </button>
        )
      }
      dialogClassName="qq-contacts-dialog contacts-shell-dialog"
      overlayClassName="qq-contacts-overlay contacts-shell-overlay"
      onClose={onClose}
      wide
      testId="webgame-modal-contacts"
      panelClassName="ttown-contacts-modal contacts-shell"
      bodyClassName="ttown-contacts-body"
      panelStyle={panelStyle}
    >
      <div className="ttown-contacts-content">
        {npcRosterStatus === 'error' && (
          <p
            className="m-0 border-[3px] border-[#8b1e1e] bg-[#fff0bd] p-2 text-[#8b1e1e]"
            role="alert"
            data-testid="webgame-contact-roster-error"
          >
            {t('gameShell.contacts.npcLoadFailed')}
          </p>
        )}
        <div className="ttown-contacts-layout" data-mobile-view={mobileView} lang={language}>
          <div className="contacts-roster-column">
            <ContactsSections
              students={false}
              onChange={(students) => {
                if (students) onStudents();
              }}
              en={language === 'en'}
            />
            <div
              className="webgame-contact-roster ttown-pixel-scroll"
              aria-label={t('gameShell.contacts.title')}
            >
              {onOpenGoldie && (
                <button type="button" className="goldie-contact" onClick={onOpenGoldie}>
                  <GoldiePortrait />
                  <span>
                    <b>{language === 'en' ? 'Goldie' : '小金'}</b>
                    <small>
                      {language === 'en'
                        ? 'Campus guide · Review orientation'
                        : '校园引导员 · 复习新手教程'}
                    </small>
                  </span>
                </button>
              )}
              {contactRoster.map((contact) => {
                const roleCopy = getGovernanceNpcDisplayCopy(contact.role, language);

                return (
                  <button
                    key={contact.role}
                    data-goldie-target={
                      contact.role === 'resident:jiahao' ? 'resident-contact' : undefined
                    }
                    type="button"
                    onClick={() => {
                      onStopObserving?.();
                      if (
                        interaction.kind === 'approaching' &&
                        interaction.npc.role !== contact.role
                      )
                        onCancelApproach?.();
                      setSelectedContactRole(contact.role);
                      setMobileView('chat');
                    }}
                    aria-pressed={contact.role === selectedContact.role}
                    className={`webgame-contact-roster-item grid min-h-[64px] min-w-[168px] grid-cols-[48px_minmax(0,1fr)] items-center gap-2 border-[3px] border-[#24140d] p-2 text-left text-xs font-black outline-none focus-visible:ring-4 focus-visible:ring-[#dca82a] lg:min-w-0 ${
                      contact.role === selectedContact.role ? 'bg-[#fff0bd]' : 'bg-[#fff9dc]'
                    }`}
                  >
                    <ResidentFace role={contact.role} name={contact.name} />
                    <span className="min-w-0 [overflow-wrap:anywhere]">
                      <b className="block text-sm leading-tight">{contact.name}</b>
                      <span className="text-[#65412a]">{roleCopy.label}</span>
                      {contact.role === selectedContact.role && latestMessage && (
                        <span className="ttown-contact-preview">
                          {latestMessage.stickerId &&
                          latestMessage.text === stickerMeaning(latestMessage.stickerId)
                            ? language === 'zh'
                              ? '[贴纸]'
                              : '[Sticker]'
                            : latestMessage.text}
                        </span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="webgame-contact-detail flex h-[min(58dvh,560px)] min-h-0 min-w-0 flex-col overflow-hidden border-[4px] border-[#24140d] bg-[#fff9dc] p-3 text-xs font-black lg:h-full">
            {!showActiveConversation && !showPreviousConversation && !publicConversation && (
              <div className="ttown-chat-view">
                <ChatHeader
                  language={language}
                  contact={selectedContact}
                  onShowCharacter={() => setMobileView('character')}
                  onAbout={() => setProfileOpen(true)}
                />
                <div className="qq-before-chat">
                  {privateSessionLoading || publicConversationLoading ? (
                    <p role="status" data-testid="webgame-contact-session-loading">
                      {t('gameShell.contacts.loadingMessages')}
                    </p>
                  ) : isApproachingSelected ? (
                    <div className="qq-before-group" role="status">
                      <p>
                        {language === 'zh'
                          ? `正在走向${selectedContact.name}…`
                          : `Approaching ${selectedContact.name}…`}
                      </p>
                      <button
                        className="qq-button"
                        onClick={onCancelApproach}
                        data-testid="webgame-contact-cancel-approach"
                      >
                        {language === 'zh' ? '取消' : 'Cancel'}
                      </button>
                    </div>
                  ) : (
                    <div className="qq-before-group">
                      <Chats size={48} aria-hidden="true" className="qq-before-icon" />
                      <h2>
                        {watching
                          ? language === 'zh'
                            ? '这段对话暂时无法查看。'
                            : 'This conversation is unavailable.'
                          : language === 'zh'
                            ? `和${selectedContact.name}聊聊吧。`
                            : `Say hello to ${selectedContact.name}.`}
                      </h2>
                      <p className="qq-before-description">
                        {language === 'zh' ? (
                          <>
                            开始对话后，
                            <br className="qq-before-break" />
                            聊天记录会显示在这里。
                          </>
                        ) : (
                          'Your messages will appear here after you start chatting.'
                        )}
                      </p>
                      {failedApproach && (
                        <p role="alert" className="qq-inline-error">
                          {failedApproach.message}
                        </p>
                      )}
                      <button
                        className="qq-button qq-button-primary"
                        onClick={onStartConversation}
                        disabled={!canInvite}
                        data-testid="webgame-contact-start"
                        data-goldie-target="npc-start"
                      >
                        {failedApproach
                          ? language === 'zh'
                            ? '重试'
                            : 'Retry'
                          : language === 'zh'
                            ? '开始聊天'
                            : 'Start chatting'}
                      </button>
                      {endedPrivateSession && (
                        <button
                          className="qq-text-link"
                          onClick={() => setHistoryOpen(true)}
                          data-testid="webgame-contact-view-history"
                        >
                          {language === 'zh' ? '查看上次对话' : 'View previous chat'}
                        </button>
                      )}
                      {!currentProfile && <p>{t('gameShell.contacts.needCampus')}</p>}
                      {!selectedNpcView && (
                        <p>
                          {t(
                            npcRosterStatus === 'ready'
                              ? 'gameShell.contacts.npcUnavailable'
                              : 'gameShell.contacts.npcLoading',
                          )}
                        </p>
                      )}
                    </div>
                  )}
                </div>
                <IdleComposer
                  language={language}
                  onNotebook={() => setNotebookOpen(true)}
                  onHistory={() => setHistoryOpen(true)}
                  notebookAvailable={notebookAvailable}
                  historyAvailable={Boolean(endedPrivateSession)}
                />
              </div>
            )}
            {((!privateSessionLoading && (showActiveConversation || showPreviousConversation)) ||
              publicConversation) && (
              <TtownMessages
                key={observedConversationId ?? sourcePrivateSessionId}
                t={t}
                language={language}
                universityId={universityId}
                session={
                  showActiveConversation && activePrivateSession
                    ? { kind: 'active', doc: activePrivateSession }
                    : showPreviousConversation && endedPrivateSession
                      ? { kind: 'archived', doc: endedPrivateSession }
                      : null
                }
                currentProfile={currentProfile}
                contact={selectedContact}
                campusIdentityArgs={campusIdentityArgs}
                publicConversation={publicConversation ?? undefined}
                inConversationWithMe={Boolean(showActiveConversation)}
                mode={watching ? 'public' : showActiveConversation ? 'active' : 'history'}
                onLeaveConversation={() => {
                  setEndError('');
                  setConfirmEnd(true);
                }}
                onAbout={() => setProfileOpen(true)}
                onNotebook={() => setNotebookOpen(true)}
                onHistory={() => setHistoryOpen(true)}
                onBackToProfile={onStartConversation}
                messages={chatMessages}
                scrollPositions={scrollPositions.current}
                detailVisible={mobileView === 'chat'}
                onShowCharacter={() => setMobileView('character')}
              />
            )}
          </div>
          <ResidentShowcase
            key={selectedContact.role}
            privateSession={
              activePrivateSession?.targetPlayerId && !watching
                ? {
                    id: activePrivateSession._id,
                    worldId: activePrivateSession.worldId,
                    targetPlayerId: activePrivateSession.targetPlayerId,
                  }
                : undefined
            }
            npcMessages={showcaseNpcMessages}
            livePrivateReplies={!watching && !historyOpen}
            role={selectedContact.role}
            name={selectedContact.name}
            description={getGovernanceNpcDisplayCopy(selectedContact.role, language).label}
            language={language}
            onBack={() => setMobileView('chat')}
          />
        </div>
      </div>
      {privateSession && currentProfile && !watching && (
        <PrivateNpcNotebook
          key={selectedContact.role}
          sessionId={privateSession._id}
          language={language}
          identity={campusIdentityArgs}
          name={selectedContact.name}
          role={selectedContact.role}
          panelStyle={panelStyle}
          open={notebookOpen}
          onOpenChange={setNotebookOpen}
          hideTrigger
        />
      )}
      {profileOpen && (
        <QQProfile
          contact={selectedContact}
          language={language}
          panelStyle={panelStyle}
          onClose={() => setProfileOpen(false)}
        />
      )}
      {historyOpen && (
        <QQHistory
          contact={selectedContact}
          language={language}
          panelStyle={panelStyle}
          messages={chatMessages}
          onClose={() => setHistoryOpen(false)}
        />
      )}
      {confirmEnd && (
        <Modal
          title={language === 'zh' ? '结束对话' : 'End conversation'}
          onClose={() => {
            if (!ending) setConfirmEnd(false);
          }}
          panelClassName="qq-supporting-modal qq-end-confirm"
          dialogClassName="qq-confirm-dialog"
          overlayClassName="qq-supporting-overlay"
          testId="webgame-end-confirm"
        >
          <p>
            {language === 'zh'
              ? `确定结束与${selectedContact.name}的聊天吗？`
              : `End your conversation with ${selectedContact.name}?`}
          </p>
          <p className="qq-support-description">
            {language === 'zh'
              ? '关闭聊天窗口不会结束对话。聊天记录会保留。'
              : 'Closing this window does not end the conversation. Your transcript stays available.'}
          </p>
          {endError && (
            <p role="alert" className="qq-inline-error">
              {endError}
            </p>
          )}
          <div className="qq-support-footer">
            <button className="qq-button" disabled={ending} onClick={() => setConfirmEnd(false)}>
              {language === 'zh' ? '继续聊天' : 'Keep chatting'}
            </button>
            <button
              className="qq-button qq-button-danger"
              disabled={ending}
              data-testid="webgame-confirm-end"
              onClick={() => void onLeaveConversation()}
            >
              {ending
                ? language === 'zh'
                  ? '结束中…'
                  : 'Ending…'
                : language === 'zh'
                  ? '结束对话'
                  : 'End conversation'}
            </button>
          </div>
        </Modal>
      )}
    </Modal>
  );
}

function ChatActions({
  language,
  label,
  onAction,
  testId,
  onAbout,
}: {
  language: GameShellLanguage;
  label: string;
  onAction?: () => void;
  testId: string;
  onAbout: () => void;
}) {
  const profileLabel = language === 'zh' ? '人物资料' : 'About this resident';
  const ActionIcon =
    testId === 'webgame-contact-end'
      ? SignOut
      : label === '私聊' || label === 'Chat privately'
        ? ChatCircle
        : ArrowClockwise;
  return (
    <div className="qq-header-action-icons">
      <button
        className="ttown-chat-icon-button"
        type="button"
        onClick={onAbout}
        aria-label={profileLabel}
        title={profileLabel}
        data-testid="webgame-contact-profile"
      >
        <User size={20} aria-hidden="true" />
      </button>
      {onAction && (
        <button
          className="ttown-chat-icon-button"
          type="button"
          data-testid={testId}
          data-goldie-target={testId === 'webgame-contact-end' ? 'npc-end' : undefined}
          onClick={onAction}
          aria-label={label}
          title={label}
        >
          <ActionIcon size={20} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

function TtownMessages({
  t,
  language,
  universityId,
  session,
  currentProfile,
  contact,
  campusIdentityArgs,
  inConversationWithMe,
  mode,
  onLeaveConversation,
  onBackToProfile,
  scrollPositions,
  detailVisible,
  messages,
  publicConversation,
  onShowCharacter,
  onAbout,
  onNotebook,
  onHistory,
}: {
  t: ReturnType<typeof useTranslation>['t'];
  language: GameShellLanguage;
  universityId: string;
  session:
    | { kind: 'active'; doc: CampusNpcChatSessionView }
    | { kind: 'archived'; doc: CampusNpcChatSessionView }
    | null;
  currentProfile?: Doc<'studentProfiles'> | null;
  contact: CampusNpcDescription;
  campusIdentityArgs: CampusIdentityArgs;
  inConversationWithMe: boolean;
  mode: 'active' | 'history' | 'public';
  onShowCharacter: () => void;
  onAbout: () => void;
  onNotebook: () => void;
  onHistory: () => void;

  onLeaveConversation: () => void;
  onBackToProfile: () => void;
  scrollPositions: Map<string, ChatScrollPosition>;
  detailVisible: boolean;
  messages: ChatMessage[] | undefined;
  publicConversation?: PublicNpcConversation;
}) {
  const lastMessageId = messages?.at(-1)?._id;
  const lastAuthor = messages?.at(-1)?.author;
  const messageListRef = useRef<HTMLDivElement>(null);
  const followLatest = useRef(true);
  const [showLatest, setShowLatest] = useState(false);
  const restored = useRef(false);
  const lastVisibleMessageId = useRef<string>();
  const sessionId = session?.doc._id;
  const transcriptId = publicConversation ? `public:${publicConversation.id}` : sessionId;
  const typingNpc = publicConversation?.participants.find(
    (participant) => participant.playerId === publicConversation.typingPlayerId,
  );

  useLayoutEffect(() => {
    const list = messageListRef.current;
    if (!list || !list.clientHeight || messages === undefined || !transcriptId) return;
    if (!restored.current) {
      const previous = scrollPositions.get(transcriptId);
      followLatest.current = previous?.following ?? true;
      list.scrollTop = previous && !previous.following ? previous.top : list.scrollHeight;
      restored.current = true;
    } else if (
      followLatest.current ||
      (lastMessageId !== lastVisibleMessageId.current && lastAuthor === 'student')
    ) {
      list.scrollTop = list.scrollHeight;
    }
    lastVisibleMessageId.current = lastMessageId;
    setShowLatest(!isFollowingLatest(list));
  }, [
    lastMessageId,
    lastAuthor,
    messages === undefined,
    detailVisible,
    transcriptId,
    typingNpc?.playerId,
    scrollPositions,
  ]);
  useEffect(() => {
    const list = messageListRef.current;
    if (!list) return;
    const observer = new ResizeObserver(() => {
      if (!list.clientHeight) return;
      if (followLatest.current) list.scrollTop = list.scrollHeight;
      setShowLatest(!isFollowingLatest(list));
    });
    observer.observe(list);
    return () => observer.disconnect();
  }, []);
  const hasRealReply =
    contact.role === GOLDIE_NPC_ROLE &&
    messages?.some((m) => m.author === 'student') &&
    messages.some((m) => m.author === 'npc');
  useGoldieEvent(
    hasRealReply && session ? { type: 'npc_replied', sessionId: session.doc._id } : null,
  );
  useGoldieEvent(
    hasRealReply && session?.kind === 'archived'
      ? { type: 'chat_ended', sessionId: session.doc._id }
      : null,
  );

  return (
    <div className="ttown-chat-view min-w-0">
      <ChatHeader
        language={language}
        contact={contact}
        onShowCharacter={onShowCharacter}
        onAbout={onAbout}
        actionLabel={
          mode === 'public'
            ? language === 'zh'
              ? '私聊'
              : 'Chat privately'
            : mode === 'history'
              ? language === 'zh'
                ? '重新开始聊天'
                : 'Start again'
              : t('gameShell.contacts.endConversation')
        }
        onAction={mode === 'active' ? onLeaveConversation : onBackToProfile}
        actionTestId={mode === 'active' ? 'webgame-contact-end' : 'webgame-contact-back-profile'}
        observedTitle={publicConversation?.participants
          .map((p) => getResidentDisplayName(p.role, p.name))
          .join(' · ')}
        observedStatus={
          publicConversation ? (language === 'zh' ? '旁听中' : 'Listening in') : undefined
        }
      />
      <div className="ttown-chat-transcript-frame">
        <div
          className="ttown-chat-transcript ttown-pixel-scroll"
          ref={messageListRef}
          onScroll={(event) => {
            const list = event.currentTarget;
            if (!list.clientHeight) return;
            followLatest.current = isFollowingLatest(list);
            setShowLatest(!followLatest.current);
            if (transcriptId)
              scrollPositions.set(transcriptId, {
                top: list.scrollTop,
                following: followLatest.current,
              });
          }}
          role="region"
          aria-label={contact.name}
          tabIndex={0}
          aria-live="polite"
          aria-busy={messages === undefined}
        >
          {messages === undefined && (
            <p className="m-0 text-[#65412a]" role="status">
              {t('gameShell.contacts.loadingMessages')}
            </p>
          )}
          {messages?.length === 0 && (
            <p className="m-0 text-center text-[#65412a]" role="status">
              {t('gameShell.contacts.emptyChat', { name: contact.name })}
            </p>
          )}
          {messages?.[0] && (
            <div className="ttown-chat-time-separator qq-mobile-date">
              <span>
                {formatChatTime(messages[0].createdAt, language).replace(/\s+\d{2}:\d{2}$/, '')}
              </span>
            </div>
          )}
          {messages?.map((message, index) => {
            const { continuation } = getChatMessageLayout(message, messages[index - 1]);
            const showTime =
              index > 0 &&
              new Date(message.createdAt).toDateString() !==
                new Date(messages[index - 1].createdAt).toDateString();

            const isMe = message.author === 'student';
            const speaker = publicConversation?.participants.find(
              (participant) => participant.playerId === message.author,
            );

            return (
              <Fragment key={message._id}>
                {showTime && (
                  <div className="ttown-chat-time-separator">
                    <time dateTime={new Date(message.createdAt).toISOString()}>
                      {formatChatTime(message.createdAt, language)}
                    </time>
                  </div>
                )}
                <div
                  data-testid="webgame-contact-message"
                  data-author={message.author}
                  data-side="left"
                  data-continuation={continuation}
                  className="ttown-chat-row"
                >
                  <div className="ttown-chat-message-group [overflow-wrap:anywhere]">
                    <div className="qq-message-meta" data-player={isMe}>
                      <strong>
                        {isMe
                          ? message.authorName || (language === 'zh' ? '我' : 'Me')
                          : getResidentDisplayName(
                              publicConversation ? speaker?.role : contact.role,
                              speaker?.name ?? message.authorName,
                            )}
                      </strong>
                      <time dateTime={new Date(message.createdAt).toISOString()}>
                        {new Date(message.createdAt).toLocaleTimeString(
                          language === 'zh' ? 'zh-CN' : 'en-GB',
                          { hour: '2-digit', minute: '2-digit', hour12: false },
                        )}
                      </time>
                    </div>
                    {message.text !== stickerMeaning(message.stickerId) && (
                      <p className="webgame-contact-message-bubble m-0 whitespace-pre-wrap">
                        <TypewriterText
                          text={message.text}
                          active={mode === 'active' && !isMe && message._id === lastMessageId}
                        />
                      </p>
                    )}
                    {message.stickerId && (
                      <ChatSticker id={message.stickerId} language={language} />
                    )}

                    {message.searchResult && (
                      <details className="ttown-chat-sources">
                        <summary
                          aria-label={
                            language === 'zh'
                              ? `查看 ${message.searchResult.sources.length} 条来源`
                              : `View ${message.searchResult.sources.length} sources`
                          }
                          title={
                            language === 'zh'
                              ? `来源（${message.searchResult.sources.length}）`
                              : `Sources (${message.searchResult.sources.length})`
                          }
                        >
                          <BookOpen size={18} aria-hidden="true" />
                        </summary>
                        <div className="ttown-chat-source-list grid gap-2">
                          <span className="font-semibold">
                            {language === 'zh'
                              ? `来源 · ${message.searchResult.sources.length}`
                              : `Sources · ${message.searchResult.sources.length}`}
                          </span>
                          {message.searchResult.sources.map((source) => (
                            <a
                              key={source.url}
                              href={source.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="underline underline-offset-2 focus-visible:outline focus-visible:outline-2"
                            >
                              {source.title}
                              {source.publishedAt ? ` · ${source.publishedAt}` : ''}
                            </a>
                          ))}
                          <span>
                            {language === 'zh' ? '查询于 ' : 'Checked '}
                            {new Date(message.searchResult.checkedAt).toLocaleString(
                              language === 'zh' ? 'zh-CN' : 'en-GB',
                            )}
                          </span>
                        </div>
                      </details>
                    )}
                  </div>
                </div>
              </Fragment>
            );
          })}
          {typingNpc && (
            <p className="ttown-chat-status" role="status">
              {language === 'zh' ? `${typingNpc.name} 正在说话…` : `${typingNpc.name} is speaking…`}
            </p>
          )}
        </div>
        {showLatest && (
          <button
            type="button"
            className="ttown-chat-latest"
            data-testid="webgame-chat-latest"
            onClick={() => {
              const list = messageListRef.current;
              if (list) {
                followLatest.current = true;
                list.scrollTop = list.scrollHeight;
                setShowLatest(false);
              }
            }}
          >
            {language === 'zh' ? '回到最新 ↓' : 'Latest messages ↓'}
          </button>
        )}
      </div>

      {session?.kind === 'active' && currentProfile && inConversationWithMe && (
        <TtownMessageComposer
          key={session.doc._id}
          session={session.doc}
          language={language}
          universityId={universityId}
          campusIdentityArgs={campusIdentityArgs}
          npcName={contact.name}
          onNotebook={onNotebook}
          onHistory={onHistory}
        />
      )}
      {session?.kind === 'archived' && (
        <div className="qq-archived-footer">
          <span>
            {language === 'zh'
              ? '这段聊天已结束，记录仅供查看。'
              : 'This conversation has ended. The transcript is read-only.'}
          </span>
          <div>
            <button className="qq-text-link" onClick={onHistory}>
              {language === 'zh' ? '聊天记录' : 'History'}
            </button>
            <button className="qq-button qq-button-primary" onClick={onBackToProfile}>
              {language === 'zh' ? '重新开始聊天' : 'Start again'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function TtownMessageComposer({
  session,
  language,
  universityId,
  campusIdentityArgs,
  npcName,
  onNotebook,
  onHistory,
}: {
  onNotebook: () => void;
  onHistory: () => void;
  npcName: string;
  session: CampusNpcChatSessionView;
  language: GameShellLanguage;
  universityId: string;
  campusIdentityArgs: CampusIdentityArgs;
}) {
  const { t, i18n } = useTranslation();
  const storageKey = `ttown:npc-chat-draft:${session._id}`;
  const [initialDraft] = useState(() => readStoredChatDraft(storageKey));
  const goldie = useGoldie();
  const [text, setText] = useState(initialDraft.text);
  const [stickerId, setStickerId] = useState<string | undefined>(initialDraft.stickerId);
  // Only preserve the old flag when resuming an already submitted request.
  const [legacySearch, setLegacySearch] = useState(
    Boolean(initialDraft.requestId && initialDraft.search),
  );
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const composing = useRef(false);
  const sendSequence = useRef(0);
  const cancelTurn = useMutation(api.campusNpcChats.cancelStudentTurn);
  const enhanced = universityId === 'thu_town';
  const zh = language === 'zh';
  const [requestId, setRequestId] = useState<string | null>(initialDraft.requestId);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [cancelled, setCancelled] = useState(false);
  const sendStudentMessage = useAction(api.campusNpcChats.sendStudentMessage);
  const disclosure = useQuery(api.townDaily.getChatDisclosure, campusIdentityArgs);
  const acknowledgeDisclosure = useMutation(api.townDaily.acknowledgeChatDisclosure);
  const [acknowledging, setAcknowledging] = useState(false);
  const needsDisclosure = Boolean(disclosure?.enabled && !disclosure.accepted);
  const disclosureBlocked = disclosure === undefined || needsDisclosure;

  const durableTurn = useQuery(
    api.campusNpcChats.getTurnForRequest,
    requestId ? { sessionId: session._id, requestId, ...campusIdentityArgs } : 'skip',
  );
  const indicator = usePrivateReplyIndicator(
    session.worldId,
    session.targetPlayerId,
    session.status === 'active',
  );
  const { begin: beginIndicator, finish: finishIndicator } = indicator;
  useEffect(() => {
    if (!requestId) return;
    if (durableTurn?.status === 'pending') beginIndicator(requestId);
    if (durableTurn?.status === 'completed') finishIndicator(requestId, true);
    if (durableTurn?.status === 'failed') finishIndicator(requestId, false);
  }, [requestId, durableTurn?.status, beginIndicator, finishIndicator]);
  const waitingForReply = durableTurn?.status === 'pending';
  const busy = sending || waitingForReply;
  const searching = durableTurn?.status === 'pending' && durableTurn.phase === 'searching';

  useEffect(() => {
    writeStoredChatDraft(storageKey, {
      text,
      requestId,
      stickerId,
      ...(legacySearch ? { search: true } : {}),
    });
  }, [requestId, storageKey, text, stickerId, legacySearch]);

  useLayoutEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    const resize = () => {
      const minimum = window.matchMedia('(min-width: 1024px)').matches ? 118 : 70;
      input.style.height = `${minimum}px`;
      input.style.height = `${Math.min(176, Math.max(minimum, input.scrollHeight + 4))}px`;
    };
    resize();
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, [text]);

  function clearSentDraft() {
    setText('');
    setStickerId(undefined);
    setLegacySearch(false);
    setRequestId(null);
    setSendError('');
    removeStoredChatDraft(storageKey);
  }

  useEffect(() => {
    if (durableTurn?.status === 'completed') {
      clearSentDraft();
    } else if (durableTurn?.status === 'failed') {
      setSendError(
        toUserFacingError(durableTurn.errorCode ? { code: durableTurn.errorCode } : undefined, {
          fallback: t('gameShell.contacts.messageSendFailed'),
          language: i18n.resolvedLanguage,
        }).message,
      );
    } else if (durableTurn?.status === 'pending') {
      setSendError('');
    }
  }, [durableTurn?.errorCode, durableTurn?.status, i18n.resolvedLanguage, storageKey, t]);

  async function sendMessage() {
    const trimmed = text.trim();
    if ((!trimmed && !stickerId) || busy || composing.current || disclosureBlocked) return;
    const sequence = ++sendSequence.current;
    const stableRequestId = requestId ?? createChatRequestId();
    beginIndicator(stableRequestId);
    setRequestId(stableRequestId);
    writeStoredChatDraft(storageKey, {
      text,
      requestId: stableRequestId,
      stickerId,
      ...(legacySearch ? { search: true } : {}),
    });
    setSending(true);
    setSendError('');
    setCancelled(false);
    try {
      const result = await sendStudentMessage({
        sessionId: session._id,
        requestId: stableRequestId,
        text: trimmed,
        ...(enhanced ? { stickerId, ...(legacySearch ? { search: true } : {}) } : {}),
        language,
        ...campusIdentityArgs,
      });
      if (sequence !== sendSequence.current) return;
      if (result.status === 'failed') {
        finishIndicator(stableRequestId, false);
        setSendError(
          toUserFacingError(result.errorCode ? { code: result.errorCode } : undefined, {
            fallback: t('gameShell.contacts.messageSendFailed'),
            language: i18n.resolvedLanguage,
          }).message,
        );
        return;
      }
      if (result.status === 'pending') return;
      finishIndicator(stableRequestId, true);
      clearSentDraft();
    } catch (error) {
      if (sequence !== sendSequence.current) return;
      finishIndicator(stableRequestId, false);
      setSendError(
        toUserFacingError(error, {
          fallback: t('gameShell.contacts.messageSendFailed'),
          language: i18n.resolvedLanguage,
        }).message,
      );
    } finally {
      if (sequence === sendSequence.current) setSending(false);
    }
  }

  function edited() {
    setRequestId(null);
    setLegacySearch(false);
    setCancelled(false);
    setSendError('');
  }

  return (
    <div
      className="ttown-chat-composer"
      data-testid="webgame-contact-composer"
      data-goldie-target="npc-composer"
    >
      {goldie?.active &&
        goldie.state?.stepId === 'npcReply' &&
        session.npcRole === GOLDIE_NPC_ROLE &&
        !busy && (
          <button
            type="button"
            className="goldie-text-button"
            data-testid="goldie-topic"
            onClick={() => {
              setText(
                language === 'en'
                  ? 'What do you enjoy doing around campus?'
                  : '你平时在校园里喜欢做些什么？',
              );
              edited();
              inputRef.current?.focus();
            }}
          >
            {language === 'en' ? 'Give me a topic' : '给我一个话题'}
          </button>
        )}
      {busy && (
        <div className="ttown-chat-status" role="status" aria-live="polite">
          <span>
            {searching
              ? zh
                ? '正在查资料…'
                : 'Checking sources…'
              : zh
                ? `${npcName} 正在输入…`
                : `${npcName} is typing…`}
          </span>
          {waitingForReply && requestId && (
            <button
              type="button"
              className="ttown-chat-link"
              onClick={() => {
                void cancelTurn({ sessionId: session._id, requestId, ...campusIdentityArgs })
                  .then(() => {
                    finishIndicator(requestId, false);
                    sendSequence.current += 1;
                    setSending(false);
                    setRequestId(null);
                    setLegacySearch(false);
                    setSendError('');
                    setCancelled(true);
                    requestAnimationFrame(() => inputRef.current?.focus());
                  })
                  .catch(() =>
                    setSendError(zh ? '暂时无法取消，请重试。' : 'Could not cancel. Please retry.'),
                  );
              }}
            >
              {zh ? '取消' : 'Cancel'}
            </button>
          )}
        </div>
      )}
      {cancelled && (
        <p className="m-0 text-xs text-[#65412a]" role="status">
          {zh ? '已取消。消息草稿已保留。' : 'Cancelled. Your draft is saved.'}
        </p>
      )}
      {stickerId && (
        <div className="ttown-chat-draft-sticker">
          <ChatSticker id={stickerId} language={language} compact />
          <button
            type="button"
            disabled={busy}
            className="ttown-chat-link text-xs"
            onClick={() => {
              setStickerId(undefined);
              edited();
            }}
          >
            {zh ? '移除贴纸' : 'Remove sticker'}
          </button>
        </div>
      )}
      <div className="qq-composer-toolbar">
        {enhanced && (
          <ChatExpressionPicker
            classic
            language={language}
            disabled={busy}
            onSticker={(id) => {
              setStickerId(id);
              edited();
              inputRef.current?.focus();
            }}
            onEmoji={(emoji) => {
              if (composing.current) return;
              const input = inputRef.current;
              const start = input?.selectionStart ?? text.length;
              const end = input?.selectionEnd ?? text.length;
              const next = text.slice(0, start) + emoji + text.slice(end);
              if (next.length > CONTACT_MESSAGE_MAX_LENGTH) return;
              setText(next);
              edited();
              requestAnimationFrame(() => {
                input?.focus();
                input?.setSelectionRange(start + emoji.length, start + emoji.length);
              });
            }}
          />
        )}
        <button type="button" onClick={onNotebook}>
          <ClipboardText size={20} />
          {zh ? '小本本' : 'Notebook'}
        </button>
        <button type="button" onClick={onHistory} data-testid="webgame-history-trigger">
          <Clock size={20} />
          <span className="qq-history-label-desktop">{zh ? '聊天记录' : 'History'}</span>
          <span className="qq-history-label-mobile">{zh ? '记录' : 'History'}</span>
        </button>
      </div>
      {needsDisclosure && (
        <div className="town-chat-disclosure" data-testid="town-chat-disclosure">
          <p>
            {zh
              ? '居民可能在夜谈中提起你接下来的聊天，也可能叫出你的游戏昵称。旧聊天和小本本不会作为素材；不会公开聊天原文或联系方式。'
              : 'Residents may retell future chats during Night Chat and mention your game nickname. Earlier chats and your notebook stay excluded; raw transcripts and contact details are not published.'}
          </p>
          <a
            href={`${import.meta.env.BASE_URL.replace(/\/?$/, '/')}beta-privacy.html`}
            target="_blank"
            rel="noreferrer"
          >
            {zh ? '隐私说明' : 'Privacy details'}
          </a>
          <button
            type="button"
            disabled={acknowledging}
            onClick={() => {
              void (async () => {
                if (!disclosure) return;
                setAcknowledging(true);
                try {
                  await acknowledgeDisclosure({
                    ...campusIdentityArgs,
                    version: disclosure.version,
                  });
                  setSendError('');
                } catch {
                  setSendError(zh ? '暂时无法保存，请重试。' : 'Could not save. Please try again.');
                } finally {
                  setAcknowledging(false);
                }
              })();
            }}
          >
            {acknowledging
              ? zh
                ? '保存中…'
                : 'Saving…'
              : zh
                ? '了解并继续'
                : 'Understand and continue'}
          </button>
        </div>
      )}
      <div className="ttown-chat-input-row">
        <textarea
          ref={inputRef}
          rows={3}
          aria-label={t('gameShell.contacts.messagePlaceholder')}
          onCompositionStart={() => {
            composing.current = true;
          }}
          onCompositionEnd={() => {
            composing.current = false;
          }}
          onKeyDown={(event) => {
            if (
              shouldSendChatOnEnter({
                key: event.key,
                shiftKey: event.shiftKey,
                isComposing: composing.current || event.nativeEvent.isComposing,
                keyCode: event.nativeEvent.keyCode,
                desktop: window.matchMedia(
                  '(min-width: 1024px) and (hover: hover) and (pointer: fine)',
                ).matches,
              })
            ) {
              event.preventDefault();
              void sendMessage();
            }
          }}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            edited();
          }}
          data-testid="webgame-contact-message-input"
          className="ttown-chat-input ttown-pixel-scroll"
          placeholder={t('gameShell.contacts.messagePlaceholder')}
          maxLength={CONTACT_MESSAGE_MAX_LENGTH}
          aria-describedby={`webgame-contact-message-count${sendError ? ' webgame-contact-send-error' : ''}`}
          disabled={busy}
        />
      </div>
      <div className="qq-composer-footer">
        <span className="qq-send-hint">
          {zh ? 'Enter 发送 · Shift + Enter 换行' : 'Enter to send · Shift + Enter for a new line'}
        </span>
        <span
          id="webgame-contact-message-count"
          data-testid="webgame-contact-message-count"
          className="qq-character-count"
        >
          {text.length} / {CONTACT_MESSAGE_MAX_LENGTH}
        </span>
        <PixelButton
          tone="blue"
          className="ttown-chat-send"
          onClick={() => {
            void sendMessage();
          }}
          disabled={(!text.trim() && !stickerId) || busy || disclosureBlocked}
          loading={busy}
          testId="webgame-contact-send"
        >
          {sendError ? (zh ? '重试' : 'Retry') : t('gameShell.contacts.sendMessage')}
        </PixelButton>
      </div>
      {sendError && (
        <p
          id="webgame-contact-send-error"
          data-testid="webgame-contact-send-error"
          className="ttown-chat-error"
          role="alert"
        >
          {sendError}
        </p>
      )}
    </div>
  );
}

function ChatHeader({
  language,
  contact,
  onShowCharacter,
  onAbout,
  actionLabel = '',
  onAction,
  actionTestId = '',
  observedTitle,
  observedStatus,
}: {
  language: GameShellLanguage;
  contact: CampusNpcDescription;
  onShowCharacter: () => void;
  onAbout: () => void;
  actionLabel?: string;
  onAction?: () => void;
  actionTestId?: string;
  observedTitle?: string;
  observedStatus?: string;
}) {
  const zh = language === 'zh';
  const caption =
    getResidentArtwork(contact.role)?.caption[language] ??
    getGovernanceNpcDisplayCopy(contact.role, language).label;
  return (
    <div className="ttown-chat-heading">
      <div className="ttown-chat-header">
        <div className="qq-chat-identity">
          <ResidentFace role={contact.role} name={contact.name} />
          <div>
            <b>{observedTitle ?? contact.name}</b>
            <span
              className="qq-header-signature"
              data-testid={observedStatus ? 'webgame-public-conversation-status' : undefined}
            >
              {observedStatus ?? caption}
            </span>
            <span className="qq-header-description">
              {observedStatus ?? getGovernanceNpcDisplayCopy(contact.role, language).label}
            </span>
          </div>
        </div>
        <div className="ttown-chat-header-actions">
          <button
            className="qq-mobile-showcase qq-raised"
            type="button"
            onClick={onShowCharacter}
            aria-label={zh ? '形象' : 'Character'}
            title={zh ? '形象' : 'Character'}
          >
            <ImageSquare size={20} aria-hidden="true" />
          </button>
          <ChatActions
            language={language}
            label={actionLabel}
            onAction={onAction}
            testId={actionTestId}
            onAbout={onAbout}
          />
        </div>
      </div>
    </div>
  );
}

function IdleComposer({
  language,
  onNotebook,
  onHistory,
  notebookAvailable,
  historyAvailable,
}: {
  language: GameShellLanguage;
  onNotebook: () => void;
  onHistory: () => void;
  notebookAvailable: boolean;
  historyAvailable: boolean;
}) {
  const zh = language === 'zh';
  const reason = zh ? '开始聊天后即可发送消息' : 'Start chatting to send messages';
  return (
    <div className="ttown-chat-composer qq-idle-composer">
      <div className="qq-composer-toolbar">
        <ChatExpressionPicker language={language} disabled onEmoji={() => {}} classic />
        <button
          type="button"
          disabled={!notebookAvailable}
          onClick={onNotebook}
          title={
            !notebookAvailable
              ? zh
                ? '开始一次私聊后即可使用小本本'
                : 'Start a private chat to use the notebook'
              : undefined
          }
        >
          <ClipboardText size={20} />
          {zh ? '小本本' : 'Notebook'}
        </button>
        <button
          type="button"
          onClick={onHistory}
          disabled={!historyAvailable}
          data-testid="webgame-history-trigger"
        >
          <Clock size={20} />
          {zh ? '聊天记录' : 'History'}
        </button>
      </div>
      <div className="ttown-chat-input-row">
        <textarea className="ttown-chat-input" disabled aria-label={reason} placeholder={reason} />
      </div>
      <div className="qq-composer-footer">
        <span className="qq-send-hint">
          {zh ? 'Enter 发送 · Shift + Enter 换行' : 'Enter to send · Shift + Enter for a new line'}
        </span>
        <span className="qq-character-count">0 / {CONTACT_MESSAGE_MAX_LENGTH}</span>
        <button className="qq-button qq-button-primary" disabled>
          {zh ? '发送' : 'Send'}
        </button>
      </div>
    </div>
  );
}

export function ContactsPanel(
  props: Omit<ComponentProps<typeof ResidentContactsPanel>, 'onStudents'> & {
    studentThreadId?: Id<'campusSocialThreads'>;
    studentDraft?: string;
    onDiscover?: () => void;
  },
) {
  const transferredDraft = useRef(props.studentDraft);
  const key = `ttown:contacts-section:${props.currentProfile?._id ?? ''}`;
  const [students, setStudents] = useState(() => {
    if (props.studentThreadId) return true;
    try {
      return localStorage.getItem(key) === 'students';
    } catch {
      return false;
    }
  });
  useEffect(() => {
    if (props.studentThreadId) setStudents(true);
  }, [props.studentThreadId]);
  useEffect(() => {
    if (props.interaction.kind !== 'idle' || props.observedConversationId) setStudents(false);
  }, [props.interaction.kind, props.observedConversationId]);
  const select = (value: boolean) => {
    setStudents(value);
    try {
      localStorage.setItem(key, value ? 'students' : 'residents');
    } catch {
      /* Optional preference. */
    }
  };
  return students && props.currentProfile ? (
    <StudentContactsPanel
      accountKey={props.currentProfile._id}
      identity={props.campusIdentityArgs}
      initialThreadId={props.studentThreadId}
      initialDraft={transferredDraft.current}
      onDraftConsumed={() => {
        transferredDraft.current = undefined;
      }}
      onResidents={() => select(false)}
      onDiscover={props.onDiscover}
      onClose={props.onClose}
    />
  ) : (
    <ResidentContactsPanel {...props} onStudents={() => select(true)} />
  );
}
