import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { exportFileName, namedFile, toClipboard, toCsv, toXlsx } from '@/core/output';
import { stopText } from '@/core/runner';
import { recipeFromRun } from '@/storage';
import type { Bridge } from '@/shared/contracts';
import type { OutputTable, Recipe, RunRecord } from '@/shared/types';
import type { Store } from './App';
import { moveColumn, patchColumn } from './columns';
import { canChooseLocation, copyTable, saveFile } from './files';
import { count, duplicatesOf, hostOf, originPatternOf } from './format';
import { Pages } from './Pages';
import { Button, focusIfLost, Icon, Notice, Stage, Total } from './parts';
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
          <Stage>
            <h1>Starting the run</h1>
            <p>Opening the page</p>
          </Stage>
        </div>
      </div>
    );
  }

  const hidden = run.columns.filter((c) => c.hidden);
  const shown = active ? run.uniqueRowCount : table.rows.length;
  const duplicates = active ? duplicatesOf(run) : table.duplicates;

  const paused = !active && run.status === 'paused';
  const { limits } = run;
  const planned = limits.toPage ?? (limits.maxPages && limits.maxPages + (limits.fromPage ?? 1) - 1);

  return (
    <div className="view">
      <div className="scroll run-view" ref={top} tabIndex={-1}>
        <Stage
          title={run.site}
          tone={paused ? 'held' : 'go'}
          right={
            !active && (
              <button
                type="button"
                className="bar-btn"
                aria-label="New run"
                title="Pick something new"
                data-testid="new-run"
                onClick={onStartOver}
              >
                <Icon name="plus" size={18} />
                New
              </button>
            )
          }
          card={
            active ? (
              <Live view={view} run={run} duplicates={duplicates} session={session} />
            ) : paused ? (
              <Paused run={run} bridge={bridge} onResume={onResume} onPickAgain={onPickAgain} session={session} />
            ) : (
              run.rowCount > 0 && <Exports run={run} table={table} />
            )
          }
        >
          <Total n={shown} unit={shown === 1 ? 'row' : 'rows'} testid="row-count" />
          {active ? (
            <p className="phase" data-testid="phase">
              <Phase view={view} run={run} />
            </p>
          ) : (
            !paused && (
              <p data-testid="stop-reason">
                {run.message ?? (run.stopReason ? stopText(run.stopReason, run) : 'Finished.')}
              </p>
            )
          )}
          <Pages rows={rows} version={rowsVersion} planned={planned} live={active} />
        </Stage>

        <div className="body run-body">
          {view.error && (
            <Notice tone="warn">
              <p>{view.error}</p>
            </Notice>
          )}
          {!active && duplicates > 0 && (
            <label className="switch">
              <span>Include {count(duplicates, 'duplicate row')}</span>
              <input
                type="checkbox"
                role="switch"
                checked={includeDuplicates}
                data-testid="duplicates-toggle"
                onChange={(e) => void session.edit({ includeDuplicates: e.currentTarget.checked })}
              />
            </label>
          )}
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
                <section>
                  <h2>Deleted columns</h2>
                  <div className="chips">
                    {hidden.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        className="chip"
                        title={`Bring back ${c.name}`}
                        aria-label={`Bring back ${c.name}`}
                        data-testid={`column-restore-${c.id}`}
                        onClick={() => void session.editColumns((all) => patchColumn(all, c.id, { hidden: false }))}
                      >
                        <Icon name="restore" size={16} />
                        {c.name}
                      </button>
                    ))}
                  </div>
                </section>
              )}
            </>
          ) : (
            !paused && (
              <p className="card blank">{active ? 'Rows show here as they are read.' : 'No rows were collected.'}</p>
            )
          )}
          {paused && run.rowCount > 0 && (
            <section>
              <h2>Take the rows so far</h2>
              <Exports run={run} table={table} quiet />
            </section>
          )}
          {!active && run.rowCount > 0 && (
            <SaveRecipe key={run.id} run={run} store={store} onRecipesChanged={onRecipesChanged} />
          )}
        </div>
      </div>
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
      <div className="pair">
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
      {asked && <p role="status">{asked === 'pause' ? 'Pausing once this page is saved.' : 'Stopping.'}</p>}
      <dl className="facts">
        {facts.map(([name, value, id]) => (
          <div key={id}>
            <dt>{name}</dt>
            <dd data-testid={id}>{value}</dd>
          </div>
        ))}
      </dl>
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
      return view.resumed ? 'Going back to where the run stopped' : `Passing page ${view.page}, before your range`;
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
    <div className="paused" role="alert" data-testid="paused">
      <p data-testid="pause-reason">{run.message}</p>
      {frame && (
        <Button data-testid="grant-frame" onClick={frame.allow}>
          Allow {frame.hostname}
        </Button>
      )}
      <div className="pair">
        {low ? (
          <>
            <Button data-testid="pick-again" onClick={onPickAgain}>
              Pick again
            </Button>
            <Button
              look="primary"
              data-testid="continue-anyway"
              onClick={() => onResume(run, { acceptLowMatch: true })}
            >
              Continue
            </Button>
          </>
        ) : (
          <>
            <Button
              data-testid="finish"
              onClick={() =>
                void session.finish(`Stopped while paused, after page ${run.progress.lastPage}. Rows so far are kept.`)
              }
            >
              End here
            </Button>
            <Button look="primary" data-testid="resume" onClick={() => onResume(run)}>
              Resume
            </Button>
          </>
        )}
      </div>
    </div>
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
    allow: () =>
      void bridge.requestAccess(pattern).then(
        (ok) => ok && setMissing(false),
        () => {},
      ),
  };
}

