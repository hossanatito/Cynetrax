/** R8: scoring everything on the page that might lead to the next items. */
import type { NextCandidate, NextSpec } from '@/shared/types';
import { CLICKABLE, classWords, commonAncestor, hasLayout, isDisabled, isHidden, labelsOf, looksClickable, realHref, withoutHash } from './dom';
import { addressStep, pageUrlFor } from './address';
import {
  controlLocators,
  directionOf,
  displayLabel,
  innermostControl,
  nextState,
  pagerLocators,
  resolveControl,
  type Direction,
} from './control';
import { findPagers, followsPager, readPager, type Pager } from './pager';
import { labelMeaning, wordsOf } from './words';

/** Clue weights, strongest first as in the PRD. */
const SCORE = {
  rel: 50,
  named: 38,
  words: 30,
  arrow: 18,
  afterNumbers: 15,
  inPager: 5,
  near: 10,
  numbers: 30,
};
const MIN_SCORE = 20;

const REASON = {
  rel: 'marked as next by the page',
  named: 'named "next" in the page code',
  words: 'its label says so',
  arrow: 'its label is an arrow',
  afterNumbers: 'right after the page numbers',
  numbers: 'a row of page numbers',
  near: 'close to the end of the list',
};

const CAROUSEL = /carousel|slick|swiper|slider|slideshow|owl|glide|splide|flickity|lightbox|gallery/i;
const CALENDAR = /calendar|datepicker|date-picker|flatpickr|daterange/i;
const PAGER = /pag(er|ing|inat)/i;

interface Place {
  /** 0 to 1, 1 being right after the list. */
  near: number;
  far: boolean;
  before: boolean;
}

/** Measures distance in document order, which also works without layout. */
function placeFinder(doc: Document, items: Element[]): (el: Element) => Place {
  if (items.length === 0) return () => ({ near: 0, far: false, before: false });
  const order = new Map(Array.from(doc.querySelectorAll('*')).map((el, i) => [el, i]));
  let start = Infinity;
  let end = -1;
  for (const item of items) {
    const i = order.get(item);
    if (i === undefined) continue;
    start = Math.min(start, i);
    end = Math.max(end, i + item.querySelectorAll('*').length);
  }
  return (el) => {
    const at = order.get(el) ?? 0;
    const before = at < start;
    const gap = before ? start - at : Math.max(0, at - end);
    const near = Math.max(0, 1 - gap / 200) * (before ? 0.4 : 1);
    return { near, far: gap > 400, before };
  };
}

const classOf = (el: Element) => el.getAttribute('class') ?? '';

function ancestors(el: Element): Element[] {
  const out: Element[] = [];
  for (let p: Element | null = el; p && p.localName !== 'body'; p = p.parentElement) out.push(p);
  return out;
}

function clickables(doc: Document): Element[] {
  const all = Array.from(doc.querySelectorAll(CLICKABLE));
  // Plain elements with a script behind them: only the mouse pointer gives them away.
  const plain = Array.from(doc.querySelectorAll('div, span, li, p')).filter((el) => {
    if (el.childElementCount > 2 || (el.textContent ?? '').length > 60 || el.closest(CLICKABLE)) return false;
    if (el.querySelector(CLICKABLE)) return false;
    const m = labelMeaning(displayLabel(el) ?? '');
    return (m === 'next' || m === 'more' || m === 'arrow') && looksClickable(el);
  });
  const own = plain.filter((el) => !plain.some((p) => p !== el && p.contains(el)));
  return [...all, ...own];
}

/** Address in `<link rel="next">`. */
function headNext(doc: Document): string | null {
  const href = doc.querySelector('link[rel~="next"]')?.getAttribute('href');
  try {
    return href ? withoutHash(new URL(href, doc.baseURI).href) : null;
  } catch {
    return null;
  }
}

function typeOf(el: Element, d: Direction): NextSpec['type'] {
  if (d.dir !== 'more') return 'next';
  // "More" with an address (Hacker News) opens the next page. "Load more" keeps
  // its type: there the address is mostly a fallback for browsers without script.
  const href = realHref(el);
  if (!href) return 'loadmore';
  const words = wordsOf(displayLabel(el) ?? '');
  return d.rel || words.length === 1 || /^(see|view|ver|voir)$/.test(words[0] ?? '') ? 'next' : 'loadmore';
}

const WEAK_SCROLL = 20;

interface Scored extends NextCandidate {
  el: Element;
}

