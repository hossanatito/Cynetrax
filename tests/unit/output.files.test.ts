import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { buildTable, exportFileName, namedFile, toClipboard, toCsv, toXlsx } from '@/core/output';
import { PAGE_NUMBER_COLUMN, PAGE_URL_COLUMN } from '@/shared/types';
import type { CellValue, ColumnView, OutputTable } from '@/shared/types';

const column = (id: string, extra: Partial<ColumnView> = {}): ColumnView => ({
  id,
  name: id,
  type: 'auto',
  kind: 'text',
  hidden: false,
  ...extra,
});
const row = (cells: Record<string, string[]>, pageNumber = 1) => ({
  cells,
  pageNumber,
  pageUrl: `https://example.com/?page=${pageNumber}`,
});
const tableOf = (name: string, ...cells: CellValue[]): OutputTable => ({
  columns: [{ id: 'f1', name, resolved: 'text' }],
  rows: cells.map((c) => [c]),
  duplicates: 0,
});
const text = (v: string): CellValue => ({ t: 'text', v });

async function open(table: OutputTable) {
  const workbook = new ExcelJS.Workbook();
  const bytes = await toXlsx(table);
  await workbook.xlsx.load(bytes.buffer as ArrayBuffer);
  expect(workbook.worksheets).toHaveLength(1);
  return workbook.worksheets[0]!;
}

describe('buildTable', () => {
  const columns = [
    column('b', { name: 'Second' }),
    column('a', { name: 'First', hidden: true }),
    column(PAGE_URL_COLUMN, { kind: 'page-url' }),
    column(PAGE_NUMBER_COLUMN, { kind: 'page-number' }),
  ];
  const rows = [row({ a: ['x'], b: ['1'] }), row({ a: ['x'], b: ['1'] }, 2), row({ a: ['y'], b: ['1'] }, 2)];

  it('removes duplicates by every field, hidden or not, and keeps the first', () => {
    const table = buildTable(rows, columns, { includeDuplicates: false });
    expect(table.duplicates).toBe(1);
    expect(table.columns.map((c) => c.name)).toEqual(['Second', PAGE_URL_COLUMN, PAGE_NUMBER_COLUMN]);
    expect(table.rows).toEqual([
      [{ t: 'number', v: 1 }, { t: 'link', v: 'https://example.com/?page=1' }, { t: 'number', v: 1 }],
      [{ t: 'number', v: 1 }, { t: 'link', v: 'https://example.com/?page=2' }, { t: 'number', v: 2 }],
    ]);
  });
  it('brings duplicates back and still counts them', () => {
    const table = buildTable(rows, columns, { includeDuplicates: true });
    expect(table.rows).toHaveLength(3);
    expect(table.duplicates).toBe(1);
  });
  it('handles missing fields and no rows', () => {
    expect(buildTable([row({})], [column('a')], { includeDuplicates: false }).rows).toEqual([[{ t: 'blank' }]]);
    expect(buildTable([], [column('a')], { includeDuplicates: false }).rows).toEqual([]);
  });
});

describe('CSV', () => {
  it('has a BOM, CRLF and quoted fields', () => {
    expect(toCsv(tableOf('Name', text('a,b'), text('say "hi"'), { t: 'blank' }, text('é')))).toBe(
      '\uFEFFName\r\n"a,b"\r\n"say ""hi"""\r\n\r\né\r\n',
    );
  });
  it('makes formulas safe but leaves negative numbers alone', () => {
    const csv = toCsv(tableOf('=HEAD', text('=1+1'), text('+1 555'), text('-x'), text('@me'), text('\tx'), { t: 'number', v: -5 }));
    expect(csv.slice(1).split('\r\n')).toEqual(["'=HEAD", "'=1+1", "'+1 555", "'-x", "'@me", "'\tx", '-5', '']);
  });
});

describe('clipboard', () => {
  it('keeps one cell per value', () => {
    const table: OutputTable = {
      columns: [{ id: 'a', name: 'A', resolved: 'text' }, { id: 'b', name: 'B', resolved: 'link' }],
      rows: [
        [text('x\ty\nz'), { t: 'link', v: 'https://a.com/?a=1&b="2"' }],
        [text('=<b>'), { t: 'link', v: 'jo@a.com' }],
      ],
      duplicates: 0,
    };
    const { text: tsv, html } = toClipboard(table);
    expect(tsv).toBe('A\tB\nx y z\thttps://a.com/?a=1&b="2"\n\'=<b>\tjo@a.com');
    expect(html).toContain('<a href="https://a.com/?a=1&amp;b=&quot;2&quot;">https://a.com/?a=1&amp;b=&quot;2&quot;</a>');
    expect(html).toContain('<a href="mailto:jo@a.com">jo@a.com</a>');
    expect(html).toContain("'=&lt;b&gt;</td>");
    expect(html.match(/<tr>/g)).toHaveLength(3);
  });
});

