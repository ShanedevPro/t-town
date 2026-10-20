import { ButtonHTMLAttributes, CSSProperties, ReactNode, useEffect, useId, useRef } from 'react';
import ReactModal from 'react-modal';
import { useTranslation } from 'react-i18next';
import { GameId } from '../../../convex/aiTown/ids';

export type Tone =
  | 'amber'
  | 'green'
  | 'blue'
  | 'purple'
  | 'rank'
  | 'red'
  | 'burgundy'
  | 'paper'
  | 'neutral'
  | 'wood';
export type ModalName =
  | 'issues'
  | 'contacts'
  | 'socialSquare'
  | 'forum'
  | 'townDaily'
  | 'council'
  | 'campusOverview'
  | 'bulletin'
  | 'pet'
  | 'sponsors'
  | 'settings'
  | 'help'
  | 'admin'
  | 'menu'
  | null;
export type IconName =
  | 'menu'
  | 'sun'
  | 'moon'
  | 'sunset'
  | 'chat'
  | 'signal'
  | 'issue'
  | 'council'
  | 'status'
  | 'rank'
  | 'bulletin'
  | 'settings'
  | 'newspaper'
  | 'play'
  | 'save'
  | 'help'
  | 'logout'
  | 'privacy'
  | 'delete'
  | 'pet';
export type SelectPlayer = (element?: { kind: 'player'; id: GameId<'players'> }) => void;

const toneClass: Record<Tone, string> = {
  amber: 'bg-[#dca82a] text-[#24140d]',
  green: 'bg-[#2f7d4f] text-white',
  blue: 'bg-[#2d6f91] text-white',
  purple: 'bg-[#5c4b8a] text-white',
  rank: 'bg-[#6c4a1f] text-[#fff0bd]',
  red: 'bg-[#a34036] text-white',
  burgundy: 'bg-[#84384a] text-[#fff9dc]',
  paper: 'bg-[#fff9dc] text-[#24140d]',
  neutral: 'bg-[#6b5843] text-white',
  wood: 'bg-[#7c4728] text-white',
};

