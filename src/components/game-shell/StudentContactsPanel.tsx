import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useMutation, usePaginatedQuery, useQuery } from 'convex/react';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, ChatCircle, DotsThree, PaperPlaneTilt } from '@phosphor-icons/react';
import { api } from '../../../convex/_generated/api';
import type { Id } from '../../../convex/_generated/dataModel';
import type { SignalResponse } from '../../../shared/signalDiscovery';
import { SIGNAL_MESSAGE_MAX } from '../../../shared/signalDiscovery';
import { Modal } from './shared';
import { PlayerPortrait } from './CharacterPortrait';
import type { CampusIdentityArgs } from './campusIdentity';
import {
  SignalSafetyDialog,
  signalError,
  type SignalSafetyAction,
  type SignalTarget,
} from './SignalStationView';
import './studentContacts.css';
import './contactTheme.css';

export function ContactsSections({
  students,
  onChange,
  en,
}: {
  students: boolean;
  onChange: (students: boolean) => void;
  en: boolean;
}) {
  return (
    <nav className="student-contact-sections" aria-label={en ? 'Contact groups' : '通讯录分组'}>
      <button aria-pressed={students} onClick={() => onChange(true)}>
        {en ? 'Students' : '同学'}
      </button>
      <button aria-pressed={!students} onClick={() => onChange(false)}>
        {en ? 'Residents' : '居民'}
      </button>
    </nav>
  );
}
export function StudentContactsPanel({
  accountKey,
  identity,
  initialThreadId,
  initialDraft,
  onDraftConsumed,
  onResidents,
  onDiscover,
  onClose,
}: {
  accountKey: string;
  identity: CampusIdentityArgs;
  initialThreadId?: Id<'campusSocialThreads'>;
  initialDraft?: string;
  onDraftConsumed?: () => void;
  onResidents: () => void;
  onDiscover?: () => void;
  onClose: () => void;
}) {
  const { i18n } = useTranslation();
  const en = i18n.resolvedLanguage?.startsWith('en') ?? false;
  const contacts = useQuery(api.campusDiscovery.contacts, identity);
  const [selectedId, setSelectedId] = useState(initialThreadId);
  const selected = contacts?.find((c) => c.threadId === selectedId);
  const [safety, setSafety] = useState<SignalTarget | null>(null);
  const block = useMutation(api.campusSocial.blockSocialUser);
  const report = useMutation(api.campusSocial.reportSocialContent);
  async function onSafety(target: SignalTarget, action: SignalSafetyAction) {
    if (action === 'block') {
      await block({ ...identity, ...target });
      setSelectedId(undefined);
    } else await report({ ...identity, ...target, reason: action });
  }
  useEffect(() => {
    setSelectedId(initialThreadId);
  }, [initialThreadId]);
  return (
    <>
      <Modal
        title={en ? 'Contacts' : '通讯录'}
        onClose={onClose}
        wide
        testId="webgame-modal-contacts"
        dialogClassName="student-contacts-dialog contacts-shell-dialog"
        overlayClassName="contacts-shell-overlay"
        panelClassName="ttown-contacts-modal student-contacts-modal contacts-shell"
        bodyClassName="student-contacts-body"
      >
        <div className="student-contacts-layout" data-chat-open={Boolean(selected)}>
          <div className="contacts-roster-column">
            <ContactsSections
              students
              onChange={(students) => {
                if (!students) onResidents();
              }}
              en={en}
            />
            <aside className="student-contact-list">
              <h2>{en ? 'My connections' : '认识的同学'}</h2>
              {contacts === undefined ? (
                <p>{en ? 'Loading…' : '加载中…'}</p>
              ) : contacts.length === 0 ? (
                <div className="student-no-contacts">
                  <ChatCircle size={38} />
                  <p>
                    {en
                      ? 'Accepted connections appear here.'
                      : '在信号台认识的同学，接受后会出现在这里。'}
                  </p>
                  <button className="signal-button" onClick={onDiscover}>
                    {en ? 'Open Signal Station' : '去信号台看看'}
                  </button>
                </div>
              ) : (
                contacts.map((c) => (
                  <button
                    className="student-contact-row"
                    aria-pressed={c.threadId === selectedId}
                    key={c.threadId}
                    onClick={() => setSelectedId(c.threadId)}
                  >
                    <PlayerPortrait portraitPresetId={c.profile.portraitPresetId} portraitUrl={c.profile.portraitUrl} characterKey={c.profile.avatar} name={c.profile.nickname} />
                    <span className="student-contact-summary">
                      <strong>{c.profile.nickname}</strong>
                      <small>{c.latestMessage ?? c.profile.universityName}</small>
                    </span>
                    {c.unread && (
                      <span className="student-unread" aria-label={en ? 'Unread' : '未读'} />
                    )}
                  </button>
                ))
              )}
            </aside>
          </div>
          <section className="student-chat-pane">
            {selected ? (
              <StudentThread
                key={`${accountKey}:${selected.threadId}`}
                contact={selected}
                identity={identity}
                accountKey={accountKey}
                initialDraft={selected.threadId === initialThreadId ? initialDraft : undefined}
                onDraftConsumed={onDraftConsumed}
                en={en}
                onBack={() => setSelectedId(undefined)}
                onSafety={setSafety}
              />
            ) : (
              <div className="student-chat-empty">
                <ChatCircle size={52} />
                <p>{en ? 'Choose a student to start chatting.' : '选择一位同学，开始聊天吧。'}</p>
                {selectedId && contacts && (
                  <p>{en ? 'This connection is no longer available.' : '这段联系暂时不可用。'}</p>
                )}
              </div>
            )}
          </section>
        </div>
      </Modal>
      {safety && (
        <SignalSafetyDialog
          target={safety}
          onClose={() => setSafety(null)}
          onAction={onSafety}
          en={en}
        />
      )}
    </>
  );
}
function StudentThread({
  contact,
  identity,
  accountKey,
  initialDraft,
  onDraftConsumed,
  en,
  onBack,
  onSafety,
}: {
  contact: SignalResponse;
  identity: CampusIdentityArgs;
  accountKey: string;
  initialDraft?: string;
  onDraftConsumed?: () => void;
  en: boolean;
  onBack: () => void;
  onSafety: (target: SignalTarget) => void;
}) {
  const history = usePaginatedQuery(
    api.campusDiscovery.messages,
    { ...identity, threadId: contact.threadId },
    { initialNumItems: 30 },
  );
  const send = useMutation(api.campusDiscovery.sendMessage);
  const markRead = useMutation(api.campusDiscovery.markRead);
  const key = `ttown:student-chat:v3:${accountKey}:${contact.threadId}`;
  const [draft, setDraft] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? 'null') as {
        text?: unknown;
        requestId?: unknown;
      } | null;
      if (!initialDraft && typeof saved?.text === 'string' && typeof saved?.requestId === 'string')
        return saved as { text: string; requestId: string };
    } catch {
      /* Restore only valid drafts. */
    }
    return { text: initialDraft ?? '', requestId: crypto.randomUUID() };
  });
  useEffect(() => {
    onDraftConsumed?.();
  }, []);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [error, setError] = useState('');
  const scroller = useRef<HTMLDivElement>(null);
  const nearBottom = useRef(true);
  const oldHeight = useRef<number | null>(null);
  const newest = history.results[0];
  const lastSeen = useRef(0);
  useEffect(() => {
    try {
      if (draft.text) localStorage.setItem(key, JSON.stringify(draft));
      else localStorage.removeItem(key);
    } catch {
      /* Browser storage can be disabled. */
    }
  }, [draft, key]);
  useEffect(() => {
    const read = () => {
      if (!newest || newest.createdAt <= lastSeen.current || document.visibilityState !== 'visible')
        return;
      lastSeen.current = newest.createdAt;
      void markRead({ ...identity, threadId: contact.threadId, through: newest.createdAt }).catch(
        () => {
          lastSeen.current = 0;
        },
      );
    };
    read();
    document.addEventListener('visibilitychange', read);
    return () => document.removeEventListener('visibilitychange', read);
  }, [newest?.messageId, contact.threadId, markRead, identity]);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    if (oldHeight.current !== null && history.status !== 'LoadingMore') {
      el.scrollTop += el.scrollHeight - oldHeight.current;
      oldHeight.current = null;
    } else if (nearBottom.current || newest?.fromMe) el.scrollTop = el.scrollHeight;
  }, [history.results.length, history.status, newest?.messageId]);
  async function submit() {
    if (busyRef.current || !draft.text.trim()) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    try {
      await send({
        ...identity,
        threadId: contact.threadId,
        body: draft.text,
        requestId: draft.requestId,
      });
      setDraft({ text: '', requestId: crypto.randomUUID() });
      nearBottom.current = true;
    } catch (e) {
      setError(signalError(e, en));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }
  return (
    <>
      <header className="student-chat-header">
        <button
          className="student-back"
          onClick={onBack}
          aria-label={en ? 'Back to students' : '返回同学列表'}
        >
          <ArrowLeft size={24} />
        </button>
        <PlayerPortrait portraitPresetId={contact.profile.portraitPresetId} portraitUrl={contact.profile.portraitUrl} characterKey={contact.profile.avatar} name={contact.profile.nickname} />
        <div>
          <h2>{contact.profile.nickname}</h2>
          <p>{contact.profile.universityName}</p>
        </div>
        <button
          aria-label={en ? 'More actions' : '更多操作'}
          onClick={() => onSafety({ threadId: contact.threadId })}
        >
          <DotsThree size={28} />
        </button>
      </header>
      <div
        className="student-chat-messages"
        ref={scroller}
        onScroll={() => {
          const el = scroller.current;
          if (el) nearBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 100;
        }}
      >
        {history.status === 'LoadingFirstPage' && <p>{en ? 'Loading…' : '加载中…'}</p>}
        {(history.status === 'CanLoadMore' || history.status === 'LoadingMore') && (
          <button
            className="student-older"
            disabled={history.status === 'LoadingMore'}
            onClick={() => {
              oldHeight.current = scroller.current?.scrollHeight ?? 0;
              history.loadMore(30);
            }}
          >
            {en ? 'Earlier messages' : '查看更早的消息'}
          </button>
        )}
        {history.results.length === 0 && history.status !== 'LoadingFirstPage' && (
          <p className="student-chat-start">
            {en ? 'You’re connected. Say hello!' : '你们已经认识啦，打个招呼吧。'}
          </p>
        )}
        {[...history.results].reverse().map((m) => (
          <article className="student-message" data-mine={m.fromMe} key={m.messageId}>
            <div>
              <time>
                {new Date(m.createdAt).toLocaleTimeString(en ? 'en' : 'zh-CN', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </time>
              <p>{m.body}</p>
            </div>
            {!m.fromMe && (
              <button
                aria-label={en ? 'Report message' : '举报消息'}
                onClick={() => onSafety({ messageId: m.messageId })}
              >
                <DotsThree size={20} />
              </button>
            )}
          </article>
        ))}
      </div>
      {error && (
        <p role="alert" className="student-chat-error">
          {error}
        </p>
      )}
      <form
        className="student-chat-composer"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <textarea
          aria-label={en ? 'Message' : '消息'}
          placeholder={en ? 'Write a message…' : '输入消息…'}
          maxLength={SIGNAL_MESSAGE_MAX}
          value={draft.text}
          disabled={busy}
          onChange={(e) => setDraft({ text: e.target.value, requestId: crypto.randomUUID() })}
          onKeyDown={(e) => {
            if (
              e.key === 'Enter' &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing &&
              e.keyCode !== 229
            ) {
              e.preventDefault();
              void submit();
            }
          }}
        />
        <button
          disabled={busy || !draft.text.trim()}
          className="signal-button signal-button--primary"
          aria-label={en ? 'Send message' : '发送消息'}
        >
          <PaperPlaneTilt size={23} />
          {en ? 'Send' : '发送'}
        </button>
      </form>
    </>
  );
}
