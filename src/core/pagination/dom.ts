/** Small DOM helpers: visibility, disabled state, labels, addresses, clicking. */
import { tokenWords } from './words';

export const CLICKABLE =
  'a, button, [role="button"], [role="link"], input[type="button"], input[type="submit"], [onclick]';

export function styleOf(el: Element): CSSStyleDeclaration | null {
  try {
    return el.ownerDocument.defaultView?.getComputedStyle(el) ?? null;
  } catch {
    return null;
  }
}

/** For plain elements with a script behind them: only the mouse pointer gives them away. */
export const looksClickable = (el: Element) => el.matches(CLICKABLE) || styleOf(el)?.cursor === 'pointer';

/** False in jsdom and in frames that are not displayed, where every size is 0. */
export function hasLayout(doc: Document): boolean {
  const r = doc.body?.getBoundingClientRect();
  return !!r && (r.width > 0 || r.height > 0);
}

export function isHidden(el: Element): boolean {
  if (!el.isConnected) return true;
  if (el.getAttribute('aria-hidden') === 'true') return true;
  const layout = hasLayout(el.ownerDocument);
  const visibility = styleOf(el)?.visibility;
  if (visibility === 'hidden' || visibility === 'collapse') return true;
  for (let p: Element | null = el; p; p = p.parentElement) {
    if (styleOf(p)?.display === 'none') return true;
    // Author CSS can override [hidden]; only the computed style knows, and only with layout.
    if (!layout && p.hasAttribute('hidden')) return true;
  }
  return layout && !hasSize(el);
}

function hasSize(el: Element): boolean {
  const sized = (e: Element) => {
    const r = e.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  // A link around floated or absolutely placed content has no size of its own.
  return sized(el) || Array.from(el.querySelectorAll('*')).some(sized);
}

const hasDisabledClass = (el: Element) =>
  Array.from(el.classList).some((c) => /^(.*[-_])?(is)?disabled(__.*)?$/i.test(c));

export function isDisabled(el: Element): boolean {
  // The mark is often on the wrapping li or span, so look up while `el` is the only control inside.
  let p: Element | null = el;
  for (let depth = 0; p && depth < 3; depth++, p = p.parentElement) {
    if (depth > 0 && (p.localName === 'body' || p.querySelectorAll(CLICKABLE).length > 1)) break;
    if (p.hasAttribute('disabled') || p.getAttribute('aria-disabled') === 'true' || hasDisabledClass(p)) return true;
    const data = p.getAttribute('data-disabled');
    if (data !== null && data !== 'false') return true;
  }
  if (el.closest('fieldset[disabled]') && /^(button|input)$/.test(el.localName)) return true;
  for (let q: Element | null = el; q; q = q.parentElement) {
    if (styleOf(q)?.pointerEvents === 'none') return true;
  }
  return styleOf(el)?.cursor === 'not-allowed';
}

export function textOf(el: Element): string {
  let out = '';
  const visit = (node: Node) => {
    if (node.nodeType === 3) out += node.nodeValue ?? '';
    else if (node.nodeType === 1 && !/^(script|style|noscript|template)$/.test((node as Element).localName)) {
      node.childNodes.forEach(visit);
      out += ' ';
    }
  };
  visit(el);
  return out.replace(/\s+/g, ' ').trim();
}

export interface Labels {
  text: string;
  aria: string;
  /** Tooltip, picture description or button value. */
  extra: string;
}

export function labelsOf(el: Element): Labels {
  const doc = el.ownerDocument;
  const by = (el.getAttribute('aria-labelledby') ?? '')
    .split(/\s+/)
    .map((id) => (id ? doc.getElementById(id) : null))
    .map((e) => (e ? textOf(e) : ''))
    .join(' ')
    .trim();
  const inner = el.querySelector('[aria-label], img[alt]');
  return {
    text: textOf(el),
    aria: (el.getAttribute('aria-label') ?? '').trim() || by,
    extra: (
      (el.localName === 'input' && el.getAttribute('value')) ||
      el.getAttribute('title') ||
      inner?.getAttribute('aria-label') ||
      inner?.getAttribute('alt') ||
      ''
    ).trim(),
  };
}

/** Class words of an element, e.g. "pager__next is-big" -> pager, next, is, big. */
export function classWords(el: Element): string[] {
  return Array.from(el.classList)
    .filter((c) => !/[:[\]]/.test(c))
    .flatMap(tokenWords);
}

/** Absolute address of a real link; undefined when it only acts in place. */
export function realHref(el: Element): string | undefined {
  const link = el.localName === 'a' || el.localName === 'area' ? el : el.closest('a[href]');
  const raw = link?.getAttribute('href')?.trim();
  if (!raw || raw.startsWith('#')) return undefined;
  const doc = el.ownerDocument;
  try {
    const url = new URL(raw, doc.baseURI);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined;
    const here = doc.URL;
    if (url.href.includes('#') && withoutHash(url.href) === withoutHash(here)) return undefined;
    return url.href;
  } catch {
    return undefined;
  }
}

export const withoutHash = (url: string) => url.replace(/#.*$/, '');

/** One real-looking click. Frameworks that listen to pointer or mouse events see those too. */
export function clickElement(el: Element): void {
  const win = el.ownerDocument.defaultView;
  if (!win) return;
  // The run stays in this tab.
  if (el.getAttribute('target') === '_blank') el.removeAttribute('target');
  el.scrollIntoView?.({ block: 'center', behavior: 'instant' as ScrollBehavior });
  const r = el.getBoundingClientRect();
  const init = {
    bubbles: true,
    cancelable: true,
    composed: true,
    view: win,
    button: 0,
    clientX: r.left + r.width / 2,
    clientY: r.top + r.height / 2,
  };
  const Mouse = win.MouseEvent;
  const Pointer = win.PointerEvent ?? Mouse;
  const pointer = (type: string, buttons: number) =>
    el.dispatchEvent(new Pointer(type, { ...init, buttons, pointerId: 1, pointerType: 'mouse', isPrimary: true }));
  const mouse = (type: string, buttons: number) => el.dispatchEvent(new Mouse(type, { ...init, buttons, detail: 1 }));
  pointer('pointerover', 0);
  mouse('mouseover', 0);
  pointer('pointerdown', 1);
  mouse('mousedown', 1);
  pointer('pointerup', 0);
  mouse('mouseup', 0);
  if (typeof (el as HTMLElement).click === 'function') (el as HTMLElement).click();
  else mouse('click', 0);
}

/** Smallest element that contains all of them. */
export function commonAncestor(els: Element[]): Element | null {
  let box: Element | null = els[0]?.parentElement ?? null;
  for (const el of els) while (box && !box.contains(el)) box = box.parentElement;
  return box;
}
