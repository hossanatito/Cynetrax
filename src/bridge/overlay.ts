/**
 * Outlines drawn over the web page. They live in a closed shadow root and never
 * touch the page's own elements. Styles are set through the CSSOM because a
 * site's content security policy can block <style> elements.
 */
export type OutlineKind = 'item' | 'value' | 'next' | 'hover';

const STYLES: Record<OutlineKind, string> = {
  item: 'border:1px dashed #0e7490;border-radius:4px;',
  value: 'border:2px solid #0e7490;background:rgba(14,116,144,.14);border-radius:3px;',
  next: 'border:3px solid #c2410c;background:rgba(194,65,12,.14);border-radius:4px;',
  hover: 'border:2px solid #111827;box-shadow:0 0 0 2px #fff;border-radius:3px;',
};
const PAD: Record<OutlineKind, number> = { item: 3, value: 1, next: 4, hover: 2 };

export class Overlay {
  private host: HTMLElement | null = null;
  private layer: HTMLElement | null = null;
  private pool: HTMLElement[] = [];
  private outlines: { el: Element; kind: OutlineKind }[] = [];
  private hovered: Element | null = null;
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

  clear(): void {
    this.outlines = [];
    this.hovered = null;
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
    if (this.outlines.length === 0 && !this.hovered) return this.clear();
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
