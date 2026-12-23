/** Reading one value out of one element: text, link, image or email. */
import type { FieldKind } from '@/shared/types';

const SKIPPED = new Set(['script', 'style', 'noscript', 'template', 'title', 'desc', 'select', 'datalist', 'iframe']);

const BLOCK = new Set(
  (
    'address article aside blockquote body br button caption center dd details dialog div dl dt fieldset figcaption figure ' +
    'footer form h1 h2 h3 h4 h5 h6 header hgroup hr img legend li main menu nav ol option p pre section summary svg table ' +
    'tbody td tfoot th thead tr ul video'
  ).split(' '),
);

/** Text for screen readers only: not visible on the page. */
const SCREEN_READER = /(^|\s)(sr-only|visually-hidden|visuallyhidden|screen-reader-text|a-offscreen)(\s|$)/;

function hiddenByMarkup(el: Element): boolean {
  if (el.hasAttribute('hidden')) return true;
  const style = el.getAttribute('style');
  if (style && /(^|;)\s*(display\s*:\s*none|visibility\s*:\s*hidden)/i.test(style)) return true;
  const cls = el.getAttribute('class');
  return !!cls && SCREEN_READER.test(cls);
}

/** Hidden by the page's styles. Needs a real browser; jsdom has no layout. */
function hiddenByStyle(el: Element): boolean {
  return typeof el.checkVisibility === 'function' && !el.checkVisibility({ visibilityProperty: true });
}

export function isHidden(el: Element): boolean {
  return hiddenByMarkup(el) || hiddenByStyle(el);
}

