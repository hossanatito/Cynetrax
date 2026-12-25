/**
 * Turns mouse input into picked elements (R1, R2) without letting the page
 * react: links do not open and page handlers do not run.
 *
 * The press, move and release are handled here, not by the browser, because a
 * drag that starts on a link would otherwise move the link instead of
 * highlighting its text.
 *
 * A click on link text first asks whether the text, the address or both are
 * wanted, in a small box drawn by the overlay. Keys 1, 2 and 3 answer too.
 */
import { elementFromSelection, pickTarget } from '@/core/matching';
import type { PickWant } from '@/shared/contracts';
import type { Overlay } from './overlay';

const SWALLOWED = [
  'click', 'auxclick', 'dblclick', 'contextmenu', 'mousedown', 'mouseup', 'pointerdown', 'pointerup',
  'touchstart', 'touchend', 'dragstart', 'selectstart', 'submit',
] as const;
const DRAG_PX = 6;

const CHOICES: { want: PickWant; label: string }[] = [
  { want: 'text', label: 'Text' },
  { want: 'link', label: 'Link address' },
  { want: 'both', label: 'Both' },
];

type Caret = { node: Node; offset: number };

export class Picker {
  private active = false;
  private down: { x: number; y: number; caret: Caret | null; dragging: boolean } | null = null;
  /** The link text waiting for an answer in the box of choices. */
  private asking: Element | null = null;

  constructor(
    private overlay: Overlay,
    private onPick: (el: Element, want?: PickWant) => void,
    private onEscape: () => void,
    /** True when a click on the element should ask what to collect. */
    private choiceFor: (el: Element) => boolean = () => false,
  ) {}

  start(): void {
    if (this.active) return;
    this.active = true;
    for (const type of SWALLOWED) window.addEventListener(type, this.handle, { capture: true, passive: false });
    window.addEventListener('mousemove', this.move, true);
    window.addEventListener('keydown', this.key, true);
    window.addEventListener('scroll', this.scrolled, true);
    document.documentElement.addEventListener('mouseleave', this.leave);
  }

  stop(): void {
    if (!this.active) return;
    this.active = false;
    this.down = null;
    this.closeChoice();
    for (const type of SWALLOWED) window.removeEventListener(type, this.handle, { capture: true });
    window.removeEventListener('mousemove', this.move, true);
    window.removeEventListener('keydown', this.key, true);
    window.removeEventListener('scroll', this.scrolled, true);
    document.documentElement.removeEventListener('mouseleave', this.leave);
    this.overlay.setHover(null);
  }

  private handle = (e: Event): void => {
    // The box of choices is ours: its buttons must get their clicks.
    if (this.overlay.owns(e.target)) return;
    e.stopImmediatePropagation();
    // Cancelling these would also cancel the mouse events that follow them.
    if (!/^(pointer|touch)/.test(e.type)) e.preventDefault();
    if (!(e instanceof MouseEvent) || e.button !== 0) return;
    if (e.type === 'mousedown') {
      getSelection()?.removeAllRanges();
      // A press elsewhere only closes the box.
      if (this.asking) {
        this.closeChoice();
        this.down = null;
        return;
      }
      this.down = { x: e.clientX, y: e.clientY, caret: caretAt(e.clientX, e.clientY), dragging: false };
    } else if (e.type === 'mouseup') {
      const down = this.down;
      this.down = null;
      if (!down) return;
      const sel = getSelection();
      const highlighted = down.dragging && sel && !sel.isCollapsed ? elementFromSelection(sel) : null;
      sel?.removeAllRanges();
      const el = highlighted ?? elementAt(e);
      if (!el) return;
      // Highlighted text is plainly the text, so only a click asks.
      if (!highlighted && this.choiceFor(el)) this.ask(el, e.clientX, e.clientY);
      else this.onPick(el);
    }
  };

  private ask(el: Element, x: number, y: number): void {
    this.asking = el;
    this.overlay.setHover(el);
    this.overlay.ask(
      x,
      y,
      CHOICES.map((c, i) => ({ label: `${i + 1}  ${c.label}`, onSelect: () => this.choose(c.want) })),
    );
  }

  private choose(want: PickWant): void {
    const el = this.asking;
    this.closeChoice();
    if (el?.isConnected) this.onPick(el, want);
  }

  private closeChoice(): void {
    if (!this.asking && !this.overlay.asking) return;
    this.asking = null;
    this.overlay.dismiss();
  }

  private move = (e: MouseEvent): void => {
    if (this.overlay.owns(e.target)) return;
    e.stopImmediatePropagation();
    // The link stays outlined while its question is open.
    if (this.asking) return;
    const down = this.down;
    if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > DRAG_PX) {
      down.dragging = true;
      const end = caretAt(e.clientX, e.clientY);
      if (down.caret && end) {
        getSelection()?.setBaseAndExtent(down.caret.node, down.caret.offset, end.node, end.offset);
      }
    }
    this.overlay.setHover(elementAt(e));
  };

  private key = (e: KeyboardEvent): void => {
    if (this.asking) {
      // The page must not react to keys meant for the box.
      e.stopImmediatePropagation();
      const n = Number(e.key);
      if (Number.isInteger(n) && n >= 1 && n <= CHOICES.length) {
        e.preventDefault();
        this.choose(CHOICES[n - 1]!.want);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        this.closeChoice();
      }
      return;
    }
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopImmediatePropagation();
    this.onEscape();
  };

  /** The box would no longer sit next to its link. */
  private scrolled = (e: Event): void => {
    const moved = e.target;
    const asking = this.asking;
    if (asking && (moved === document || (moved instanceof Element && moved.contains(asking)))) this.closeChoice();
  };

  private leave = (): void => {
    if (!this.asking) this.overlay.setHover(null);
  };
}

function elementAt(e: MouseEvent): Element | null {
  // composedPath sees into open shadow roots; event.target would stop at the host.
  const first = e.composedPath()[0];
  const el = first instanceof Element ? first : document.elementFromPoint(e.clientX, e.clientY);
  if (!el || el === document.documentElement || el === document.body) return null;
  return pickTarget(el);
}

function caretAt(x: number, y: number): Caret | null {
  const doc = document as Document & {
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
    caretRangeFromPoint?: (x: number, y: number) => Range | null;
  };
  if (doc.caretPositionFromPoint) {
    const p = doc.caretPositionFromPoint(x, y);
    return p ? { node: p.offsetNode, offset: p.offset } : null;
  }
  const r = doc.caretRangeFromPoint?.(x, y);
  return r ? { node: r.startContainer, offset: r.startOffset } : null;
}
