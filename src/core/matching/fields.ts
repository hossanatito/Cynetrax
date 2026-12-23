/** Building the locators that find one field inside its block. */
import { classClues, safeQueryAll, typeIndex } from './selectors';
import { commonClues } from './items';
import { chainBetween, followChain, isCell, type Shapes } from './structure';

export interface FieldExample {
  item: Element;
  el: Element;
}

const SAMPLE_SIZE = 150;
const NAMING_ATTRS = ['itemprop', 'data-testid', 'data-test', 'data-qa', 'data-field', 'data-label', 'property'];
/** Tags that mean something, so one of them in a block can be found by tag alone. */
const TELLING_TAGS = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'time', 'address', 'blockquote', 'figcaption']);
const REPEATING_TAGS = new Set(['a', 'li', 'img', 'button']);
const REPEATING_NAME = /tag|label|badge|chip|pill|genre|categor|keyword|skill|topic|author|email/i;

/** The examples' items plus an even spread of the others. */
function sampleItems(items: Element[], examples: FieldExample[]): Element[] {
  const sample = new Set(examples.map((e) => e.item));
  const step = Math.max(1, Math.floor(items.length / SAMPLE_SIZE));
  for (let i = 0; i < items.length; i += step) sample.add(items[i]!);
  return [...sample];
}

/**
 * Depth in the chain at which siblings of the same kind repeat inside one item
 * (tags on a quote), or -1. Table cells and fixed sets of parts are not groups.
 */
function groupLevel(sample: Element[], chain: Element[], shapes: Shapes): number {
  for (let g = chain.length - 1; g >= 0; g--) {
    const step = chain[g]!;
    if (isCell(step)) continue;
    const counts: number[] = [];
    for (const item of sample) {
      for (const parent of followChain(item, chain.slice(0, g), shapes, true)) {
        const n = followChain(parent, [step], shapes, true).length;
        if (n) counts.push(n);
      }
    }
    if (!counts.length || Math.max(...counts) < 2) continue;
    const varies = counts.some((n) => n !== counts[0]);
    const clues = classClues(step);
    const names = [...clues, ...(chain[g - 1] ? classClues(chain[g - 1]!) : [])].filter((c) => c.semantic);
    if (clues.some((c) => c.semantic)) {
      const reads = REPEATING_TAGS.has(step.localName) || names.some((c) => REPEATING_NAME.test(c.name));
      if (varies || reads) return g;
    } else if (clues.length) {
      if (varies) return g;
    } else if (varies && g > 0 && REPEATING_TAGS.has(step.localName)) {
      const siblings = Array.from(chain[g - 1]!.children);
      if (siblings.every((s) => s.localName === step.localName)) return g;
    }
  }
  return -1;
}

/** Every element of the field in an example's own item. */
function targetsOf(example: FieldExample, group: number, shapes: Shapes): Element[] {
  const chain = chainBetween(example.item, example.el);
  if (group < 0 || !chain[group]) return [example.el];
  return followChain(chain[group]!.parentElement!, chain.slice(group), shapes, true);
}

function countOfType(el: Element): number {
  let n = 0;
  for (let s = el.parentElement?.firstElementChild ?? null; s; s = s.nextElementSibling) if (s.localName === el.localName) n++;
  return n;
}

/**
 * One step of a positional path. The position counts from both ends, so when an
 * optional neighbour is missing the step finds nothing instead of finding the
 * element that moved into its place. `els` are the same step in each example.
 */
function strictStep(els: Element[]): string | null {
  const first = els[0]!;
  const tag = first.localName;
  if (els.some((e) => e.localName !== tag)) return null;
  const fromStart = new Set(els.map(typeIndex));
  const fromEnd = new Set(els.map((e) => countOfType(e) - typeIndex(e) + 1));
  let step = tag;
  if (fromStart.size === 1) step += `:nth-of-type(${[...fromStart][0]})`;
  if (fromEnd.size === 1) step += `:nth-last-of-type(${[...fromEnd][0]})`;
  if (step === tag) return null;
  // Neighbours known by name can never be this field.
  const own = new Set(els.flatMap((e) => classClues(e).map((c) => c.css)));
  const others = new Set<string>();
  for (const s of Array.from(first.parentElement!.children)) {
    if (s === first || s.localName !== tag) continue;
    const clue = classClues(s).find((c) => c.semantic && !own.has(c.css));
    if (clue) others.add(clue.css);
  }
  return step + [...others].slice(0, 3).map((css) => `:not(${css})`).join('');
}

