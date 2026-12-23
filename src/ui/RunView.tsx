import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { exportFileName, toClipboard, toCsv, toXlsx } from '@/core/output';
import { stopText } from '@/core/runner';
import { recipeFromRun } from '@/storage';
import type { Bridge } from '@/shared/contracts';
import type { OutputTable, Recipe, RunRecord } from '@/shared/types';
import type { Store } from './App';
import { moveColumn, patchColumn } from './columns';
import { copyTable, download } from './files';
import { count, duplicatesOf, hostOf, originPatternOf } from './format';
import { Button, focusIfLost, Icon, Marked, Notice } from './parts';
import type { RunSession, SessionView } from './session';
import { Sheet, type SheetEdits } from './Sheet';
import { createTableBuilder } from './table';

/** Rows shown while the run goes on. All of them show once it pauses or ends. */
const LIVE_ROWS = 300;
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** A run from start to export. The table stays put while the top and bottom change. */
export function RunView({
  store,
  session,
  view,
  bridge,
  onResume,
  onStartOver,
  onPickAgain,
  onRecipesChanged,
}: {
  store: Store;
  session: RunSession;
  view: SessionView;
  bridge: Bridge;
  onResume: (r: RunRecord, opts?: { acceptLowMatch?: boolean }) => void;
  onStartOver: () => void;
  onPickAgain: () => void;
  onRecipesChanged: () => void;
}) {
  const { run, active, rows, rowsVersion } = view;
  const columns = run?.columns;
  const includeDuplicates = run?.includeDuplicates ?? false;

  // One table for both the preview and the files, so they cannot differ.
  const [build] = useState(createTableBuilder);
  const table = useMemo<OutputTable | null>(() => {
    if (!columns) return null;
    return build(active ? rows.slice(-LIVE_ROWS) : rows, columns, includeDuplicates);
    // `rows` keeps its identity while a run goes on; rowsVersion marks its changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [build, columns, includeDuplicates, active, rows, rowsVersion]);

  const edits = useMemo<SheetEdits>(
    () => ({
      rename: (id, name) => void session.editColumns((c) => patchColumn(c, id, { name })),
      setType: (id, type) => void session.editColumns((c) => patchColumn(c, id, { type })),
      move: (id, to) => void session.editColumns((c) => moveColumn(c, id, to)),
      remove: (id) => void session.editColumns((c) => patchColumn(c, id, { hidden: true })),
    }),
    [session],
  );

  const top = useRef<HTMLDivElement>(null);
  const started = !!run;
  useEffect(() => focusIfLost(top.current), [started, active]);

  if (!run || !table) {
    return (
      <div className="view">
        <div className="scroll">
          <h1>Starting the run</h1>
          <p>Opening the page.</p>
        </div>
      </div>
    );
  }

  const hidden = run.columns.filter((c) => c.hidden);
  const shown = active ? run.uniqueRowCount : table.rows.length;
  const duplicates = active ? duplicatesOf(run) : table.duplicates;

  return (
    <div className="view run-view">
      <div className="run-top" ref={top} tabIndex={-1}>
        <div className="run-title">
          <Marked swipe={active ? 'live' : run.status} n={shown} testid="row-count">
            {count(shown, 'row')}
          </Marked>
          <span className="run-site" title={run.title}>
            {run.site}
          </span>
        </div>
        {active ? (
          <Live view={view} run={run} duplicates={duplicates} session={session} />
        ) : run.status === 'paused' ? (
          <Paused run={run} bridge={bridge} onResume={onResume} onPickAgain={onPickAgain} session={session} />
        ) : (
          <p data-testid="stop-reason">{run.message ?? (run.stopReason ? stopText(run.stopReason, run) : 'Finished.')}</p>
        )}
        {view.error && (
          <Notice tone="warn">
            <p>{view.error}</p>
          </Notice>
        )}
        {!active && duplicates > 0 && (
          <label className="switch">
            <input
              type="checkbox"
              role="switch"
              checked={includeDuplicates}
              data-testid="duplicates-toggle"
              onChange={(e) => void session.edit({ includeDuplicates: e.currentTarget.checked })}
            />
            <span>
              {includeDuplicates
                ? `Showing ${count(duplicates, 'duplicate row')}`
                : `${count(duplicates, 'duplicate row')} removed. Bring them back`}
            </span>
          </label>
        )}
      </div>

      {shown > 0 ? (
        <>
          <Sheet
            table={table}
            label={active ? 'Rows collected so far' : 'Result'}
            columns={run.columns}
            edits={edits}
            follow={active || run.status === 'paused'}
            firstRow={active ? Math.max(0, shown - table.rows.length) : 0}
          />
          {hidden.length > 0 && (
            <div className="deleted">
              <span>Deleted columns</span>
              {hidden.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  title={`Bring back ${c.name}`}
                  aria-label={`Bring back ${c.name}`}
                  data-testid={`column-restore-${c.id}`}
                  onClick={() => void session.editColumns((all) => patchColumn(all, c.id, { hidden: false }))}
                >
                  <Icon name="restore" />
                  {c.name}
                </button>
              ))}
            </div>
          )}
        </>
      ) : (
        <p className="blank">{active ? 'Rows show here as they are read.' : 'No rows were collected.'}</p>
      )}

      {!active && (
        <Finish
          key={run.id}
          run={run}
          table={table}
          store={store}
          onStartOver={onStartOver}
          onRecipesChanged={onRecipesChanged}
        />
      )}
    </div>
  );
}