export function Icon({ name, className = 'h-5 w-5' }: { name: IconName; className?: string }) {
  const props = {
    viewBox: '0 0 24 24',
    className,
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2,
    strokeLinecap: 'square' as const,
    strokeLinejoin: 'miter' as const,
    shapeRendering: 'crispEdges' as const,
    'aria-hidden': true,
  };
  const fillProps = { fill: 'currentColor', stroke: 'none' };

  if (name === 'menu')
    return (
      <svg {...props}>
        <path d="M4 7h16M4 12h16M4 17h16" strokeWidth="3" />
      </svg>
    );
  if (name === 'sun')
    return (
      <svg {...props}>
        <path {...fillProps} d="M10 10h4v4h-4v-4Z" />
        <path d="M12 3v3M12 18v3M3 12h3M18 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2" />
      </svg>
    );
  if (name === 'moon')
    return (
      <svg {...props}>
        <path
          d="M15 3H9v3H6v3H3v6h3v3h3v3h6v-3h3v-3h3v-3h-6V9h-3V6h3V3Z"
          fill="currentColor"
          stroke="none"
        />
      </svg>
    );
  if (name === 'sunset')
    return (
      <svg {...props}>
        <path d="M3 17h18M5 21h14M8 17v-5h8v5M12 3v3M3 9l3 2M21 9l-3 2" />
      </svg>
    );
  if (name === 'chat')
    return (
      <svg {...props}>
        <path {...fillProps} d="M4 5h16v11H10l-4 4v-4H4V5Z" opacity=".25" />
        <path d="M4 5h16v11H10l-4 4v-4H4V5Z" />
        <path d="M8 9h8M8 12h5" />
      </svg>
    );
  if (name === 'signal')
    return (
      <svg {...props}>
        <path d="M12 3v12" strokeWidth="3" />
        <path d="M7 7h10v7H7V7Z" />
        <path d="M5 20h14M9 20v-3h6v3" />
        <path d="M4 5l2 1M20 5l-2 1M4 13l2-1M20 13l-2-1" />
      </svg>
    );
  if (name === 'issue')
    return (
      <svg {...props}>
        <path {...fillProps} d="M6 6h13v14H6V6Z" opacity=".24" />
        <path d="M6 6h13v14H6V6Z" />
        <path d="M9 10h7M9 14h6M10 3h5v4h-5V3Z" />
      </svg>
    );
  if (name === 'council')
    return (
      <svg {...props}>
        <path {...fillProps} d="M7 9h10v7H7V9Z" opacity=".25" />
        <path d="M7 9h10v7H7V9Z" />
        <path d="M4 19h16M8 6h2v2H8V6ZM14 6h2v2h-2V6ZM5 12h2v2H5v-2ZM17 12h2v2h-2v-2Z" />
      </svg>
    );
  if (name === 'status')
    return (
      <svg {...props}>
        <path {...fillProps} d="M6 4h12v6c0 5-2 8-6 10-4-2-6-5-6-10V4Z" opacity=".22" />
        <path d="M6 4h12v6c0 5-2 8-6 10-4-2-6-5-6-10V4Z" />
        <path d="M9 14v-3M12 15V8M15 13v-4" />
      </svg>
    );
  if (name === 'rank')
    return (
      <svg {...props}>
        <path {...fillProps} d="M8 4h8v6a4 4 0 0 1-8 0V4Z" opacity=".28" />
        <path d="M8 4h8v6a4 4 0 0 1-8 0V4Z" />
        <path d="M8 6H5v3a3 3 0 0 0 3 3M16 6h3v3a3 3 0 0 1-3 3M12 14v3M8 20h8" />
      </svg>
    );
  if (name === 'bulletin')
    return (
      <svg {...props}>
        <path d="M5 6h14v11H5V6Z" />
        <path d="M8 10h8M8 13h5M8 6V4M16 6V4M7 20h10" />
      </svg>
    );
  if (name === 'newspaper')
    return (
      <svg {...props}>
        <path d="M5 4h15v16H5V4ZM5 8H2v12h3M8 7h9M8 17h9" />
        <path {...fillProps} d="M8 10h4v4H8zM14 10h3v2h-3zM14 13h3v2h-3z" />
      </svg>
    );
  if (name === 'pet')
    return (
      <svg {...props}>
        <path
          {...fillProps}
          d="M8 11H5V8h3v3Zm6-5h-4V3h4v3Zm5 5h-3V8h3v3Zm-2 7H7v-4h2v-2h6v2h2v4Z"
        />
      </svg>
    );
  if (name === 'privacy')
    return (
      <svg {...props}>
        <path d="M5 10h14v11H5V10ZM8 10V6h2V3h4v3h2v4M12 14v3" />
      </svg>
    );
  if (name === 'delete')
    return (
      <svg {...props}>
        <path d="M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7" />
      </svg>
    );
  if (name === 'settings')
    return (
      <svg {...props}>
        <path d="M12 4v3M12 17v3M4 12h3M17 12h3M6.5 6.5l2 2M15.5 15.5l2 2M17.5 6.5l-2 2M8.5 15.5l-2 2" />
        <path d="M9 9h6v6H9V9Z" />
      </svg>
    );
  if (name === 'play')
    return (
      <svg {...props}>
        <path {...fillProps} d="M7 5v14l11-7L7 5Z" />
      </svg>
    );
  if (name === 'save')
    return (
      <svg {...props}>
        <path d="M5 4h13l1 1v15H5V4Z" />
        <path d="M8 4v6h8V4M8 16h8" />
      </svg>
    );
  if (name === 'help')
    return (
      <svg {...props}>
        <path d="M6 6h12v12H6V6Z" />
        <path d="M10 10c0-2 4-2 4 0 0 1-2 2-2 3M12 16h.01" />
      </svg>
    );
  if (name === 'logout')
    return (
      <svg {...props}>
        <path d="M4 4h9v16H4V4Z" />
        <path d="M8 12h10M15 8l4 4-4 4" />
      </svg>
    );

  return (
    <svg {...props}>
      <path d="M6 6h12v12H6V6Z" />
    </svg>
  );
}

