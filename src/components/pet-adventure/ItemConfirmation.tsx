import { useEffect, useRef, useState, type ReactNode } from 'react';

/** Native top-layer modal keeps the inventory inert and restores trigger focus. */
export function ItemConfirmation({
  title,
  image,
  name,
  actionLabel,
  children,
  error,
  language,
  onConfirm,
  onCancel,
}: {
  title: string;
  image: string;
  name: string;
  actionLabel: string;
  children: ReactNode;
  error: string;
  language: 'en' | 'zh';
  onConfirm: () => Promise<boolean | undefined>;
  onCancel: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef(document.activeElement as HTMLElement | null);
  const lock = useRef(false);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const zh = language === 'zh';
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    node.querySelector<HTMLButtonElement>('button')?.focus();
    return () => {
      node.close();
      trigger.current?.focus();
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      className="pet-item-confirmation"
      aria-labelledby="pet-confirm-title"
      aria-describedby="pet-confirm-description"
      aria-busy={pending}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key !== 'Tab') return;
        const buttons = [
          ...e.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'),
        ];
        const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
        e.preventDefault();
        buttons[(index + (e.shiftKey ? -1 : 1) + buttons.length) % buttons.length]?.focus();
      }}
      onCancel={(e) => {
        e.preventDefault();
        if (!lock.current) onCancel();
      }}
    >
      <h2 id="pet-confirm-title">{title}</h2>
      <div className="pet-confirm-item">
        <img src={image} alt="" />
        <strong>
          {name} <small>×1</small>
        </strong>
      </div>
      <div id="pet-confirm-description">{children}</div>
      {failed && (
        <p role="alert">
          {error ||
            (zh ? '操作未完成，请重试。' : 'The action could not be completed. Please try again.')}
        </p>
      )}
      <div className="pet-confirm-actions">
        <button
          type="button"
          className="pet-button pet-button--secondary"
          disabled={pending}
          onClick={onCancel}
        >
          {zh ? '取消' : 'Cancel'}
        </button>
        <button
          type="button"
          className="pet-button"
          disabled={pending}
          onClick={() => {
            void (async () => {
              if (lock.current) return;
              lock.current = true;
              setPending(true);
              setFailed(false);
              try {
                if (await onConfirm()) onCancel();
                else setFailed(true);
              } catch {
                setFailed(true);
              } finally {
                lock.current = false;
                setPending(false);
              }
            })();
          }}
        >
          {pending ? (zh ? '处理中…' : 'Processing…') : actionLabel}
        </button>
      </div>
    </dialog>
  );
}