function Live({
  view,
  run,
  duplicates,
  session,
}: {
  view: SessionView;
  run: RunRecord;
  duplicates: number;
  session: RunSession;
}) {
  const { limits } = run;
  const [asked, setAsked] = useState<'pause' | 'stop' | null>(null);
  const facts: [string, ReactNode, string][] = [
    ['Page', limits.maxPages && !limits.fromPage ? `${view.page} of ${limits.maxPages}` : view.page, 'page-count'],
    ['Duplicates left out', duplicates.toLocaleString(), 'duplicate-count'],
  ];
  if (limits.maxRows) facts.push(['Row limit', limits.maxRows.toLocaleString(), 'row-limit']);
  return (
    <>
      <p className="phase" data-testid="phase">
        <span className="live-dot" aria-hidden="true" />
        {asked === 'pause' ? 'Pausing once this page is saved' : asked === 'stop' ? 'Stopping' : <Phase view={view} run={run} />}
      </p>
      <dl className="facts">
        {facts.map(([name, value, id]) => (
          <div key={id}>
            <dt>{name}</dt>
            <dd data-testid={id}>{value}</dd>
          </div>
        ))}
      </dl>
      <div className="actions">
        <Button
          data-testid="pause"
          disabled={!!asked}
          onClick={() => {
            setAsked('pause');
            session.pause('user');
          }}
        >
          Pause
        </Button>
        <Button
          data-testid="stop"
          disabled={asked === 'stop'}
          onClick={() => {
            setAsked('stop');
            session.stop();
          }}
        >
          Stop
        </Button>
      </div>
      <p className="hint">Keep this panel and the tab open. Closing the panel pauses the run.</p>
    </>
  );
}

function Phase({ view, run }: { view: SessionView; run: RunRecord }) {
  switch (view.phase) {
    case 'opening':
      return 'Opening the page';
    case 'reading':
      return `Reading page ${view.page}`;
    case 'waiting':
      return <Countdown until={view.waitUntil ?? 0} />;
    case 'advancing':
      return run.next.type === 'scroll'
        ? 'Scrolling for more items'
        : run.next.type === 'loadmore'
          ? 'Loading more items'
          : `Going to page ${view.page}`;
    case 'skipping':
      return view.resumed
        ? 'Going back to where the run stopped'
        : `Passing page ${view.page}, before your range`;
    case 'idle':
      return 'Finishing';
  }
}

function Countdown({ until }: { until: number }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(t);
  }, []);
  const left = Math.ceil((until - now) / 1000);
  return left > 0 ? `Next page in ${count(left, 'second')}` : 'Going to the next page';
}

function Paused({
  run,
  bridge,
  session,
  onResume,
  onPickAgain,
}: {
  run: RunRecord;
  bridge: Bridge;
  session: RunSession;
  onResume: (r: RunRecord, opts?: { acceptLowMatch?: boolean }) => void;
  onPickAgain: () => void;
}) {
  const low = run.pauseReason === 'low-match';
  const frame = useMissingFrame(bridge, run);
  return (
    <Notice
      tone="warn"
      testid="paused"
      actions={
        low ? (
          <>
            <Button look="primary" data-testid="continue-anyway" onClick={() => onResume(run, { acceptLowMatch: true })}>
              Continue anyway
            </Button>
            <Button data-testid="pick-again" onClick={onPickAgain}>
              Pick again
            </Button>
          </>
        ) : (
          <>
            {frame && (
              <Button data-testid="grant-frame" onClick={frame.allow}>
                Allow {frame.hostname}
              </Button>
            )}
            <Button look="primary" data-testid="resume" onClick={() => onResume(run)}>
              Resume
            </Button>
            <Button
              data-testid="finish"
              onClick={() =>
                void session.finish(`Stopped while paused, after page ${run.progress.lastPage}. Rows so far are kept.`)
              }
            >
              End here
            </Button>
          </>
        )
      }
    >
      <p data-testid="pause-reason">{run.message}</p>
    </Notice>
  );
}