export function BrandMark({ townName }: { townName: string }) {
  return (
    <span
      className="inline-flex shrink-0 items-end text-2xl font-black leading-none tracking-[0.01em] text-[#fff9dc] sm:text-3xl"
      style={{
        textShadow:
          '3px 0 0 #24140d,-3px 0 0 #24140d,0 3px 0 #24140d,0 -3px 0 #24140d,2px 2px 0 #24140d',
      }}
    >
      {townName}
    </span>
  );
}

export function Badge({
  icon,
  tone = 'paper',
  size = 'md',
  children,
}: {
  icon?: IconName;
  tone?: Tone;
  size?: 'sm' | 'md' | 'lg';
  children?: ReactNode;
}) {
  const box = size === 'lg' ? 'h-12 w-12' : size === 'sm' ? 'h-8 w-8' : 'h-10 w-10';
  const iconSize = size === 'lg' ? 'h-7 w-7' : 'h-5 w-5';

  return (
    <span
      className={`grid shrink-0 place-items-center border-[3px] border-[#24140d] text-xs font-black shadow-[inset_2px_2px_0_rgba(255,255,255,.28),inset_-2px_-2px_0_rgba(36,20,13,.28)] ${box} ${toneClass[tone]}`}
    >
      {children ?? (icon ? <Icon name={icon} className={iconSize} /> : null)}
    </span>
  );
}