function nthChildStep(els: Element[]): string | null {
  const positions = new Set(
    els.map((e) => {
      const siblings = Array.from(e.parentElement!.children);
      const i = siblings.indexOf(e);
      return `:nth-child(${i + 1}):nth-last-child(${siblings.length - i})`;
    }),
  );
  return positions.size === 1 ? els[0]!.localName + [...positions][0] : null;
}

function stepWithClue(els: Element[]): string | null {
  const tags = new Set(els.map((e) => e.localName));
  const clue = commonClues(els).find((c) => c.semantic);
  if (!clue) return null;
  return (tags.size === 1 ? els[0]!.localName : '') + clue.css;
}

interface Candidates {
  /** From names and telling tags, best first. */
  named: string[];
  /** From styling classes. */
  styled: string[];
  /** From position. */
  strict: string[];
}

function buildCandidates(chains: Element[][], group: number): Candidates {
  const depth = chains[0]!.length;
  const at = (i: number) => chains.map((c) => c[i]!);
  const last = at(depth - 1);
  const sameTag = last.every((e) => e.localName === last[0]!.localName);
  const tag = sameTag ? last[0]!.localName : '';
  const clues = commonClues(last);
  const semantic = clues.filter((c) => c.semantic).slice(0, 4);
  const styling = clues.filter((c) => !c.semantic).slice(0, 5);
  const named: string[] = [];
  const styled: string[] = [];

  for (const attr of NAMING_ATTRS) {
    const v = last[0]!.getAttribute(attr);
    if (v && v.length < 60 && last.every((e) => e.getAttribute(attr) === v)) {
      named.push(`:scope ${tag}[${attr}="${v.replace(/["\\]/g, '\\$&')}"]`);
    }
  }
  for (const c of semantic) named.push(`:scope ${tag}${c.css}`);
  if (semantic.length > 1) named.push(`:scope ${tag}${semantic.map((c) => c.css).join('')}`);

  // Steps from a level down to the field, by name where there is one, by position otherwise.
  const sameLength = chains.every((c) => c.length === depth);
  const stepAt = (i: number): string | null => {
    const byName = stepWithClue(at(i));
    if (byName) return byName;
    if (i === group) return at(i)[0]!.localName;
    const els = at(i);
    if (els.every((e) => e.localName === els[0]!.localName && countOfType(e) === 1)) return els[0]!.localName;
    return strictStep(els);
  };
  if (sameLength) {
    for (let i = depth - 1; i >= 0; i--) {
      const start = at(i);
      const telling = start.every((e) => e.localName === start[0]!.localName) && TELLING_TAGS.has(start[0]!.localName);
      const heads = [...(i < depth - 1 ? [stepWithClue(start)] : []), ...(telling ? [start[0]!.localName] : [])];
      for (const head of heads) {
        if (!head) continue;
        const rest: (string | null)[] = [];
        for (let k = i + 1; k < depth; k++) rest.push(stepAt(k));
        if (rest.every((s) => s !== null)) named.push([`:scope ${head}`, ...rest].join(' > '));
      }
    }
    if (semantic.length && depth > 1) {
      const full = chains[0]!.map((_, i) => stepAt(i));
      if (full.every((s) => s !== null)) named.push([':scope', ...full].join(' > '));
    } else if (semantic.length) {
      named.push(`:scope > ${tag}${semantic[0]!.css}`);
    }
  }

  for (const c of styling) styled.push(`:scope ${tag}${c.css}`);
  for (let i = 0; i < styling.length; i++) {
    for (let k = i + 1; k < styling.length; k++) styled.push(`:scope ${tag}${styling[i]!.css}${styling[k]!.css}`);
  }

  const strict: string[] = [];
  if (sameLength) {
    for (const make of [strictStep, nthChildStep]) {
      const steps = chains[0]!.map((el, i) => (i === group ? el.localName : make(at(i))));
      if (steps.every((s) => s !== null)) strict.push([':scope', ...steps].join(' > '));
    }
  }
  return { named, styled, strict };
}