/** Items in a frame from another site need that site's access too. */
function useMissingFrame(bridge: Bridge, run: RunRecord) {
  const url = run.pattern.frameUrl;
  const pattern = url && originPatternOf(url);
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    if (!pattern) return setMissing(false);
    void bridge.listAccess().then(
      (all) => setMissing(!all.includes(pattern) && !all.includes('*://*/*')),
      () => {},
    );
  }, [bridge, pattern]);
  if (!pattern || !missing) return null;
  return {
    hostname: hostOf(url),
    allow: () => void bridge.requestAccess(pattern).then((ok) => ok && setMissing(false), () => {}),
  };
}

function Finish({
  run,
  table,
  store,
  onStartOver,
  onRecipesChanged,
}: {
  run: RunRecord;
  table: OutputTable;
  store: Store;
  onStartOver: () => void;
  onRecipesChanged: () => void;
}) {
  const [said, setSaid] = useState('');
  const [failed, setFailed] = useState('');
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState(run.title && run.title !== run.site ? run.title.slice(0, 60) : run.site);
  const [recipe, setRecipe] = useState<Recipe | null>(null);
  useEffect(() => {
    if (!run.recipeId) return;
    void store.getRecipe(run.recipeId).then((r) => {
      if (!r) return;
      setRecipe(r);
      setName(r.name);
    });
  }, [store, run.recipeId]);
  // Under its old name the recipe is changed. Under a new name it is a new one.
  const updates = recipe?.name === name.trim() ? recipe : null;
  const empty = table.rows.length === 0 || table.columns.length === 0;
  const look = run.status === 'done' ? 'primary' : 'plain';

  const act = async (work: () => Promise<string>, problem: string) => {
    setBusy(true);
    setFailed('');
    setSaid('');
    try {
      setSaid(await work());
    } catch (e) {
      console.error(e);
      setFailed(problem);
    } finally {
      setBusy(false);
    }
  };

  const save = (ext: 'csv' | 'xlsx') =>
    act(async () => {
      const file = exportFileName(run.site, new Date(run.createdAt), ext);
      if (ext === 'csv') download(file, toCsv(table), 'text/csv;charset=utf-8');
      else download(file, (await toXlsx(table)) as BlobPart, XLSX);
      return `Exported ${file}`;
    }, 'The file could not be made. Try again, or export the other format.');

  const saveRecipe = () =>
    act(async () => {
      const made = recipeFromRun(run, name.trim());
      await store.saveRecipe(updates ? { ...updates, ...made, id: updates.id, createdAt: updates.createdAt } : made);
      onRecipesChanged();
      return updates ? `Updated “${name.trim()}”.` : `Saved “${name.trim()}”. Find it under Recipes.`;
    }, 'The recipe could not be saved. Check that this device has free space.');

  const again = (
    <Button look="quiet" onClick={onStartOver} data-testid="new-run">
      Start something new
    </Button>
  );
  if (!run.rowCount) return <div className="finish">{again}</div>;

  return (
    <div className="finish">
      <div className="exports">
        <Button look={look} disabled={empty || busy} onClick={() => save('xlsx')} data-testid="export-xlsx">
          Export Excel
        </Button>
        <Button look={look} disabled={empty || busy} onClick={() => save('csv')} data-testid="export-csv">
          Export CSV
        </Button>
        <Button
          disabled={empty || busy}
          data-testid="copy"
          onClick={() =>
            act(async () => {
              await copyTable(toClipboard(table));
              return `Copied ${count(table.rows.length, 'row')}`;
            }, 'The browser did not allow copying. Export a file instead.')
          }
        >
          Copy
        </Button>
      </div>
      <p className={failed ? 'said error' : 'said'} role="status" data-testid="export-status">
        {failed || said}
      </p>
      <form
        className="recipe-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) void saveRecipe();
        }}
      >
        <label>
          <span>Save to run again</span>
          <input
            value={name}
            maxLength={80}
            data-testid="recipe-name"
            aria-label="Recipe name"
            onChange={(e) => setName(e.currentTarget.value)}
          />
        </label>
        <button type="submit" className="btn btn-plain" disabled={!name.trim() || busy} data-testid="save-recipe">
          {updates ? 'Update recipe' : 'Save recipe'}
        </button>
      </form>
      {again}
    </div>
  );
}
