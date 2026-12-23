import type { ItemRead } from '@/shared/contracts';

/**
 * Lists that reuse their row elements can hold them in any order and place each
 * one by its position. Such a list is read from top to bottom, as the user sees
 * it. Anything else, tiled layouts included, keeps the order of the document.
 */
export function inScreenOrder(reads: ItemRead[]): ItemRead[] {
  if (reads.length < 2) return reads;
  const view = reads[0]!.el.ownerDocument.defaultView;
  if (!view || view.getComputedStyle(reads[0]!.el).position !== 'absolute') return reads;
  const placed = reads.map((read) => ({ read, box: read.el.getBoundingClientRect() }));
  const { left } = placed[0]!.box;
  if (placed.some(({ box }) => Math.abs(box.left - left) > 1)) return reads;
  return placed.sort((a, b) => a.box.top - b.box.top).map(({ read }) => read);
}
