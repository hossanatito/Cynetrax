/** Stand-ins for the browser, a website and the database. Development only. */
import type {
  ActiveSite,
  Bridge,
  BridgeEvents,
  FrameNotice,
  PageDriver,
  PickState,
} from '@/shared/contracts';
import { DriverError } from '@/shared/contracts';
import {
  hashString,
  type ExtractionPattern,
  type FieldKind,
  type NextCandidate,
  type RawRow,
  type Recipe,
  type RunRecord,
  type StoredRow,
} from '@/shared/types';
import type { Store } from '../App';

const NAMES = ['A Light in the Attic', 'Tipping the Velvet', 'Soumission', 'Sharp Objects', 'Sapiens: A Brief History of Humankind', 'The Requiem Red', 'The Dirty Little Secrets of Getting Your Dream Job', 'The Coming Woman', 'The Boys in the Boat', 'The Black Maria', 'Starving Hearts', 'Shakespeare’s Sonnets', 'Set Me Free', 'Scott Pilgrim’s Precious Little Life', 'Rip It Up and Start Again', 'Our Band Could Be Your Life', 'Olio', 'Mesaerion', 'Libertarianism for Beginners', 'It’s Only the Himalayas'];
export const PER_PAGE = 20;

export const FIELDS: Record<string, { name: string; kind: FieldKind; value: (n: number) => string[] }> = {
  f1: { name: 'Title', kind: 'text', value: (n) => [NAMES[n % 20]! + (n >= 20 ? ` ${Math.floor(n / 20) + 1}` : '')] },
  f2: { name: 'Price', kind: 'text', value: (n) => [`£${(10 + ((n * 7.13) % 50)).toFixed(2)}`] },
  f3: { name: 'Stock note', kind: 'text', value: (n) => (n % 7 === 3 ? [] : ['In stock']) },
  f4: { name: 'Title link', kind: 'link', value: (n) => [`https://books.example.com/catalogue/item-${1000 - n}/index.html`] },
};

export function fakeRow(n: number, fields = Object.keys(FIELDS)): RawRow {
  const cells = Object.fromEntries(fields.map((f) => [f, FIELDS[f]?.value(n) ?? []]));
  return { key: hashString(JSON.stringify(cells)), cells };
}

export const fakePattern = (fields = Object.keys(FIELDS)): ExtractionPattern => ({
  item: { selectors: ['article'], exclude: [] },
  fields: fields.map((id) => ({ id, name: FIELDS[id]!.name, kind: FIELDS[id]!.kind, locators: ['h3 a'] })),
});

const EMPTY: PickState = { pattern: null, itemCount: 0, fields: [], sampleRows: [], canUndo: false };

export const NEXT: NextCandidate[] = [
  { spec: { type: 'next', locators: ['.next a'], label: 'next' }, score: 9, reasons: ['marked as next by the page', 'just below the list'] },
  { spec: { type: 'numbered', locators: ['.pager'], label: '1 2 3' }, score: 5, reasons: ['a row of page numbers'] },
];

export interface FakeOptions {
  site?: Partial<ActiveSite>;
  frames?: FrameNotice[];
  next?: NextCandidate[];
  pages?: number;
  /** Repeat the first items on each page, to have duplicates. */
  overlap?: number;
  fail?: { page: number; kind: DriverError['kind'] };
  delay?: number;
}

export interface FakeBridge extends Bridge {
  /** A click on the page: adds the next field, or refines. */
  click(state?: Partial<PickState>): void;
  setSite(patch: Partial<ActiveSite>): void;
  fire<K extends keyof BridgeEvents>(event: K, data: BridgeEvents[K]): void;
}

