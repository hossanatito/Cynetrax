import { useCallback, useEffect, useMemo, useState } from 'react';
import type { RunRecord } from '@/shared/types';
import type { Store } from './App';
import { count, dayOf, timeOf } from './format';
import { Button, ConfirmDelete, Icon, MenuButton, PlaceBar } from './parts';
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

  /** Newest day first, as the store lists them. */
  const days = useMemo(() => {
    const out: { day: string; runs: RunRecord[] }[] = [];
    for (const r of runs ?? []) {
      const day = dayOf(r.createdAt);
      if (out.at(-1)?.day === day) out.at(-1)!.runs.push(r);
      else out.push({ day, runs: [r] });
    }
    return out;
  }, [runs]);

  if (!runs) return <div className="view" aria-busy="true" />;
  return (
    <div className="view">
      <div className="scroll">
        <PlaceBar title="History" />
        <div className="body" data-testid="history-list">
          {!runs.length && (
            <div className="card blank">
              <Icon name="past" size={26} />
              <p data-testid="no-history">No runs yet. Rows you collect are kept here, on this device.</p>
            </div>
          )}
          {days.map((d) => (
            <section key={d.day}>
              <h2>{d.day}</h2>
              <ul className="card rows list">
                {d.runs.map((stored) => {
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
                          <button
                            type="button"
                            className="list-main"
                            disabled={!current && (view.active || otherWindow)}
                            data-testid={current ? 'run-show' : `run-open-${run.id}`}
                            onClick={() => (current ? onShowCurrent() : onOpen(run))}
                          >
                            <strong className="one-line">{run.title}</strong>
                          {(current || (!otherWindow && run.status !== 'paused')) && <Icon name="next" />}
                            <small className="one-line">{run.site}</small>
                            <small>
                              {count(run.uniqueRowCount, 'row')} at {timeOf(run.createdAt)}
                            </small>
                            {(current || otherWindow || run.status === 'paused') && (
                              <span
                                className={`tag ${run.status === 'paused' ? 'tag-held' : ''}`}
                                data-testid="run-status"
                              >
                                {current ? 'Running now' : otherWindow ? 'Running in another window' : 'Paused'}
                              </span>
                            )}
                          </button>
                          {!current && !otherWindow && (
                            <>
                              {run.status === 'paused' && run.pauseReason !== 'low-match' && (
                                <Button
                                  disabled={view.active}
                                  onClick={() => onResume(run)}
                                  data-testid={`run-resume-${run.id}`}
                                >
                                  Resume
                                </Button>
                              )}
                              <MenuButton
                                label={`More for ${run.site}`}
                                testid={`run-menu-${run.id}`}
                                items={[
                                  {
                                    label: 'Delete',
                                    danger: true,
                                    testid: 'run-delete',
                                    onSelect: () => setDeleting(run.id),
                                  },
                                ]}
                              />
                            </>
                          )}
                        </>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
          {runs.length > 0 && !view.active && <p className="hint">Runs stay on this device until you delete them.</p>}
          {view.active && runs.length > 1 && (
            <p className="hint">Other runs can be opened once this one has ended or paused.</p>
          )}
        </div>
      </div>
    </div>
  );
}
