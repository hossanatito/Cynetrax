import 'fake-indexeddb/auto';
import { openDB } from 'idb';
import { beforeEach, describe, expect, it } from 'vitest';
import { makeColumns } from '@/core/runner';
import type { RecipeStore, RunStore } from '@/shared/contracts';
import type { Recipe, RunRecord, StoredRow } from '@/shared/types';
import { openStore, recipeFromRun } from '@/storage';
import { config, row } from './runner-fake';

let name: string;
let store: RunStore & RecipeStore;
let n = 0;

beforeEach(() => {
  name = `storage-${++n}`;
  store = openStore(name);
});

function makeRun(id: string, createdAt = 1): RunRecord {
  const base = config('next');
  return {
    ...base,
    id,
    site: 'shop.test',
    title: 'Shop',
    createdAt,
    updatedAt: createdAt,
    status: 'running',
    progress: { lastPage: 0, lastPageUrl: '', lastFingerprint: '', savedPages: 0, visitedUrls: [], fingerprints: [], urlChanges: false },
    rowCount: 0,
    uniqueRowCount: 0,
    columns: makeColumns(base.pattern),
    includeDuplicates: false,
  };
}

const makeRows = (runId: string, from: number, count: number): StoredRow[] =>
  Array.from({ length: count }, (_, i) => ({ ...row(`r${from + i}`), runId, seq: from + i, pageNumber: 1, pageUrl: 'https://shop.test/' }));

describe('runs', () => {
  it('keeps rows in order and apart from other runs, also in a new connection', async () => {
    for (const id of ['a', 'aa', 'b']) await store.createRun(makeRun(id));
    await store.savePage({ ...makeRun('a'), rowCount: 12 }, makeRows('a', 0, 12));
    await store.savePage(makeRun('aa'), makeRows('aa', 0, 2));
    const again = openStore(name);
    expect((await again.getRows('a')).map((r) => r.seq)).toEqual([...Array(12).keys()]);
    expect(await again.getRows('b')).toEqual([]);
    expect((await again.getRun('a'))!.rowCount).toBe(12);
  });

  it('saves rows and progress together or not at all', async () => {
    await store.createRun(makeRun('a'));
    await store.savePage({ ...makeRun('a'), rowCount: 2 }, makeRows('a', 0, 2));
    await expect(store.savePage({ ...makeRun('a'), rowCount: 9 }, makeRows('a', 1, 3))).rejects.toThrow();
    const bad = { ...makeRows('a', 5, 1)[0]!, cells: { f1: (() => {}) as never } };
    await expect(store.savePage({ ...makeRun('a'), rowCount: 9 }, [...makeRows('a', 2, 1), bad])).rejects.toThrow();
    expect(await store.getRows('a')).toHaveLength(2);
    expect((await store.getRun('a'))!.rowCount).toBe(2);
  });

  it('does not let the runner undo changes made in the preview', async () => {
    await store.createRun(makeRun('a'));
    await store.updateRun('a', { columns: [], includeDuplicates: true });
    await store.savePage({ ...makeRun('a'), rowCount: 1 }, makeRows('a', 0, 1));
    expect(await store.getRun('a')).toMatchObject({ rowCount: 1, columns: [], includeDuplicates: true });
  });

  it('merges updates and refuses unknown runs', async () => {
    await store.createRun(makeRun('a'));
    expect(await store.updateRun('a', { status: 'done', id: 'x' })).toMatchObject({ id: 'a', status: 'done', site: 'shop.test' });
    await expect(store.updateRun('zz', {})).rejects.toThrow('no longer exists');
    await expect(store.savePage(makeRun('zz'), makeRows('zz', 0, 1))).rejects.toThrow('no longer exists');
    expect(await store.getRows('zz')).toEqual([]);
  });

  it('lists newest first and deletes a run with its rows only', async () => {
    for (const [i, id] of ['a', 'b', 'c'].entries()) {
      await store.createRun(makeRun(id, i));
      await store.savePage(makeRun(id, i), makeRows(id, 0, 3));
    }
    expect((await store.listRuns()).map((r) => r.id)).toEqual(['c', 'b', 'a']);
    await store.deleteRun('b');
    expect((await store.listRuns()).map((r) => r.id)).toEqual(['c', 'a']);
    expect(await store.getRows('b')).toEqual([]);
    expect(await store.getRows('a')).toHaveLength(3);
  });

  it('clears every run and its rows, keeping the ones named and every recipe', async () => {
    for (const [i, id] of ['a', 'b', 'c'].entries()) {
      await store.createRun(makeRun(id, i));
      await store.savePage(makeRun(id, i), makeRows(id, 0, 3));
    }
    const recipe = recipeFromRun(makeRun('a'), 'Kept');
    await store.saveRecipe(recipe);
    await store.clearRuns(['b']);
    expect((await store.listRuns()).map((r) => r.id)).toEqual(['b']);
    expect(await store.getRows('a')).toEqual([]);
    expect(await store.getRows('b')).toHaveLength(3);
    await store.clearRuns();
    expect(await store.listRuns()).toEqual([]);
    expect(await store.getRows('b')).toEqual([]);
    expect((await store.listRecipes()).map((r) => r.id)).toEqual([recipe.id]);
  });

  it('reads back 50,000 rows', async () => {
    await store.createRun(makeRun('big'));
    await store.savePage(makeRun('big'), makeRows('big', 0, 50_000));
    const start = performance.now();
    expect(await store.getRows('big')).toHaveLength(50_000);
    expect(performance.now() - start).toBeLessThan(5000);
  }, 20_000);
});

it('lets a newer version upgrade the database, then says to reopen the panel', async () => {
  await store.createRun(makeRun('a'));
  const newer = await openDB(name, 99);
  expect(await newer.count('runs')).toBe(1);
  newer.close();
  await expect(store.listRuns()).rejects.toThrow('was updated');
});

describe('recipes', () => {
  it('saves, lists by site, replaces and deletes', async () => {
    const make = (id: string, site: string, updatedAt: number): Recipe => ({ ...recipeFromRun(makeRun('r'), id), id, site, updatedAt });
    await store.saveRecipe(make('1', 'a.test', 1));
    await store.saveRecipe(make('2', 'b.test', 2));
    await store.saveRecipe(make('3', 'a.test', 3));
    await store.saveRecipe({ ...make('1', 'a.test', 9), name: 'Renamed' });
    expect((await store.listRecipes()).map((r) => r.id)).toEqual(['1', '3', '2']);
    expect((await store.listRecipes('a.test')).map((r) => r.id)).toEqual(['1', '3']);
    expect((await openStore(name).getRecipe('1'))!.name).toBe('Renamed');
    await store.deleteRecipe('1');
    expect(await store.getRecipe('1')).toBeUndefined();
  });
});
