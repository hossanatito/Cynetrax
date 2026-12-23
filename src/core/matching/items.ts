/** Turning a set of blocks into selectors that find exactly those blocks, here and on the next page. */
import { classClues, escapeCss, isStableToken, nthOfType, safeQueryAll, type ClassClue } from './selectors';

/** Names so common that another part of the page may use them too. */
const COMMON_NAME = /^(item|items|card|box|entry|list-item|media|panel|block|cell|element|unit|tile|wrapper|inner|content)$/i;
const TELLING_TAG = /^(main|aside|nav|header|footer|table|tbody|article|section|ol|dl)$/;

export interface SolveOptions {
  /** Blocks the user removed: never matched again. */
  avoid?: Set<Element>;
  /** Blocks outside `want` that may be matched as well. Default: none. */
  accept?: (el: Element) => boolean;
}

/** Clues every element has, in the order of the first one. */
export function commonClues(els: Element[]): ClassClue[] {
  let shared = classClues(els[0]!);
  for (const el of els.slice(1)) {
    if (!shared.length) break;
    const css = new Set(classClues(el).map((c) => c.css));
    shared = shared.filter((c) => css.has(c.css));
  }
  return shared;
}

interface Level {
  css: string;
  /** Says something about which part of the page this is. */
  telling: boolean;
}

/** One entry per ancestor level shared by all blocks, nearest first. */
function ancestorLevels(want: Element[]): Level[] {
  const levels: Level[] = [];
  let current = new Set(want);
  while (levels.length < 8) {
    const parents = new Set<Element>();
    for (const el of current) if (el.parentElement) parents.add(el.parentElement);
    const list = [...parents];
    const first = list[0];
    if (!first || list.some((p) => p.localName !== first.localName || p.localName === 'body' || p.localName === 'html')) break;
    if (list.length === 1 && isStableToken(first.id)) {
      levels.push({ css: `#${escapeCss(first.id)}`, telling: true });
      break;
    }
    const clues = commonClues(list);
    const semantic = clues.filter((c) => c.semantic).slice(0, 2);
    levels.push({
      css: first.localName + (semantic.length ? semantic : clues.slice(0, 2)).map((c) => c.css).join(''),
      telling: semantic.length > 0 || TELLING_TAG.test(first.localName),
    });
    current = parents;
  }
  return levels;
}

function closestCommonAncestor(els: Element[]): Element | null {
  let common = els[0]!.parentElement;
  for (const el of els) while (common && !common.contains(el)) common = common.parentElement;
  return common;
}

/** Position from the top of the page, or from the nearest element with a stable id. */
function pathTo(el: Element): string {
  const steps: string[] = [];
  for (let e: Element | null = el; e; e = e.parentElement) {
    if (e.localName === 'body' || e.localName === 'html') {
      steps.unshift('body');
      break;
    }
    if (isStableToken(e.id)) {
      steps.unshift(`#${escapeCss(e.id)}`);
      break;
    }
    steps.unshift(nthOfType(e));
  }
  return steps.join(' > ');
}

/** What an element contains, as arguments for :has(), most telling first. */
function features(el: Element): string[] {
  const named: string[] = [];
  const plain: string[] = [];
  const count = new Map<string, number>();
  for (const c of Array.from(el.children)) {
    if (/^(script|style|br|hr)$/.test(c.localName)) continue;
    const n = (count.get(c.localName) ?? 0) + 1;
    count.set(c.localName, n);
    if (n === 1) plain.push(`> ${c.localName}`);
    for (const clue of classClues(c)) if (clue.semantic) named.push(`> ${c.localName}${clue.css}`);
    for (const g of Array.from(c.children)) {
      plain.push(`> ${c.localName} > ${g.localName}`);
      for (const clue of classClues(g)) if (clue.semantic) named.push(`> ${c.localName} > ${g.localName}${clue.css}`);
    }
  }
  for (const [tag, n] of count) if (n > 1) plain.push(`> ${tag}:nth-of-type(${n})`, `> ${tag}:nth-of-type(2)`);
  return [...new Set([...named, ...plain])];
}

/** The first features that all blocks share. */
function commonFeatures(want: Element[]): string[] {
  let shared = features(want[0]!);
  for (const el of want.slice(1)) {
    if (!shared.length) break;
    const mine = new Set(features(el));
    shared = shared.filter((f) => mine.has(f));
  }
  return shared;
}

/** A suffix such as ":has(> h3)" or ":not(.ad)" that keeps `want` and drops `extras`. */
function separator(want: Element[], shared: string[], extras: Element[]): string | null {
  const having = extras.map((x) => new Set(features(x)));
  for (const f of shared) if (having.every((h) => !h.has(f))) return `:has(${f})`;
  const wantTokens = new Set(want.flatMap((w) => classClues(w).map((c) => c.css)));
  let left = extras;
  let suffix = '';
  for (let i = 0; i < 3 && left.length; i++) {
    const own = classClues(left[0]!).find((c) => !wantTokens.has(c.css));
    if (!own) return null;
    suffix += `:not(${own.css})`;
    left = left.filter((x) => !x.matches(own.css));
  }
  return left.length ? null : suffix;
}

/**
 * Two or three selectors, best first, each matching every element of `want` and
 * nothing that `options` does not allow. Empty when no such selector exists.
 */
