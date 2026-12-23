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

const PATHS = {
  more: 'M8 3.2v.1M8 8v.1M8 12.8v.1',
  close: 'M4 4l8 8M12 4l-8 8',
  plus: 'M8 3v10M3 8h10',
  undo: 'M6 3 3 6l3 3M3.5 6H10a3.2 3.2 0 0 1 0 6.5H7',
  check: 'M3 8.5 6.4 12 13 4.5',
  restore: 'M3 8a5 5 0 1 0 1.6-3.7M3 3v2.6h2.6',
} as const;

export function Icon({ name }: { name: keyof typeof PATHS }) {
  return (
    <svg className="icon" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  ref?: Ref<HTMLButtonElement>;
  look?: 'primary' | 'plain' | 'quiet' | 'danger';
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
    <div className={`notice notice-${tone}`} role={tone === 'warn' ? 'alert' : undefined} data-testid={testid}>
      <div className="notice-text">{children}</div>
      {actions && <div className="actions">{actions}</div>}
    </div>
  );
}

/** Text swiped with the highlighter. The swipe is redrawn whenever the number changes. */
export function Marked({ children, swipe, testid, n }: { children: ReactNode; swipe: unknown; testid: string; n: number }) {
  return (
    <p className="marked-line" aria-live="polite" aria-atomic="true">
      <span className="marked" key={String(swipe)} data-testid={testid} data-count={n}>
        {children}
      </span>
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
    <div className="confirm" role="alertdialog" aria-label="Confirm delete" onKeyDown={(e) => e.key === 'Escape' && onKeep()}>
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
