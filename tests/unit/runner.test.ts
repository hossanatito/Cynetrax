import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeColumns, pauseInterruptedRuns, pauseText, stopText } from '@/core/runner';
import { DriverError } from '@/shared/contracts';
import type { RecipeStore, RunSnapshot, RunStore } from '@/shared/contracts';
import type { PauseReason, RunRecord, StopReason } from '@/shared/types';
import { openStore } from '@/storage';
import { config, controller, FakeClock, FakeSite, makePages, names, ROOT } from './runner-fake';

let store: RunStore & RecipeStore;
let clock: FakeClock;
let dbCount = 0;

beforeEach(() => {
  store = openStore(`runner-${++dbCount}`);
  clock = new FakeClock();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

const collected = async (run: RunRecord) => names(await store.getRows(run.id));

describe('reading to the end', () => {
  it.each([
    ['next', true],
    ['next', false],
    ['numbered', true],
    ['numbered', false],
    ['loadmore', false],
  ] as const)('%s, own addresses: %s', async (type, urls) => {
    const pages = makePages(4, 3);
    const site = new FakeSite({ type, urls, pages });
    const run = await controller(site, store, clock).start(config(type));
    expect(run).toMatchObject({ status: 'done', stopReason: 'no-next', rowCount: 12, uniqueRowCount: 12, firstPageItems: 3 });
    expect(run.progress).toMatchObject({ lastPage: 4, savedPages: 4, urlChanges: urls });
    const rows = await store.getRows(run.id);
    expect(names(rows)).toEqual(pages.flat());
    expect(rows.map((r) => r.pageNumber)).toEqual([1, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4]);
    expect(rows.map((r) => r.seq)).toEqual(rows.map((_, i) => i));
    expect(rows.at(-1)!.pageUrl).toBe(urls ? `${ROOT}?page=4` : ROOT);
    expect(await store.getRun(run.id)).toEqual(run);
  });

  it('stops a scroll after two tries that add nothing', async () => {
    const site = new FakeSite({ type: 'scroll', pages: makePages(3, 2) });
    const run = await controller(site, store, clock).start(config('scroll'));
    expect(run).toMatchObject({ stopReason: 'nothing-added', rowCount: 6 });
    expect(site.calls.filter((c) => c === 'advance')).toHaveLength(4);
  });

  it('goes on when only one try adds nothing', async () => {
    const site = new FakeSite({ type: 'scroll', pages: [['a'], [], ['b']] });
    const run = await controller(site, store, clock).start(config('scroll'));
    expect(await collected(run)).toEqual(['a', 'b']);
    expect((await store.getRows(run.id)).map((r) => r.pageNumber)).toEqual([1, 2]);
  });

  it('reads a single page without reloading it', async () => {
    const site = new FakeSite({ type: 'none', pages: makePages(1, 3) });
    await site.driver.open(ROOT, config('none').pattern);
    site.calls = [];
    const run = await controller(site, store, clock).start(config('none'));
    expect(run).toMatchObject({ stopReason: 'single-page', rowCount: 3 });
    expect(site.calls).not.toContain(`open ${ROOT}`);
  });

  it('loads a single page when the tab shows something else', async () => {
    const site = new FakeSite({ type: 'none', pages: makePages(1, 3) });
    const run = await controller(site, store, clock).start(config('none'));
    expect(run).toMatchObject({ stopReason: 'single-page', rowCount: 3 });
    expect(site.calls).toContain(`open ${ROOT}`);
  });

  it.each(['hidden', 'disabled'] as const)('stops when the control is %s', async (status) => {
    const site = new FakeSite({
      type: 'next',
      pages: makePages(5, 1),
      nextState: (page, usual) => (page === 2 ? { ...usual, status } : usual),
    });
    expect(await controller(site, store, clock).start(config('next'))).toMatchObject({ stopReason: 'no-next', rowCount: 2 });
  });

  it('stops when a click changes nothing', async () => {
    const site = new FakeSite({ type: 'next', pages: makePages(2, 1), endless: true });
    expect(await controller(site, store, clock).start(config('next'))).toMatchObject({ stopReason: 'same-items', rowCount: 2 });
  });

  it('stops at the items of any earlier page and does not save them', async () => {
    const [a, b, c] = makePages(3, 2) as [string[], string[], string[]];
    const site = new FakeSite({ type: 'next', pages: [a, b, c, a, b] });
    const run = await controller(site, store, clock).start(config('next'));
    expect(run).toMatchObject({ stopReason: 'same-items', rowCount: 6 });
    expect(run.progress.lastPage).toBe(3);
  });

  it('stops when the next link leads to a visited page', async () => {
    const site = new FakeSite({
      type: 'next',
      urls: true,
      pages: makePages(5, 1),
      nextState: (page, usual) => (page === 3 ? { ...usual, href: `${ROOT}#top` } : usual),
    });
    const run = await controller(site, store, clock).start(config('next'));
    expect(run).toMatchObject({ stopReason: 'already-visited', rowCount: 3 });
    expect(site.calls.filter((c) => c === 'advance')).toHaveLength(2);
  });

  it('ignores visited links that only change content in place', async () => {
    const site = new FakeSite({
      type: 'next',
      pages: makePages(3, 1),
      nextState: (_page, usual) => ({ ...usual, href: `${ROOT}#`, inPlace: true }),
    });
    expect((await controller(site, store, clock).start(config('next'))).rowCount).toBe(3);
  });

  it.each([undefined, { fromPage: 2 }])('goes on when Next first leads to page 1 under another address (%o)', async (limits) => {
    const site = new FakeSite({ type: 'next', pages: makePages(3, 2), urls: true, secondAddress: true });
    const store = openStore(`second-${JSON.stringify(limits)}`);
    const run = await controller(site, store, new FakeClock()).start(config('next', { limits: limits ?? {} }));
    const rows = await store.getRows(run.id);
    expect(run).toMatchObject({ status: 'done', stopReason: 'no-next' });
    expect(names(rows)).toEqual(makePages(3, 2).slice(limits ? 1 : 0).flat());
    expect([...new Set(rows.map((r) => r.pageNumber))]).toEqual(limits ? [2, 3] : [1, 2, 3]);
  });

  it('stops at an empty page after the first', async () => {
    const site = new FakeSite({ type: 'next', pages: [['a'], ['b'], [], ['c']] });
    const run = await controller(site, store, clock).start(config('next'));
    expect(run).toMatchObject({ status: 'done', stopReason: 'no-next', rowCount: 2 });
    expect(run.message).toContain('no items');
  });

  it.each(['next', 'scroll', 'none'] as const)('pauses on an empty first page (%s)', async (type) => {
    const site = new FakeSite({ type, pages: [[]] });
    const run = await controller(site, store, clock).start(config(type));
    expect(run).toMatchObject({ status: 'paused', pauseReason: 'unexpected', rowCount: 0 });
    expect(run.message).toContain('no items were found on page 1');
  });
});

describe('limits', () => {
  it('gives exactly 40 rows for a 40-row limit', async () => {
    const site = new FakeSite({ type: 'next', pages: makePages(10, 15) });
    const run = await controller(site, store, clock).start(config('next', { limits: { maxRows: 40 } }));
    expect(run).toMatchObject({ stopReason: 'row-limit', rowCount: 40, uniqueRowCount: 40 });
    expect(run.progress.lastPage).toBe(3);
    expect(site.page).toBe(3);
  });

  it('counts unique rows and keeps the duplicates met on the way', async () => {
    const site = new FakeSite({ type: 'next', pages: [['a', 'b', 'a'], ['b', 'c', 'c', 'd', 'e']] });
    const run = await controller(site, store, clock).start(config('next', { limits: { maxRows: 4 } }));
    expect(run).toMatchObject({ stopReason: 'row-limit', rowCount: 7, uniqueRowCount: 4 });
    expect(await collected(run)).toEqual(['a', 'b', 'a', 'b', 'c', 'c', 'd']);
  });

  it.each(['next', 'loadmore', 'scroll'] as const)('stops at the page limit without loading more (%s)', async (type) => {
    const site = new FakeSite({ type, pages: makePages(10, 2) });
    const run = await controller(site, store, clock).start(config(type, { limits: { maxPages: 3, maxRows: 100 } }));
    expect(run).toMatchObject({ stopReason: 'page-limit', rowCount: 6 });
    expect(site.page).toBe(3);
    expect(clock.slept).toHaveLength(2);
  });

  it('jumps to the start of a page range when the address allows it', async () => {
    const site = new FakeSite({ type: 'numbered', urls: true, numberedUrls: true, pages: makePages(9, 2) });
    const run = await controller(site, store, clock).start(config('numbered', { limits: { fromPage: 4, toPage: 5 } }));
    expect(run).toMatchObject({ stopReason: 'range-end', rowCount: 4 });
    expect((await store.getRows(run.id)).map((r) => r.pageNumber)).toEqual([4, 4, 5, 5]);
    expect(site.calls.filter((c) => c.startsWith('open'))).toEqual([`open ${ROOT}`, `open ${ROOT}?page=4`]);
    expect(clock.slept).toEqual([2000, 2000]);
  });

  it.each(['next', 'loadmore'] as const)('steps to the start of a page range otherwise (%s)', async (type) => {
    const site = new FakeSite({ type, pages: makePages(9, 2) });
    const c = controller(site, store, clock);
    const phases: string[] = [];
    c.on('snapshot', (s) => phases.push(`${s.phase} ${s.page}`));
    const run = await c.start(config(type, { limits: { fromPage: 3, toPage: 4 } }));
    expect(run).toMatchObject({ stopReason: 'range-end', rowCount: 4 });
    expect(run.progress.savedPages).toBe(2);
    expect(await collected(run)).toEqual(['p3-1', 'p3-2', 'p4-1', 'p4-2']);
    expect((await store.getRows(run.id)).map((r) => r.pageNumber)).toEqual([3, 3, 4, 4]);
    expect(phases).toContain('skipping 2');
    expect(clock.slept).toHaveLength(3);
  });

  it('rejects limits that make no sense', async () => {
    const c = controller(new FakeSite({ type: 'next', pages: makePages(1, 1) }), store, clock);
    await expect(c.start(config('next', { limits: { fromPage: 5, toPage: 2 } }))).rejects.toThrow('range');
    await expect(c.start(config('next', { limits: { maxRows: 0 } }))).rejects.toThrow('whole numbers');
    await expect(c.start(config('next', { startUrl: 'file:///etc/passwd' }))).rejects.toThrow('web address');
    expect(await store.listRuns()).toEqual([]);
  });
});

describe('delay', () => {
  it('waits at least the set time between pages, also after resume', async () => {
    const site = new FakeSite({ type: 'next', urls: true, pages: makePages(6, 1) });
    const loads: number[] = [];
    site.before = (_n, name) => {
      if (name === 'advance' || name.startsWith('open')) loads.push(clock.time);
      clock.time += 40; // every call takes a while
    };
    const delay = { minMs: 5000, maxMs: 5000 };
    const c = controller(site, store, clock);
    const off = c.on('rows', (rows) => rows[0]!.pageNumber === 3 && c.pause());
    const paused = await c.start(config('next', { delay }));
    off();
    clock.time += 100;
    expect((await c.resume(paused.id)).rowCount).toBe(6);
    expect(loads).toHaveLength(7);
    for (let i = 1; i < loads.length; i++) expect(loads[i]! - loads[i - 1]!).toBeGreaterThanOrEqual(5000);
  });

  it('stays inside the range and tells when the next page starts', async () => {
    const site = new FakeSite({ type: 'next', pages: makePages(3, 1) });
    const c = controller(site, store, clock, { random: () => 0.999999 });
    const waits: RunSnapshot[] = [];
    c.on('snapshot', (s) => s.phase === 'waiting' && waits.push(s));
    await c.start(config('next'));
    expect(clock.slept).toEqual([3000, 3000]);
    expect(waits.map((w) => w.page)).toEqual([2, 3]);
    expect(waits[1]!.waitUntil).toBe(clock.time);
  });
});

describe('pause, stop and errors', () => {
  const never = () => new Promise<void>(() => {});

  it('pauses at once during the delay', async () => {
    const site = new FakeSite({ type: 'next', pages: makePages(3, 1) });
    const c = controller(site, store, clock, { sleep: never });
    c.on('snapshot', (s) => s.phase === 'waiting' && setTimeout(() => c.pause()));
    const run = await c.start(config('next'));
    expect(run).toMatchObject({ status: 'paused', pauseReason: 'user', rowCount: 1 });
  });

  it('saves the page being read before pausing', async () => {
    const site = new FakeSite({ type: 'next', pages: makePages(3, 2) });
    const c = controller(site, store, clock);
    c.on('snapshot', (s) => s.phase === 'reading' && s.page === 2 && c.pause('panel-closed'));
    const run = await c.start(config('next'));
    expect(run).toMatchObject({ status: 'paused', pauseReason: 'panel-closed', rowCount: 4 });
  });

  it.each(['open', 'read', 'nextState', 'advance'])('stops promptly while the page hangs in %s', async (name) => {
    const site = new FakeSite({ type: 'next', pages: makePages(3, 1) });
    const c = controller(site, store, clock);
    site.before = (_n, call) => {
      if (!call.startsWith(name)) return;
      setTimeout(() => c.stop());
      return never();
    };
    const run = await c.start(config('next'));
    expect(run).toMatchObject({ status: 'done', stopReason: 'user' });
    expect(await store.getRows(run.id)).toHaveLength(run.rowCount);
  });

  it('honours stop and pause pressed before the run is set up', async () => {
    const c = controller(new FakeSite({ type: 'next', pages: makePages(3, 1) }), store, clock);
    const promise = c.start(config('next'));
    c.stop();
    c.pause();
    expect(await promise).toMatchObject({ stopReason: 'user', rowCount: 0 });
  });

  it('waits for the abandoned click before driving the tab again', async () => {
    const site = new FakeSite({ type: 'next', pages: makePages(3, 1) });
    const c = controller(site, store, clock);
    let release = () => {};
    site.before = (_n, name) => {
      if (name !== 'advance' || site.page !== 1) return;
      site.before = () => {};
      setTimeout(() => c.pause());
      return new Promise((resolve) => (release = resolve));
    };
    const paused = await c.start(config('next'));
    const callsBefore = site.calls.length;
    const resumed = c.resume(paused.id);
    await new Promise((r) => setTimeout(r, 20));
    expect(site.calls).toHaveLength(callsBefore);
    release();
    expect(await collected(await resumed)).toEqual(['p1-1', 'p2-1', 'p3-1']);
  });

  it('pauses with the reason of a driver error, or "unexpected"', async () => {
    for (const [error, reason] of [
      [new DriverError('captcha'), 'captcha'],
      [new TypeError('boom'), 'unexpected'],
    ] as const) {
      const site = new FakeSite({ type: 'next', pages: makePages(3, 1) });
      site.before = (n) => {
        if (n === 5) throw error;
      };
      const run = await controller(site, store, clock).start(config('next'));
      expect(run).toMatchObject({ status: 'paused', pauseReason: reason, message: pauseText(reason), rowCount: 1 });
    }
  });

  it('pauses when no driver can be made', async () => {
    const site = new FakeSite({ type: 'next', pages: makePages(1, 1) });
    const c = controller(site, store, clock, { driver: () => Promise.reject(new DriverError('needs-access')) });
    expect(await c.start(config('next'))).toMatchObject({ status: 'paused', pauseReason: 'needs-access' });
  });

  it('refuses a second run while busy, and unknown or finished runs', async () => {
    const c = controller(new FakeSite({ type: 'next', pages: makePages(2, 1) }), store, clock);
    const first = c.start(config('next'));
    await expect(c.start(config('next'))).rejects.toThrow('already in progress');
    const run = await first;
    await expect(c.resume(run.id)).rejects.toThrow('already finished');
    await expect(c.resume('nope')).rejects.toThrow('no longer exists');
  });

  it('survives a failing listener, a full disk and a deleted run', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const site = new FakeSite({ type: 'next', pages: makePages(3, 1) });
    const full: RunStore = {
      ...store,
      savePage: (run, rows) => (rows[0]!.pageNumber === 2 ? Promise.reject(new Error('quota')) : store.savePage(run, rows)),
    };
    const c = controller(site, full, clock);
    c.on('rows', () => {
      throw new Error('listener');
    });
    const run = await c.start(config('next'));
    expect(run).toMatchObject({ status: 'paused', pauseReason: 'unexpected', rowCount: 1 });
    expect(run.message).toContain('could not be saved');

    const c2 = controller(site, store, clock);
    c2.on('rows', (rows) => void store.deleteRun(rows[0]!.runId));
    const deleted = await c2.start(config('next'));
    expect(deleted.status).toBe('paused');
    expect(await store.getRun(deleted.id)).toBeUndefined();
    expect(await store.getRows(deleted.id)).toEqual([]);
  });

  it('ends with an idle snapshot, after which a new run can start', async () => {
    const c = controller(new FakeSite({ type: 'next', pages: makePages(2, 1) }), store, clock);
    const next = new Promise<RunRecord>((resolve, reject) => {
      const off = c.on('snapshot', (s) => {
        if (s.phase !== 'idle') return;
        off();
        expect(s.run.status).toBe('done');
        c.start(config('next')).then(resolve, reject);
      });
    });
    await c.start(config('next'));
    expect((await next).rowCount).toBe(2);
  });
});

describe('low match (R17)', () => {
  it('stops with the counts, saves nothing, and continues when accepted', async () => {
    const site = new FakeSite({ type: 'next', pages: makePages(3, 5) });
    const c = controller(site, store, clock);
    const run = await c.start(config('next', { expectedFirstPageItems: 20 }));
    expect(run).toMatchObject({ status: 'paused', pauseReason: 'low-match', rowCount: 0 });
    expect(run.message).toMatch(/only 5 items.*20 last time/);
    expect(await c.resume(run.id)).toMatchObject({ pauseReason: 'low-match' });
    expect(await c.resume(run.id, { acceptLowMatch: true })).toMatchObject({ status: 'done', rowCount: 15 });
  });

  it('warns below half, not at half', async () => {
    const start = (items: number, type: 'next' | 'scroll' | 'none') =>
      controller(new FakeSite({ type, pages: makePages(1, items) }), store, clock).start(
        config(type, { expectedFirstPageItems: 20, limits: { maxRows: 1 } }),
      );
    for (const type of ['next', 'scroll', 'none'] as const) {
      expect((await start(9, type)).pauseReason).toBe('low-match');
      expect(await start(10, type)).toMatchObject({ stopReason: 'row-limit', firstPageItems: 10, rowCount: 1 });
    }
    expect((await start(0, 'next')).pauseReason).toBe('low-match');
  });
});

describe('resume without lost or repeated rows', () => {
  // "same" repeats on purpose: real duplicates must survive a resume.
  const pages = [
    ['a1', 'same', 'a2'],
    ['same', 'b1', 'same'],
    ['c1', 'c2', 'c3'],
    ['d1', 'same', 'a1'],
    ['e1'],
  ];
  const kinds = [
    { type: 'next', urls: true },
    { type: 'next', urls: false },
    { type: 'numbered', urls: true, numberedUrls: true },
    { type: 'loadmore' },
    { type: 'scroll' },
    { type: 'none' },
  ] as const;
  const limits = [{}, { fromPage: 3 }, { fromPage: 2, toPage: 4 }, { maxRows: 8 }, { maxPages: 3 }];

  const cases = kinds.flatMap((kind) => limits.map((limit) => ({ kind, limit })));

  it.each(cases)('$kind $limit, interrupted at every call', async ({ kind, limit }) => {
    const settings = config(kind.type, { limits: limit });
    const plain = new FakeSite({ ...kind, pages });
    const whole = await controller(plain, store, clock).start(settings);
    const expected = (await store.getRows(whole.id)).map((r) => [r.cells.f1, r.pageNumber, r.seq]);
    expect(expected.length).toBeGreaterThan(0);

    for (const how of ['tab closed', 'panel killed'] as const) {
      for (let at = 1; at <= plain.calls.length; at++) {
        const site = new FakeSite({ ...kind, pages });
        let id = '';
        if (how === 'tab closed') {
          site.before = (n) => {
            if (n !== at) return;
            site.closeTab();
            throw new DriverError('tab-closed');
          };
          id = (await controller(site, store, clock).start(settings)).id;
        } else {
          // The call never returns and the controller is simply abandoned.
          await new Promise<void>((killed) => {
            site.before = (n) => {
              if (n !== at) return;
              killed();
              return new Promise<void>(() => {});
            };
            const c = controller(site, store, clock);
            c.on('snapshot', (s) => (id = s.run.id));
            void c.start(settings);
          });
          expect((await store.getRun(id))!.status).toBe('running');
          site.closeTab();
        }
        site.before = () => {};
        const before = await store.getRun(id);
        const done = before!.status === 'done' ? before! : await controller(site, store, clock).resume(id);
        expect(done.stopReason, `${how} at call ${at}`).toBe(whole.stopReason);
        const rows = (await store.getRows(id)).map((r) => [r.cells.f1, r.pageNumber, r.seq]);
        expect(rows, `${how} at call ${at}`).toEqual(expected);
        expect(done.uniqueRowCount).toBe(whole.uniqueRowCount);
      }
    }
  });

  it('survives an interruption on every single page', async () => {
    for (const kind of kinds.slice(0, 5)) {
      const site = new FakeSite({ ...kind, pages });
      let run: RunRecord | undefined;
      for (let i = 0; i < 20 && run?.status !== 'done'; i++) {
        const c = controller(site, store, clock);
        c.on('rows', () => c.pause());
        run = await (run ? c.resume(run.id) : c.start(config(kind.type)));
        site.closeTab();
      }
      expect(run!.status).toBe('done');
      expect(await collected(run!)).toEqual(pages.flat());
    }
  });

  it('continues when the panel died after saving, before the run was closed', async () => {
    const site = new FakeSite({ type: 'next', pages });
    const run = await controller(site, store, clock).start(config('next', { limits: { maxPages: 2 } }));
    await store.updateRun(run.id, { status: 'running', stopReason: undefined });
    site.calls = [];
    expect(await controller(site, store, clock).resume(run.id)).toMatchObject({ stopReason: 'page-limit', rowCount: 6 });
    expect(site.calls).toEqual([]);
  });

  const pausedAfter = async (site: FakeSite, page: number, settings = config(site.options.type)) => {
    const c = controller(site, store, clock);
    c.on('rows', (rows) => rows[0]!.pageNumber === page && c.pause());
    const run = await c.start(settings);
    expect(run.status).toBe('paused');
    return run;
  };
  const chunk = (items: string[], size: number) =>
    Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, (i + 1) * size));
  const items = Array.from({ length: 12 }, (_, i) => `i${i + 1}`);

  it.each([1, 3, 4, 9, 10])('does not repeat rows after %i new items moved the list down', async (added) => {
    const site = new FakeSite({ type: 'next', urls: true, pages: chunk(items, 3) });
    const run = await pausedAfter(site, 2);
    const fresh = Array.from({ length: added }, (_, i) => `new${i}`);
    site.options.pages = chunk([...fresh, ...items], 3);
    const done = await controller(site, store, clock).resume(run.id);
    expect(done.status).toBe('done');
    // New items on pages not read before the pause are welcome.
    expect((await collected(done)).filter((name) => name!.startsWith('i'))).toEqual(items);
  });

  it('does not lose rows after removed items moved the list up', async () => {
    const site = new FakeSite({ type: 'next', urls: true, pages: chunk(items, 3) });
    const run = await pausedAfter(site, 2);
    site.options.pages = chunk(items.slice(2), 3);
    const done = await controller(site, store, clock).resume(run.id);
    expect((await collected(done)).sort()).toEqual([...items].sort());
  });

  it('copes with a list that loads in other batches after a reload', async () => {
    const site = new FakeSite({ type: 'scroll', pages: chunk(items, 3) });
    const run = await pausedAfter(site, 2);
    site.options.pages = chunk(['new', ...items], 5);
    const done = await controller(site, store, clock).resume(run.id);
    expect((await collected(done)).sort()).toEqual([...items, 'new'].sort());
    expect(done.stopReason).toBe('nothing-added');
  });

  it('pauses again when the page to continue from is empty', async () => {
    const site = new FakeSite({ type: 'next', urls: true, pages: chunk(items, 3) });
    const run = await pausedAfter(site, 2);
    site.options.pages = [items.slice(0, 3), [], []];
    expect(await controller(site, store, clock).resume(run.id)).toMatchObject({ status: 'paused', rowCount: 6 });
  });
});

