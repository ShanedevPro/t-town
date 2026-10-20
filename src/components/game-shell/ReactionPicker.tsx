import { useEffect, useRef, useState } from 'react';
import { useConvex } from 'convex/react';
import { useTranslation } from 'react-i18next';
import { reactionKinds, reactionEmojis, type ReactionKind } from '../../../data/characterReactions';
import { type Id } from '../../../convex/_generated/dataModel';
import { type GameId } from '../../../convex/aiTown/ids';
import { type CampusIdentityArgs } from '../../../convex/campus/identity';
import { sendInputForOutcome } from '../../hooks/sendInput';

export function ReactionPicker({
  engineId,
  playerId,
  identityArgs,
  onLocalReact,
}: {
  engineId: Id<'engines'>;
  playerId: GameId<'players'>;
  identityArgs: CampusIdentityArgs;
  onLocalReact?: (kind: ReactionKind) => void;
}) {
  const convex = useConvex();
  const { i18n } = useTranslation();
  const zh = i18n.resolvedLanguage?.startsWith('zh');
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  const labels: Record<ReactionKind, string> = zh
    ? { love: '喜欢', happy: '开心', attention: '注意' }
    : { love: 'Love', happy: 'Happy', attention: 'Attention' };
  async function react(kind: ReactionKind) {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      if (onLocalReact) {
        onLocalReact(kind);
      } else {
        const result = await sendInputForOutcome(
          convex,
          engineId,
          'react',
          { playerId, kind },
          10000,
          identityArgs,
        );
        if (result.outcome.status !== 'completed') throw new Error('reaction_failed');
      }
      setMessage(zh ? `已发送：${labels[kind]}` : `Sent: ${labels[kind]}`);
      setOpen(false);
      timer.current = setTimeout(() => setBusy(false), 2000);
    } catch {
      setBusy(false);
      setMessage(zh ? '暂时无法发送，请稍后重试。' : 'Could not react. Try again shortly.');
    }
  }
  return (
    <div
      className="pointer-events-auto relative"
      data-testid="reaction-picker"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) {
          setOpen(false);
          trigger.current?.focus();
          event.stopPropagation();
        }
      }}
    >
      <button
        ref={trigger}
        type="button"
        aria-expanded={open}
        disabled={busy}
        onClick={() => setOpen(!open)}
        className="min-h-[44px] border-[3px] border-[#24140d] bg-[#fff9dc] px-3 font-bold shadow-sm disabled:opacity-60"
      >
        😊 {zh ? '表情' : 'React'}
      </button>
      {open && (
        <div
          role="group"
          aria-label={zh ? '选择表情' : 'Choose a reaction'}
          className="absolute bottom-full right-0 mb-2 flex gap-1 border-[3px] border-[#24140d] bg-[#fff9dc] p-2"
        >
          {reactionKinds.map((kind) => (
            <button
              key={kind}
              type="button"
              disabled={busy}
              aria-label={labels[kind]}
              title={labels[kind]}
              onClick={() => void react(kind)}
              className="min-h-[44px] min-w-[44px] text-2xl focus-visible:outline focus-visible:outline-2"
            >
              {reactionEmojis[kind]}
            </button>
          ))}
        </div>
      )}
      <span role="status" className="sr-only">
        {message}
      </span>
      {message.includes('Could not') || message.includes('无法') ? (
        <p role="alert" className="max-w-48 bg-[#fff9dc] p-2 text-xs">
          {message}
        </p>
      ) : null}
    </div>
  );
}
