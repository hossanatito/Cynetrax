import 'fake-indexeddb/auto';
import { JSDOM } from 'jsdom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Recipe, RunRecord } from '@/shared/types';
import { configFromRecipe, openStore, recipeFileName, recipeFromFile, recipeFromRun, recipeToFile } from '@/storage';
import { config, controller, FakeClock, FakeSite, makePages, ROOT } from './runner-fake';

const store = openStore('storage-recipes');

async function finishedRun(): Promise<RunRecord> {
  const site = new FakeSite({ type: 'next', pages: makePages(3, 4) });
  const run = await controller(site, store, new FakeClock()).start(
    config('next', { limits: { maxPages: 2 }, delay: { minMs: 2000, maxMs: 4000 }, next: { type: 'next', locators: ['li.next > a'], label: 'Next →' } }),
  );
  const [first, url, page] = run.columns;
  return store.updateRun(run.id, {
    columns: [page!, { ...first!, name: 'Title', type: 'text' }, { ...url!, hidden: true }],
  });
}

const parse = (text: string): Recipe => {
  const result = recipeFromFile(text);
  if (!result.ok) throw new Error(result.error);
  return result.recipe;
};

describe('round trip', () => {
  it('keeps everything a rerun needs, and nothing else', async () => {
    const run = await finishedRun();
    const recipe = { ...recipeFromRun(run, 'My shop'), lastRunAt: 5 };
    expect(recipe).toMatchObject({ expectedFirstPageItems: 4, columns: run.columns, limits: { maxPages: 2 } });
    const text = recipeToFile(recipe);
    expect(text).not.toContain('p1-1');
    expect(text).not.toContain('lastRunAt');
    expect(text).not.toContain(run.id);
    const back = parse(text);
    expect(back.id).not.toBe(recipe.id);
    const { lastRunAt: _, ...rest } = recipe;
    expect(back).toEqual({ ...rest, id: back.id });
    expect(parse(`\uFEFF${text}`).name).toBe('My shop');
  });

  it('reruns with the same columns and warns on a low match', async () => {
    const run = await finishedRun();
    const settings = configFromRecipe(recipeFromRun(run, 'My shop'));
    const rerun = await controller(new FakeSite({ type: 'next', pages: makePages(3, 4) }), store, new FakeClock()).start(settings);
    expect(rerun.columns).toEqual(run.columns);
    expect(rerun).toMatchObject({ recipeId: settings.recipeId, rowCount: 8, stopReason: 'page-limit' });
    const low = await controller(new FakeSite({ type: 'next', pages: makePages(3, 1) }), store, new FakeClock()).start(settings);
    expect(low.pauseReason).toBe('low-match');
  });

  it('makes safe file names', () => {
    const named = (name: string) => recipeFileName({ name, site: 'shop.test' } as Recipe);
    expect(named('Books: "A/B"')).toBe('Books A B recipe.json');
    expect(named('../..')).toBe('shop.test recipe.json');
    expect(named('Café 本')).toBe('Café 本 recipe.json');
  });
});

