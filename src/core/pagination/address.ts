/** Finding the page number inside addresses. */

export interface AddressStep {
  /** Number in the first address; null when it has none (usually page 1). */
  from: number | null;
  to: number;
  /** Query parameter name, or the word before the number in the path. */
  name: string;
  where: 'query' | 'path';
  /** The second address with another number in its place. */
  build(value: number): string;
}

const INDEX = /\/(index|default)\.\w+$/i;
const tidyPath = (p: string) => p.replace(INDEX, '/').replace(/\/+$/, '') || '';
const digits = (v: string | undefined) => (v !== undefined && /^\d{1,9}$/.test(v) ? Number(v) : null);

/** Keeps leading zeros: page-02 -> page-03. */
const pad = (value: number, like: string) =>
  like.length > 1 && like.startsWith('0') ? String(value).padStart(like.length, '0') : String(value);

interface Param {
  id: string;
  name: string;
  value: string;
  raw: string;
}

function params(search: string): Param[] {
  const count = new Map<string, number>();
  return search
    .replace(/^\?/, '')
    .split('&')
    .filter(Boolean)
    .map((raw) => {
      const i = raw.indexOf('=');
      const name = i < 0 ? raw : raw.slice(0, i);
      const k = count.get(name) ?? 0;
      count.set(name, k + 1);
      return { id: `${name}#${k}`, name, value: i < 0 ? '' : raw.slice(i + 1), raw };
    });
}

/** The single number by which two addresses differ, or null if they differ in any other way. */
export function addressStep(first: string, second: string): AddressStep | null {
  let a: URL;
  let b: URL;
  try {
    a = new URL(first);
    b = new URL(second);
  } catch {
    return null;
  }
  if (a.origin !== b.origin) return null;
  return tidyPath(a.pathname) === tidyPath(b.pathname) ? queryStep(a, b) : pathStep(a, b);
}

function queryStep(a: URL, b: URL): AddressStep | null {
  const pa = new Map(params(a.search).map((p) => [p.id, p]));
  const list = params(b.search);
  const pb = new Set(list.map((p) => p.id));
  if ([...pa.keys()].some((id) => !pb.has(id))) return null;
  const changed = list.filter((p) => pa.get(p.id)?.value !== p.value);
  const only = changed[0];
  if (!only || changed.length > 1) return null;
  const to = digits(only.value);
  const old = pa.get(only.id)?.value;
  const from = old ? digits(old) : null;
  if (to === null || (old && from === null)) return null;
  return {
    from,
    to,
    name: only.name,
    where: 'query',
    build: (v) => {
      const query = list.map((p) => (p === only ? `${p.name}=${pad(v, only.value)}` : p.raw)).join('&');
      return `${b.origin}${b.pathname}?${query}`;
    },
  };
}

function pathStep(a: URL, b: URL): AddressStep | null {
  if (a.search !== b.search) return null;
  // Odd positions hold the numbers.
  const ta = a.pathname.split(/(\d+)/);
  const tb = b.pathname.split(/(\d+)/);
  const make = (i: number, from: number | null): AddressStep | null => {
    const to = digits(tb[i]);
    if (to === null) return null;
    return {
      from,
      to,
      name: /([a-z]+)[^a-z]*$/i.exec(tb[i - 1] ?? '')?.[1] ?? '',
      where: 'path',
      build: (v) => b.origin + tb.map((t, k) => (k === i ? pad(v, t) : t)).join('') + b.search,
    };
  };

  if (ta.length === tb.length) {
    const diff = tb.map((_, i) => i).filter((i) => ta[i] !== tb[i]);
    const i = diff[0];
    if (diff.length === 1 && i !== undefined && i % 2 === 1) return make(i, digits(ta[i]));
  }

  // Page 1 often has no number: "/" -> "/page/2/", "/list.html" -> "/list-2.html".
  for (let i = tb.length - 2; i > 0; i -= 2) {
    const before = tb.slice(0, i).join('');
    const after = tb.slice(i + 1).join('');
    const bare = before.replace(/[-_/]?(page|pagina|seite|pag|pg|p)?[-_/]?$/i, '');
    if (tidyPath(bare + after) === tidyPath(a.pathname)) return make(i, null);
    // Books to Scrape: "/index.html" -> "/catalogue/page-2.html".
    const folder = a.pathname.replace(/[^/]*$/, '');
    if (/[-_/](page|pagina|seite)[-_/]?$/i.test(before) && /^(\.\w+)?\/?$/.test(after) && before.startsWith(folder)) {
      const isFolderPage = a.pathname === folder || INDEX.test(a.pathname);
      if (isFolderPage) return make(i, null);
    }
  }
  return null;
}

const PAGE_NAME = /pag|seite|^(p|pg|pn)$/i;
const SIZE_NAME = /size|per|limit|count/i;
const OFFSET_NAME = /start|offset|skip|begin|^(from|first|s|o)$/i;

/** Address of page `n`, from the current address and the one the next control leads to. */
export function pageUrlFor(currentUrl: string, nextHref: string, n: number): string | null {
  if (!Number.isInteger(n) || n < 1) return null;
  const step = addressStep(currentUrl, nextHref);
  if (!step) return null;
  const { from, to, name } = step;
  if (SIZE_NAME.test(name) || /id$/i.test(name)) return null;
  const isPage = PAGE_NAME.test(name);
  const isOffset = !isPage && OFFSET_NAME.test(name);

  let first: number;
  let size: number;
  if (from === null) {
    if (isOffset && to > 1) [first, size] = [0, to];
    else if (to === 2) [first, size] = [1, 1];
    else if (to === 1 && isPage && step.where === 'query') [first, size] = [0, 1];
    else if (to >= 5 && !isPage && step.where === 'query') [first, size] = [0, to];
    else return null;
  } else {
    size = to - from;
    if (size === 1 && !isOffset) first = from === 0 ? 0 : 1;
    else if (size > 1 && !isPage && (isOffset || (size >= 5 && step.where === 'query'))) {
      const rest = from % size;
      if (rest > 1) return null;
      first = rest;
    } else return null;
  }

  const value = first + (n - 1) * size;
  if (value === (from ?? first)) return currentUrl;
  return step.build(value);
}