/** Runs one action at a time and says how it went. */
function useAction() {
  const [said, setSaid] = useState('');
  const [failed, setFailed] = useState('');
  const [busy, setBusy] = useState(false);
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
  return { said, failed, busy, act };
}

function Exports({ run, table, quiet }: { run: RunRecord; table: OutputTable; quiet?: boolean }) {
  const { said, failed, busy, act } = useAction();
  const off = busy || table.rows.length === 0 || table.columns.length === 0;
  // Without a save dialog the name is typed here; the folder is the browser's.
  const [chooses] = useState(canChooseLocation);
  const fallback = exportFileName(run.site, new Date(run.createdAt), 'csv').replace(/\.csv$/, '');
  const [typed, setTyped] = useState(fallback);
  const nameId = useId();

  const save = (ext: 'csv' | 'xlsx') => {
    const file = (!chooses && namedFile(typed, ext)) || exportFileName(run.site, new Date(run.createdAt), ext);
    // saveFile starts before any await, so the browser still counts the click.
    const saving =
      ext === 'csv'
        ? saveFile(file, () => toCsv(table), 'text/csv;charset=utf-8', ext)
        : saveFile(file, async () => (await toXlsx(table)) as BlobPart, XLSX, ext);
    return act(async () => {
      const saved = await saving;
      return saved ? `Saved ${saved}` : '';
    }, 'The file could not be made. Try again, or export the other format.');
  };

  return (
    <div className="exports">
      {!chooses && (
        <div className="file-name">
          <label htmlFor={nameId}>File name</label>
          <input
            id={nameId}
            value={typed}
            maxLength={100}
            spellCheck={false}
            data-testid="export-name"
            onChange={(e) => setTyped(e.currentTarget.value)}
            onBlur={() => !namedFile(typed, 'csv') && setTyped(fallback)}
          />
          <small className="hint">Firefox saves to your downloads folder, unless it is set to ask each time.</small>
        </div>
      )}
      <Button look={quiet ? 'plain' : 'primary'} disabled={off} onClick={() => save('xlsx')} data-testid="export-xlsx">
        Export Excel
      </Button>
      <div className="pair">
        <Button disabled={off} onClick={() => save('csv')} data-testid="export-csv">
          Export CSV
        </Button>
        <Button
          disabled={off}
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
    </div>
  );
}

function SaveRecipe({ run, store, onRecipesChanged }: { run: RunRecord; store: Store; onRecipesChanged: () => void }) {
  const { said, failed, busy, act } = useAction();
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

  const save = () =>
    act(async () => {
      const made = recipeFromRun(run, name.trim());
      await store.saveRecipe(updates ? { ...updates, ...made, id: updates.id, createdAt: updates.createdAt } : made);
      onRecipesChanged();
      return updates ? `Updated “${name.trim()}”.` : `Saved “${name.trim()}”. Find it under Recipes.`;
    }, 'The recipe could not be saved. Check that this device has free space.');

  return (
    <form
      className="card recipe-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) void save();
      }}
    >
      <label htmlFor="recipe-name">Run this again later</label>
      <div className="recipe-line">
        <input
          id="recipe-name"
          value={name}
          maxLength={80}
          data-testid="recipe-name"
          aria-label="Recipe name"
          onChange={(e) => setName(e.currentTarget.value)}
        />
        <button type="submit" className="btn btn-plain" disabled={!name.trim() || busy} data-testid="save-recipe">
          {updates ? 'Update recipe' : 'Save recipe'}
        </button>
      </div>
      <p className={failed ? 'said error' : 'said'} role="status" data-testid="recipe-status">
        {failed || said}
      </p>
    </form>
  );
}