describe('Excel', () => {
  it('writes real numbers, dates and links with a styled header', async () => {
    const columns = [
      column('p', { name: 'Price' }),
      column('d', { name: 'Date' }),
      column('i', { name: 'ID' }),
      column('l', { name: 'Link', kind: 'link' }),
      column('e', { name: 'Email', kind: 'email' }),
    ];
    const cells = { p: ['$1,200'], d: ['January 5, 2026'], i: ['00417'], l: ['https://a.com/ü?q=1#a#b'], e: ['jo@a.com'] };
    const sheet = await open(buildTable([row(cells)], columns, { includeDuplicates: false }));
    expect(sheet.getRow(1).values).toEqual([undefined, 'Price', 'Date', 'ID', 'Link', 'Email']);
    expect(sheet.getCell('A1').font.bold).toBe(true);
    expect(sheet.views[0]).toMatchObject({ state: 'frozen', ySplit: 1 });
    expect(sheet.autoFilter).toBe('A1:E2');
    expect(sheet.getCell('A2').value).toBe(1200);
    expect(sheet.getCell('A2').numFmt).toBe('"$"#,##0');
    expect(sheet.getCell('B2').value).toEqual(new Date('2026-01-05T00:00:00Z'));
    expect(sheet.getCell('B2').numFmt).toBe('yyyy-mm-dd');
    expect(sheet.getCell('C2').value).toBe('00417');
    expect(sheet.getCell('D2').value).toEqual({
      text: 'https://a.com/ü?q=1#a#b',
      hyperlink: 'https://a.com/%C3%BC?q=1#a%23b',
    });
    expect(sheet.getCell('E2').value).toEqual({ text: 'jo@a.com', hyperlink: 'mailto:jo@a.com' });
  });

  it('stores formulas as text and fits column widths', async () => {
    const sheet = await open(tableOf('A', text('=1+1'), text('x'.repeat(500))));
    expect(sheet.getCell('A2').value).toBe('=1+1');
    expect(sheet.getCell('A2').type).toBe(ExcelJS.ValueType.String);
    expect(sheet.getColumn(1).width).toBe(60);
    expect((await open(tableOf('A', text('x')))).getColumn(1).width).toBe(8);
  });

  it('stays inside Excel limits', async () => {
    const long = `https://a.com/${'x'.repeat(2100)}`;
    const old: CellValue = { t: 'date', v: '1775-12-16' };
    const sheet = await open(tableOf('A', text('y'.repeat(40_000)), { t: 'link', v: long }, old));
    expect(String(sheet.getCell('A2').value)).toHaveLength(32_767);
    expect(sheet.getCell('A3').value).toBe(long);
    expect(sheet.getCell('A4').value).toBe('1775-12-16');
  });

  it('writes links past the limit of one sheet as text', async () => {
    const links = Array.from({ length: 65_532 }, (_, i): CellValue => ({ t: 'link', v: `https://a.com/${i}` }));
    const sheet = await open(tableOf('A', ...links));
    expect(sheet.getCell('A65531').value).toMatchObject({ hyperlink: 'https://a.com/65529' });
    expect(sheet.getCell('A65532').value).toBe('https://a.com/65530');
  }, 60_000);

  it('handles an empty table', async () => {
    expect((await open(tableOf('A'))).rowCount).toBe(1);
    await toXlsx({ columns: [], rows: [], duplicates: 0 });
  });
});

describe('exportFileName', () => {
  const date = new Date(2026, 11, 23, 23, 59);
  it('uses the site and the local date', () => {
    expect(exportFileName('www.example.com', date, 'xlsx')).toBe('example.com 2026-12-23.xlsx');
    expect(exportFileName('localhost:8000/a?b', date, '.csv')).toBe('localhost-8000-a-b 2026-12-23.csv');
    expect(exportFileName('', date, 'csv')).toBe('export 2026-12-23.csv');
  });
});

describe('namedFile', () => {
  it('makes a typed name safe and adds the extension once', () => {
    expect(namedFile('  May prices ', 'csv')).toBe('May prices.csv');
    expect(namedFile('report.XLSX', 'xlsx')).toBe('report.xlsx');
    expect(namedFile('a/b:c?', '.csv')).toBe('a-b-c.csv');
    expect(namedFile(' .. ', 'csv')).toBeNull();
  });
});
