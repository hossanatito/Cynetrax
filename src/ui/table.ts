import { buildTable } from '@/core/output';
import type { ColumnView, OutputTable, StoredRow } from '@/shared/types';

type Row = Pick<StoredRow, 'cells' | 'pageNumber' | 'pageUrl'>;

/** One finished column: its place in a table built earlier. */
interface Piece {
  table: OutputTable;
  at: number;
}

const keyOf = (c: ColumnView) => JSON.stringify([c.id, c.kind, c.type, c.name]);

/**
 * buildTable with a memory. Reading 50,000 rows takes a noticeable moment, so
 * an edit builds only the columns it changed; moving or deleting one builds
 * none. The result always equals buildTable's for the same input.
 */
export function createTableBuilder() {
  let rows: readonly Row[] | null = null;
  let length = 0;
  let withDuplicates = false;
  let pieces = new Map<string, Piece>();
  let duplicates = 0;

  return (input: readonly Row[], columns: ColumnView[], includeDuplicates: boolean): OutputTable => {
    if (input !== rows || input.length !== length || includeDuplicates !== withDuplicates) {
      pieces = new Map();
      rows = input;
      length = input.length;
      withDuplicates = includeDuplicates;
    }
    const visible = columns.filter((c) => !c.hidden);
    const missing = visible.filter((c) => !pieces.has(keyOf(c)));
    if (missing.length || !visible.length) {
      // The other columns come along hidden: duplicates depend on all of them.
      const only = columns.map((c) => ({ ...c, hidden: !missing.includes(c) }));
      const table = buildTable(input, only, { includeDuplicates });
      duplicates = table.duplicates;
      missing.forEach((c, at) => pieces.set(keyOf(c), { table, at }));
      if (missing.length === visible.length) return table;
    }
    const parts = visible.map((c) => pieces.get(keyOf(c))!);
    // Forget older versions of renamed and retyped columns.
    pieces = new Map(columns.flatMap((c) => (pieces.has(keyOf(c)) ? [[keyOf(c), pieces.get(keyOf(c))!]] : [])));
    return {
      columns: parts.map((p) => p.table.columns[p.at]!),
      rows: parts[0]!.table.rows.map((_, r) => parts.map((p) => p.table.rows[r]![p.at]!)),
      duplicates,
    };
  };
}
