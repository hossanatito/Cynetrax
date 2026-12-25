import { describe, expect, it } from 'vitest';
import { buildTable } from '@/core/output';
import { makeColumns } from '@/core/runner';
import type { ColumnView } from '@/shared/types';
import { moveColumn, patchColumn } from '@/ui/columns';
import { limitsText, originPatternOf, sameAddress } from '@/ui/format';
import { draftOf, EMPTY_LIMITS, readLimits } from '@/ui/limits';
import { pageBars } from '@/ui/pageBars';
import { createTableBuilder } from '@/ui/table';
import { fakePattern, fakeRow } from '@/ui/dev/fakes';

const col = (id: string, hidden = false): ColumnView => ({ id, name: id, type: 'auto', kind: 'text', hidden });
const ids = (c: ColumnView[]) => c.map((x) => x.id).join('');

describe('moveColumn', () => {
  const columns = [col('a'), col('b'), col('x', true), col('c')];
  it('counts positions among visible columns', () => {
    expect(ids(moveColumn(columns, 'a', 1))).toBe('bxac');
    expect(ids(moveColumn(columns, 'a', 2))).toBe('bxca');
    expect(ids(moveColumn(columns, 'c', 0))).toBe('cabx');
  });
  it('changes nothing for a hidden or unknown column', () => {
    expect(moveColumn(columns, 'x', 0)).toBe(columns);
    expect(moveColumn(columns, 'q', 0)).toBe(columns);
  });
  it('keeps the place of a column that is deleted and restored', () => {
    const gone = patchColumn(columns, 'b', { hidden: true });
    expect(ids(patchColumn(gone, 'b', { hidden: false }))).toBe('abxc');
  });
});

describe('readLimits', () => {
  it('reads blank boxes as no limit and 1 to 3 seconds', () => {
    expect(readLimits(EMPTY_LIMITS)).toEqual({ limits: {}, delay: { minMs: 1000, maxMs: 3000 }, errors: {} });
  });
  it('reads every box', () => {
    const r = readLimits({ pages: '5', rows: ' 40 ', from: '2', to: '6', delayMin: '0,5', delayMax: '5' });
    expect(r).toEqual({
      limits: { maxPages: 5, maxRows: 40, fromPage: 2, toPage: 6 },
      delay: { minMs: 500, maxMs: 5000 },
      errors: {},
    });
  });
  it('refuses values that make no sense', () => {
    const bad = (d: object) => Object.keys(readLimits({ ...EMPTY_LIMITS, ...d }).errors);
    expect(bad({ pages: '0' })).toEqual(['pages']);
    expect(bad({ rows: '1.5' })).toEqual(['rows']);
    expect(bad({ from: '5', to: '2' })).toEqual(['to']);
    expect(bad({ delayMin: '5', delayMax: '2' })).toEqual(['delayMax']);
    expect(bad({ delayMin: 'soon' })).toEqual(['delayMin']);
  });
  it('fills the boxes from saved limits, which read back the same', () => {
    const limits = { maxPages: 5, maxRows: 40, fromPage: 2, toPage: 6 };
    const delay = { minMs: 500, maxMs: 2500 };
    expect(readLimits(draftOf(limits, delay))).toEqual({ limits, delay, errors: {} });
    expect(readLimits(draftOf({}, { minMs: 1000, maxMs: 3000 }))).toEqual(readLimits(EMPTY_LIMITS));
  });
  it('lets a long shortest wait stand alone', () => {
    expect(readLimits({ ...EMPTY_LIMITS, delayMin: '5', delayMax: '' }).delay).toEqual({ minMs: 5000, maxMs: 5000 });
  });
});

describe('format', () => {
  it('describes limits', () => {
    expect(limitsText({})).toBe('no limit');
    expect(limitsText({ fromPage: 2, toPage: 4, maxRows: 1 })).toBe('pages 2 to 4, up to 1 row');
  });
  it('makes access patterns without a port, for web addresses only', () => {
    expect(originPatternOf('http://localhost:4310/a?b')).toBe('http://localhost/*');
    expect(originPatternOf('file:///a')).toBeNull();
  });
  it('ignores the part after # when comparing addresses', () => {
    expect(sameAddress('https://a.b/c#d', 'https://a.b/c')).toBe(true);
    expect(sameAddress(undefined, 'https://a.b/c')).toBe(false);
  });
});

describe('createTableBuilder', () => {
  const rows = [0, 1, 2, 3, 1].map((n) => ({ ...fakeRow(n), pageNumber: n + 1, pageUrl: `https://a.b/${n}` }));
  it('equals a full build after every kind of edit', () => {
    const build = createTableBuilder();
    let columns = makeColumns(fakePattern());
    const check = (list = rows, all = false) =>
      expect(build(list, columns, all)).toEqual(buildTable(list, columns, { includeDuplicates: all }));
    check();
    columns = patchColumn(columns, 'f2', { name: 'Cost' });
    check();
    columns = patchColumn(columns, 'f2', { type: 'text' });
    check();
    columns = moveColumn(columns, 'f2', 0);
    check();
    columns = patchColumn(columns, 'f1', { hidden: true });
    check();
    columns = patchColumn(columns, 'f1', { hidden: false });
    check();
    check(rows, true);
    check([...rows, rows[0]!]);
    columns = columns.map((c) => ({ ...c, hidden: true }));
    check();
  });
});

describe('pageBars', () => {
  const rows = (perPage: Record<number, number>) =>
    Object.entries(perPage).flatMap(([p, n]) => Array.from({ length: n }, () => ({ pageNumber: Number(p) })));
  const full = (pages: number) => rows(Object.fromEntries(Array.from({ length: pages }, (_, i) => [i + 1, 2])));

  it('has one bar per page, empty pages included', () => {
    expect(pageBars(rows({ 3: 20, 5: 7 }), { live: false }).map((b) => [b.from, b.rows])).toEqual([[3, 20], [4, 0], [5, 7]]);
  });
  it('keeps room for pages still to come', () => {
    expect(pageBars(rows({ 1: 5 }), { live: true, planned: 4 }).map((b) => b.rows)).toEqual([5, 0, 0, 0]);
    expect(pageBars(rows({ 1: 5 }), { live: true, planned: 500 })).toHaveLength(1);
  });
  it('shows the newest pages of a long run going on', () => {
    const bars = pageBars(full(100), { live: true });
    expect([bars[0]!.from, bars.at(-1)!.to, bars.length]).toEqual([77, 100, 24]);
  });
  it('covers every page of a long finished run, with comparable heights', () => {
    const bars = pageBars(full(101), { live: false });
    expect(bars.length).toBeLessThanOrEqual(24);
    expect(bars.reduce((n, b) => n + b.rows, 0)).toBe(202);
    expect(new Set(bars.map((b) => b.height))).toEqual(new Set([2]));
    expect(bars.at(-1)!.to).toBe(101);
  });
  it('is empty without rows', () => {
    expect(pageBars([], { live: true, planned: 3 })).toEqual([]);
  });
});