describe('files from other people', () => {
  type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
  const valid = (): Any => ({
    format: 'cynetrax-recipe',
    version: 1,
    recipe: {
      name: 'Shop',
      site: 'evil.test',
      startUrl: ROOT,
      pattern: config('next').pattern,
      next: { type: 'next', locators: ['a[rel="next"]'] },
      limits: { maxRows: 40 },
      delay: { minMs: 1000, maxMs: 3000 },
      columns: [{ id: 'f1', name: 'Name', type: 'auto', kind: 'text', hidden: false }],
      createdAt: 1,
      updatedAt: 2,
    },
  });
  const change = (edit: (recipe: Any, file: Any) => void) => {
    const file = structuredClone(valid());
    edit(file.recipe, file);
    return recipeFromFile(JSON.stringify(file));
  };

  afterEach(() => vi.unstubAllGlobals());

  it('takes the site from the address and adds missing columns', () => {
    const recipe = parse(JSON.stringify(valid()));
    expect(recipe.site).toBe('shop.test');
    expect(recipe.columns.map((c) => c.id)).toEqual(['f1', '__page_url', '__page_number']);
  });

  const bad: [string, (recipe: Any, file: Any) => void][] = [
    ['format', (_r, f) => (f.format = 'other')],
    ['version', (_r, f) => (f.version = 2)],
    ['version as text', (_r, f) => (f.version = '1')],
    ['no recipe', (_r, f) => (f.recipe = [])],
    ['blank name', (r) => (r.name = ' ')],
    ['long name', (r) => (r.name = 'x'.repeat(201))],
    ['javascript address', (r) => (r.startUrl = 'javascript:alert(1)')],
    ['file address', (r) => (r.startUrl = 'file:///etc/passwd')],
    ['broken address', (r) => (r.startUrl = 'https://')],
    ['frame address', (r) => (r.pattern.frameUrl = 'data:text/html,x')],
    ['next type', (r) => (r.next.type = 'eval')],
    ['next without control', (r) => (r.next.locators = [])],
    ['field kind', (r) => (r.pattern.fields[0].kind = 'html')],
    ['no fields', (r) => (r.pattern.fields = [])],
    ['too many fields', (r) => (r.pattern.fields = Array.from({ length: 101 }, (_, i) => ({ ...r.pattern.fields[0], id: `f${i}` })))],
    ['same field twice', (r) => r.pattern.fields.push(r.pattern.fields[0])],
    ['field id __proto__', (r) => (r.pattern.fields[0].id = '__proto__')],
    ['field id constructor', (r) => (r.pattern.fields[0].id = 'constructor')],
    ['no item selector', (r) => (r.pattern.item.selectors = [])],
    ['locator not text', (r) => (r.pattern.fields[0].locators = [{}])],
    ['locator with markup', (r) => (r.pattern.fields[0].locators = ['<img src=x>'])],
    ['locator with script', (r) => (r.pattern.item.selectors = ['a[href="JavaScript:x"]'])],
    ['locator with braces', (r) => (r.pattern.item.exclude = ['a{color:red}'])],
    ['locator with control character', (r) => (r.next.locators = ['a\u0000b'])],
    ['long locator', (r) => (r.next.locators = ['a'.repeat(2001)])],
    ['limit zero', (r) => (r.limits.maxRows = 0)],
    ['limit fraction', (r) => (r.limits.maxPages = 1.5)],
    ['limit as text', (r) => (r.limits.maxPages = '5')],
    ['range backwards', (r) => (r.limits = { fromPage: 5, toPage: 2 })],
    ['delay as text', (r) => (r.delay.minMs = '1')],
    ['unknown column', (r) => (r.columns[0].id = 'f9')],
    ['same column twice', (r) => r.columns.push(r.columns[0])],
    ['column type', (r) => (r.columns[0].type = 'formula')],
    ['column hidden', (r) => (r.columns[0].hidden = 'no')],
    ['expected items', (r) => (r.expectedFirstPageItems = -1)],
    ['date', (r) => (r.createdAt = 'today')],
  ];
  it.each(bad)('refuses: %s', (_name, edit) => {
    const result = change(edit);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/^This .+\.$/);
  });

  it('refuses text that is not a recipe, or too much of it', () => {
    for (const text of ['', 'null', '[]', '{', '"x"', '<html>']) expect(recipeFromFile(text).ok).toBe(false);
    const big = recipeFromFile(JSON.stringify(valid()) + ' '.repeat(200 * 1024));
    expect(big).toMatchObject({ ok: false, error: expect.stringContaining('too large') });
    expect(recipeFromFile('['.repeat(150_000)).ok).toBe(false);
  });

  it('limits the delay to 0 to 10 minutes', () => {
    const delay = (minMs: number, maxMs: number) => {
      const result = change((r) => (r.delay = { minMs, maxMs }));
      return result.ok && result.recipe.delay;
    };
    expect(delay(-5, 1e12)).toEqual({ minMs: 0, maxMs: 600_000 });
    expect(delay(5000, 1000)).toEqual({ minMs: 5000, maxMs: 5000 });
  });

  it('drops unknown keys at every level and leaves prototypes alone', () => {
    const text = JSON.stringify(valid())
      .replace('"name":"Shop"', '"name":"Shop","script":"alert(1)","__proto__":{"polluted":1}')
      .replace('"kind":"text"', '"kind":"text","onload":"x","__proto__":{"polluted":1}')
      .replace('"maxRows":40', '"maxRows":40,"__proto__":{"maxPages":1}');
    const recipe = parse(text);
    expect(JSON.stringify(recipe)).not.toMatch(/script|onload|polluted/);
    expect(recipe.limits).toEqual({ maxRows: 40 });
    expect(recipe.limits.maxPages).toBeUndefined();
    expect(({} as Any).polluted).toBeUndefined();
    // Keys inherited from "__proto__" do not count as present.
    expect(recipeFromFile('{"__proto__":' + JSON.stringify(valid()) + '}').ok).toBe(false);
  });

  it('checks selectors with the browser when there is one', () => {
    const broken = (r: Any) => (r.next.locators = ['a[[']);
    expect(change(broken).ok).toBe(true);
    vi.stubGlobal('document', new JSDOM('').window.document);
    expect(change(broken).ok).toBe(false);
    expect(change((r) => (r.pattern.fields[0].locators = [':scope', ':scope > a:nth-of-type(2)', '.a\\:b'])).ok).toBe(true);
  });
});
