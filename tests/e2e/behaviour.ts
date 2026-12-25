/** What the PRD promises beyond reading pages, checked in a real browser. */
import { existsSync, readFileSync } from 'node:fs';
import ExcelJS from 'exceljs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { expected } from '../fixtures/expected.mjs';
import { startServer } from '../fixtures/server.mjs';
import { type BrowserName, type TestBrowser, downloaded, launch, until } from './browsers';
import { Flow, type Pick } from './flow';

const QUOTE: Pick[] = [['.quote .text'], ['.quote .author']];
const ENTRY: Pick[] = [['.entry .title'], ['.entry .note']];
const list = (site: { rows: Record<string, unknown>[] }, ...keys: string[]) => site.rows.map((r) => keys.map((k) => String(r[k])));

export function behaviourTests(name: BrowserName): void {
  describe(`${name}: behaviour`, () => {
    let b: TestBrowser;
    let flow: Flow;
    let server: Awaited<ReturnType<typeof startServer>>;
    beforeAll(async () => {
      server = await startServer(0);
      b = await launch(name);
    });
    beforeEach(() => {
      flow = new Flow(b, server.url.replace(/\/$/, ''));
    });
    afterAll(async () => {
      await b?.quit();
      await server?.close();
    });

    async function started(path: string, picks: Pick[], limits = {}) {
      await flow.open(path);
      await flow.pick(picks);
      await flow.start('best', limits);
    }

    it('shows the panel in the font that comes with the extension', async () => {
      await flow.open('/books/');
      const look = () =>
        b.panel.eval<{ font: string; size: string; loaded: boolean }>(`
          const { fontFamily, fontSize } = getComputedStyle(document.querySelector('p'));
          return { font: fontFamily.split(',')[0].replace(/["']/g, ''), size: fontSize,
            loaded: [...document.fonts].some((f) => /Figtree/.test(f.family) && f.status === 'loaded') };`);
      await until('the font', async () => (await look()).loaded);
      expect(await look()).toEqual({ font: 'Figtree Variable', size: '14px', loaded: true });
    });

    it('R1: picking a linked title stays on the page', async () => {
      await flow.open('/books/');
      const before = await b.page.url();
      await flow.pick([['.product_pod h3 a']]);
      expect(await flow.count('item-count')).toBe(20);
      expect(await b.page.url()).toBe(before);
    });

    for (const [want, kinds] of [
      [2, ['link']],
      [3, ['text', 'link']],
    ] as const) {
      it(`a click on link text asks what to collect: answer ${want}`, async () => {
        await flow.open('/books/');
        await flow.pick([['.product_pod h3 a', 0, want]]);
        await until('the columns', async () => (await flow.fieldIds()).length === kinds.length);
        await flow.start('none');
        await flow.finished();
        const [first] = await flow.rows();
        const link = expect.stringMatching(/^http:\/\/.+\/index\.html$/);
        expect(first).toEqual(kinds.map((k) => (k === 'link' ? link : expected.books.rows[0]!.title)));
      });
    }

    it('R2: highlighting half a title selects the full title', async () => {
      await flow.open('/books/');
      await flow.tap('start-picking');
      await flow.has('cancel-picking');
      await b.page.drag('.product_pod h3 a', 1, 0.1, 0.5);
      await until('a column', async () => (await flow.fieldIds()).length === 1);
      expect(await flow.count('item-count')).toBe(20);
      await flow.start('none');
      await flow.finished();
      expect((await flow.rows()).map((r) => r[0])).toEqual(expected.books.rows.slice(0, 20).map((r) => r.title));
    });

    it('R4: removing a wrong match', async () => {
      await flow.open('/quotes/');
      await flow.pick([['.quote .text']]);
      await flow.tap('mode-remove');
      await b.page.click('.quote .text', 2);
      await until('9 items', async () => (await flow.count('item-count')) === 9);
      await flow.tap('undo');
      await until('10 items', async () => (await flow.count('item-count')) === 10);
    });

    it('says so when text is drawn as an image', async () => {
      await flow.open('/edge/canvas');
      await flow.tap('start-picking');
      await flow.has('cancel-picking');
      await b.page.click('canvas');
      await flow.has('pick-error');
    });

    it('R9: a 40-row limit gives exactly 40 rows', async () => {
      await started('/hockey/', [['tr.team .name'], ['tr.team .year'], ['tr.team .wins']], { rows: 40 });
      const run = await flow.finished();
      expect(run.stopReason).toBe('row-limit');
      expect(await flow.rows()).toEqual(list(expected.hockey, 'name', 'year', 'wins').slice(0, 40));
    });

    it('R9: page range jumps to the first page and stops at the last', async () => {
      await started('/quotes/', QUOTE, { from: 4, to: 6 });
      const run = await flow.finished();
      expect(run.stopReason).toBe('range-end');
      expect(await flow.pages()).toEqual([4, 5, 6]);
      expect(await flow.rows()).toEqual(list(expected.quotes, 'text', 'author').slice(30, 60));
    });

    it('R9: page range steps through pages without an address', async () => {
      await started('/inplace/', [['.notes li > *', 0], ['.notes li > *', 1]], { from: 3, to: 4 });
      await flow.finished();
      expect(await flow.pages()).toEqual([3, 4]);
      expect(await flow.rows()).toEqual(list(expected.inplace, 'title', 'note').slice(20, 40));
    });

    for (const [path, picks, site, keys, at] of [
      ['/quotes/', QUOTE, expected.quotes, ['text', 'author'], 60],
      ['/inplace/', [['.notes li > *', 0], ['.notes li > *', 1]] as Pick[], expected.inplace, ['title', 'note'], 30],
      ['/ws/load-more', [['a.title'], ['h4.price']] as Pick[], expected.wsLoadMore, ['title', 'price'], 18],
    ] as const) {
      it(`R10: closing the tab and resuming on ${path} loses and repeats nothing`, async () => {
        await started(path, [...picks], { delay: [0.2, 0.2] });
        await until('some pages', async () => (await flow.run())?.rowCount >= at, 60_000);
        await b.page.close();
        const paused = await flow.finished();
        expect(paused.status).toBe('paused');
        expect(paused.pauseReason).toBe('tab-closed');
        // A new tab on another page, and a new panel.
        await flow.open('/countries/');
        await flow.tap('resume-unfinished');
        const run = await until('the end', async () => {
          const r = await flow.run();
          return r.status === 'done' ? r : null;
        }, 60_000);
        expect(run.stopReason).toBe('no-next');
        expect(await flow.rows()).toEqual(list(site, ...keys));
      });
    }

    it('R10: closing the panel pauses the run', async () => {
      await started('/quotes/', QUOTE, { delay: [0.5, 0.5] });
      await until('two pages', async () => (await flow.run())?.rowCount >= 20);
      await flow.open('/quotes/');
      expect((await flow.run()).status).toBe('paused');
      await flow.tap('resume-unfinished');
      await until('the end', async () => (await flow.run())?.status === 'done', 60_000);
      expect(await flow.rows()).toEqual(list(expected.quotes, 'text', 'author'));
    });

    for (const [kind, reason, fix] of [
      ['captcha', 'captcha', '/edge/captcha/solve'],
      ['error', 'error-page', null],
    ] as const) {
      it(`pauses on a ${kind} page and carries on after it`, async () => {
        const site = kind === 'captcha' ? expected.edgeCaptcha : expected.edgeError;
        await started(`/edge/${kind}/`, ENTRY);
        const paused = await flow.finished();
        expect([paused.status, paused.pauseReason, paused.rowCount]).toEqual(['paused', reason, 20]);
        if (fix) await b.page.goto(flow.origin + fix);
        await flow.tap('resume');
        await until('the end', async () => (await flow.run())?.status === 'done', 60_000);
        expect(await flow.rows()).toEqual(list(site, 'title', 'note'));
      });
    }

    it('pauses on a login page', async () => {
      await started('/edge/login/', ENTRY);
      const paused = await flow.finished();
      expect([paused.status, paused.pauseReason, paused.rowCount]).toEqual(['paused', 'login', 20]);
    });

    it('R18: waits between pages', async () => {
      await flow.open('/quotes/');
      await flow.pick(QUOTE);
      const start = Date.now();
      await flow.start('best', { pages: 3, delay: [2, 2] });
      const run = await flow.finished();
      expect(run.stopReason).toBe('page-limit');
      expect(Date.now() - start).toBeGreaterThan(4000);
    });

    it('reads content that loads after a click', async () => {
      await flow.open('/oscars/');
      await b.page.click('.year-link', 1);
      await until('films', () => b.page.eval<boolean>(`return document.querySelectorAll('tr.film').length > 0`));
      await flow.pick([['tr.film .film-title'], ['tr.film .film-awards']]);
      await flow.start('none');
      await flow.finished();
      const rows = expected.oscars.rowsByYear['2014']!;
      expect(await flow.rows()).toEqual(rows.map((r) => [r.title, r.awards]));
    });

    it('R11, R12: the exported files match the edited preview', async () => {
      await flow.open('/edge/prices');
      await flow.pick([['.entry .title'], ['.entry .price']]);
      await flow.start('none');
      await flow.finished();
      const [title, price] = (await flow.run()).fields as [string, string];
      await flow.fill(`column-name-${price}`, 'Cost');
      await flow.tap(`column-menu-${price}`);
      await flow.tap(`column-left-${price}`);
      await until('the new order', async () => (await flow.run()).names[0] === 'Cost');
      await flow.fill('export-name', 'Priced list');
      await flow.tap('export-csv');
      const named = await downloaded(b.downloads, '.csv');
      expect(named.endsWith('Priced list.csv')).toBe(true);
      const csv = readFileSync(named, 'utf8');
      expect(csv.charCodeAt(0)).toBe(0xfeff);
      const lines = csv.slice(1).trim().split('\r\n');
      expect(lines[0]!.startsWith('Cost,')).toBe(true);
      expect(lines[1]!.startsWith('1200,Meadow velvet river P1,')).toBe(true);
      expect(lines).toHaveLength(9);
      await flow.tap('export-xlsx');
      const file = await downloaded(b.downloads, '.xlsx');
      await until('a complete file', async () => existsSync(file) && readFileSync(file).length > 1000);
      const book = new ExcelJS.Workbook();
      await book.xlsx.readFile(file);
      const sheet = book.worksheets[0]!;
      expect([sheet.getCell('A1').value, sheet.getCell('A2').value]).toEqual(['Cost', 1200]);
      expect(sheet.getCell('A2').numFmt).toContain('$');
      expect(sheet.views[0]).toMatchObject({ state: 'frozen', ySplit: 1 });
      expect(title).toBeTruthy();
    });

    it('R13, R14, R17: a recipe is saved, shared, imported, rerun, and warns about a short list', async () => {
      await flow.open('/edge/shrink?n=20');
      await flow.pick(ENTRY);
      await flow.start('none');
      await flow.finished();
      await flow.fill('recipe-name', 'Shrinking list');
      await flow.tap('save-recipe');
      const recipes = () =>
        b.panel.eval<{ id: string; name: string }[]>(`
          const db = await new Promise((ok) => { const r = indexedDB.open('cynetrax'); r.onsuccess = () => ok(r.result); });
          return new Promise((ok) => { const r = db.transaction('recipes').objectStore('recipes').getAll(); r.onsuccess = () => ok(r.result); });`);
      const [saved] = await until('the recipe', async () => {
        const all = await recipes();
        return all.length ? all : null;
      });
      // A new panel, as after a browser restart.
      await flow.open('/edge/shrink?n=20');
      await flow.tap('tab-recipes');
      await flow.tap(`recipe-menu-${saved!.id}`);
      await flow.tap('recipe-export');
      const file = JSON.parse(readFileSync(await downloaded(b.downloads, '.json'), 'utf8'));
      expect(file).toMatchObject({ format: 'cynetrax-recipe', version: 1, recipe: { expectedFirstPageItems: 20 } });

      const imported = async (content: string) => {
        await b.panel.eval(
          `const input = document.querySelector('[data-testid="recipe-file"]');
           const data = new DataTransfer(); data.items.add(new File([arg], 'r.json', { type: 'application/json' }));
           input.files = data.files; input.dispatchEvent(new Event('change', { bubbles: true }));`,
          content,
        );
      };
      await imported('{"format":"cynetrax-recipe","version":1,"recipe":{"startUrl":"javascript:alert(1)"}}');
      await flow.has('import-error');
      file.recipe.expectedFirstPageItems = 60;
      file.recipe.name = 'Shared';
      await imported(JSON.stringify(file));
      const shared = await until('the imported recipe', async () => (await recipes()).find((r) => r.name.startsWith('Shared')));

      await flow.newRun();
      await flow.tap(`recipe-run-${shared.id}`);
      await flow.tap('recipe-start');
      const run = await flow.finished();
      expect([run.status, run.pauseReason, run.rowCount]).toEqual(['paused', 'low-match', 0]);
      await flow.tap('continue-anyway');
      await until('the end', async () => (await flow.run())?.status === 'done');
      expect(await flow.rows()).toHaveLength(20);
    });

    it('a recipe can change its limits and columns before it runs', async () => {
      await started('/quotes/', QUOTE, { pages: 1, delay: [0, 0] });
      await flow.finished();
      await flow.fill('recipe-name', 'Quotes');
      await flow.tap('save-recipe');
      await flow.has('recipe-status');
      const recipe = () =>
        b.panel.eval<{ id: string; limits: { maxPages?: number }; columns: { id: string; hidden: boolean }[] }>(`
          const db = await new Promise((ok) => { const r = indexedDB.open('cynetrax'); r.onsuccess = () => ok(r.result); });
          return new Promise((ok) => { const r = db.transaction('recipes').objectStore('recipes').getAll();
            r.onsuccess = () => ok(r.result.find((x) => x.name === 'Quotes')); });`);
      const saved = await until('the recipe', recipe);
      const [text, author] = (await flow.run()).fields as [string, string];
      await flow.tap('tab-recipes');
      await flow.tap(`recipe-run-${saved.id}`);
      await flow.has('recipe-setup');
      await flow.fill('limit-pages', 2);
      await flow.tap(`setup-remove-${author}`);
      await flow.newRun();
      await flow.tap('recipe-start');
      const run = await flow.finished();
      expect([run.status, run.stopReason]).toEqual(['done', 'page-limit']);
      expect(await flow.pages()).toEqual([1, 2]);
      const columns = await b.panel.eval<{ id: string; hidden: boolean }[]>(`
        const db = await new Promise((ok) => { const r = indexedDB.open('cynetrax'); r.onsuccess = () => ok(r.result); });
        const runs = await new Promise((ok) => { const r = db.transaction('runs').objectStore('runs').getAll(); r.onsuccess = () => ok(r.result); });
        return runs.sort((a, b) => a.createdAt - b.createdAt).at(-1).columns;`);
      expect(columns.find((c) => c.id === author)?.hidden).toBe(true);
      expect(columns.find((c) => c.id === text)?.hidden).toBe(false);
      // Remembered, because the switch was left on.
      const after = await recipe();
      expect(after.limits.maxPages).toBe(2);
      expect(after.columns.find((c) => c.id === author)?.hidden).toBe(true);
    });

    it('R15: deleting a run removes its rows from the device', async () => {
      await flow.open('/countries/');
      const count = () =>
        b.panel.eval<{ runs: string[]; rows: Record<string, number> }>(`
          const db = await new Promise((ok) => { const r = indexedDB.open('cynetrax'); r.onsuccess = () => ok(r.result); });
          const all = (s) => new Promise((ok) => { const r = db.transaction(s).objectStore(s).getAll(); r.onsuccess = () => ok(r.result); });
          const rows = {}; for (const r of await all('rows')) rows[r.runId] = (rows[r.runId] ?? 0) + 1;
          return { runs: (await all('runs')).filter((r) => r.rowCount).map((r) => r.id), rows };`);
      const id = (await count()).runs.at(-1)!;
      expect((await count()).rows[id]).toBeGreaterThan(0);
      await flow.tap('tab-history');
      await flow.tap(`run-menu-${id}`);
      await flow.tap('run-delete');
      await flow.tap('confirm-delete');
      await until('the run to be gone', async () => !(await count()).runs.includes(id));
      expect((await count()).rows[id]).toBeUndefined();
    });

    it('clears all history after asking, and keeps recipes', async () => {
      await flow.open('/countries/');
      const stored = () =>
        b.panel.eval<{ runs: number; rows: number; recipes: number }>(`
          const db = await new Promise((ok) => { const r = indexedDB.open('cynetrax'); r.onsuccess = () => ok(r.result); });
          const n = (s) => new Promise((ok) => { const r = db.transaction(s).objectStore(s).count(); r.onsuccess = () => ok(r.result); });
          return { runs: await n('runs'), rows: await n('rows'), recipes: await n('recipes') };`);
      const { runs, recipes } = await stored();
      expect(runs).toBeGreaterThan(1);
      expect(recipes).toBeGreaterThan(0);
      await flow.tap('tab-history');
      await flow.tap('clear-history');
      await flow.tap('cancel-delete');
      expect((await stored()).runs).toBeGreaterThan(1);
      await flow.tap('clear-history');
      await flow.tap('confirm-delete');
      await until('an empty history', async () => {
        const left = await stored();
        return left.runs === 0 && left.rows === 0;
      });
      await flow.has('no-history');
      expect((await stored()).recipes).toBe(recipes);
    });
  });
}
