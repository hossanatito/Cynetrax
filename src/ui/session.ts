import { useSyncExternalStore } from 'react';
import { pauseInterruptedRuns, pauseText, type StartConfig } from '@/core/runner';
import type { RecipeStore, RunController, RunPhase, RunStore } from '@/shared/contracts';
import type { ColumnView, PauseReason, RunRecord, StoredRow } from '@/shared/types';

export interface SessionView {
  /** The run on screen: going on, paused or finished. */
  run: RunRecord | null;
  /** True from the click on Start or Resume until the controller lets go. */
  active: boolean;
  phase: RunPhase;
  page: number;
  waitUntil?: number;
  resumed: boolean;
  /** Same array while the run goes on; `rowsVersion` says when it changed. */
  rows: StoredRow[];
  rowsVersion: number;
  error?: string;
}

const EMPTY: SessionView = {
  run: null,
  active: false,
  phase: 'idle',
  page: 1,
  resumed: false,
  rows: [],
  rowsVersion: 0,
};

/** Held, shared, by every panel with a run going on. */
const RUN_LOCK = 'cynetrax-run';
const lockName = (runId: string) => `${RUN_LOCK}-${runId}`;

/** Runs going on in any window, this one included. */
export async function runsHeldAnywhere(): Promise<Set<string>> {
  const state = await navigator.locks?.query().catch(() => null);
  const prefix = lockName('');
  return new Set(
    (state?.held ?? [])
      .map((l) => l.name ?? '')
      .filter((n) => n.startsWith(prefix))
      .map((n) => n.slice(prefix.length)),
  );
}

/**
 * For panel start: stored runs marked as running were cut off by a closed
 * panel, unless a panel in another window is busy.
 */
export async function pauseCutOffRuns(store: RunStore): Promise<void> {
  if (!navigator.locks) return pauseInterruptedRuns(store);
  await navigator.locks.request(RUN_LOCK, { ifAvailable: true }, async (lock) => {
    if (lock) await pauseInterruptedRuns(store);
  });
}

/** The one run this panel shows, and the only place that starts or resumes runs. */
export class RunSession {
  private view: SessionView = EMPTY;
  private listeners = new Set<() => void>();
  /** Name of each lock held for the current run, and how to let it go. */
  private locks = new Map<string, () => void>();

  constructor(
    private readonly runs: RunController,
    private readonly store: RunStore & RecipeStore,
  ) {
    runs.on('snapshot', (s) => {
      if (!this.view.active) return;
      this.hold(lockName(s.run.id));
      // Column edits go to the store at once, but reach the runner a page later.
      const mine = this.view.run?.id === s.run.id ? this.view.run : null;
      const run = mine
        ? { ...s.run, columns: mine.columns, includeDuplicates: mine.includeDuplicates }
        : s.run;
      this.set({ run, phase: s.phase, page: s.page, waitUntil: s.waitUntil });
    });
    runs.on('rows', (rows) => {
      if (!this.view.active) return;
      const last = this.view.rows.at(-1)?.seq ?? -1;
      const fresh = rows.filter((r) => r.seq > last);
      if (!fresh.length) return;
      for (const r of fresh) this.view.rows.push(r);
      this.set({ rowsVersion: this.view.rowsVersion + 1 });
    });
  }

  subscribe = (cb: () => void) => {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  };
  get = () => this.view;

  private set(patch: Partial<SessionView>) {
    this.view = { ...this.view, ...patch };
    for (const cb of this.listeners) cb();
  }

  /** Returns at once if a run is already going on, so a double click starts one run. */
  start(config: StartConfig): boolean {
    if (this.view.active) return false;
    this.set({ ...EMPTY, active: true, phase: 'opening', rows: [], rowsVersion: this.view.rowsVersion + 1 });
    void this.follow(() => this.runs.start(config));
    return true;
  }

  resume(runId: string, opts?: { acceptLowMatch?: boolean }): boolean {
    if (this.view.active) return false;
    this.set({ active: true, resumed: true, phase: 'opening', error: undefined });
    void this.follow(async () => {
      if (this.view.run?.id !== runId) await this.load(runId);
      return this.runs.resume(runId, opts);
    });
    return true;
  }

  private async follow(work: () => Promise<RunRecord>) {
    this.hold(RUN_LOCK);
    try {
      const run = await work();
      const rows = await this.store.getRows(run.id);
      this.set({ run, rows, rowsVersion: this.view.rowsVersion + 1 });
      if (run.status === 'done') await this.noteRecipeRun(run);
    } catch (e) {
      console.error(e);
      this.set({ error: 'Something went wrong and the run stopped. Rows saved so far are kept.' });
      const id = this.view.run?.id;
      const saved = id ? await this.store.getRun(id).catch(() => undefined) : undefined;
      if (saved) this.set({ run: asPaused(saved) });
    } finally {
      for (const release of this.locks.values()) release();
      this.locks.clear();
      this.set({ active: false, phase: 'idle', waitUntil: undefined });
    }
  }

  /** The next run of a recipe is compared with this one (R17). */
  private async noteRecipeRun(run: RunRecord) {
    const recipe = run.recipeId ? await this.store.getRecipe(run.recipeId) : undefined;
    if (!recipe) return;
    await this.store.saveRecipe({
      ...recipe,
      lastRunAt: run.updatedAt,
      expectedFirstPageItems: run.firstPageItems ?? recipe.expectedFirstPageItems,
    });
  }

  private async load(runId: string) {
    const [run, rows] = await Promise.all([this.store.getRun(runId), this.store.getRows(runId)]);
    if (!run) throw new Error('This run no longer exists.');
    this.set({ run, rows, rowsVersion: this.view.rowsVersion + 1, page: run.progress.lastPage || 1 });
  }

  async open(runId: string) {
    if (this.view.active) return;
    await this.load(runId);
    const { run } = this.view;
    this.set({ error: undefined, resumed: false, run: run && asPaused(run) });
  }

  close() {
    if (!this.view.active) this.set({ ...EMPTY, rowsVersion: this.view.rowsVersion + 1 });
  }

  pause(reason?: PauseReason) {
    if (this.view.active) this.runs.pause(reason);
  }

  stop() {
    if (this.view.active) this.runs.stop();
  }

  /** Ends a paused run for good, keeping its rows. */
  finish(message: string) {
    return this.edit({ status: 'done', stopReason: 'user', pauseReason: undefined, message, updatedAt: Date.now() });
  }

  /** Shows the change now and stores it. */
  async edit(patch: Partial<RunRecord>) {
    const { run } = this.view;
    if (!run) return;
    this.set({ run: { ...run, ...patch } });
    await this.store.updateRun(run.id, patch);
  }

  editColumns(change: (columns: ColumnView[]) => ColumnView[]) {
    const { run } = this.view;
    return run ? this.edit({ columns: change(run.columns) }) : Promise.resolve();
  }

  private hold(name: string) {
    if (this.locks.has(name) || !navigator.locks) return;
    let release = () => {};
    const ended = new Promise<void>((done) => (release = done));
    this.locks.set(name, release);
    void navigator.locks.request(name, { mode: 'shared' }, () => ended).catch(() => {});
  }
}

/** A run stored as running, but which no panel is running, was cut off by a closed panel. */
export function asPaused(run: RunRecord): RunRecord {
  return run.status === 'running'
    ? { ...run, status: 'paused', pauseReason: 'panel-closed', message: pauseText('panel-closed') }
    : run;
}

export function useSession(session: RunSession): SessionView {
  return useSyncExternalStore(session.subscribe, session.get);
}
