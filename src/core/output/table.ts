import { dedupeKey } from '@/shared/types';
import type { CellValue, ColumnView, OutputColumn, OutputTable, StoredRow } from '@/shared/types';
import { datesIfCertain, datesWherePossible } from './dates';
import { formatNumber, numbersIfCertain, numbersWherePossible } from './numbers';
import { cleanText } from './text';

export type InputRow = Pick<StoredRow, 'cells' | 'pageNumber' | 'pageUrl'>;

const BLANK: CellValue = { t: 'blank' };

const isSourceColumn = (c: ColumnView) => c.kind === 'page-url' || c.kind === 'page-number';

export function buildTable(
  rows: readonly InputRow[],
  columns: readonly ColumnView[],
  opts: { includeDuplicates: boolean },
): OutputTable {
  const { unique, duplicates } = findUnique(rows, columns);
  const kept = opts.includeDuplicates ? rows : unique;
  const visible = columns.filter((c) => !c.hidden);
  const built = visible.map((c) => buildColumn(kept, c));
  return {
    columns: built.map((b) => b.column),
    rows: kept.map((_, i) => built.map((b) => b.cells[i] ?? BLANK)),
    duplicates,
  };
}

function findUnique(rows: readonly InputRow[], columns: readonly ColumnView[]) {
  // Deleted columns still count, so hiding a column never makes rows disappear.
  const fields = columns.filter((c) => !isSourceColumn(c));
  if (fields.length === 0) return { unique: rows, duplicates: 0 };
  const seen = new Set<string>();
  const unique = rows.filter((row) => {
    const key = dedupeKey(row, fields);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return { unique, duplicates: rows.length - unique.length };
}

function buildColumn(rows: readonly InputRow[], c: ColumnView): { column: OutputColumn; cells: CellValue[] } {
  const values = rows.map((row) => cellValues(row, c));
  const texts = values.map((v) => v.join(', '));
  // Several values in one cell are a list, even if the joined text happens to
  // read like one value ("January 5" + "2026").
  const single = values.map((v) => (v.length === 1 ? v[0]! : null));
  const asText = (i: number): CellValue => (texts[i] ? { t: 'text', v: texts[i] } : BLANK);
  const done = (resolved: OutputColumn['resolved'], cell: (i: number) => CellValue) => ({
    column: { id: c.id, name: cleanText(c.name), resolved },
    cells: rows.map((_, i) => cell(i)),
  });

  if (c.type === 'number' || (c.type === 'auto' && c.kind === 'page-number')) {
    const numbers = numbersWherePossible(single);
    return done('number', (i) => (numbers[i] ? { t: 'number', ...numbers[i] } : asText(i)));
  }
  if (c.type === 'date') {
    const dates = datesWherePossible(single);
    return done('date', (i) => (dates[i] ? { t: 'date', v: dates[i] } : asText(i)));
  }
  if (c.type === 'auto' && c.kind !== 'text') {
    return done('link', (i) => (single[i] && isAddress(single[i]) ? { t: 'link', v: single[i] } : asText(i)));
  }
  if (c.type === 'auto' && values.every((v) => v.length < 2)) {
    const numbers = numbersIfCertain(single);
    if (numbers) return done('number', (i) => (numbers[i] ? { t: 'number', ...numbers[i] } : BLANK));
    const dates = datesIfCertain(single);
    if (dates) return done('date', (i) => (dates[i] ? { t: 'date', v: dates[i] } : BLANK));
  }
  return done('text', asText);
}

function cellValues(row: InputRow, c: ColumnView): string[] {
  if (c.kind === 'page-number') return [String(row.pageNumber)];
  const raw = c.kind === 'page-url' ? [row.pageUrl] : (row.cells[c.id] ?? []);
  const values = raw.map(cleanText).filter((v) => v !== '');
  if (c.kind === 'text') return values;
  // A picture and a title often lead to the same address: that is one link.
  return [...new Set(c.kind === 'email' ? values.map(emailAddress) : values)];
}

/** "mailto:a@b.com?subject=Hi" -> "a@b.com" */
function emailAddress(value: string): string {
  if (!/^mailto:/i.test(value)) return value;
  const address = value.slice('mailto:'.length).replace(/\?.*$/, '');
  try {
    return cleanText(decodeURIComponent(address));
  } catch {
    return address;
  }
}

const EMAIL = /^[^\s@,;:<>"]+@[^\s@,;:<>"]+\.[^\s@,;:<>"]+$/;

function isAddress(value: string): boolean {
  return /^https?:\/\/\S+$/i.test(value) || EMAIL.test(value);
}

/** What a link cell opens: the address itself, or mailto: for an email. */
export function linkTarget(value: string): string {
  return /^https?:/i.test(value) ? value : `mailto:${value}`;
}

/** How a value looks in the preview. */
export function cellText(value: CellValue): string {
  if (value.t === 'blank') return '';
  return value.t === 'number' ? formatNumber(value.v, value.format) : value.v;
}
