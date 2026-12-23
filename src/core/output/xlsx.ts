import type { Style } from 'exceljs';
import type { CellValue, OutputTable } from '@/shared/types';
import { cellText, linkTarget } from './table';
import { looksLikeFormula } from './text';

// Excel refuses or "repairs" files that go over these.
const MAX_ROWS = 1_048_576;
const MAX_LINKS = 65_530;
const MAX_URL = 2_079;
const MAX_CELL = 32_767;

const MIN_WIDTH = 8;
const MAX_WIDTH = 60;
/** Excel dates before this are off by one or do not exist. */
const FIRST_DATE = '1900-03-01';

export async function toXlsx(table: OutputTable): Promise<Uint8Array> {
  if (table.rows.length + 1 > MAX_ROWS) {
    throw new Error('An Excel sheet holds at most 1,048,575 rows. Export as CSV instead.');
  }
  // Loaded on demand (about 1 MB), so the side panel opens fast.
  const { default: ExcelJS } = await import('exceljs');
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Cynetrax';
  const sheet = workbook.addWorksheet('Data', {
    views: [{ state: 'frozen', xSplit: 0, ySplit: 1, topLeftCell: 'A2', activeCell: 'A2' }],
  });

  // ExcelJS recognises a repeated style by its object, which keeps large files quick.
  const styles = new Map<string, Partial<Style>>();
  const styleFor = (numFmt: string): Partial<Style> => {
    let style = styles.get(numFmt);
    if (!style) styles.set(numFmt, (style = { numFmt }));
    return style;
  };
  const linkStyle: Partial<Style> = { font: { color: { argb: 'FF0563C1' }, underline: true } };

  const header = sheet.getRow(1);
  table.columns.forEach((c, i) => {
    header.getCell(i + 1).value = sheetText(c.name);
  });
  header.font = { bold: true };

  let links = 0;
  table.rows.forEach((cells, r) => {
    const row = sheet.getRow(r + 2);
    cells.forEach((value, i) => {
      if (value.t === 'blank') return;
      const cell = row.getCell(i + 1);
      if (value.t === 'number') {
        cell.value = value.v;
        if (value.format) cell.style = styleFor(value.format);
        return;
      }
      if (value.t === 'date' && value.v >= FIRST_DATE) {
        // ExcelJS writes the UTC day, so midnight UTC never shifts.
        cell.value = new Date(`${value.v}T00:00:00Z`);
        cell.style = styleFor('yyyy-mm-dd');
        return;
      }
      const hyperlink = value.t === 'link' && links < MAX_LINKS ? sheetLink(value.v) : null;
      if (hyperlink) {
        links++;
        cell.value = { text: sheetText(value.v), hyperlink };
        cell.style = linkStyle;
        return;
      }
      cell.value = sheetText(value.v);
      // Text format keeps "=1+1" and "00417" as they are even after the user
      // edits the cell.
      if (value.v.length <= 255 && (looksLikeFormula(value.v) || /^[\d\s.,()-]+$/.test(value.v))) {
        cell.style = styleFor('@');
      }
    });
  });

  table.columns.forEach((c, i) => {
    sheet.getColumn(i + 1).width = fittedWidth(c.name, table.rows, i);
  });
  if (table.columns.length > 0) {
    sheet.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: table.rows.length + 1, column: table.columns.length },
    };
  }
  return new Uint8Array(await workbook.xlsx.writeBuffer());
}

function sheetText(text: string): string {
  // Excel reads "_x0041_" as an escaped "A" unless its underscore is escaped too.
  const escaped = text.replace(/_(?=x[0-9A-Fa-f]{4}_)/g, '_x005F_');
  if (escaped.length <= MAX_CELL) return escaped;
  // Never end on half an emoji.
  return `${escaped.slice(0, MAX_CELL - 1).replace(/[\uD800-\uDBFF]$/, '')}…`;
}

/** Link target Excel accepts, or null when the cell should be plain text. */
function sheetLink(value: string): string | null {
  let url: URL;
  try {
    url = new URL(linkTarget(value));
  } catch {
    return null;
  }
  const hash = url.href.indexOf('#') + 1 || url.href.length;
  const href = (url.href.slice(0, hash) + url.href.slice(hash).replace(/#/g, '%23'))
    .replace(/["<>[\]\\^`{|}]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)
    .replace(/%(?![0-9A-Fa-f]{2})/g, '%25')
    // ExcelJS takes "…!A1" for a link to another sheet.
    .replace(/!(?=[A-Za-z]+\d+$)/, '%21');
  return href.length <= MAX_URL ? href : null;
}

function fittedWidth(name: string, rows: CellValue[][], column: number): number {
  // Room for the filter button next to the header text.
  let width = textWidth(name) + 4;
  for (const row of rows) {
    if (width >= MAX_WIDTH) break;
    const cell = row[column];
    if (cell && cell.t !== 'blank') width = Math.max(width, textWidth(cellText(cell)) + 2);
  }
  return Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, width));
}

/** Chinese, Japanese and Korean characters take about two columns each. */
function textWidth(text: string): number {
  const short = text.slice(0, MAX_WIDTH);
  return short.length + (short.match(/[\u2E80-\u9FFF\uAC00-\uD7AF\uFF00-\uFF60]/g)?.length ?? 0);
}
