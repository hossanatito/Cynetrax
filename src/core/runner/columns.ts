import type { MakeColumns } from '@/shared/contracts';
import { PAGE_NUMBER_COLUMN, PAGE_URL_COLUMN } from '@/shared/types';
import type { ColumnView, ExtractionPattern } from '@/shared/types';

export const makeColumns: MakeColumns = (pattern) => [
  ...pattern.fields.map(
    (f): ColumnView => ({ id: f.id, name: f.name, type: 'auto', kind: f.kind, hidden: false }),
  ),
  { id: PAGE_URL_COLUMN, name: 'Source page', type: 'auto', kind: 'page-url', hidden: false },
  { id: PAGE_NUMBER_COLUMN, name: 'Page number', type: 'auto', kind: 'page-number', hidden: false },
];

/**
 * Keep the names, order and types of an earlier view (from a recipe), drop
 * columns the pattern no longer has, and append the ones it gained.
 */
export function fitColumns(pattern: ExtractionPattern, view: readonly ColumnView[] = []): ColumnView[] {
  const missing = new Map(makeColumns(pattern).map((c) => [c.id, c]));
  const kept: ColumnView[] = [];
  for (const column of view) {
    const base = missing.get(column.id);
    if (!base) continue;
    missing.delete(column.id);
    kept.push({ id: base.id, name: column.name, type: column.type, kind: base.kind, hidden: column.hidden });
  }
  return [...kept, ...missing.values()];
}