type Found = Element[][];

const sameElements = (a: Element[], b: Element[]) => a.length === b.length && a.every((el, i) => el === b[i]);
const filled = (found: Found) => found.filter((f) => f.length).length;

/**
 * Two or three locators, best first, checked against the items on the page.
 * A later locator never finds something where the first one finds nothing.
 */
export function solveField(items: Element[], examples: FieldExample[], shapes: Shapes): string[] {
  if (examples.some((e) => e.el === e.item)) {
    return examples.every((e) => e.el === e.item) ? [':scope'] : [];
  }
  const sample = sampleItems(items, examples);
  const chains = examples.map((e) => chainBetween(e.item, e.el));
  const group = groupLevel(sample, chains[0]!, shapes);
  const { named, styled, strict } = buildCandidates(chains, group);

  const evaluated = new Map<string, Found | null>();
  const evaluate = (locator: string): Found | null => {
    if (!evaluated.has(locator)) {
      const right = examples.every((e) => sameElements(safeQueryAll(e.item, locator), targetsOf(e, group, shapes)));
      evaluated.set(locator, right ? sample.map((item) => safeQueryAll(item, locator)) : null);
    }
    return evaluated.get(locator)!;
  };

  const position = strict.map(evaluate).find((f) => f !== null) ?? null;
  // Extra finds count only where the element sits in the same position as in the example.
  const agrees = (wider: Found, narrower: Found) =>
    wider.every((f, i) => (narrower[i]!.length ? sameElements(f, narrower[i]!) : !f.length || (!!position && sameElements(f, position[i]!))));
  const clashes = (found: Found) => found.some((f, i) => f.length && position?.[i]!.length && !sameElements(f, position[i]!));

  let best: { locator: string; found: Found } | null = null;
  const consider = (locators: string[], check: (f: Found) => boolean) => {
    for (const locator of locators) {
      const found = evaluate(locator);
      if (!found || !check(found)) continue;
      if (!best || (filled(found) > filled(best.found) && agrees(found, best.found))) best = { locator, found };
    }
  };
  const single = (f: Found) => group >= 0 || f.every((els) => els.length <= 1);
  consider(named, single);
  if (!best) consider(styled, (f) => single(f) && !clashes(f));
  if (!best) consider(strict, () => true);
  if (!best) consider([...named, ...styled], (f) => f.filter((els) => els.length > 1).length <= sample.length / 5);
  if (!best) return examples.length > 1 ? solveApart(items, examples, shapes) : [];

  const { locator, found } = best as { locator: string; found: Found };
  const enough = filled(found) / 2;
  const consistent = (other: string) => {
    const f = evaluate(other);
    return !!f && filled(f) >= enough && f.every((els, i) => !els.length || sameElements(els, found[i]!));
  };
  const out = [locator];
  const backups = [...named, ...styled].filter((l) => l !== locator && consistent(l));
  const positional = strict.filter((l) => l !== locator && consistent(l));
  // Prefer one more way by name, then one by position.
  if (backups[0]) out.push(backups[0]);
  if (positional[0]) out.push(positional[0]);
  for (const l of [...backups.slice(1), ...positional.slice(1)]) if (out.length < 2) out.push(l);
  return out;
}

/** Examples with nothing in common: solve each alone and join them into selector lists. */
function solveApart(items: Element[], examples: FieldExample[], shapes: Shapes): string[] {
  const parts = examples.map((e) => solveField(items, [e], shapes));
  if (parts.some((p) => !p.length)) return [];
  const joined = [0, 1].map((i) => [...new Set(parts.map((p) => p[Math.min(i, p.length - 1)]!))].join(', '));
  // A part must not disturb the other examples.
  return [...new Set(joined)].filter((locator) =>
    examples.every((e) => {
      const found = safeQueryAll(e.item, locator);
      return found.length === 1 && found[0] === e.el;
    }),
  );
}
