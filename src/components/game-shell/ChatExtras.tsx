import { Smiley, BookOpen, ArrowLeft, X } from '@phosphor-icons/react';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useMutation, useQuery } from 'convex/react';
import { api } from '../../../convex/_generated/api';
import type { Id } from '../../../convex/_generated/dataModel';
import {
  STUDENT_CHAT_STICKER_PACKS,
  STUDENT_CHAT_STICKERS,
  getChatSticker,
} from '../../../data/chatStickers';
import type { CampusIdentityArgs } from './campusIdentity';
import { Modal } from './shared';
import { ResidentFace } from './ResidentShowcase';
import { getGovernanceNpcDisplayCopy } from './copy';
import type { CSSProperties } from 'react';
import type { CampusNpcRole } from '../../../data/campusResidents';
import {
  PRIVATE_NOTEBOOK_LIMIT,
  notebookLength,
  notebookEditorText,
} from '../../../shared/privateNotebook';

const COMMON_EMOJI = [
  '😂',
  '🥹',
  '😊',
  '🤨',
  '😭',
  '😴',
  '🙃',
  '🥳',
  '🤔',
  '😅',
  '❤️',
  '🫶',
  '👍',
  '👏',
  '🎉',
  '✨',
  '🐟',
  '🍜',
  '☕',
  '🌱',
];
const CLASSIC_EMOJI = [
  '😁',
  '😄',
  '😂',
  '❤️',
  '🤔',
  '😮',
  '😉',
  '😊',
  '😭',
  '😠',
  '🎉',
  '👍',
  '😎',
  '😅',
  '😌',
  '😘',
];
const RECENT_KEY = 'ttown:recent-chat-emoji';
function readRecent(): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]');
    return Array.isArray(value)
      ? value
          .filter(
            (item): item is string =>
              typeof item === 'string' && [...COMMON_EMOJI, ...CLASSIC_EMOJI].includes(item),
          )
          .slice(0, 8)
      : [];
  } catch {
    return [];
  }
}
export function ChatSticker({
  id,
  language,
  compact = false,
}: {
  id: string;
  language: 'en' | 'zh';
  compact?: boolean;
}) {
  const sticker = getChatSticker(id);
  if (!sticker) return null;
  if (sticker.pack === 'panda') return <span data-chat-sticker={sticker.id} className="ttown-chat-sticker">[{sticker[language]}]</span>;
  const size = compact ? 64 : 96;
  return (
    <img
      src={`${import.meta.env.BASE_URL.replace(/\/$/, '')}/assets/chat-stickers/${sticker.id}.webp`}
      alt={sticker[language]}
      width={size}
      height={size}
      data-chat-sticker={sticker.id}
      className={`ttown-chat-sticker max-w-full ${compact ? 'ttown-chat-sticker--compact' : ''}`}
    />
  );
}
export function ChatExpressionPicker({
  language,
  disabled,
  onEmoji,
  onSticker,
  classic = false,
}: {
  language: 'en' | 'zh';
  classic?: boolean;
  disabled: boolean;
  onEmoji: (emoji: string) => void;
  onSticker?: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'emoji' | 'sticker'>('emoji');
  const [recent, setRecent] = useState(readRecent);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const [position, setPosition] = useState({ left: 0, bottom: 0, maxHeight: 320 });
  const zh = language === 'zh';
  useLayoutEffect(() => {
    if (!open) return;
    const update = () => {
      const trigger = triggerRef.current;
      if (!trigger) return;
      const rect = trigger.getBoundingClientRect();
      const modal = trigger.closest('.ttown-contacts-modal')?.getBoundingClientRect();
      const width = Math.min(classic ? 315 : 360, window.innerWidth - 24);
      setPosition({
        left: Math.max(20, Math.min(rect.left, window.innerWidth - width - 20)),
        bottom: Math.max(20, window.innerHeight - rect.top + 8),
        maxHeight: Math.max(140, Math.min(420, rect.top - (modal?.top ?? 0) - 76)),
      });
    };
    update();
    window.addEventListener('resize', update);
    window.visualViewport?.addEventListener('resize', update);
    return () => {
      window.removeEventListener('resize', update);
      window.visualViewport?.removeEventListener('resize', update);
    };
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (
        !panelRef.current?.contains(event.target as Node) &&
        !triggerRef.current?.contains(event.target as Node)
      )
        setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape, true);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape, true);
    };
  }, [open]);
  useEffect(() => {
    if (disabled) setOpen(false);
  }, [disabled]);
  function pickEmoji(emoji: string) {
    const next = [emoji, ...recent.filter((item) => item !== emoji)].slice(0, 8);
    setRecent(next);
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    } catch {
      /* optional preference */
    }
    onEmoji(emoji);
    setOpen(false);
  }
  return (
    <div>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={
          onSticker ? (zh ? '表情与贴纸' : 'Emoji and stickers') : zh ? '选择表情' : 'Choose emoji'
        }
        title={
          onSticker ? (zh ? '表情与贴纸' : 'Emoji and stickers') : zh ? '选择表情' : 'Choose emoji'
        }
        data-testid="webgame-expression-trigger"
        onClick={() => setOpen(!open)}
        className="ttown-expression-trigger"
      >
        <Smiley size={classic ? 27 : 20} aria-hidden="true" />
        {classic && <span>{zh ? '表情' : 'Emoji'}</span>}
      </button>
      {open &&
        !disabled &&
        createPortal(
          <div
            id={panelId}
            ref={panelRef}
            style={position}
            className={`ttown-chat-popover ttown-pixel-scroll grid gap-2 ${classic ? 'qq-expression-popover' : ''}`}
            data-testid="webgame-expression-picker"
            aria-label={zh ? '选择表情' : 'Choose an expression'}
          >
            <div className="flex gap-2">
              {classic && (
                <button
                  type="button"
                  className="qq-expression-close"
                  aria-label={zh ? '关闭表情' : 'Close expressions'}
                  onClick={() => {
                    setOpen(false);
                    triggerRef.current?.focus();
                  }}
                >
                  <X size={18} />
                </button>
              )}
              {(onSticker ? (['emoji', 'sticker'] as const) : (['emoji'] as const)).map((kind) => (
                <button
                  type="button"
                  key={kind}
                  aria-pressed={tab === kind}
                  className={`min-h-[44px] px-3 text-xs font-bold focus-visible:outline focus-visible:outline-2 ${tab === kind ? 'bg-[#fff0bd] text-[#24140d]' : 'text-[#65412a] hover:bg-[#f5e6bc]'}`}
                  onClick={() => setTab(kind)}
                >
                  {kind === 'emoji' ? (zh ? '表情' : 'Emoji') : zh ? '贴纸' : 'Stickers'}
                </button>
              ))}
            </div>
            {tab === 'emoji' ? (
              <>
                {recent.length > 0 && (
                  <>
                    <p className="m-0 text-xs text-[#65412a]">{zh ? '最近使用' : 'Recent'}</p>
                    <div className="flex flex-wrap">
                      {recent.map((emoji) => (
                        <button
                          type="button"
                          key={emoji}
                          className="min-h-[44px] min-w-[44px] text-2xl hover:bg-[#f5e6bc] focus-visible:outline focus-visible:outline-4 focus-visible:outline-[#9f67cc]"
                          onClick={() => pickEmoji(emoji)}
                          aria-label={`${zh ? '插入' : 'Insert'} ${emoji}`}
                        >
                          {emoji}
                        </button>
                      ))}
                    </div>
                  </>
                )}
                <div
                  className={
                    classic
                      ? 'qq-expression-grid grid grid-cols-4'
                      : 'grid grid-cols-5 sm:grid-cols-6'
                  }
                >
                  {(classic ? CLASSIC_EMOJI : COMMON_EMOJI).map((emoji) => (
                    <button
                      type="button"
                      key={emoji}
                      className="min-h-[44px] min-w-[44px] text-2xl hover:bg-[#f5e6bc] focus-visible:outline focus-visible:outline-4 focus-visible:outline-[#9f67cc]"
                      onClick={() => pickEmoji(emoji)}
                      aria-label={`${zh ? '插入' : 'Insert'} ${emoji}`}
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <div className="grid gap-3">
                {STUDENT_CHAT_STICKER_PACKS.map((pack) => (
                  <section key={pack.id} aria-label={pack[language]}>
                    <h3 className="m-0 mb-2 text-xs font-bold text-[#65412a]">{pack[language]}</h3>
                    <div className="grid grid-cols-4 gap-1">
                      {STUDENT_CHAT_STICKERS.filter((sticker) => sticker.pack === pack.id).map(
                        (sticker) => (
                          <button
                            type="button"
                            key={sticker.id}
                            aria-label={sticker[language]}
                            className="min-h-[44px] min-w-0 p-1 text-xs text-[#24140d] hover:bg-[#f5e6bc] focus-visible:outline focus-visible:outline-4 focus-visible:outline-[#9f67cc]"
                            onClick={() => {
                              onSticker?.(sticker.id);
                              setOpen(false);
                            }}
                          >
                            <ChatSticker id={sticker.id} language={language} compact />
                            <span>{sticker[language]}</span>
                          </button>
                        ),
                      )}
                    </div>
                  </section>
                ))}
              </div>
            )}
          </div>,
          triggerRef.current?.closest('.ttown-contacts-modal') ?? document.body,
        )}
    </div>
  );
}

export function PrivateNpcNotebook({
  sessionId,
  language,
  identity,
  open: controlledOpen,
  onOpenChange,
  hideTrigger = false,
  name,
  role,
  panelStyle,
}: {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  hideTrigger?: boolean;
  sessionId: Id<'campusNpcChatSessions'>;
  language: 'en' | 'zh';
  identity: CampusIdentityArgs;
  name?: string;
  role?: CampusNpcRole;
  panelStyle?: CSSProperties;
}) {
  const [localOpen, setLocalOpen] = useState(false);
  const open = controlledOpen ?? localOpen;
  const setOpen = onOpenChange ?? setLocalOpen;
  const memory = useQuery(
    api.campusNpcChats.getPrivateMemory,
    open ? { sessionId, ...identity } : 'skip',
  );
  const save = useMutation(api.campusNpcChats.savePrivateNotebook);
  const [text, setText] = useState('');
  const [baseline, setBaseline] = useState('');
  const initialized = useRef(false);
  const dirty = useRef(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const zh = language === 'zh';
  useEffect(() => {
    if (memory === undefined || dirty.current) return;
    const value = notebookEditorText(memory, language);
    setText(value);
    setBaseline(value);
    initialized.current = true;
  }, [memory, language]);
  async function persist() {
    if (busy || text === baseline || notebookLength(text) > PRIVATE_NOTEBOOK_LIMIT) return;
    setBusy(true);
    setStatus('');
    try {
      await save({ sessionId, text, ...identity });
      setBaseline(text);
      dirty.current = false;
      setStatus(zh ? '已保存' : 'Saved');
    } catch {
      setStatus(
        zh
          ? '保存失败，请重试。你的修改仍在这里。'
          : 'Could not save. Your edits are still here; please retry.',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      {!hideTrigger && (
        <button
          type="button"
          className="ttown-chat-icon-button"
          aria-label={zh ? '小本本' : 'Notebook'}
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          data-testid="webgame-notebook-trigger"
        >
          <BookOpen size={22} />
        </button>
      )}
      {open && (
        <Modal
          title={
            name ? (zh ? `小本本 · ${name}` : `Notebook · ${name}`) : zh ? '小本本' : 'Notebook'
          }
          onClose={() => setOpen(false)}
          dialogClassName="qq-supporting-dialog"
          overlayClassName="qq-supporting-overlay"
          panelClassName="qq-supporting-modal qq-notebook-modal"
          panelStyle={panelStyle}
          headerLeading={
            <button className="qq-support-back" onClick={() => setOpen(false)}>
              <ArrowLeft size={20} />
              {zh ? '返回聊天' : 'Back to chat'}
            </button>
          }
          testId="webgame-notebook"
        >
          <div className="qq-notebook-content">
            {name && (
              <div className="qq-support-identity">
                {role && <ResidentFace role={role} name={name} />}
                <div>
                  <b>{name}</b>
                  <span>
                    {role
                      ? getGovernanceNpcDisplayCopy(role, language).label
                      : zh
                        ? '只属于你们的小本本'
                        : 'Your private notebook'}
                  </span>
                </div>
              </div>
            )}
            <p className="qq-support-description">
              {zh
                ? '记下你想记住的事。仅用于私聊，不会公开。'
                : 'Private notes for this chat. Never published or used in Town Daily.'}
            </p>
            {memory === undefined && !initialized.current ? (
              <p role="status">{zh ? '正在打开…' : 'Opening…'}</p>
            ) : (
              <label className="qq-notebook-label">
                {zh ? '我的笔记' : 'My notes'}
                <textarea
                  data-testid="webgame-notebook-input"
                  value={text}
                  disabled={busy}
                  aria-describedby="qq-notebook-count"
                  onChange={(event) => {
                    const next = event.target.value;
                    if (notebookLength(next) > PRIVATE_NOTEBOOK_LIMIT) return;
                    dirty.current = next !== baseline;
                    setText(next);
                    setStatus('');
                  }}
                  placeholder={
                    zh
                      ? '记下想让他记住的事，或者下次想接着聊的话题…'
                      : 'Things to remember, or topics for next time…'
                  }
                />
              </label>
            )}
            <div className="qq-notebook-meta">
              <span role="status">{status}</span>
              <span id="qq-notebook-count">
                {notebookLength(text)} / {PRIVATE_NOTEBOOK_LIMIT}
              </span>
            </div>
            <div className="qq-support-footer">
              <button className="qq-button" onClick={() => setOpen(false)}>
                {zh ? '返回聊天' : 'Back to chat'}
              </button>
              <button
                className="qq-button qq-button-primary"
                data-testid="webgame-notebook-save"
                disabled={busy || !initialized.current || text === baseline}
                onClick={() => void persist()}
              >
                {busy ? (zh ? '保存中…' : 'Saving…') : zh ? '保存' : 'Save'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
