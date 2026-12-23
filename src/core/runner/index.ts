import type { PageDriver, RunController, RunnerEvents, RunStore } from '@/shared/contracts';
import type { ColumnView, RunConfig, RunRecord } from '@/shared/types';
import { fitColumns } from './columns';
import { emptyProgress, RunSession } from './session';
import type { SessionDeps } from './session';
import { pauseText } from './text';

export { fitColumns, makeColumns } from './columns';
export { pauseText, stopText } from './text';

/** A config made from a recipe also carries the recipe's columns. */
export type StartConfig = RunConfig & { columns?: ColumnView[] };

export interface RunControllerDeps {
  driver: () => Promise<PageDriver>;
  store: RunStore;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
  now?: () => number;
}

export function createRunController(deps: RunControllerDeps): RunController {
  const now = deps.now ?? Date.now;
  const listeners: { [K in keyof RunnerEvents]: Set<(data: RunnerEvents[K]) => void> } = {
    snapshot: new Set(),
    rows: new Set(),
  };
  const emit: SessionDeps['emit'] = (event, data) => {
    for (const cb of [...listeners[event]]) {
      try {
        cb(data);
      } catch (error) {
        console.error('Cynetrax: a run listener failed.', error);
      }
    }
  };
  const sessionDeps: SessionDeps = {
    driver: deps.driver,
    store: deps.store,
    sleep: deps.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms))),
    random: deps.random ?? Math.random,
    now,
    emit,
    tab: { lastCall: Promise.resolve() },
  };

  let busy = false;
  let session: RunSession | null = null;
  // Pause or Stop pressed while the run is still being created or looked up.
  let early: Parameters<RunSession['request']>[0] | null = null;

  async function occupy(prepare: () => Promise<RunSession>): Promise<RunRecord> {
    if (busy) throw new Error('A run is already in progress. Pause or stop it first.');
    busy = true;
    early = null;
    let run: RunRecord;
    try {
      session = await prepare();
      if (early) session.request(early);
      run = await session.execute();
    } finally {
      session = null;
      busy = false;
    }
    emit('snapshot', { run, phase: 'idle', page: run.progress.lastPage || 1 });
    return run;
  }

  function request(interrupt: NonNullable<typeof early>): void {
    if (session) session.request(interrupt);
    else if (busy && early?.kind !== 'stop') early = interrupt;
  }

  return {
    start: (config) =>
      occupy(async () => {
        const run = newRun(config, now());
        await deps.store.createRun(run);
        return new RunSession(sessionDeps, run, [], null, false);
      }),

    resume: (runId, opts = {}) =>
      occupy(async () => {
        const run = await deps.store.getRun(runId);
        if (!run) throw new Error('This run no longer exists.');
        if (run.status === 'done') throw new Error('This run is already finished.');
        const rows = await deps.store.getRows(runId);
        // A run still marked running was cut off when its panel closed, maybe
        // just after loading a page that was never recorded.
        const lastPageAt = run.status === 'running' ? now() : run.updatedAt;
        const running = await deps.store.updateRun(runId, {
          status: 'running',
          pauseReason: undefined,
          message: undefined,
        });
        return new RunSession(sessionDeps, running, rows, lastPageAt, opts.acceptLowMatch ?? false);
      }),

    pause: (reason = 'user') => request({ kind: 'pause', reason }),
    stop: () => request({ kind: 'stop' }),

    on: (event, cb) => {
      listeners[event].add(cb);
      return () => void listeners[event].delete(cb);
    },
  };
}

/**
 * Show runs that were cut off when the panel closed as paused. Call it when the
 * panel opens and nothing is running. resume() also accepts them as they are.
 */
export async function pauseInterruptedRuns(store: RunStore): Promise<void> {
  for (const run of await store.listRuns()) {
    if (run.status !== 'running') continue;
    await store.updateRun(run.id, {
      status: 'paused',
      pauseReason: 'panel-closed',
      message: pauseText('panel-closed'),
      updatedAt: Date.now(),
    });
  }
}

function newRun(config: StartConfig, createdAt: number): RunRecord {
  const { limits, delay, next, pattern } = config;
  const url = new URL(config.startUrl);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('A run needs a web address to start from.');
  if (pattern.fields.length === 0) throw new Error('Pick at least one column before starting.');
  for (const value of [limits.maxPages, limits.maxRows, limits.fromPage, limits.toPage]) {
    if (value !== undefined && !(Number.isInteger(value) && value > 0)) {
      throw new Error('Limits must be whole numbers above zero.');
    }
  }
  if ((limits.fromPage ?? 1) > (limits.toPage ?? Infinity)) {
    throw new Error('The first page of the range comes after the last one.');
  }
  return {
    startUrl: config.startUrl,
    pattern,
    next,
    limits,
    delay,
    ...(config.expectedFirstPageItems === undefined ? {} : { expectedFirstPageItems: config.expectedFirstPageItems }),
    ...(config.recipeId === undefined ? {} : { recipeId: config.recipeId }),
    id: crypto.randomUUID(),
    site: url.hostname,
    title: url.hostname,
    createdAt,
    updatedAt: createdAt,
    status: 'running',
    progress: emptyProgress(),
    rowCount: 0,
    uniqueRowCount: 0,
    columns: fitColumns(pattern, config.columns),
    includeDuplicates: false,
  };
}
