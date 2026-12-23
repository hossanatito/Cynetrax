import type { ColumnView } from '@/shared/types';

/** Move a visible column to a position counted among the visible ones. */
export function moveColumn(columns: ColumnView[], id: string, to: number): ColumnView[] {
  const moving = columns.find((c) => c.id === id);
  if (!moving || moving.hidden) return columns;
  const rest = columns.filter((c) => c.id !== id);
  const visible = rest.filter((c) => !c.hidden);
  const target = Math.max(0, Math.min(to, visible.length));
  const before = visible[target];
  const at = before ? rest.indexOf(before) : rest.length;
  return [...rest.slice(0, at), moving, ...rest.slice(at)];
}

export function patchColumn(
  columns: ColumnView[],
  id: string,
  patch: Partial<ColumnView>,
): ColumnView[] {
  return columns.map((c) => (c.id === id ? { ...c, ...patch } : c));
}
