import {
  memo,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
} from 'react';
import { cellText } from '@/core/output';
import type { ColumnType, ColumnView, OutputColumn, OutputTable } from '@/shared/types';
import { Icon, Menu, NameInput } from './parts';

/** Also set in styles.css. */
export const ROW_HEIGHT = 32;
const SPARE_ROWS = 12;

export interface SheetEdits {
  rename: (id: string, name: string) => void;
  setType: (id: string, type: ColumnType) => void;
  /** `to` counts visible columns. */
  move: (id: string, to: number) => void;
  remove: (id: string) => void;
}

/**
 * The one table of the app: picking preview, live rows and results. Only the
 * rows in view are in the page, so 50,000 rows scroll like 50.
 */
export function Sheet({
  table,
  label,
  columns,
  edits,
  follow = false,
  firstRow = 0,
}: {
  table: OutputTable;
  label: string;
  /** With `edits`: the stored columns, for their type setting. */
  columns?: ColumnView[];
  edits?: SheetEdits;
  /** Keep the newest row in view until the user scrolls up. */
  follow?: boolean;
  /** Number of rows left out before the first one, for row numbers. */
  firstRow?: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const atEnd = useRef(true);
  const [top, setTop] = useState(0);
  const [height, setHeight] = useState(400);
  const { rows } = table;
  const widths = useWidths(table, !!edits);
  const gutter = 18 + String(firstRow + rows.length).length * 8;
  const total = gutter + widths.reduce((a, b) => a + b, 0);

  useLayoutEffect(() => {
    const el = box.current!;
    const ro = new ResizeObserver(() => setHeight(el.clientHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useLayoutEffect(() => {
    if (follow && atEnd.current) box.current!.scrollTop = box.current!.scrollHeight;
  }, [follow, rows]);

  // A finished run is read from the start.
  const followed = useRef(follow);
  useLayoutEffect(() => {
    if (followed.current && !follow) box.current!.scrollTop = 0;
    followed.current = follow;
  }, [follow]);

  const first = Math.max(0, Math.min(Math.floor(top / ROW_HEIGHT), rows.length - 1) - SPARE_ROWS);
  const last = Math.min(rows.length, first + Math.ceil(height / ROW_HEIGHT) + SPARE_ROWS * 2);

  return (
    <div
      ref={box}
      className="sheet"
      tabIndex={0}
      role="table"
      aria-label={label}
      aria-rowcount={rows.length + 1}
      aria-colcount={table.columns.length}
      data-testid="sheet"
      onScroll={(e) => {
        const el = e.currentTarget;
        atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < ROW_HEIGHT * 2;
        // Redraw once per few rows, not once per pixel.
        const step = ROW_HEIGHT * 4;
        setTop(Math.floor(el.scrollTop / step) * step);
      }}
    >
      <div style={{ width: total, minWidth: '100%' }}>
        <Head
          columns={table.columns}
          widths={widths}
          gutter={gutter}
          views={columns}
          edits={edits}
          box={box}
        />
        <div role="rowgroup" style={{ height: rows.length * ROW_HEIGHT, position: 'relative' }}>
          <div style={{ transform: `translateY(${first * ROW_HEIGHT}px)` }}>
            {rows.slice(first, last).map((cells, i) => (
              <Row
                key={first + i}
                n={firstRow + first + i + 1}
                cells={cells}
                columns={table.columns}
                widths={widths}
                gutter={gutter}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

const Row = memo(function Row({
  n,
  cells,
  columns,
  widths,
  gutter,
}: {
  n: number;
  cells: OutputTable['rows'][number];
  columns: OutputColumn[];
  widths: number[];
  gutter: number;
}) {
  return (
    <div className="sheet-row" role="row" aria-rowindex={n + 1}>
      <span className="gutter" style={{ width: gutter }} aria-hidden="true">
        {n}
      </span>
      {columns.map((c, i) => {
        const text = cellText(cells[i] ?? { t: 'blank' });
        return (
          <span
            key={c.id}
            role="cell"
            className={`cell cell-${c.resolved}`}
            style={{ width: widths[i] }}
            title={text.length > 18 ? text : undefined}
          >
            {text}
          </span>
        );
      })}
    </div>
  );
});

const TYPES: { value: ColumnType; label: string }[] = [
  { value: 'auto', label: 'Auto' },
  { value: 'text', label: 'Text' },
  { value: 'number', label: 'Number' },
  { value: 'date', label: 'Date' },
];

function Head({
  columns,
  widths,
  gutter,
  views,
  edits,
  box,
}: {
  columns: OutputColumn[];
  widths: number[];
  gutter: number;
  views?: ColumnView[];
  edits?: SheetEdits;
  box: React.RefObject<HTMLDivElement | null>;
}) {
  const row = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState<{ id: string; anchor: HTMLElement } | null>(null);
  const [drag, setDrag] = useState<{ id: string; to: number } | null>(null);
  const [said, setSaid] = useState('');
  const refocus = useRef<string | null>(null);

  useEffect(() => {
    if (!refocus.current) return;
    const grip = row.current?.querySelector<HTMLElement>(`[data-grip="${CSS.escape(refocus.current)}"]`);
    refocus.current = null;
    grip?.focus();
    grip?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [columns]);

  const move = (id: string, to: number) => {
    const from = columns.findIndex((c) => c.id === id);
    if (!edits || from < 0 || to < 0 || to >= columns.length || to === from) return;
    refocus.current = id;
    edits.move(id, to);
    setSaid(`${columns[from]!.name} is now column ${to + 1} of ${columns.length}`);
  };

  const startDrag = (e: PointerEvent<HTMLButtonElement>, id: string) => {
    if (e.button !== 0) return;
    const grip = e.currentTarget;
    const x0 = e.clientX;
    let to: number | null = null;
    grip.setPointerCapture(e.pointerId);
    const onMove = (ev: globalThis.PointerEvent) => {
      if (to === null && Math.abs(ev.clientX - x0) < 6) return;
      const view = box.current!.getBoundingClientRect();
      if (ev.clientX > view.right - 24) box.current!.scrollLeft += 12;
      if (ev.clientX < view.left + 24) box.current!.scrollLeft -= 12;
      const heads = [...row.current!.querySelectorAll<HTMLElement>('[data-col]')];
      const others = heads.filter((h) => h.dataset.col !== id);
      to = others.filter((h) => {
        const r = h.getBoundingClientRect();
        return ev.clientX > r.left + r.width / 2;
      }).length;
      setDrag({ id, to });
    };
    const end = (ev: globalThis.PointerEvent) => {
      grip.removeEventListener('pointermove', onMove);
      grip.removeEventListener('pointerup', end);
      grip.removeEventListener('pointercancel', end);
      setDrag(null);
      if (to === null) return;
      // The click that follows a drag must not open the menu.
      grip.addEventListener('click', swallow, { capture: true, once: true });
      setTimeout(() => grip.removeEventListener('click', swallow, true), 0);
      if (ev.type === 'pointerup') move(id, to);
    };
    grip.addEventListener('pointermove', onMove);
    grip.addEventListener('pointerup', end);
    grip.addEventListener('pointercancel', end);
  };

  // Where the dragged column would land, as an edge of a column on screen.
  const from = drag ? columns.findIndex((c) => c.id === drag.id) : -1;
  const edge = drag ? (drag.to > from ? drag.to + 1 : drag.to) : -1;
  const menuAt = menu ? columns.findIndex((c) => c.id === menu.id) : -1;

  return (
    <>
      <div className={`sheet-row sheet-head ${edits ? 'editable' : ''}`} role="row" aria-rowindex={1} ref={row}>
        <span className="gutter" style={{ width: gutter }} aria-hidden="true" />
        {columns.map((c, i) => {
          const type = views?.find((v) => v.id === c.id)?.type ?? 'auto';
          const cls = [
            'cell head-cell',
            drag?.id === c.id && 'dragging',
            edge === i && 'drop-before',
            edge === columns.length && i === columns.length - 1 && 'drop-after',
          ];
          return (
            <div
              key={c.id}
              role="columnheader"
              data-col={c.id}
              className={cls.filter(Boolean).join(' ')}
              style={{ width: widths[i] }}
            >
              {!edits ? (
                <span title={c.name}>{c.name}</span>
              ) : (
                <>
                  <div className="head-top">
                    <NameInput
                      value={c.name}
                      label={`Name of column ${i + 1}`}
                      testid={`column-name-${c.id}`}
                      onSave={(name) => edits.rename(c.id, name)}
                    />
                    <button
                      type="button"
                      className="icon-btn grip"
                      data-grip={c.id}
                      data-testid={`column-menu-${c.id}`}
                      aria-label={`${c.name} column: drag or use arrow keys to move, press for more`}
                      title="Drag to move, click for more"
                      aria-haspopup="menu"
                      aria-expanded={menu?.id === c.id}
                      onPointerDown={(e) => startDrag(e, c.id)}
                      onKeyDown={(e) => {
                        const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
                        if (!step) return;
                        e.preventDefault();
                        move(c.id, i + step);
                      }}
                      onClick={(e) => setMenu(menu ? null : { id: c.id, anchor: e.currentTarget })}
                    >
                      <Icon name="more" />
                    </button>
                  </div>
                  <select
                    className="type"
                    value={type}
                    aria-label={`Type of ${c.name}`}
                    data-testid={`column-type-${c.id}`}
                    onChange={(e) => edits.setType(c.id, e.currentTarget.value as ColumnType)}
                  >
                    {TYPES.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.value === 'auto' && type === 'auto' ? `Auto (${c.resolved})` : t.label}
                      </option>
                    ))}
                  </select>
                </>
              )}
            </div>
          );
        })}
      </div>
      {edits && (
        <span className="sr-only" aria-live="polite">
          {said}
        </span>
      )}
      {edits && menu && menuAt >= 0 && (
        <Menu
          anchor={menu.anchor}
          label={`${columns[menuAt]!.name} column`}
          onClose={() => setMenu(null)}
          items={[
            {
              label: 'Move left',
              disabled: menuAt === 0,
              testid: `column-left-${menu.id}`,
              onSelect: () => move(menu.id, menuAt - 1),
            },
            {
              label: 'Move right',
              disabled: menuAt === columns.length - 1,
              testid: `column-right-${menu.id}`,
              onSelect: () => move(menu.id, menuAt + 1),
            },
            {
              label: 'Delete column',
              danger: true,
              disabled: columns.length === 1,
              testid: `column-delete-${menu.id}`,
              onSelect: () => edits.remove(menu.id),
            },
          ]}
        />
      )}
    </>
  );
}

function swallow(e: Event) {
  e.stopPropagation();
  e.preventDefault();
}

/** Column widths from the first rows. They only grow, so live rows do not make the table jump. */
function useWidths(table: OutputTable, editable: boolean): number[] {
  const seen = useRef(new Map<string, number>());
  return useMemo(() => {
    const [min, max] = editable ? [132, 220] : [72, 220];
    return table.columns.map((c, i) => {
      let chars = c.name.length + 1;
      for (const row of table.rows.slice(0, 40)) {
        const v = row[i];
        if (v) chars = Math.max(chars, cellText(v).length);
      }
      const key = `${editable}:${c.id}`;
      const width = Math.max(seen.current.get(key) ?? 0, min, Math.min(max, Math.round(chars * 7) + 22));
      seen.current.set(key, width);
      return width;
    });
  }, [table, editable]);
}
