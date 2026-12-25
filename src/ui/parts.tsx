import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
} from 'react';
import { createPortal } from 'react-dom';
import { Logo } from './Logo';

const PATHS = {
  more: 'M10 4.5v.1M10 10v.1M10 15.5v.1',
  close: 'm5.5 5.5 9 9M14.5 5.5l-9 9',
  plus: 'M10 4.5v11M4.5 10h11',
  back: 'M16 10H4.5M9 5l-5 5 5 5',
  next: 'm8 5 5 5-5 5',
  up: 'm5 12.5 5-5 5 5',
  down: 'm5 7.5 5 5 5-5',
  undo: 'M7.5 4 4 7.5 7.5 11M4.5 7.5h7.2a4 4 0 0 1 0 8H8.5',
  restore: 'M4 10a6 6 0 1 0 2-4.5M4 4v3h3',
  import: 'M10 3.5v9M6.5 9l3.5 3.5L13.5 9M4 16.5h12',
  info: 'M10 9.3v4M10 6.6v.1M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z',
  warn: 'M10 8v3.4M10 14v.1M8.8 3.9 2.7 14.6a1.4 1.4 0 0 0 1.2 2.1h12.2a1.4 1.4 0 0 0 1.2-2.1L11.2 3.9a1.4 1.4 0 0 0-2.4 0Z',
  pick: 'm4 3.5 12.5 5-5.3 2.2L9 16 4 3.5Z',
  saved: 'M5.5 3.5h9v13L10 13l-4.5 3.5v-13Z',
  past: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z|M10 6v4.3l2.8 1.7',
} as const;
export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg className={`icon icon-${name}`} viewBox="0 0 20 20" width={size} height={size} aria-hidden="true">
      {PATHS[name].split('|').map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}

/**
 * The block of colour that opens a screen. Without a title it shows the logo.
 * `card` is what to do next and overlaps it.
 */
export function Stage({
  title,
  titleId,
  left,
  right,
  tone = 'go',
  children,
  card,
}: {
  title?: string;
  titleId?: string;
  left?: ReactNode;
  right?: ReactNode;
  tone?: 'go' | 'held';
  children: ReactNode;
  card?: ReactNode;
}) {
  return (
    <>
      <header className="stage" data-tone={tone}>
        <Bar title={title} titleId={titleId} left={left} right={right} />
        <div className="stage-main">{children}</div>
      </header>
      {card && <div className="card stage-card">{card}</div>}
    </>
  );
}

function Bar({
  title,
  titleId,
  left,
  right,
}: {
  title?: string;
  titleId?: string;
  left?: ReactNode;
  right?: ReactNode;
}) {
  return (
    <div className="bar">
      <div>{left}</div>
      <div className="bar-title" title={title} data-testid={titleId}>
        {title ?? <Logo />}
      </div>
      <div>{right}</div>
    </div>
  );
}

/** Top of a screen without a block of colour. Without a title it shows the logo. */
export function PlaceBar({ title, right }: { title?: string; right?: ReactNode }) {
  return (
    <div className="bar plain-bar">
      <div />
      {title ? <h1 className="bar-title">{title}</h1> : <Logo />}
      <div>{right}</div>
    </div>
  );
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  ref?: Ref<HTMLButtonElement>;
  look?: 'primary' | 'plain' | 'danger';
};
export function Button({ look = 'plain', className = '', ...rest }: ButtonProps) {
  return <button type="button" className={`btn btn-${look} ${className}`} {...rest} />;
}

/** Moves the focus after a click made the focused button disappear. Never takes it from the page. */
export function focusIfLost(el: HTMLElement | null) {
  if (document.hasFocus() && document.activeElement === document.body) el?.focus();
}

/** Heading of a new step: screen readers continue from here. */
export function Heading({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => focusIfLost(ref.current), []);
  return (
    <h1 ref={ref} tabIndex={-1}>
      {children}
    </h1>
  );
}

export function Notice({
  tone = 'info',
  children,
  actions,
  testid,
}: {
  tone?: 'info' | 'warn';
  children: ReactNode;
  actions?: ReactNode;
  testid?: string;
}) {
  return (
    <div className={`card notice notice-${tone}`} role={tone === 'warn' ? 'alert' : undefined} data-testid={testid}>
      <Icon name={tone} />
      <div className="notice-text">{children}</div>
      {actions && <div className="actions">{actions}</div>}
    </div>
  );
}

/** The number a screen is about, with what it counts. */
export function Total({ n, unit, testid }: { n: number; unit: string; testid: string }) {
  return (
    <p className="total" aria-live="polite" aria-atomic="true" data-testid={testid} data-count={n}>
      <strong>{n.toLocaleString()}</strong> {unit}
    </p>
  );
}