describe('other exports', () => {
  it('keeps column changes made while the run goes on', async () => {
    const site = new FakeSite({ type: 'next', pages: makePages(3, 1) });
    const c = controller(site, store, clock);
    let renamed: Promise<unknown> | undefined;
    c.on('rows', (rows) => {
      renamed ??= store.updateRun(rows[0]!.runId, { columns: [{ ...makeColumns(config('next').pattern)[0]!, name: 'Title' }] });
    });
    const run = await c.start(config('next'));
    await renamed;
    expect(run.columns.map((col) => col.name)).toEqual(['Title']);
  });

  it('makes one column per field, then the two source columns', () => {
    expect(makeColumns(config('next').pattern)).toEqual([
      { id: 'f1', name: 'Name', type: 'auto', kind: 'text', hidden: false },
      { id: '__page_url', name: 'Source page', type: 'auto', kind: 'page-url', hidden: false },
      { id: '__page_number', name: 'Page number', type: 'auto', kind: 'page-number', hidden: false },
    ]);
  });

  it('shows runs cut off by a closed panel as paused', async () => {
    const run = await controller(new FakeSite({ type: 'next', pages: makePages(1, 1) }), store, clock).start(config('next'));
    await store.updateRun(run.id, { status: 'running' });
    await pauseInterruptedRuns(store);
    expect(await store.getRun(run.id)).toMatchObject({ status: 'paused', pauseReason: 'panel-closed' });
  });

  it('writes one plain sentence for every reason', async () => {
    const run = await controller(new FakeSite({ type: 'next', pages: makePages(1, 1) }), store, clock).start(config('next'));
    const stops: StopReason[] = ['no-next', 'same-items', 'already-visited', 'nothing-added', 'page-limit', 'row-limit', 'range-end', 'single-page', 'user'];
    const pauses: PauseReason[] = ['user', 'panel-closed', 'tab-closed', 'captcha', 'login', 'error-page', 'offline', 'needs-access', 'left-site', 'low-match', 'unexpected'];
    for (const text of [...stops.map((r) => stopText(r, run)), ...pauses.map(pauseText)]) {
      expect(text).toMatch(/^[A-Z][^.\u2014]+\.$/);
    }
    expect(run.message).toBe('Stopped at the last page: there is no Next control after page 1.');
  });
});
