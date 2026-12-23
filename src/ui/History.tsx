import { useCallback, useEffect, useState } from 'react';
import type { RunRecord } from '@/shared/types';
import type { Store } from './App';
import { count, when } from './format';
import { Button, ConfirmDelete, MenuButton } from './parts';
import { asPaused, runsHeldAnywhere, useSession, type RunSession } from './session';

export function History({
  store,
  session,
  onOpen,
  onResume,
  onShowCurrent,
}: {
  store: Store;
  session: RunSession;
  onOpen: (r: RunRecord) => void;
  onResume: (r: RunRecord) => void;
  onShowCurrent: () => void;
}) {
  const view = useSession(session);
  const [runs, setRuns] = useState<RunRecord[] | null>(null);
  const [held, setHeld] = useState<Set<string>>(new Set());
  const [deleting, setDeleting] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [all, inUse] = await Promise.all([store.listRuns(), runsHeldAnywhere()]);
    setHeld(inUse);
    setRuns(all);
  }, [store]);
  useEffect(() => void load(), [load, view.active]);

  if (!runs) return <div className="view" aria-busy="true" />;
  return (
    <div className="view">
      <div className="scroll">
        <section>
          <h1>History</h1>
          <p className="hint">Past runs stay on this device until you delete them.</p>
        </section>
        {!runs.length && <p data-testid="no-history">No runs yet. Rows you collect are kept here.</p>}
        <ul className="list" data-testid="history-list">
          {runs.map((stored) => {
            const current = view.active && view.run?.id === stored.id;
            const otherWindow = !current && stored.status === 'running' && held.has(stored.id);
            const run = current ? view.run! : otherWindow ? stored : asPaused(stored);
            return (
              <li key={run.id} data-testid={`run-${run.id}`}>
                {deleting === run.id ? (
                  <ConfirmDelete
                    onKeep={() => setDeleting(null)}
                    onDelete={async () => {
                      if (view.run?.id === run.id) session.close();
                      await store.deleteRun(run.id);
                      setDeleting(null);
                      await load();
                    }}
                  >
                    Delete this run and its {count(run.rowCount, 'row')} from this device?
                  </ConfirmDelete>
                ) : (
                  <>
                    <div className="list-main">
                      <strong>{run.site}</strong>
                      {run.title !== run.site && <small className="one-line">{run.title}</small>}
                      <small>
                        {when(run.createdAt)}, {count(run.uniqueRowCount, 'row')}
                      </small>
                      <small className={`status status-${run.status}`} data-testid="run-status">
                        {current
                          ? 'Running now'
                          : otherWindow
                            ? 'Running in another window'
                            : run.status === 'paused'
                              ? 'Paused'
                              : 'Finished'}
                      </small>
                    </div>
                    {current ? (
                      <Button onClick={onShowCurrent}>Show</Button>
                    ) : (
                      !otherWindow && (
                        <div className="list-actions">
                          {run.status === 'paused' && run.pauseReason !== 'low-match' && (
                            <Button disabled={view.active} onClick={() => onResume(run)} data-testid={`run-resume-${run.id}`}>
                              Resume
                            </Button>
                          )}
                          <Button disabled={view.active} onClick={() => onOpen(run)} data-testid={`run-open-${run.id}`}>
                            Open
                          </Button>
                          <MenuButton
                            label={`More for ${run.site}`}
                            testid={`run-menu-${run.id}`}
                            items={[
                              { label: 'Delete', danger: true, testid: 'run-delete', onSelect: () => setDeleting(run.id) },
                            ]}
                          />
                        </div>
                      )
                    )}
                  </>
                )}
              </li>
            );
          })}
        </ul>
        {view.active && runs.length > 1 && (
          <p className="hint">Other runs can be opened once this one has ended or paused.</p>
        )}
      </div>
    </div>
  );
}
