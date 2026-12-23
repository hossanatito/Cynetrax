import type { StoredRow } from '@/shared/types';

export interface PageBar {
  from: number;
  to: number;
  /** Rows read from these pages, repeated ones included. */
  rows: number;
  /** Rows per page, so bars that cover several pages compare. */
  height: number;
}

const MOST = 24;

/**
 * One bar per page. A run going on shows its newest pages, with room for those
 * still to come when the last one is known. A finished run shows all pages,
 * several to a bar when there are too many.
 */
export function pageBars(
  rows: readonly Pick<StoredRow, 'pageNumber'>[],
  { planned, live }: { planned?: number; live: boolean },
): PageBar[] {
  if (!rows.length) return [];
  const perPage = new Map<number, number>();
  let first = Infinity;
  let last = 0;
  for (const { pageNumber: p } of rows) {
    perPage.set(p, (perPage.get(p) ?? 0) + 1);
    if (p < first) first = p;
    if (p > last) last = p;
  }
  if (planned && planned > last && planned - first < MOST) last = planned;
  if (live) first = Math.max(first, last - MOST + 1);
  const size = Math.ceil((last - first + 1) / MOST);
  const bars: PageBar[] = [];
  for (let from = first; from <= last; from += size) {
    const to = Math.min(last, from + size - 1);
    let n = 0;
    for (let p = from; p <= to; p++) n += perPage.get(p) ?? 0;
    bars.push({ from, to, rows: n, height: n / (to - from + 1) });
  }
  return bars;
}