export function findNextCandidates(doc: Document, items: Element[]): NextCandidate[] {
  const place = placeFinder(doc, items);
  const pagers = findPagers(doc, items);
  const linkNext = headNext(doc);
  const inItem = (el: Element) => items.length > 1 && items.some((i) => i.contains(el));
  const found: Scored[] = [];

  for (const el of clickables(doc)) {
    if (inItem(el)) continue;
    const d = directionOf(el);
    const href = realHref(el);
    const isHeadNext = !!href && linkNext === withoutHash(href) && labelMeaning(displayLabel(el) ?? '') !== 'number';
    if (d.dir !== 'next' && d.dir !== 'more' && !(isHeadNext && d.dir === null)) continue;

    const up = ancestors(el);
    if (up.some((p) => CALENDAR.test(classOf(p))) || el.closest('[role="grid"]')) continue;
    const carousel = up.find((p) => CAROUSEL.test(classOf(p)) || p.getAttribute('aria-roledescription') === 'carousel');
    if (carousel && !items.some((i) => carousel.contains(i))) continue;
    if (isHidden(el)) continue;

    const where = place(el);
    const pager = pagers.find((p) => followsPager(el, p));
    const reasons: string[] = [];
    let score = 0;
    const add = (points: number, reason?: string) => {
      score += points;
      if (reason && !reasons.includes(reason)) reasons.push(reason);
    };

    // A link to the next article is also marked rel=next; its label is a title.
    if (d.rel || isHeadNext) add(d.unrelated ? SCORE.rel / 2 : SCORE.rel, REASON.rel);
    else if (d.named) add(d.unrelated ? SCORE.named / 3 : SCORE.named, REASON.named);
    if (d.label === 'words') add(SCORE.words, REASON.words);
    if (d.label === 'arrow') add(SCORE.arrow, REASON.arrow);
    if (pager && d.dir === 'next') add(SCORE.afterNumbers, REASON.afterNumbers);
    else if (up.some((p) => PAGER.test(classOf(p)) || PAGER.test(p.getAttribute('aria-label') ?? ''))) add(SCORE.inPager);
    add(Math.round(where.near * SCORE.near), where.near > 0.5 && !where.before ? REASON.near : undefined);

    if (where.far && !d.rel) add(-10);
    if (carousel) add(-25);
    if (isDisabled(el)) add(-8);
    if (d.dir === 'more' && !d.rel) {
      // "More" above the list is a menu; with an address unlike this one, a section link.
      if (where.before) add(-25);
      if (href && !addressStep(doc.URL, href)) add(-15);
    }
    if (score < MIN_SCORE) continue;
    const spec: NextSpec = { type: typeOf(el, d), locators: controlLocators(el, doc), label: displayLabel(el) };
    found.push({ el, spec, score, reasons });
  }

  for (const pager of pagers) {
    const where = place(pager.container);
    const bestNext = Math.max(0, ...found.filter((f) => f.spec.type === 'next' && pagerHolds(pager, f.el)).map((f) => f.score));
    let score = SCORE.numbers + Math.round(where.near * SCORE.near) - (where.far ? 10 : 0) - (pager.next ? 0 : 8);
    if (pager.current === null) score -= 8;
    // Next moves on by one page too, and does not depend on which numbers are shown.
    if (bestNext > 0) score = Math.min(score, bestNext - 5);
    const reasons = [REASON.numbers];
    if (where.near > 0.5 && !where.before) reasons.push(REASON.near);
    found.push({ el: pager.container, spec: pagerSpec(pager, doc), score, reasons });
  }

  const controls = dropTwins(dropLastPageArrows(found)).sort((a, b) => b.score - a.score);
  const scroll = scrollCandidate(doc, items, controls.length > 0);
  // Any page could scroll. Without a sign that this one loads more, "only this page" is the better guess.
  const none: NextCandidate = { spec: { type: 'none', locators: [] }, score: 0, reasons: ['only this page'] };
  const weakScroll = scroll.score < WEAK_SCROLL;
  const strong: NextCandidate[] = controls.map(({ spec, score, reasons }) => ({ spec, score, reasons }));
  if (!weakScroll) strong.push(scroll);
  strong.sort((a, b) => b.score - a.score);
  return weakScroll ? [...strong, none, scroll] : [...strong, none];
}

function pagerHolds(pager: Pager, el: Element): boolean {
  return pager.container.contains(el) || followsPager(el, pager);
}

function pagerSpec(pager: Pager, doc: Document): NextSpec {
  const all = pager.entries.map((e) => String(e.n));
  const label = all.length > 7 ? [...all.slice(0, 5), '…', all[all.length - 1]] : all;
  return { type: 'numbered', locators: pagerLocators(pager.container, doc), label: label.join(' ') };
}

/** In "› »" the double arrow is the last page. */
function dropLastPageArrows(list: Scored[]): Scored[] {
  const isDouble = (el: Element) => /^\s*(»|>>|››|❯❯|⏭)\s*$/.test(labelsOf(el).text);
  return list.filter((c) => {
    if (!isDouble(c.el) || labelMeaning(displayLabel(c.el) ?? '') === 'next') return true;
    const row = c.el.closest('ul, ol, nav') ?? c.el.parentElement;
    return !list.some((o) => o !== c && o.spec.type === 'next' && !isDouble(o.el) && row?.contains(o.el));
  });
}