/** Text box that reports its value on Enter or when left, and restores it on Escape. */
export function NameInput({
  value,
  onSave,
  label,
  testid,
  autoFocus,
  disabled,
}: {
  value: string;
  onSave: (v: string) => void;
  label: string;
  testid?: string;
  autoFocus?: boolean;
  disabled?: boolean;
}) {
  const [draft, setDraft] = useState(value);
  const [editing, setEditing] = useState(false);
  const cancelled = useRef(false);
  const shown = editing ? draft : value;
  return (
    <input
      className="name-input"
      value={shown}
      title={shown}
      aria-label={label}
      data-testid={testid}
      autoFocus={autoFocus}
      disabled={disabled}
      spellCheck={false}
      onFocus={(e) => {
        cancelled.current = false;
        setDraft(value);
        setEditing(true);
        e.currentTarget.select();
      }}
      onChange={(e) => {
        setEditing(true);
        setDraft(e.currentTarget.value);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur();
        if (e.key === 'Escape') {
          cancelled.current = true;
          e.currentTarget.blur();
        }
      }}
      onBlur={(e) => {
        setEditing(false);
        const next = e.currentTarget.value.trim();
        if (!cancelled.current && next && next !== value) onSave(next);
      }}
    />
  );
}

export interface MenuItem {
  label: string;
  onSelect: () => void;
  disabled?: boolean;
  danger?: boolean;
  testid?: string;
}

/** Popup list of actions. Opens under its anchor; arrows, Home, End and Escape work. */
export function Menu({
  anchor,
  items,
  onClose,
  label,
}: {
  anchor: HTMLElement;
  items: MenuItem[];
  onClose: () => void;
  label: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  useLayoutEffect(() => {
    const a = anchor.getBoundingClientRect();
    const m = ref.current!.getBoundingClientRect();
    const below = a.bottom + 4 + m.height <= innerHeight;
    setPos({
      top: Math.max(4, below ? a.bottom + 4 : a.top - m.height - 4),
      left: Math.max(8, Math.min(a.right - m.width, innerWidth - m.width - 8)),
    });
  }, [anchor]);

  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('button:not(:disabled)')?.focus();
    const outside = (e: Event) => {
      const t = e.target as Node;
      if (!ref.current?.contains(t) && !anchor.contains(t)) onClose();
    };
    document.addEventListener('pointerdown', outside, true);
    window.addEventListener('resize', onClose);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('resize', onClose);
    };
    // Only on open: the anchor is fixed for the life of the menu.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onKeyDown = (e: KeyboardEvent) => {
    const buttons = [...ref.current!.querySelectorAll<HTMLElement>('button:not(:disabled)')];
    const i = buttons.indexOf(document.activeElement as HTMLElement);
    const go = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: -1 }[e.key];
    if (go !== undefined) {
      e.preventDefault();
      buttons.at(go % buttons.length)?.focus();
    } else if (e.key === 'Escape' || e.key === 'Tab') {
      e.preventDefault();
      onClose();
      anchor.focus();
    }
  };

  return createPortal(
    <div
      ref={ref}
      className="menu"
      role="menu"
      aria-label={label}
      onKeyDown={onKeyDown}
      style={pos ? { top: pos.top, left: pos.left } : { visibility: 'hidden', top: 0, left: 0 }}
    >
      {items.map((it) => (
        <button
          key={it.label}
          type="button"
          role="menuitem"
          className={it.danger ? 'danger' : undefined}
          disabled={it.disabled}
          data-testid={it.testid}
          onClick={() => {
            onClose();
            anchor.focus();
            it.onSelect();
          }}
        >
          {it.label}
        </button>
      ))}
    </div>,
    document.body,
  );
}

export function MenuButton({ label, items, testid }: { label: string; items: MenuItem[]; testid?: string }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  return (
    <>
      <button
        type="button"
        className="icon-btn"
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={!!anchor}
        data-testid={testid}
        onClick={(e) => setAnchor(anchor ? null : e.currentTarget)}
      >
        <Icon name="more" />
      </button>
      {anchor && <Menu anchor={anchor} label={label} items={items} onClose={() => setAnchor(null)} />}
    </>
  );
}

/** "Delete X?" shown in place of what will be deleted. */
export function ConfirmDelete({
  children,
  onDelete,
  onKeep,
}: {
  children: ReactNode;
  onDelete: () => void;
  onKeep: () => void;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <div
      className="confirm"
      role="alertdialog"
      aria-label="Confirm delete"
      onKeyDown={(e) => e.key === 'Escape' && onKeep()}
    >
      <p>{children}</p>
      <div className="actions">
        <Button look="danger" onClick={onDelete} data-testid="confirm-delete">
          Delete
        </Button>
        <Button ref={ref} onClick={onKeep} data-testid="cancel-delete">
          Keep
        </Button>
      </div>
    </div>
  );
}

export function NumberBox({
  label,
  value,
  onChange,
  error,
  testid,
  placeholder,
  decimal,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  error?: string;
  testid: string;
  placeholder?: string;
  decimal?: boolean;
}) {
  const id = useId();
  return (
    <input
      id={id}
      className="number"
      type="text"
      inputMode={decimal ? 'decimal' : 'numeric'}
      autoComplete="off"
      aria-label={label}
      aria-invalid={!!error}
      placeholder={placeholder}
      value={value}
      data-testid={testid}
      onChange={(e) => onChange(e.currentTarget.value)}
    />
  );
}
