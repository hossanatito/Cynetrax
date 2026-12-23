/** Comparing elements: are these two the same kind of block? */
import { classClues } from './selectors';

const AD = /^(ads?|advert|advertisement|adslot|sponsored|sponsor|promo|promotion|banner)$/i;

const TEXT_TAG = /^(p|h[1-6]|td|th|dd|dt)$/;
/** Never part of a block's structure. */
const NOT_STRUCTURE = /^(br|wbr|script|style|b|i|em|strong|u|s|mark|sub|sup|font|abbr)$/;

interface Shape {
  semantic: Set<string>;
  utility: Set<string>;
  /** Tag paths of the descendants, down to three levels, e.g. "div>a". */
  paths: Set<string>;
  isAd: boolean;
}

/** Caches element shapes for the length of one action; the page may change between actions. */
export class Shapes {
  private cache = new Map<Element, Shape>();

  of(el: Element): Shape {
    let shape = this.cache.get(el);
    if (!shape) {
      const clues = classClues(el);
      shape = {
        semantic: new Set(clues.filter((c) => c.semantic).map((c) => c.css)),
        utility: new Set(clues.filter((c) => !c.semantic).map((c) => c.css)),
        paths: tagPaths(el),
        isAd: clues.some((c) => c.name.split(/[-_]+/).some((word) => AD.test(word))),
      };
      this.cache.set(el, shape);
    }
    return shape;
  }

  /** Same kind of block: same tag, compatible classes, and mostly the same insides. */
  similar(a: Element, b: Element): boolean {
    if (a === b) return true;
    if (a.localName !== b.localName) return false;
    const x = this.of(a);
    const y = this.of(b);
    // A title row that spans the table is not one of its rows.
    if (a.localName === 'tr') {
      const [few, many] = [a.childElementCount, b.childElementCount].sort((m, n) => m - n) as [number, number];
      if (few < many / 2) return false;
    }
    // Paragraphs and headings stay the same thing with or without a link inside.
    const leaf = TEXT_TAG.test(a.localName) || (x.paths.size === 0 && y.paths.size === 0);
    const common = overlap(x.paths, y.paths);
    const dice = leaf ? 1 : (2 * common) / (x.paths.size + y.paths.size);
    if (x.semantic.size && y.semantic.size) {
      if (overlap(x.semantic, y.semantic)) return dice >= 0.25;
      // Lists that give every item its own class name.
      return !x.isAd && !y.isAd && !leaf && common >= 3 && dice >= 0.8;
    }
    if (x.semantic.size || y.semantic.size) return x.isAd === y.isAd && !leaf && common >= 2 && dice >= 0.7;
    if (x.utility.size || y.utility.size) {
      const shared = overlap(x.utility, y.utility) / Math.max(x.utility.size, y.utility.size);
      if (shared < 0.5) return false;
    }
    if (dice >= 0.6) return true;
    // One of them only lacks optional parts, such as a date or a picture.
    return common > 0 && common === Math.min(x.paths.size, y.paths.size) && dice >= 0.3;
  }

  /** Same tag and compatible classes, whatever is inside. `exact`: the same set of classes. */
  sameKind(a: Element, b: Element, exact = false): boolean {
    if (a === b) return true;
    if (a.localName !== b.localName) return false;
    const x = this.of(a);
    const y = this.of(b);
    if (exact) {
      return (
        x.semantic.size === y.semantic.size &&
        overlap(x.semantic, y.semantic) === x.semantic.size &&
        x.utility.size === y.utility.size &&
        overlap(x.utility, y.utility) === x.utility.size
      );
    }
    if (x.semantic.size && y.semantic.size) return overlap(x.semantic, y.semantic) > 0;
    if (x.semantic.size || y.semantic.size) return false;
    const most = Math.max(x.utility.size, y.utility.size);
    return most === 0 || overlap(x.utility, y.utility) >= most / 2;
  }
}

function overlap(a: Set<string>, b: Set<string>): number {
  let n = 0;
  for (const v of a) if (b.has(v)) n++;
  return n;
}

function tagPaths(root: Element): Set<string> {
  const paths = new Set<string>();
  const walk = (el: Element, prefix: string, depth: number) => {
    for (let c = el.firstElementChild; c; c = c.nextElementSibling) {
      if (NOT_STRUCTURE.test(c.localName)) continue;
      const path = prefix ? `${prefix}>${c.localName}` : c.localName;
      paths.add(path);
      if (depth < 3) walk(c, path, depth + 1);
    }
  };
  walk(root, '', 1);
  return paths;
}

/** Elements from just below `ancestor` down to `el`. Empty when they are the same element. */
export function chainBetween(ancestor: Element, el: Element): Element[] {
  const chain: Element[] = [];
  for (let e: Element | null = el; e && e !== ancestor; e = e.parentElement) chain.unshift(e);
  return chain;
}

/** Elements in `root` reached by the same kinds of steps as `chain`. */
export function followChain(root: Element, chain: Element[], shapes: Shapes, exact = false): Element[] {
  let level = [root];
  for (const step of chain) {
    const next: Element[] = [];
    for (const el of level) {
      for (let c = el.firstElementChild; c; c = c.nextElementSibling) if (shapes.sameKind(step, c, exact)) next.push(c);
    }
    if (!next.length) return [];
    level = next;
  }
  return level;
}

/** Share of the inside structure two elements have in common, 0 to 1. */
export function likeness(a: Element, b: Element, shapes: Shapes): number {
  const x = shapes.of(a).paths;
  const y = shapes.of(b).paths;
  return x.size + y.size === 0 ? 1 : (2 * overlap(x, y)) / (x.size + y.size);
}

/** Number of separate pieces of text or pictures inside. */
export function countLeaves(root: Element, max = 10): number {
  let n = 0;
  const walk = (el: Element) => {
    if (n >= max) return;
    let ownText = false;
    for (let c = el.firstChild; c; c = c.nextSibling) {
      if (c.nodeType === 3 && c.nodeValue!.trim()) ownText = true;
      else if (c.nodeType === 1) walk(c as Element);
    }
    if (ownText || el.localName === 'img') n++;
  };
  walk(root);
  return n;
}

/** Text of `root` that is not inside any of `parts`, ignoring separators such as "|". */
export function hasOtherContent(root: Element, parts: Element[]): boolean {
  const inside = new Set(parts);
  const walk = (el: Element): boolean => {
    if (inside.has(el)) return false;
    if (el.localName === 'img') return true;
    if (el.localName === 'script' || el.localName === 'style') return false;
    for (let c = el.firstChild; c; c = c.nextSibling) {
      if (c.nodeType === 3 && /[\p{L}\p{N}]/u.test(c.nodeValue!)) return true;
      if (c.nodeType === 1 && walk(c as Element)) return true;
    }
    return false;
  };
  return walk(root);
}

const CELL_NAME = /(^|[-_])(cell|td)($|[-_])/i;

/** A cell of a table, or of a table made from other elements: its position decides what it means. */
export function isCell(el: Element): boolean {
  if (/^(td|th|dd|dt)$/.test(el.localName)) return true;
  if (/^(cell|gridcell|rowheader)$/.test(el.getAttribute('role') ?? '')) return countLeaves(el, 3) < 3;
  return Array.from(el.classList).some((c) => CELL_NAME.test(c)) && countLeaves(el, 3) < 3;
}
