import type { CellValue, OutputTable } from '@/shared/types';
import { plainNumber } from './numbers';
import { linkTarget } from './table';
import { formulaSafe } from './text';

const BOM = '\uFEFF';

/**
 * A value for a spreadsheet to read back. Percentages are written as the number
 * they stand for (12% -> 0.12), the same value as in the Excel file.
 */
function plainValue(cell: CellValue): string {
  switch (cell.t) {
    case 'blank':
      return '';
    case 'number':
      return plainNumber(cell.v);
    case 'date':
      return cell.v;
    default:
      return formulaSafe(cell.v);
  }
}

function csvField(text: string): string {
  return /[",\r\n]|^\s|\s$/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(table: OutputTable): string {
  const lines = [
    table.columns.map((c) => csvField(formulaSafe(c.name))),
    ...table.rows.map((row) => row.map((cell) => csvField(plainValue(cell)))),
  ];
  return BOM + lines.map((line) => `${line.join(',')}\r\n`).join('');
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function htmlCell(cell: CellValue): string {
  const text = escapeHtml(plainValue(cell));
  if (cell.t === 'link') return `<td><a href="${escapeHtml(linkTarget(cell.v))}">${text}</a></td>`;
  // Tells Excel to keep the cell as text, so a pasted "00417" keeps its zeros.
  if (cell.t === 'text') return `<td style="mso-number-format:'\\@'">${text}</td>`;
  return `<td>${text}</td>`;
}

export function toClipboard(table: OutputTable): { text: string; html: string } {
  const flat = (text: string) => text.replace(/[\t\r\n]+/g, ' ');
  const text = [
    table.columns.map((c) => flat(formulaSafe(c.name))),
    ...table.rows.map((row) => row.map((cell) => flat(plainValue(cell)))),
  ]
    .map((line) => line.join('\t'))
    .join('\n');
  const head = table.columns.map((c) => `<th>${escapeHtml(formulaSafe(c.name))}</th>`).join('');
  const body = table.rows.map((row) => `<tr>${row.map(htmlCell).join('')}</tr>`).join('');
  const html = `<meta charset="utf-8"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
  return { text, html };
}
