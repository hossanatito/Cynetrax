/** Default column names. */
import type { FieldKind } from '@/shared/types';
import { classClues } from './selectors';
import { chainBetween } from './structure';
import { visibleText } from './values';

const DEFAULTS: Record<FieldKind, string> = { text: 'Text', link: 'Link', image: 'Image', email: 'Email' };
const TAG_NAMES: Record<string, string> = {
  h1: 'Title', h2: 'Title', h3: 'Title', h4: 'Title', h5: 'Title', h6: 'Title', time: 'Date', address: 'Address',
};
/** Words that describe the markup, not the content. */
const NOISE = new Set(
  (
    'text txt color colour wrapper wrap container inner outer content value val label box block item element el col ' +
    'column row cell card field link btn button module component styles style sc root main body section area div span ' +
    'left right top bottom small large big list data info'
  ).split(' '),
);

function words(token: string): string[] {
  return token
    .replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

function sentence(list: string[]): string {
  const text = list.join(' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Class names used in the item, to spot shared prefixes such as "country-". */
function prefixesIn(item: Element, own: Element): Set<string> {
  const prefixes = new Set<string>();
  for (const c of classClues(item)) if (c.semantic) prefixes.add(words(c.name).join(' '));
  for (const el of Array.from(item.querySelectorAll('[class]'))) {
    if (el === own) continue;
    for (const c of classClues(el)) {
      const w = words(c.name);
      if (c.semantic && w.length > 1) for (let i = 1; i < w.length; i++) prefixes.add(w.slice(0, i).join(' '));
    }
  }
  return prefixes;
}

function nameFromClass(el: Element, item: Element, prefixes: () => Set<string>): string | null {
  for (const clue of classClues(el)) {
    if (!clue.semantic) continue;
    // "card__title" and "Card_title__": the part after the block is the name.
    const bem = /^[A-Za-z][\w-]*?__([A-Za-z][\w-]*)$/.exec(clue.name);
    let list = words(bem ? bem[1]!.split('--')[0]! : clue.name);
    let shortened = false;
    if (!bem && list.length > 1) {
      const known = prefixes();
      for (let i = list.length - 1; i > 0; i--) {
        if (known.has(list.slice(0, i).join(' '))) {
          list = list.slice(i);
          shortened = true;
          break;
        }
      }
    }
    while (list.length > 1 && NOISE.has(list[list.length - 1]!)) list.pop();
    while (list.length > 1 && NOISE.has(list[0]!)) list.shift();
    if (list.length === 0 || list.length > 4 || (list.length === 1 && ((NOISE.has(list[0]!) && !shortened) || list[0]!.length < 3))) continue;
    if (el !== item && classClues(item).some((c) => c.name === clue.name)) continue;
    // "div.tags > a.tag": the wrapper names the whole set.
    const plural = `${list.join(' ')}s`;
    if (el.parentElement && classClues(el.parentElement).some((c) => words(c.name).join(' ') === plural)) return sentence([plural]);
    return sentence(list);
  }
  return null;
}

function columnOf(cell: Element): number {
  let n = 0;
  for (let s = cell.previousElementSibling; s; s = s.previousElementSibling) n += Number(s.getAttribute('colspan')) || 1;
  return n;
}

function tableHeader(el: Element): string | null {
  const cell = el.closest('td, th');
  const table = cell?.closest('table');
  const row = cell?.parentElement;
  if (!cell || !table || !row) return null;
  const headers = Array.from(table.querySelectorAll('tr')).filter(
    (tr) => tr !== row && tr.closest('table') === table && tr.children.length > 1 &&
      (tr.parentElement?.localName === 'thead' || Array.from(tr.children).every((c) => c.localName === 'th')),
  );
  const column = columnOf(cell);
  for (const header of headers.reverse()) {
    const th = Array.from(header.children).find((c) => {
      const start = columnOf(c);
      return column >= start && column < start + (Number(c.getAttribute('colspan')) || 1);
    });
    const text = th ? visibleText(th) : '';
    if (text && text.length <= 40) return text;
  }
  return null;
}

/** "Capital:" just before the value, or the term of a definition list. */
function labelBefore(el: Element): string | null {
  const before = el.previousElementSibling;
  if (!before) return null;
  const text = visibleText(before);
  if (!text || text.length > 30) return null;
  if (el.localName === 'dd' && before.localName === 'dt') return text.replace(/\s*:$/, '');
  return text.endsWith(':') ? text.slice(0, -1).trim() || null : null;
}

export function defaultName(el: Element, item: Element, kind: FieldKind, taken: string[]): string {
  return uniqueName(kind === 'text' ? textName(el, item) : tableHeader(el) ?? DEFAULTS[kind], taken);
}

function textName(el: Element, item: Element): string {
  const header = tableHeader(el);
  if (header) return header;
  const attribute = el.getAttribute('itemprop') ?? el.getAttribute('data-label') ?? el.getAttribute('data-field');
  if (attribute && /^[\p{L}\d][\p{L}\d _-]{1,39}$/u.test(attribute)) return sentence(words(attribute));

  let known: Set<string> | null = null;
  const prefixes = () => (known ??= prefixesIn(item, el));
  // Outwards from the element, as long as the wrapper holds nothing else.
  const text = visibleText(el);
  for (const step of chainBetween(item, el).reverse()) {
    if (step !== el && visibleText(step) !== text) break;
    const name = nameFromClass(step, item, prefixes) ?? TAG_NAMES[step.localName];
    if (name) return name;
  }
  return labelBefore(el) ?? (el === item ? TAG_NAMES[el.localName] : undefined) ?? DEFAULTS.text;
}

export function uniqueName(name: string, taken: string[]): string {
  const used = new Set(taken.map((t) => t.toLowerCase()));
  if (!used.has(name.toLowerCase())) return name;
  let n = 2;
  while (used.has(`${name} ${n}`.toLowerCase())) n++;
  return `${name} ${n}`;
}

export function companionName(name: string, kind: FieldKind, taken: string[]): string {
  return uniqueName(kind === 'text' ? `${name} text` : `${name} ${kind}`, taken);
}