export function PixelButton({
  children,
  tone = 'paper',
  className = '',
  disabled,
  loading = false,
  testId,
  type = 'button',
  ...buttonProps
}: {
  children: ReactNode;
  tone?: Tone;
  className?: string;
  loading?: boolean;
  testId?: string;
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className' | 'children'>) {
  const isDisabled = Boolean(disabled || loading);

  return (
    <button
      {...buttonProps}
      type={type}
      data-testid={testId}
      disabled={isDisabled}
      data-tone={tone}
      aria-busy={loading || undefined}
      data-loading={loading ? 'true' : undefined}
      className={`webgame-pixel-button inline-flex min-h-[44px] items-center justify-center gap-2 border-4 border-[#24140d] px-3 py-2 text-xs font-black shadow-[inset_3px_3px_0_rgba(255,255,255,.32),inset_-3px_-3px_0_rgba(36,20,13,.28)] outline-none transition-[filter,transform] focus-visible:ring-4 focus-visible:ring-[#fff0bd] focus-visible:ring-offset-2 focus-visible:ring-offset-[#24140d] active:translate-x-0.5 active:translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-50 ${toneClass[tone]} ${className}`}
    >
      {children}
    </button>
  );
}

export function ModalGroupTabs({
  label,
  active,
  tabs,
  onSelect,
}: {
  label: string;
  active: Exclude<ModalName, null>;
  tabs: Array<{ modal: Exclude<ModalName, null>; label: string; testId?: string }>;
  onSelect: (modal: ModalName) => void;
}) {
  return (
    <nav
      aria-label={label}
      className="mb-3 grid grid-cols-2 gap-1 border-[3px] border-[#24140d] bg-[#7c4728] p-1"
    >
      {tabs.map((tab) => (
        <button
          key={tab.modal}
          type="button"
          data-testid={tab.testId}
          aria-current={active === tab.modal ? 'page' : undefined}
          onClick={() => onSelect(tab.modal)}
          className={`min-h-10 border-[3px] border-[#24140d] px-3 py-2 text-xs font-black outline-none focus-visible:ring-4 focus-visible:ring-[#fff0bd] ${
            active === tab.modal
              ? 'bg-[#dca82a] text-[#24140d] shadow-[inset_2px_2px_0_#fff0bd]'
              : 'bg-[#fff9dc] text-[#65412a] hover:bg-[#fff0bd]'
          }`}
        >
          {tab.label}
        </button>
      ))}
    </nav>
  );
}

export function Pill({ children, tone = 'paper' }: { children: ReactNode; tone?: Tone }) {
  return (
    <span
      data-ui="pill"
      data-tone={tone}
      className={`inline-flex items-center gap-1 border-[3px] border-[#24140d] px-2 py-1 text-[11px] font-black ${toneClass[tone]}`}
    >
      {children}
    </span>
  );
}

export function Progress({
  value,
  tone = 'green',
  label,
}: {
  value: number;
  tone?: 'green' | 'red' | 'blue';
  label?: string;
}) {
  const color = tone === 'red' ? 'bg-[#a34036]' : tone === 'blue' ? 'bg-[#2d6f91]' : 'bg-[#2f7d4f]';
  const normalizedValue = Math.max(0, Math.min(100, value));

  return (
    <div
      className="h-3 border-[3px] border-[#24140d] bg-[#c7985d]"
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={normalizedValue}
    >
      <div className={`${color} h-full`} style={{ width: `${normalizedValue}%` }} />
    </div>
  );
}

export function Modal({
  closeIcon,
  dismissible = true,
  footer,
  title,
  children,
  onClose,
  wide = false,
  size,
  headerActions,
  headerBadge,
  headerLeading,
  titleContent,
  dialogClassName = '',
  overlayClassName = '',
  bodyClassName = '',
  panelClassName = '',
  panelStyle,
  scrollResetKey,
  testId,
}: {
  title: string;
  closeIcon?: ReactNode;
  dismissible?: boolean;
  footer?: ReactNode;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
  size?: 'default' | 'wide' | 'immersive';
  headerActions?: ReactNode;
  headerBadge?: ReactNode;
  headerLeading?: ReactNode;
  titleContent?: ReactNode;
  dialogClassName?: string;
  overlayClassName?: string;
  bodyClassName?: string;
  panelClassName?: string;
  panelStyle?: CSSProperties;
  scrollResetKey?: string;
  testId?: string;
}) {
  const { t } = useTranslation();
  const titleId = useId();
  const closePanel = () => {
    if (!dismissible) return;
    onClose();
  };
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const scrollBodyRef = useRef<HTMLDivElement>(null);
  const appElement =
    typeof document === 'undefined' ? undefined : (document.getElementById('root') ?? undefined);

  useEffect(() => {
    if (!appElement) return;

    const previousAriaHidden = appElement.getAttribute('aria-hidden');
    appElement.setAttribute('aria-hidden', 'true');

    return () => {
      if (previousAriaHidden === null) {
        appElement.removeAttribute('aria-hidden');
      } else {
        appElement.setAttribute('aria-hidden', previousAriaHidden);
      }
    };
  }, [appElement]);

  useEffect(() => {
    scrollBodyRef.current?.scrollTo({ top: 0, behavior: 'auto' });
  }, [scrollResetKey]);

  const resolvedSize = size ?? (wide ? 'wide' : 'default');
  const widthClass =
    resolvedSize === 'immersive'
      ? 'max-w-[1024px]'
      : resolvedSize === 'wide'
        ? 'max-w-[1120px]'
        : 'max-w-[760px]';

  return (
    <ReactModal
      isOpen
      ariaHideApp={false}
      role="dialog"
      aria={{ labelledby: titleId, modal: true }}
      onAfterOpen={() =>
        (dismissible ? closeButtonRef.current : scrollBodyRef.current)?.focus({
          preventScroll: true,
        })
      }
      onAfterClose={() =>
        requestAnimationFrame(() => {
          // A nested dialog can remove its trigger (for example, a sent greeting).
          // Preserve a valid restored target; otherwise keep keyboard focus in the
          // remaining dialog so Escape and Tab still work.
          if (document.activeElement !== document.body) return;
          const dialogs = document.querySelectorAll<HTMLElement>(
            '[role="dialog"][aria-modal="true"]',
          );
          const parent = dialogs.item(dialogs.length - 1);
          parent
            ?.querySelector<HTMLElement>('button:not(:disabled), [tabindex="0"]')
            ?.focus({ preventScroll: true });
        })
      }
      onRequestClose={closePanel}
      shouldCloseOnEsc={dismissible}
      shouldCloseOnOverlayClick={false}
      shouldReturnFocusAfterClose
      preventScroll
      bodyOpenClassName="ttown-modal-open"
      htmlOpenClassName="ttown-modal-open"
      style={panelStyle ? { content: panelStyle } : undefined}
      overlayClassName={`ttown-modal-overlay fixed inset-0 z-50 grid place-items-center p-3 sm:p-4 ${overlayClassName} ${
        resolvedSize === 'immersive' ? 'bg-black/20' : 'bg-black/50'
      }`}
      className={`ttown-dialog-layout ${dialogClassName} ${widthClass} w-full outline-none`}
      testId={testId}
    >
      <section
        data-goldie-panel
        className={`webgame-panel-surface ttown-dialog-window flex min-h-0 w-full flex-col overflow-hidden border-[3px] border-[#24140d] bg-[#f8dfad] shadow-[4px_5px_0_#3d2417] ${panelClassName}`}
      >
        <div className="ttown-dialog-header flex min-h-[56px] shrink-0 items-center justify-between gap-3 border-b-2 border-[#24140d] bg-[#7c4728] px-4 py-2 text-white">
          {headerLeading}
          <b id={titleId} className="min-w-0 [text-shadow:2px_2px_0_#24140d]">
            {titleContent ?? title}
          </b>
          {headerBadge}
          {headerActions && <div className="min-w-0 flex-1">{headerActions}</div>}
          {dismissible && (
            <button
              ref={closeButtonRef}
              onClick={closePanel}
              type="button"
              aria-label={t('gameShell.modal.close', { title })}
              data-testid="webgame-modal-close"
              className="grid min-h-[44px] min-w-[44px] shrink-0 place-items-center border-[3px] border-[#24140d] bg-[#a34036] px-2 py-1 font-black outline-none focus-visible:ring-4 focus-visible:ring-[#fff0bd]"
            >
              {closeIcon ?? <span aria-hidden="true">x</span>}
            </button>
          )}
        </div>
        <div
          ref={scrollBodyRef}
          className={`ttown-modal-scroll min-h-0 flex-1 overflow-auto overscroll-contain p-3 ${bodyClassName}`}
          tabIndex={0}
        >
          {children}
        </div>
        {footer}
      </section>
    </ReactModal>
  );
}

export function Info({ title, text }: { title: string; text: ReactNode }) {
  return (
    <div className="border-[3px] border-[#24140d] bg-[#fff9dc] p-2 text-xs font-black">
      <b>{title}</b>
      <p className="m-0 mt-1 text-[#65412a]">{text}</p>
    </div>
  );
}

export function SpeakerAvatar({
  name,
  side = 'npc',
  size = 'md',
}: {
  name: string;
  side?: 'me' | 'system' | 'npc';
  size?: 'md' | 'lg';
}) {
  const tone =
    side === 'me'
      ? 'bg-[#2d6f91] text-white'
      : side === 'system'
        ? 'bg-[#6b5843] text-white'
        : 'bg-[#5A3E2B] text-[#fff0bd]';
  const box = size === 'lg' ? 'h-20 w-20 text-xl' : 'h-12 w-12 text-sm';

  return (
    <div
      aria-hidden="true"
      className={`grid shrink-0 place-items-center border-[4px] border-[#24140d] font-black shadow-[inset_3px_3px_0_rgba(255,255,255,.22),inset_-3px_-3px_0_rgba(36,20,13,.28)] ${box} ${tone}`}
    >
      {speakerInitials(name)}
    </div>
  );
}

function speakerInitials(name: string) {
  if (name === '我') return 'ME';
  const chars = Array.from(name || '角色')
    .filter((char) => /[一-龥A-Za-z]/.test(char))
    .slice(0, 2);
  const text = chars.map((char) => char.toUpperCase()).join('');
  return (text || 'NPC').slice(0, 2);
}