export function cleanText(raw: string): string {
  return raw
    .replace(/[\u00ad\u200b-\u200d\u2060\ufeff]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Text a person sees in the element, on one line. */
export function visibleText(root: Element): string {
  if (SKIPPED.has(root.localName)) return '';
  if (!root.firstElementChild) return cleanText(root.textContent ?? '');
  // A hidden root (a closed tab, a list filtered by script) is still read; only
  // its own markup then tells which parts are hidden.
  const checkStyle = !hiddenByStyle(root);
  let out = '';
  const walk = (node: Node) => {
    for (let child = node.firstChild; child; child = child.nextSibling) {
      if (child.nodeType === 3) {
        out += child.nodeValue;
      } else if (child.nodeType === 1) {
        const el = child as Element;
        if (SKIPPED.has(el.localName) || hiddenByMarkup(el) || (checkStyle && hiddenByStyle(el))) continue;
        const block = BLOCK.has(el.localName);
        if (block) out += ' ';
        walk(el);
        if (block) out += ' ';
      }
    }
  };
  walk(root);
  return cleanText(out);
}

function absolute(raw: string | null | undefined, base: string): string | null {
  const value = raw?.trim();
  if (!value) return null;
  try {
    return new URL(value, base).href;
  } catch {
    return null;
  }
}

/** Absolute address of a real link, or null for "#", javascript:, mailto: and the like. */
export function linkAddress(a: Element): string | null {
  const href = a.getAttribute('href')?.trim();
  if (!href || href === '#') return null;
  const url = absolute(href, a.baseURI);
  return url && /^(https?|ftp|file):/i.test(url) ? url : null;
}

const LAZY_SRC = ['data-src', 'data-lazy-src', 'data-original', 'data-lazy', 'data-image', 'data-url'];
const LAZY_SRCSET = ['data-srcset', 'data-lazy-srcset'];

/** Largest image of a srcset. */
function fromSrcset(srcset: string | null, base: string): string | null {
  if (!srcset) return null;
  let best: string | null = null;
  let bestSize = -1;
  // Addresses may contain commas, so split only on a comma that follows white space or a size.
  for (const m of srcset.matchAll(/\s*(\S*[^\s,])(?:\s+([\d.]+)[wx])?\s*(?:,|$)/g)) {
    const size = m[2] ? Number(m[2]) : 1;
    const url = usableImage(m[1], base);
    if (url && size > bestSize) {
      best = url;
      bestSize = size;
    }
  }
  return best;
}

/** Inline data and blob images have no address worth saving. */
function usableImage(raw: string | null | undefined, base: string): string | null {
  const url = absolute(raw, base);
  return url && /^(https?|file):/i.test(url) ? url : null;
}

export function imageAddress(img: Element): string | null {
  const base = img.baseURI;
  // Lazy attributes first: until the image scrolls into view, src is a placeholder.
  for (const name of LAZY_SRC) {
    const raw = img.getAttribute(name);
    if (raw && /[/.]/.test(raw)) {
      const url = usableImage(raw, base);
      if (url) return url;
    }
  }
  for (const name of LAZY_SRCSET) {
    const url = fromSrcset(img.getAttribute(name), base);
    if (url) return url;
  }
  const direct =
    usableImage(img.getAttribute('src'), base) ??
    usableImage((img as HTMLImageElement).currentSrc, base) ??
    fromSrcset(img.getAttribute('srcset'), base);
  if (direct) return direct;
  if (img.parentElement?.localName === 'picture') {
    for (const source of Array.from(img.parentElement.querySelectorAll('source'))) {
      const url = fromSrcset(source.getAttribute('srcset') ?? source.getAttribute('data-srcset'), base);
      if (url) return url;
    }
  }
  return null;
}

const EMAIL = /[\p{L}\p{N}_](?:[\p{L}\p{N}._%+'-]*[\p{L}\p{N}_+-])?@(?:[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?\.)+\p{L}{2,}/gu;

export function isMailto(el: Element): boolean {
  return el.localName === 'a' && /^\s*mailto:/i.test(el.getAttribute('href') ?? '');
}

function mailtoAddresses(a: Element): string[] {
  const raw = (a.getAttribute('href') ?? '').trim().replace(/^mailto:/i, '').split('?')[0]!;
  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    // A stray % sign: use the text as it is.
  }
  return decoded.match(EMAIL) ?? [];
}

/** Closest link around the element, without leaving the item. */
export function linkAround(el: Element, item: Element): Element | null {
  const a = el.closest('a[href]');
  return a && item.contains(a) ? a : null;
}

export function emailsIn(el: Element, item: Element): string[] {
  const found: string[] = [];
  const around = linkAround(el, item);
  if (around && isMailto(around)) found.push(...mailtoAddresses(around));
  if (el.firstElementChild) {
    for (const a of Array.from(el.querySelectorAll('a[href]'))) if (isMailto(a)) found.push(...mailtoAddresses(a));
  }
  const text = visibleText(el);
  if (text.includes('@')) found.push(...(text.match(EMAIL) ?? []));
  const seen = new Set<string>();
  return found.filter((mail) => {
    const key = mail.toLowerCase();
    return !seen.has(key) && !!seen.add(key);
  });
}

/** The <img> an image value comes from: the element itself or the images inside it. */
export function imagesOf(el: Element): Element[] {
  if (el.localName === 'img') return [el];
  return el.firstElementChild ? Array.from(el.querySelectorAll('img')) : [];
}

/** The link a link value comes from. */
export function linkOf(el: Element, item: Element): { a: Element; url: string } | null {
  const around = linkAround(el, item);
  if (around) {
    const url = linkAddress(around);
    if (url) return { a: around, url };
  }
  if (el.firstElementChild) {
    for (const a of Array.from(el.querySelectorAll('a[href]'))) {
      const url = linkAddress(a);
      if (url) return { a, url };
    }
  }
  return null;
}

/** Values of one kind in one element. Empty when there is nothing to read. */
export function valuesOf(el: Element, item: Element, kind: FieldKind): string[] {
  switch (kind) {
    case 'text': {
      const text = visibleText(el);
      return text ? [text] : [];
    }
    case 'link': {
      const link = linkOf(el, item);
      return link ? [link.url] : [];
    }
    case 'image':
      return imagesOf(el)
        .map(imageAddress)
        .filter((url): url is string => url !== null);
    case 'email':
      return emailsIn(el, item);
  }
}
