import { useMemo, useState } from 'react';
import type { StoredRow } from '@/shared/types';
import { count } from './format';
import { pageBars } from './pageBars';

/** Rows read from each page, as bars. A page that came back short stands out. */
export function Pages({
  rows,
  version,
  planned,
  live,
}: {
  rows: readonly StoredRow[];
  /** Marks changes of `rows`, which keeps its identity during a run. */
  version: number;
  /** Last page the run may reach, when the user set one. */
  planned?: number;
  live: boolean;
}) {
  const bars = useMemo(
    () => pageBars(rows, { planned: live ? planned : undefined, live }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, version, planned, live],
  );
  const [over, setOver] = useState<number | null>(null);
  // One bar says nothing, unless more are on their way.
  if (bars.length < (live ? 1 : 2)) return null;
  const top = Math.max(...bars.map((b) => b.height));
  const newest = bars.findLastIndex((b) => b.rows > 0);
  const at = over !== null && bars[over] ? over : newest;
  const shown = bars[at]!;
  // The first and last page are named only when the bars fill the width.
  const ends = bars.length > 12;
  const read = bars.filter((b) => b.rows > 0);
  return (
    <div
      className="pages"
      role="img"
      aria-label={`Rows per page, pages ${read[0]!.from} to ${read.at(-1)!.to}. Newest: ${count(bars[newest]!.rows, 'row')}.`}
      data-testid="pages"
      onPointerLeave={() => setOver(null)}
    >
      <div className="pages-plot" style={{ maxWidth: bars.length * 26 }}>
        {bars.map((b, i) => (
          <div key={b.from} className="pages-slot" data-on={i === at} onPointerEnter={() => setOver(i)}>
            <span style={{ height: b.rows ? `max(3px, ${(b.height / top) * 100}%)` : 0 }} />
          </div>
        ))}
      </div>
      <div className="pages-key">
        <span>{!ends || at === 0 ? '' : bars[0]!.from}</span>
        <strong>
          {shown.from === shown.to ? `Page ${shown.from}` : `Pages ${shown.from} to ${shown.to}`}:{' '}
          {shown.rows ? count(shown.rows, 'row') : at > newest ? 'not read yet' : 'no rows'}
        </strong>
        <span>{!ends || at === bars.length - 1 ? '' : bars.at(-1)!.to}</span>
      </div>
    </div>
  );
}