/** Pagers above and below the list lead to the same page: keep the better one. */
function dropTwins(list: Scored[]): Scored[] {
  const best = new Map<string, Scored>();
  for (const c of list) {
    const key = `${c.spec.type}|${c.spec.label ?? ''}|${realHref(c.el) ?? ''}`;
    const old = best.get(key);
    if (!old || c.score > old.score) best.set(key, c);
  }
  return [...best.values()];
}

const LOADER_WORDS = new Set(['infinite', 'sentinel', 'loader', 'loading', 'spinner', 'waypoint']);

function scrollCandidate(doc: Document, items: Element[], hasControls: boolean): NextCandidate {
  const reasons: string[] = [];
  if (scrollEvidence(doc, items)) reasons.push('the page seems to load more at the end of the list');
  else reasons.push('works when the page loads more while scrolling');
  const evident = reasons[0]!.startsWith('the page');
  return { spec: { type: 'scroll', locators: [] }, score: evident ? (hasControls ? 12 : 30) : 5, reasons };
}

function scrollEvidence(doc: Document, items: Element[]): boolean {
  const last = items[items.length - 1];
  const list = commonAncestor(items);
  if (!last || !list) return false;
  // A virtualised list reserves room for the rows it has not drawn.
  if (hasLayout(doc)) {
    const end = Math.max(...items.map((i) => i.getBoundingClientRect().bottom));
    const screen = doc.documentElement.clientHeight || 600;
    if (list.getBoundingClientRect().bottom - end > screen) return true;
  }
  const around = [list, list.parentElement].filter((e): e is Element => !!e && e.localName !== 'body');
  // "ecomerce-items-scroll", but not utility classes such as "scroll-smooth".
  if (around.some((e) => classWords(e).includes('infinite') || Array.from(e.classList).some((c) => /[a-z]-scroll$/i.test(c) && !/overflow|no-scroll/i.test(c)))) {
    return true;
  }
  const scope = list.parentElement ?? list;
  return Array.from(scope.querySelectorAll('[class], [id], [data-next-page], [data-next-url], [role="progressbar"], [aria-busy="true"]')).some((e) => {
    if (!(last.compareDocumentPosition(e) & 4) || last.contains(e) || items.includes(e)) return false;
    if (items.some((i) => i.contains(e))) return false;
    if (e.getAttribute('role') === 'progressbar' || e.getAttribute('aria-busy') === 'true') return true;
    // An empty marker that a script watches: "scroll-more", data-next-page="2".
    const words = classWords(e);
    const isMarker = !e.textContent?.trim() && e.childElementCount === 0;
    if (isMarker && (words.includes('scroll') || (words.includes('load') && words.includes('more')))) return true;
    if (isMarker && Array.from(e.attributes).some((a) => /^data-next(-|$)/.test(a.name))) return true;
    return [...words, ...e.id.toLowerCase().split(/[-_]+/)].some((w) => LOADER_WORDS.has(w));
  });
}

/**
 * Address of page `n`. The page numbers beside the control settle it where they
 * can: "?page=1" behind Next may be the second page, or the first one again.
 */
export function addressOfPage(doc: Document, spec: NextSpec, n: number): string | null {
  const control = resolveControl(doc, spec);
  if (!control) return null;
  for (const pager of findPagers(doc, [])) {
    if (!pagerHolds(pager, control)) continue;
    const hrefOf = (page: number) => {
      const entry = pager.entries.find((e) => e.n === page);
      return entry && realHref(entry.el);
    };
    const exact = hrefOf(n);
    if (exact) return exact;
    const second = hrefOf(2);
    const derived = second ? pageUrlFor(doc.URL, second, n) : null;
    if (derived) return derived;
  }
  const { href } = nextState(doc, spec);
  return href ? pageUrlFor(doc.URL, href, n) : null;
}

/** R8, "or the user picks the control": describes what was clicked. */
export function describeControl(el: Element, doc: Document, items: Element[]): NextCandidate | null {
  if (el === doc.documentElement || el === doc.body) return null;
  const reasons = ['picked by you'];

  const holder = readPager(el);
  if (holder) return { spec: pagerSpec(holder, doc), score: 100, reasons };

  const control = innermostControl(el);
  const known = findNextCandidates(doc, items).find((c) => c.spec.type !== 'numbered' && samePlace(doc, c.spec, control));
  if (known) return { ...known, score: 100, reasons: [...reasons, ...known.reasons] };

  const pager = findPagers(doc, items).find((p) => p.entries.some((e) => e.el === control || e.el.contains(control)));
  if (pager) return { spec: pagerSpec(pager, doc), score: 100, reasons };

  const d = directionOf(control);
  return {
    spec: { type: typeOf(control, d), locators: controlLocators(control, doc), label: displayLabel(control) },
    score: 100,
    reasons,
  };
}

function samePlace(doc: Document, spec: NextSpec, el: Element): boolean {
  const first = spec.locators[0];
  return first !== undefined && Array.from(doc.querySelectorAll(first)).includes(el) && displayLabel(el) === spec.label;
}
