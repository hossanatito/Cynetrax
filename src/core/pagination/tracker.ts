/** Remembers which items of a list were already returned, also when the page drops or reuses rows. */
import type { ItemRead } from '@/shared/contracts';
import type { RawRow } from '@/shared/types';

/** One item of the list, whichever elements have shown it so far. */
export interface TrackedItem {
  key: string;
  row: RawRow;
  returned: boolean;
}

const realValues = (values: string[] | undefined) => (values ?? []).filter((v) => v !== '' && !v.startsWith('data:'));
const isBlank = (row: RawRow) => Object.values(row.cells).every((v) => v.every((s) => s === ''));

/** Same element, more content: a picture or price that arrived late, not another item. */
function isFilledIn(before: RawRow, after: RawRow): boolean {
  return Object.keys(before.cells).every((id) => {
    const was = realValues(before.cells[id]);
    const now = realValues(after.cells[id]);
    return was.every((v, i) => v === now[i]);
  });
}

export class ListTracker {
  /**
   * Every item seen since the document loaded, in page order. A virtualised
   * list shows a window of it, so each read is lined up against this list.
   */
  private log: TrackedItem[] = [];
  private byEl = new WeakMap<Element, TrackedItem>();
  private window: TrackedItem[] = [];
  private windowEls: Element[] = [];

  /** Number of different items seen so far. */
  seen = 0;
  /** Matched items without any content at the last harvest: placeholders. */
  blanks = 0;

  constructor(private readonly read: () => ItemRead[]) {}

  /** Record what is on the page now. Call often while scrolling. */
  harvest(): void {
    this.record(this.read());
  }

  /** Items not returned before, in page order, with those that have since left the page. */
  takeNew(): RawRow[] {
    this.harvest();
    const fresh = this.log.filter((t) => !t.returned);
    for (const t of fresh) t.returned = true;
    return fresh.map((t) => t.row);
  }

  /** Everything on the page now. */
  takeAll(): RawRow[] {
    const reads = this.read();
    this.record(reads);
    for (const t of this.window) t.returned = true;
    return reads.map((r) => r.row);
  }

  /** Keys of the items on the page now. */
  keys(): string[] {
    return this.read().map((r) => r.row.key);
  }

  /** Items with content at the last harvest. */
  current(): readonly TrackedItem[] {
    return this.window;
  }

  elements(): readonly Element[] {
    return this.windowEls;
  }

  private record(reads: ItemRead[]): void {
    const snap = reads.filter((r) => !isBlank(r.row));
    this.blanks = reads.length - snap.length;
    const claimed = new Set<TrackedItem>();
    let reused = false;
    const slots: (TrackedItem | null)[] = snap.map((r) => {
      const t = this.byEl.get(r.el);
      if (!t || claimed.has(t)) return null;
      if (t.key !== r.row.key) {
        if (!isFilledIn(t.row, r.row)) {
          reused = true; // the element now shows another item
          return null;
        }
        t.key = r.row.key;
        t.row = r.row;
      }
      claimed.add(t);
      return t;
    });

    if (slots.includes(null)) this.matchRest(snap, slots, claimed, reused);
    this.append(snap, slots);

    this.window = slots as TrackedItem[];
    this.windowEls = reads.map((r) => r.el);
    snap.forEach((r, i) => this.byEl.set(r.el, slots[i]!));
  }

  /** Find the already known item behind each element that is new or was reused. */
  private matchRest(
    snap: ItemRead[],
    slots: (TrackedItem | null)[],
    claimed: Set<TrackedItem>,
    reused: boolean,
  ): void {
    const claim = (i: number, t: TrackedItem | undefined): boolean => {
      if (!t || slots[i] || claimed.has(t) || t.key !== snap[i]!.row.key) return false;
      slots[i] = t;
      claimed.add(t);
      return true;
    };

    // Where elements are reused, one that kept its text may still stand for another, equal item.
    if (claimed.size === 0 || reused) {
      const offset = this.findOffset(snap);
      if (offset !== null) {
        claimed.clear();
        slots.fill(null);
        snap.forEach((_, i) => claim(i, this.log[i + offset]));
        return;
      }
    }
    if (claimed.size > 0) {
      const at = new Map(this.log.map((t, i) => [t, i]));
      const positions = slots.filter((t) => t !== null).map((t) => at.get(t)!);
      if (positions.every((p, i) => i === 0 || p > positions[i - 1]!)) {
        // Known items are fixed points; items between two of them can only be log entries between them.
        const firstKnown = slots.findIndex((t) => t !== null);
        let back = positions[0]! - 1;
        for (let i = firstKnown - 1; i >= 0; i--) {
          for (let k = back; k >= 0; k--) {
            if (claim(i, this.log[k])) {
              back = k - 1;
              break;
            }
          }
        }
        let from = positions[0]! + 1;
        for (let i = firstKnown + 1; i < slots.length; i++) {
          const known = slots[i];
          if (known) {
            from = at.get(known)! + 1;
            continue;
          }
          for (let k = from; k < this.log.length && !claimed.has(this.log[k]!); k++) {
            if (claim(i, this.log[k])) {
              from = k + 1;
              break;
            }
          }
        }
        return;
      }
    }

    // No clear line-up: an item is known if the window before this one had as many like it.
    const spare = new Map<string, TrackedItem[]>();
    for (const t of this.window) if (!claimed.has(t)) spare.set(t.key, [...(spare.get(t.key) ?? []), t]);
    slots.forEach((t, i) => {
      if (!t) claim(i, spare.get(snap[i]!.row.key)?.shift());
    });
  }

  /**
   * All elements are new, as after a re-render: find where this window lies in
   * the log. Everything that overlaps has to agree, so equal items elsewhere in
   * the list are not mistaken for each other.
   */
  private findOffset(snap: ItemRead[]): number | null {
    const n = snap.length;
    const m = this.log.length;
    let best: number | null = null;
    let bestOverlap = 0;
    for (let offset = m - 1; offset > -n; offset--) {
      const from = Math.max(0, -offset);
      const to = Math.min(n, m - offset);
      const overlap = to - from;
      if (overlap <= bestOverlap) continue;
      // One shared item is only proof when it was on the page a moment ago.
      if (overlap < 2 && n > 1 && !this.window.includes(this.log[offset + from]!)) continue;
      let i = from;
      while (i < to && snap[i]!.row.key === this.log[i + offset]!.key) i++;
      if (i === to) [best, bestOverlap] = [offset, overlap];
    }
    return best;
  }

  private append(snap: ItemRead[], slots: (TrackedItem | null)[]): void {
    if (!slots.includes(null)) return;
    const firstKnown = slots.find((t) => t !== null) ?? null;
    const after = new Map<TrackedItem, TrackedItem[]>();
    const leading: TrackedItem[] = [];
    let anchor: TrackedItem | null = null;
    slots.forEach((t, i) => {
      if (t) {
        anchor = t;
        return;
      }
      const row = snap[i]!.row;
      const fresh: TrackedItem = { key: row.key, row, returned: false };
      slots[i] = fresh;
      this.seen++;
      if (anchor) after.set(anchor, [...(after.get(anchor) ?? []), fresh]);
      else leading.push(fresh);
    });
    if (!firstKnown) {
      this.log.push(...leading);
      return;
    }
    this.log = this.log.flatMap((t) => [
      ...(t === firstKnown ? leading : []),
      t,
      ...(after.get(t) ?? []),
    ]);
  }
}
