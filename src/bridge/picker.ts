/**
 * Turns mouse input into picked elements (R1, R2) without letting the page
 * react: links do not open and page handlers do not run.
 *
 * The press, move and release are handled here, not by the browser, because a
 * drag that starts on a link would otherwise move the link instead of
 * highlighting its text.
 */
import { elementFromSelection, pickTarget } from '@/core/matching';
import type { Overlay } from './overlay';

const SWALLOWED = [
  'click', 'auxclick', 'dblclick', 'contextmenu', 'mousedown', 'mouseup', 'pointerdown', 'pointerup',
  'touchstart', 'touchend', 'dragstart', 'selectstart', 'submit',
] as const;
const DRAG_PX = 6;

type Caret = { node: Node; offset: number };

export class Picker {
  private active = false;
  private down: { x: number; y: number; caret: Caret | null; dragging: boolean } | null = null;

  constructor(
    private overlay: Overlay,
    private onPick: (el: Element) => void,
    private onEscape: () => void,
  ) {}

  start(): void {
    if (this.active) return;
    this.active = true;
    for (const type of SWALLOWED) window.addEventListener(type, this.handle, { capture: true, passive: false });
    window.addEventListener('mousemove', this.move, true);
    window.addEventListener('keydown', this.key, true);
    document.documentElement.addEventListener('mouseleave', this.leave);
  }

  stop(): void {
    if (!this.active) return;
    this.active = false;
    this.down = null;
    for (const type of SWALLOWED) window.removeEventListener(type, this.handle, { capture: true });
    window.removeEventListener('mousemove', this.move, true);
    window.removeEventListener('keydown', this.key, true);
    document.documentElement.removeEventListener('mouseleave', this.leave);
    this.overlay.setHover(null);
  }

  private handle = (e: Event): void => {
    e.stopImmediatePropagation();
    // Cancelling these would also cancel the mouse events that follow them.
    if (!/^(pointer|touch)/.test(e.type)) e.preventDefault();
    if (!(e instanceof MouseEvent) || e.button !== 0) return;
    if (e.type === 'mousedown') {
      getSelection()?.removeAllRanges();
      this.down = { x: e.clientX, y: e.clientY, caret: caretAt(e.clientX, e.clientY), dragging: false };
    } else if (e.type === 'mouseup') {
      const down = this.down;
      this.down = null;
      if (!down) return;
      const sel = getSelection();
      const highlighted = down.dragging && sel && !sel.isCollapsed ? elementFromSelection(sel) : null;
      sel?.removeAllRanges();
      const el = highlighted ?? elementAt(e);
      if (el) this.onPick(el);
    }
  };

  private move = (e: MouseEvent): void => {
    e.stopImmediatePropagation();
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
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopImmediatePropagation();
    this.onEscape();
  };

  private leave = (): void => this.overlay.setHover(null);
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