export function solveItems(doc: Document, want: Element[], options: SolveOptions = {}): string[] {
  const wanted = new Set(want);
  const allowed = (el: Element) => wanted.has(el) || (!options.avoid?.has(el) && !!options.accept?.(el));
  const isRight = (selector: string) => {
    const found = safeQueryAll(doc, selector);
    return found.length >= wanted.size && found.every(allowed) && found.filter((f) => wanted.has(f)).length === wanted.size;
  };

  const tags = [...new Set(want.map((w) => w.localName))];
  const tag = tags.length === 1 ? tags[0]! : `:is(${tags.join(', ')})`;
  const clues = commonClues(want);
  const semantic = clues.filter((c) => c.semantic);
  const levels = ancestorLevels(want);
  const shared = commonFeatures(want);

  const namedUnits = [
    ...semantic.slice(0, 4).map((c) => tag + c.css),
    ...(semantic.length > 1 ? [tag + semantic.slice(0, 3).map((c) => c.css).join('')] : []),
  ];
  const looksUnit = clues.some((c) => !c.semantic)
    ? [tag + clues.filter((c) => !c.semantic).slice(0, 4).map((c) => c.css).join('')]
    : [];
  const telling = levels.flatMap((level, k) => (level.telling ? [k === 0 ? `${level.css} > ` : `${level.css} `] : []));
  const childPaths = levels.map((_, k) => `${levels.slice(0, k + 1).reverse().map((l) => l.css).join(' > ')} > `);
  const common = closestCommonAncestor(want);
  const position = common
    ? `${pathTo(common)} > ${levels.slice(0, depthBelow(common, want[0]!) - 1).reverse().map((l) => `${l.css} > `).join('')}`
    : '';

  // The extras of a unit are looked up once; a context can only remove some of them.
  const extrasOf = new Map<string, Element[]>();
  const extras = (unit: string) => {
    let list = extrasOf.get(unit);
    if (!list) extrasOf.set(unit, (list = safeQueryAll(doc, unit).filter((el) => !allowed(el))));
    return list;
  };
  const search = (contexts: string[], units: string[], separate: boolean): string | null => {
    for (const context of contexts) {
      for (const unit of units) {
        const wrong = context ? extras(unit).filter((x) => x.matches(context + unit)) : extras(unit);
        const suffix = wrong.length === 0 ? '' : separate ? separator(want, shared, wrong) : null;
        if (suffix !== null && isRight(context + unit + suffix)) return context + unit + suffix;
      }
    }
    return null;
  };

  const distinct = namedUnits.filter((_, i) => !(semantic[i] && COMMON_NAME.test(semantic[i]!.name)));
  const plain = shared.find((f) => !/[.[]/.test(f));
  const structural = plain ? [`${tag}:has(${plain})`] : [];
  const out: string[] = [];
  const push = (selector: string | null) => {
    if (selector && !out.includes(selector) && out.length < 3) out.push(selector);
  };

  const best =
    search([''], distinct, false) ??
    search(telling, namedUnits, false) ??
    search([''], namedUnits, false) ??
    search([...telling, ...childPaths], namedUnits, false) ??
    search([...telling], [...looksUnit, tag], false) ??
    search(['', ...telling, ...childPaths], namedUnits, true) ??
    // Nothing has a name: the longer the path, the less likely it fits something else on the next page.
    search([...telling, ...childPaths.reverse()], [...looksUnit, tag], true) ??
    search([''], [...looksUnit, tag], true);
  push(best);
  // A second way that does not rely on the block's own class names.
  push(search([...telling, ...childPaths], [...structural, tag], true) ?? search(childPaths, [...namedUnits, ...looksUnit], true));
  if (position) push(search([position], [...structural, tag], true));
  return out;
}

function depthBelow(ancestor: Element, el: Element): number {
  let n = 0;
  for (let e: Element | null = el; e && e !== ancestor; e = e.parentElement) n++;
  return n;
}

/** One selector for one element, by position. Only for when nothing else tells it apart. */
export function positionSelector(el: Element): string {
  const index = Array.from(el.parentElement?.children ?? []).indexOf(el) + 1;
  return el.parentElement ? `${pathTo(el.parentElement)} > ${el.localName}:nth-child(${index})` : el.localName;
}

/**
 * Selectors for blocks from unlike places: one selector for what they share if
 * possible, otherwise a selector list with one part per place.
 */
export function solveUnion(doc: Document, want: Element[], options: SolveOptions): string[] {
  const exact = solveItems(doc, want, { avoid: options.avoid });
  if (exact.length) return exact;
  const general = solveItems(doc, want, options);
  if (general.length) return general;

  const byParent = new Map<Element | null, Element[]>();
  for (const el of want) {
    const list = byParent.get(el.parentElement);
    if (list) list.push(el);
    else byParent.set(el.parentElement, [el]);
  }
  // Within one list, unlike blocks need their own part as well.
  const parts: string[][] = [];
  for (const group of byParent.values()) {
    const solved = solveItems(doc, group, options);
    if (solved.length) {
      parts.push(solved);
      continue;
    }
    for (const el of group) {
      const single = solveItems(doc, [el], options);
      parts.push(single.length ? single : [positionSelector(el)]);
    }
  }
  const combined = [0, 1, 2].map((i) => parts.map((p) => p[Math.min(i, p.length - 1)]!).join(', '));
  return [...new Set(combined)];
}
