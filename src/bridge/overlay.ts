/**
 * Outlines drawn over the web page. They live in a closed shadow root and never
 * touch the page's own elements. Styles are set through the CSSOM because a
 * site's content security policy can block <style> elements.
 */
export type OutlineKind = 'item' | 'value' | 'next' | 'hover';

const STYLES: Record<OutlineKind, string> = {
  item: 'border:1px dashed #007a4d;border-radius:4px;',
  value: 'border:2px solid #007a4d;background:rgba(0,122,77,.14);border-radius:3px;',
  next: 'border:3px solid #b34700;background:rgba(179,71,0,.14);border-radius:4px;',
  hover: 'border:2px solid #000;box-shadow:0 0 0 2px #fff;border-radius:3px;',
};
const PAD: Record<OutlineKind, number> = { item: 3, value: 1, next: 4, hover: 2 };

export interface Choice {
  label: string;
  onSelect: () => void;
}

const BOX =
  'position:absolute;z-index:1;display:flex;flex-wrap:wrap;gap:4px;max-width:calc(100% - 8px);padding:5px;' +
  'box-sizing:border-box;background:#fff;color:#111;border:1px solid #111;border-radius:9px;' +
  'box-shadow:0 6px 18px rgba(0,0,0,.28);pointer-events:auto;font:500 13px/1.2 system-ui,sans-serif;';
const CHOICE =
  'all:unset;box-sizing:border-box;padding:7px 10px;border-radius:6px;cursor:pointer;white-space:nowrap;' +
  'background:#e6f3ec;color:#003d26;';
const CHOICE_ON = 'background:#007a4d;color:#fff;';

export class Overlay {
  private host: HTMLElement | null = null;
  private layer: HTMLElement | null = null;
  private pool: HTMLElement[] = [];
  private outlines: { el: Element; kind: OutlineKind }[] = [];
  private hovered: Element | null = null;
  private chooser: HTMLElement | null = null;
  private frame = 0;
  private lastDraw = 0;

  setOutlines(outlines: { el: Element; kind: OutlineKind }[]): void {
    this.outlines = outlines;
    this.kick();
  }

  setHover(el: Element | null): void {
    if (this.hovered === el) return;
    this.hovered = el;
    this.lastDraw = 0;
    this.kick();
  }

  /** True while the box of choices is open. */
  get asking(): boolean {
    return this.chooser !== null;
  }

  /**
   * Opens a small box of buttons next to a point of the viewport. The first
   * button gets the focus, so the keyboard works there too.
   */
  ask(x: number, y: number, choices: Choice[]): void {
    this.dismiss();
    const layer = this.ensureLayer();
    const box = document.createElement('div');
    box.style.cssText = `${BOX}left:0;top:0;visibility:hidden;`;
    box.setAttribute('role', 'menu');
    box.setAttribute('aria-label', 'What to collect from this link');
    for (const choice of choices) {
      const button = document.createElement('button');
      button.type = 'button';
      button.setAttribute('role', 'menuitem');
      button.textContent = choice.label;
      button.style.cssText = CHOICE;
      let over = false;
      let focused = false;
      const light = () => (button.style.cssText = CHOICE + (over || focused ? CHOICE_ON : ''));
      button.addEventListener('mouseenter', () => ((over = true), light()));
      button.addEventListener('mouseleave', () => ((over = false), light()));
      button.addEventListener('focus', () => ((focused = true), light()));
      button.addEventListener('blur', () => ((focused = false), light()));
      button.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        choice.onSelect();
      });
      box.append(button);
    }
    layer.append(box);
    const r = box.getBoundingClientRect();
    const left = Math.max(4, Math.min(x + 6, innerWidth - r.width - 4));
    const below = y + 16 + r.height <= innerHeight;
    const top = Math.max(4, below ? y + 16 : y - r.height - 16);
    box.style.cssText = `${BOX}left:${left}px;top:${top}px;`;
    this.chooser = box;
    this.host!.setAttribute('data-asking', '');
    box.querySelector('button')?.focus({ preventScroll: true });
    this.kick();
  }

  dismiss(): void {
    if (!this.chooser) return;
    this.chooser.remove();
    this.chooser = null;
    this.host?.removeAttribute('data-asking');
    this.kick();
  }

  clear(): void {
    this.outlines = [];
    this.hovered = null;
    this.chooser = null;
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.host?.remove();
    this.host = this.layer = null;
    this.pool = [];
  }

  owns(node: EventTarget | null): boolean {
    return node !== null && node === this.host;
  }

  private kick(): void {
    if (this.outlines.length === 0 && !this.hovered && !this.chooser) return this.clear();
    if (!this.frame) this.frame = requestAnimationFrame(this.tick);
  }

  /** Redraws about 20 times a second, so outlines follow scrolling and layout changes. */
  private tick = (now: number): void => {
    this.frame = requestAnimationFrame(this.tick);
    if (now - this.lastDraw < 50) return;
    this.lastDraw = now;
    this.draw();
  };

  private ensureLayer(): HTMLElement {
    if (this.layer && this.host?.isConnected) return this.layer;
    this.host?.remove();
    const host = document.createElement('cynetrax-overlay');
    host.style.cssText =
      'all:initial;position:fixed;inset:0;pointer-events:none;z-index:2147483647;display:block;';
    host.setAttribute('aria-hidden', 'true');
    const layer = document.createElement('div');
    layer.style.cssText = 'position:absolute;inset:0;overflow:hidden;pointer-events:none;';
    host.attachShadow({ mode: 'closed' }).append(layer);
    document.documentElement.append(host);
    this.host = host;
    this.layer = layer;
    this.pool = [];
    return layer;
  }

  private draw(): void {
    const layer = this.ensureLayer();
    const all: { el: Element; kind: OutlineKind }[] = this.hovered
      ? [...this.outlines, { el: this.hovered, kind: 'hover' }]
      : this.outlines;
    let used = 0;
    for (const { el, kind } of all) {
      if (!el.isConnected) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      if (r.bottom < 0 || r.right < 0 || r.top > innerHeight || r.left > innerWidth) continue;
      let box = this.pool[used];
      if (!box) {
        box = document.createElement('div');
        this.pool.push(box);
        layer.append(box);
      }
      used++;
      const pad = PAD[kind];
      box.style.cssText =
        `position:absolute;box-sizing:border-box;pointer-events:none;left:${r.left - pad}px;top:${r.top - pad}px;` +
        `width:${r.width + pad * 2}px;height:${r.height + pad * 2}px;${STYLES[kind]}`;
    }
    for (let i = used; i < this.pool.length; i++) this.pool[i]!.style.display = 'none';
  }
}
