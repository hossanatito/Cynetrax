/** Rows of page numbers: finding them, the current page and the page after it. */
import { addressStep, type AddressStep } from './address';
import { CLICKABLE, isDisabled, isHidden, labelsOf, looksClickable, realHref, textOf, withoutHash } from './dom';
import { pageNumber, wordsOf } from './words';

export interface PageEntry {
  n: number;
  /** The control, or the element that shows the number when it is not a control. */
  el: Element;
  clickable: boolean;
}

export interface Pager {
  container: Element;
  entries: PageEntry[];
  /** Null when nothing on the page says which one is current. */
  current: number | null;
  /** Control for the page after the current one. */
  next: Element | null;
}

/**
 * Pagers that never mark the current page: remember what was clicked. Only used
 * when neither the page nor the address tells.
 */
const lastClicked = new WeakMap<Document, number>();
export function rememberClick(doc: Document, pager: Pager | null, el: Element): void {
  const entry = pager?.entries.find((e) => e.el === el);
  if (entry) lastClicked.set(doc, entry.n);
}

function isClickable(el: Element): boolean {
  if (!el.matches(CLICKABLE)) return false;
  // <a> without an address is how many pagers show the current page.
  return el.localName !== 'a' || el.hasAttribute('href') || el.hasAttribute('onclick') || el.hasAttribute('role');
}

function numberOf(el: Element): number | null {
  const { text, aria, extra } = labelsOf(el);
  return pageNumber(text) ?? (text ? null : (pageNumber(aria) ?? pageNumber(extra)));
}

function readEntries(container: Element): PageEntry[] {
  const out: PageEntry[] = [];
  const visit = (el: Element) => {
    if (/^(script|style|select|svg|noscript)$/.test(el.localName)) return;
    if (el !== container && (el.matches(CLICKABLE) || el.childElementCount === 0)) {
      const n = numberOf(el);
      if (n !== null) out.push({ n, el, clickable: isClickable(el) });
      return;
    }
    // "2 <span class='sr-only'>(current)</span>" is one number, not a container of numbers.
    if (el !== container && !el.querySelector(CLICKABLE)) {
      const n = pageNumber(textOf(el));
      if (n !== null) {
        out.push({ n, el, clickable: false });
        return;
      }
    }
    for (const child of Array.from(el.childNodes)) {
      if (child.nodeType === 1) visit(child as Element);
      else if (child.nodeType === 3) {
        const n = pageNumber(child.nodeValue ?? '');
        if (n !== null) out.push({ n, el, clickable: false });
      }
    }
  };
  visit(container);
  // Script-driven rows may use <a> without an address, or plain li and span, for every number.
  if (!out.some((e) => e.clickable)) {
    const links = out.filter((e) => e.el.localName === 'a').length;
    for (const e of out) e.clickable = links >= 2 ? e.el.localName === 'a' : looksClickable(e.el);
  }
  return out;
}

function looksLikePager(entries: PageEntry[]): boolean {
  if (entries.length < 2 || !entries.some((e) => e.clickable)) return false;
  for (let i = 1; i < entries.length; i++) if (entries[i]!.n <= entries[i - 1]!.n) return false;
  // Page sizes (10 20 50) have no neighbours; years are not pages.
  if (!entries.some((e, i) => i > 0 && e.n === entries[i - 1]!.n + 1)) return false;
  return entries[0]!.n < 1900 || entries[0]!.n > 2100 || entries.some((e) => e.n > 2100);
}

function isCalendar(container: Element, entries: PageEntry[]): boolean {
  if (container.closest('[class*="calendar" i], [class*="datepicker" i], [class*="date-picker" i], [role="grid"]')) {
    return true;
  }
  return container.closest('table') !== null && entries.length >= 28 && entries.every((e) => e.n <= 31);
}

const marked = (el: Element) => {
  const aria = el.getAttribute('aria-current');
  return aria !== null && aria !== 'false';
};
const STATE_CLASS = /^(.*[-_])?(is)?(active|current|selected)([-_].*)?$/i;
const hasStateClass = (el: Element) =>
  Array.from(el.classList).some((c) => !/[:[\]]/.test(c) && STATE_CLASS.test(c) && !/(^|[-_])(not|in)[-_]?active/i.test(c));

/** The entry and everything around it that belongs to it alone. */
function cellOf(entry: PageEntry, entries: PageEntry[], container: Element): Element[] {
  const own = [entry.el, ...Array.from(entry.el.querySelectorAll('*'))];
  if (entry.el === container) return own;
  for (let p = entry.el.parentElement; p && p !== container; p = p.parentElement) {
    if (entries.some((e) => e !== entry && p!.contains(e.el))) break;
    own.push(p);
  }
  return own;
}

