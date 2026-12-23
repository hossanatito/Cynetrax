/** One control: which way it leads, how to find it again, and the state it is in. */
import type { NextSpec, NextState } from '@/shared/types';
import { isStableToken, safeQueryAll, simpleSelector, uniqueSelectors } from '@/core/matching/selectors';
import { CLICKABLE, classWords, isDisabled, isHidden, labelsOf, realHref } from './dom';
import { readPager, type Pager } from './pager';
import { labelMeaning, normalise, sameLabel } from './words';

export interface Direction {
  dir: 'next' | 'more' | 'prev' | 'edge' | null;
  /** The page's code calls it next: rel, or a class such as "pager-next". */
  rel: boolean;
  named: boolean;
  /** Which kind of label pointed the way. */
  label: 'words' | 'arrow' | null;
  /** The label has words that are not about paging, e.g. an article title. */
  unrelated: boolean;
  loading: boolean;
}

// "slick-next", "next-article", "next-month": next, but not the next page of the list.
const NOT_PAGES = new Set(
  'slick swiper owl glide splide flickity carousel slide slides slider month week day year article story chapter post image photo'.split(' '),
);

/** Elements that stand for the control alone: itself and wrappers with nothing else to click. */
function shell(el: Element): Element[] {
  const out = [el];
  for (let p = el.parentElement; p && out.length < 3 && p.localName !== 'body'; p = p.parentElement) {
    if (p.querySelectorAll(CLICKABLE).length > 1) break;
    out.push(p);
  }
  return out;
}

const relOf = (el: Element) => (el.getAttribute('rel') ?? '').toLowerCase().split(/\s+/);

export function directionOf(el: Element): Direction {
  const around = shell(el);
  const rels = around.flatMap(relOf);
  const words = around.map(classWords).filter((w) => !w.some((x) => NOT_PAGES.has(x))).flat();
  const iconWords = Array.from(el.querySelectorAll('i, span, svg, use'))
    .flatMap((e) => [...classWords(e), ...classWordsOfHref(e)]);
  const { text, aria, extra } = labelsOf(el);
  const meanings = [aria, text, extra].map(labelMeaning);
  const has = (m: string) => meanings.some((x) => x === m);

  const result: Direction = {
    dir: null,
    rel: rels.includes('next'),
    named: words.some((w) => w === 'next' || w === 'older'),
    label: null,
    unrelated: false,
    loading: has('loading'),
  };
  if (rels.includes('prev') || rels.includes('previous')) return { ...result, rel: false, named: false, dir: 'prev' };

  const spoken = meanings.find((m) => m === 'next' || m === 'more' || m === 'prev' || m === 'edge');
  if (spoken) {
    const dir = spoken as 'next' | 'more' | 'prev' | 'edge';
    return { ...result, dir, label: 'words' };
  }
  if (has('number')) return { ...result, dir: null };
  // An unrelated description outweighs an arrow: aria-label "Next slide" on "›".
  result.unrelated = has('other');
  if (has('arrow-back')) return { ...result, dir: 'prev', label: 'arrow' };
  if (has('arrow') && !result.unrelated) return { ...result, dir: 'next', label: 'arrow' };
  if (result.rel || result.named) return { ...result, dir: 'next' };
  if (words.some((w) => w === 'prev' || w === 'previous')) return { ...result, dir: 'prev' };
  if (!result.unrelated && !text) {
    const icon = iconDirection(iconWords);
    if (icon) return { ...result, dir: icon, label: 'arrow' };
  }
  return result;
}

const classWordsOfHref = (el: Element) =>
  (el.getAttribute('href') ?? el.getAttribute('xlink:href') ?? '').toLowerCase().split(/[^a-z]+/);

function iconDirection(words: string[]): 'next' | 'prev' | null {
  if (!words.some((w) => /^(arrow|chevron|angle|caret|icon|pagination|next|prev)$/.test(w))) return null;
  if (words.some((w) => w === 'left' || w === 'prev' || w === 'previous' || w === 'back')) return 'prev';
  return words.some((w) => w === 'right' || w === 'next' || w === 'forward') ? 'next' : null;
}

/** Label for display: the words if there are any, else the accessible name, else the arrow. */
export function displayLabel(el: Element): string | undefined {
  const { text, aria, extra } = labelsOf(el);
  const label = /[\p{L}\p{N}]/u.test(text) ? text : aria || extra || text;
  return label ? label.slice(0, 80) : undefined;
}

export function innermostControl(el: Element): Element {
  const up = el.closest(CLICKABLE);
  if (up) return up;
  const inside = el.querySelectorAll(CLICKABLE);
  return inside.length === 1 ? inside[0]! : el;
}

/**
 * Is `el` still the control the user confirmed? A class path that found Next on
 * page 1 may find Previous on the last page, so the label decides.
 */
