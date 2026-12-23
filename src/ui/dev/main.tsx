/**
 * The panel with a pretend website. Start with
 *   npx vite --config src/ui/dev/vite.config.ts
 * and open /?scene=<name>. `window.fake.click()` clicks the pretend page.
 */
import { createRoot } from 'react-dom/client';
import { createRunController, makeColumns } from '@/core/runner';
import { hashString, type Recipe, type RunRecord, type StoredRow } from '@/shared/types';
import { App } from '../App';
import { createFakeBridge, createMemoryStore, fakePattern, fakeRow, NEXT, type FakeOptions } from './fakes';

const now = Date.now();
const pattern = fakePattern();
const startUrl = 'https://books.example.com/catalogue/page-1.html';

function run(id: string, count: number, patch: Partial<RunRecord> = {}): RunRecord {
  return {
    id,
    site: 'books.example.com',
    title: 'All products, Books to Scrape',
    startUrl,
    pattern,
    next: NEXT[0]!.spec,
    limits: {},
    delay: { minMs: 1000, maxMs: 3000 },
    createdAt: now - 3_600_000,
    updatedAt: now - 3_000_000,
    status: 'done',
    stopReason: 'no-next',
    message: 'Stopped at the last page: there is no Next control after page 50.',
    progress: {
      lastPage: Math.ceil(count / 20),
      lastPageUrl: startUrl,
      lastFingerprint: '',
      savedPages: Math.ceil(count / 20),
      visitedUrls: [],
      fingerprints: [],
      urlChanges: true,
    },
    rowCount: count,
    uniqueRowCount: count,
    firstPageItems: 20,
    columns: makeColumns(pattern),
    includeDuplicates: false,
    ...patch,
  };
}

function rowsOf(runId: string, count: number, repeat = 0): StoredRow[] {
  return Array.from({ length: count }, (_, i) => {
    const n = i < count - repeat ? i : i - (count - repeat);
    const raw = fakeRow(n);
    return { ...raw, key: hashString(raw.key), runId, seq: i, pageNumber: Math.floor(i / 20) + 1, pageUrl: startUrl };
  });
}

const recipe = (id: string, name: string, patch: Partial<Recipe> = {}): Recipe => ({
  id,
  name,
  site: 'books.example.com',
  startUrl,
  pattern,
  next: NEXT[0]!.spec,
  limits: { maxPages: 50 },
  delay: { minMs: 1000, maxMs: 3000 },
  columns: makeColumns(pattern),
  expectedFirstPageItems: 20,
  createdAt: now,
  updatedAt: now,
  ...patch,
});

type Scene = FakeOptions & { seed?: Parameters<typeof createMemoryStore>[0] };
const big = Number(new URLSearchParams(location.search).get('rows')) || 1000;

const RECIPES = [
  recipe('r1', 'All books with prices', { lastRunAt: now - 90_000_000 }),
  recipe('r2', 'Quotes and authors', { site: 'quotes.example.com', startUrl: 'https://quotes.example.com/', limits: {} }),
];

const SCENES: Record<string, () => Scene> = {
  flow: () => ({}),
  'no-access': () => ({ site: { hasAccess: false } }),
  unknown: () => ({ site: { url: undefined, hostname: undefined, originPattern: undefined, hasAccess: false } }),
  unsupported: () => ({ site: { url: 'chrome://settings', hasAccess: false, unsupported: true } }),
  returning: () => ({
    frames: [{ originPattern: 'https://widgets.example.net/*', hostname: 'widgets.example.net' }],
    seed: { recipes: RECIPES, runs: [run('p1', 120, { status: 'running', stopReason: undefined, message: undefined })], rows: rowsOf('p1', 120) },
  }),
  'no-next': () => ({ next: [] }),
  overlap: () => ({ overlap: 3 }),
  captcha: () => ({ fail: { page: 3, kind: 'captcha' } }),
  low: () => ({ seed: { recipes: [recipe('r1', 'All books with prices', { expectedFirstPageItems: 60 })] } }),
  lists: () => ({
    seed: {
      recipes: RECIPES,
      runs: [
        run('h1', big, { rowCount: big, uniqueRowCount: big - 12 }),
        run('h2', 120, { status: 'running', createdAt: now - 90_000_000, stopReason: undefined, message: undefined }),
        run('h3', 40, { site: 'quotes.example.com', createdAt: now - 900_000_000, message: 'Stopped at your limit of 40 rows.' }),
      ],
      rows: [...rowsOf('h1', big, 12), ...rowsOf('h2', 120), ...rowsOf('h3', 40)],
    },
  }),
};

const scene = (SCENES[new URLSearchParams(location.search).get('scene') ?? 'flow'] ?? SCENES.flow!)();
const bridge = createFakeBridge(scene);
const store = createMemoryStore(scene.seed);
const runs = createRunController({ driver: () => bridge.driver(), store });
Object.assign(window, { fake: bridge, store });

createRoot(document.getElementById('root')!).render(<App bridge={bridge} store={store} runs={runs} />);