function currentPage(container: Element, entries: PageEntry[]): number | null {
  const cells = entries.map((e) => cellOf(e, entries, container));
  const single = (test: (e: PageEntry, cell: Element[]) => boolean): number | null => {
    const hits = entries.filter((e, i) => test(e, cells[i]!));
    return hits.length === 1 ? hits[0]!.n : null;
  };
  const byMark =
    single((_, cell) => cell.some(marked)) ??
    single((_, cell) => cell.some(hasStateClass)) ??
    single((e) => !e.clickable) ??
    single((e) => /\b(current|aktuell\w*|actuelle?|actual|attuale|atual|huidige)\b/.test(wordsOf(Object.values(labelsOf(e.el)).join(' ')).join(' '))) ??
    single((e) => isDisabled(e.el)) ??
    single((_, cell) => cell.some((c) => c.localName === 'strong' || c.localName === 'b'));
  if (byMark !== null) return byMark;

  const doc = container.ownerDocument;
  const links = entries.flatMap((e) => {
    const href = e.clickable ? realHref(e.el) : undefined;
    return href ? [{ n: e.n, href }] : [];
  });
  const here = links.filter((l) => withoutHash(l.href) === withoutHash(doc.URL));
  if (here.length === 1) return here[0]!.n;
  const byAddress = currentFromAddress(doc.URL, links);
  if (byAddress !== null) return byAddress;

  // Generated class names say nothing, but the current page is the one that looks different.
  if (entries.length >= 3) {
    const looks = entries.map((e) => e.el.className.toString());
    const odd = single((_, cell) => looks.filter((l) => l === cell[0]!.className.toString()).length === 1);
    if (odd !== null && new Set(looks).size === 2) return odd;
  }
  const clicked = lastClicked.get(doc);
  if (clicked !== undefined && entries.some((e) => e.n === clicked)) return clicked;
  return entries[0]!.n === 1 ? 1 : null;
}

function currentFromAddress(here: string, links: { n: number; href: string }[]): number | null {
  const steps = links
    .map((l) => ({ n: l.n, step: addressStep(here, l.href) }))
    .filter((s): s is { n: number; step: AddressStep } => s.step !== null);
  const a = steps[0];
  if (!a) return null;
  const b = steps[steps.length - 1]!;
  const size = b.n > a.n ? (b.step.to - a.step.to) / (b.n - a.n) : 1;
  if (size <= 0) return null;
  if (a.step.from === null) return 1;
  const page = a.n + (a.step.from - a.step.to) / size;
  return Number.isInteger(page) && page >= 1 ? page : null;
}

function nextEntry(container: Element, entries: PageEntry[], current: number | null): Element | null {
  if (current === null) return null;
  const next = entries.find((e) => e.n === current + 1 && e.clickable);
  if (next) return next.el;
  // ASP.NET grids: "1 2 ... 10 ..." where the last dots lead to page 11.
  const now = entries.find((e) => e.n === current);
  const later = entries.find((e) => e.n > current);
  return (
    Array.from(container.querySelectorAll(CLICKABLE)).find(
      (el) =>
        /^(…|\.{2,3})$/.test(textOf(el)) &&
        (!now || (now.el.compareDocumentPosition(el) & 4) !== 0) &&
        (!later || (later.el.compareDocumentPosition(el) & 2) !== 0),
    ) ?? null
  );
}

/** Reads `container` as a row of page numbers; null when it is not one. */
export function readPager(container: Element): Pager | null {
  const entries = readEntries(container);
  if (!looksLikePager(entries) || isCalendar(container, entries)) return null;
  const current = currentPage(container, entries);
  return { container, entries, current, next: nextEntry(container, entries, current) };
}

/** Every visible row of page numbers outside the matched items. */
export function findPagers(doc: Document, items: Element[]): Pager[] {
  const plain = Array.from(doc.querySelectorAll('li, span, div')).filter(
    (el) => el.childElementCount === 0 && pageNumber(el.textContent ?? '') !== null && looksClickable(el),
  );
  const controls = [...Array.from(doc.querySelectorAll(CLICKABLE)), ...plain].filter(
    (el) => numberOf(el) !== null && !(items.length > 1 && items.some((i) => i.contains(el))),
  );
  const found = new Map<Element, Pager>();
  const seen = new Set<Element>();
  for (const el of controls) {
    if ([...found.keys()].some((c) => c.contains(el))) continue;
    let box: Element | null = el.parentElement;
    let best: Pager | null = null;
    for (let depth = 0; box && depth < 6 && box.localName !== 'body'; depth++, box = box.parentElement) {
      if (items.some((i) => box!.contains(i))) break;
      if (seen.has(box) && !best) continue;
      seen.add(box);
      const pager = readPager(box);
      // Grow only while the parent adds numbers, so the smallest complete row wins.
      if (pager && (!best || pager.entries.length > best.entries.length)) best = pager;
      else if (best && !pager) break;
    }
    if (!best || isHidden(best.container)) continue;
    for (const inner of [...found.keys()]) if (best.container.contains(inner)) found.delete(inner);
    found.set(best.container, best);
  }
  return [...found.values()];
}

/** True when `el` sits in or right beside the row, after its last number. */
export function followsPager(el: Element, pager: Pager): boolean {
  const last = pager.entries[pager.entries.length - 1]!.el;
  if (!(last.compareDocumentPosition(el) & 4)) return false;
  let box: Element | null = pager.container;
  for (let up = 0; box && up <= 2 && box.localName !== 'body'; up++, box = box.parentElement) {
    if (box.contains(el)) return true;
  }
  return false;
}