export function createFakeBridge(o: FakeOptions = {}): FakeBridge {
  const url = 'https://books.example.com/catalogue/page-1.html';
  let site: ActiveSite = {
    tabId: 1,
    url,
    originPattern: 'https://books.example.com/*',
    hostname: 'books.example.com',
    title: 'All products, Books to Scrape',
    hasAccess: true,
    unsupported: false,
    ...o.site,
  };
  const subs = new Map<string, Set<(d: never) => void>>();
  const fire = <K extends keyof BridgeEvents>(event: K, data: BridgeEvents[K]) =>
    subs.get(event)?.forEach((cb) => (cb as (d: BridgeEvents[K]) => void)(data));
  let ids: string[] = [];
  let names: Record<string, string> = {};
  const past: string[][] = [];
  const state = (extra: Partial<PickState> = {}): PickState => {
    if (!ids.length) return { ...EMPTY, ...extra };
    const pattern = fakePattern(ids);
    for (const f of pattern.fields) f.name = names[f.id] ?? f.name;
    return {
      pattern,
      itemCount: PER_PAGE,
      fields: pattern.fields.map((f) => ({
        id: f.id,
        name: f.name,
        kind: f.kind,
        filled: Array.from({ length: PER_PAGE }, (_, n) => FIELDS[f.id]!.value(n)).filter((v) => v.length).length,
        sample: FIELDS[f.id]!.value(0)[0] ?? '',
        companions: f.id === 'f1' && !ids.includes('f4') ? ['link'] : [],
      })),
      sampleRows: [0, 1, 2, 3, 4].map((n) => fakeRow(n, ids)),
      canUndo: past.length > 0,
      ...extra,
    };
  };
  const set = (next: string[]) => {
    past.push(ids);
    ids = next;
    return state();
  };

  return {
    fire,
    click: (extra) => {
      const free = ['f1', 'f2', 'f3'].find((f) => !ids.includes(f));
      fire('pick', extra?.error ? state(extra) : free ? set([...ids, free]) : state(extra));
    },
    setSite: (patch) => fire('site', (site = { ...site, ...patch })),
    getSite: async () => site,
    requestAccess: async () => {
      if (!site.hasAccess) setTimeout(() => fire('site', (site = { ...site, hasAccess: true })), 50);
      return true;
    },
    removeAccess: async () => fire('site', (site = { ...site, hasAccess: false })),
    listAccess: async () => (site.hasAccess ? ['https://books.example.com/*'] : []),
    blockedFrames: async () => o.frames ?? [],
    startPicking: async () => state(),
    stopPicking: async () => {},
    addCompanion: async () => set([...ids.slice(0, 1), 'f4', ...ids.slice(1)]),
    removeField: async (id) => set(ids.filter((f) => f !== id)),
    renameField: async (id, name) => {
      names = { ...names, [id]: name };
      return state();
    },
    undoPick: async () => {
      ids = past.pop() ?? [];
      return state();
    },
    resetPick: async () => {
      ids = [];
      past.length = 0;
      return state();
    },
    findNext: async () => o.next ?? NEXT,
    showNext: async () => {},
    navigate: async () => {},
    driver: async () => createFakeDriver(o),
    on(event, cb) {
      if (!subs.has(event)) subs.set(event, new Set());
      subs.get(event)!.add(cb as (d: never) => void);
      return () => void subs.get(event)!.delete(cb as (d: never) => void);
    },
  };
}

function createFakeDriver({ pages = 5, overlap = 0, fail, delay = 200 }: FakeOptions): PageDriver {
  const pause = () => new Promise((r) => setTimeout(r, delay));
  let page = 1;
  let failed = false;
  const urlOf = (n: number) => `https://books.example.com/catalogue/page-${n}.html`;
  return {
    async open(url) {
      await pause();
      page = Number(/page-(\d+)/.exec(url ?? '')?.[1] ?? 1);
    },
    async read(pattern) {
      await pause();
      const ids = pattern.fields.map((f) => f.id);
      const rows = Array.from({ length: PER_PAGE }, (_, i) => fakeRow(i < overlap ? i : (page - 1) * PER_PAGE + i, ids));
      return { url: urlOf(page), title: 'All products, Books to Scrape', rows };
    },
    nextState: async () => (page < pages ? { status: 'ready', href: urlOf(page + 1), inPlace: false } : { status: 'missing', inPlace: false }),
    async advance() {
      await pause();
      if (fail && !failed && page + 1 === fail.page) {
        failed = true;
        throw new DriverError(fail.kind);
      }
      page++;
      return { changed: true, added: PER_PAGE };
    },
    pageUrl: async (_next, n) => urlOf(n),
  };
}

/** Keeps everything in memory, copying on the way in and out like a real database. */
export function createMemoryStore(seed: { runs?: RunRecord[]; rows?: StoredRow[]; recipes?: Recipe[] } = {}): Store {
  const runs = new Map(seed.runs?.map((r) => [r.id, r]));
  const recipes = new Map(seed.recipes?.map((r) => [r.id, r]));
  const rows = new Map<string, StoredRow[]>();
  for (const r of seed.rows ?? []) rows.set(r.runId, [...(rows.get(r.runId) ?? []), r]);
  return {
    async createRun(run) {
      runs.set(run.id, structuredClone(run));
    },
    async savePage(run, more) {
      const { columns, includeDuplicates } = runs.get(run.id)!;
      runs.set(run.id, structuredClone({ ...run, columns, includeDuplicates }));
      const all = rows.get(run.id) ?? [];
      all.push(...more);
      rows.set(run.id, all);
    },
    async updateRun(id, patch) {
      const next = { ...runs.get(id)!, ...structuredClone(patch) };
      runs.set(id, next);
      return structuredClone(next);
    },
    getRun: async (id) => structuredClone(runs.get(id)),
    listRuns: async () => [...runs.values()].sort((a, b) => b.createdAt - a.createdAt),
    getRows: async (id) => [...(rows.get(id) ?? [])],
    async deleteRun(id) {
      runs.delete(id);
      rows.delete(id);
    },
    async clearRuns(keep = []) {
      for (const id of [...runs.keys()]) {
        if (keep.includes(id)) continue;
        runs.delete(id);
        rows.delete(id);
      }
    },
    async saveRecipe(r) {
      recipes.set(r.id, structuredClone(r));
    },
    getRecipe: async (id) => recipes.get(id),
    listRecipes: async (site) => [...recipes.values()].filter((r) => !site || r.site === site),
    async deleteRecipe(id) {
      recipes.delete(id);
    },
  };
}