export function fitsSpec(el: Element, spec: NextSpec): boolean {
  const d = directionOf(el);
  const label = spec.label ?? '';
  const labels = Object.values(labelsOf(el)).filter(Boolean) as string[];
  const same = label !== '' && labels.some((l) => sameLabel(l, label));
  if (same) return true;
  if (d.loading && (spec.type === 'loadmore' || spec.type === 'next')) return true;
  const want = labelMeaning(label);
  if (want === 'more') return d.dir === 'more';
  if (want === 'next') return d.dir === 'next';
  if (want === 'arrow') {
    // "»" means last page beside "›", so another arrow is not good enough.
    return d.dir === 'next' && (d.label === 'words' || d.rel || d.named);
  }
  if (want === 'empty') return d.dir !== 'prev' && d.dir !== 'edge';
  return d.rel && d.dir === 'next';
}

function matchRank(el: Element, spec: NextSpec): number {
  const label = displayLabel(el) ?? '';
  return (isHidden(el) ? 0 : 4) + (isDisabled(el) ? 0 : 2) + (spec.label && normalise(label) === normalise(spec.label) ? 1 : 0);
}

const MAX_MATCHES = 300;

/** The row of page numbers a `numbered` spec points at. */
export function resolvePager(doc: Document, spec: NextSpec): Pager | null {
  for (const locator of spec.locators) {
    const pagers = safeQueryAll(doc, locator)
      .slice(0, MAX_MATCHES)
      .map(readPager)
      .filter((p): p is Pager => p !== null);
    const inner = pagers.filter((p) => !pagers.some((q) => q !== p && p.container.contains(q.container)));
    const visible = inner.filter((p) => !isHidden(p.container));
    const best = visible.find((p) => p.next) ?? visible[0] ?? inner[0];
    if (best) return best;
  }
  return null;
}

export function resolveControl(doc: Document, spec: NextSpec): Element | null {
  if (spec.type === 'none' || spec.type === 'scroll') return null;
  if (spec.type === 'numbered') return resolvePager(doc, spec)?.next ?? null;
  for (const locator of spec.locators) {
    let best: Element | null = null;
    let bestRank = -1;
    for (const el of safeQueryAll(doc, locator).slice(0, MAX_MATCHES)) {
      if (!fitsSpec(el, spec)) continue;
      const rank = matchRank(el, spec);
      // Later wins a tie: of two pagers, the one below the list.
      if (rank >= bestRank) [best, bestRank] = [el, rank];
    }
    if (best) return best;
  }
  return null;
}

export function nextState(doc: Document, spec: NextSpec): NextState {
  // Scrolling is always possible; only trying shows whether it adds anything.
  if (spec.type === 'scroll') return { status: 'ready', inPlace: true };
  const el = resolveControl(doc, spec);
  if (!el) return { status: 'missing', inPlace: false };
  const href = realHref(el);
  const status = isHidden(el) ? 'hidden' : isDisabled(el) ? 'disabled' : 'ready';
  return href ? { status, href, inPlace: false } : { status, inPlace: true };
}

const isPositional = (s: string) => s.includes(':nth-of-type');
/** "a" may be the only link on page 1, and one of many later. */
const isBareTag = (s: string) => /^[a-z][\w-]*$/.test(s);
/** A label with a number in it ("Go to page 2") is different on every page. */
const changesPerPage = (s: string) => /\[(aria-label|name|data-testid)="[^"]*\d/.test(s);

/**
 * Selectors that also hold on later pages, where a Previous control has
 * appeared or the numbers have moved. Loose ones are fine, because
 * resolveControl checks every match; pure position comes last.
 */
export function controlLocators(el: Element, doc: Document): string[] {
  const unique = uniqueSelectors(el, doc).filter((s) => !changesPerPage(s) && !isBareTag(s));
  const out: string[] = [];
  const parent = el.parentElement;
  if (relOf(el).includes('next')) out.push(`${el.localName}[rel~="next"]`);
  out.push(...unique.filter((s) => !isPositional(s)));
  if (parent && parent.localName !== 'body') out.push(`${simpleSelector(parent)} > ${simpleSelector(el)}`);
  out.push(...unique.filter(isPositional));
  return dedupe(out);
}

export function pagerLocators(container: Element, doc: Document): string[] {
  const unique = uniqueSelectors(container, doc).filter((s) => !changesPerPage(s) && !isBareTag(s));
  const own = simpleSelector(container);
  const out = unique.filter((s) => !isPositional(s));
  if (/[.[]/.test(own) || container.localName === 'nav') out.push(own);
  const parent = container.parentElement;
  if (parent && parent.localName !== 'body' && Array.from(parent.classList).some(isStableToken)) {
    out.push(`${simpleSelector(parent)} > ${own}`);
  }
  out.push(...unique.filter(isPositional));
  return dedupe(out);
}

const dedupe = (list: string[]) => [...new Set(list)];
