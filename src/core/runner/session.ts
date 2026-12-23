import { DriverError } from '@/shared/contracts';
import type { PageDriver, PageRead, RunnerEvents, RunPhase, RunStore } from '@/shared/contracts';
import { dedupeKey, fingerprint, LOW_MATCH_RATIO } from '@/shared/types';
import type { PauseReason, RawRow, RunProgress, RunRecord, StopReason, StoredRow } from '@/shared/types';
import { count, pauseText, stopText } from './text';

export interface SessionDeps {
  driver: () => Promise<PageDriver>;
  store: RunStore;
  sleep: (ms: number) => Promise<void>;
  random: () => number;
  now: () => number;
  emit: <K extends keyof RunnerEvents>(event: K, data: RunnerEvents[K]) => void;
  /**
   * The latest call made on the tab. Pause and Stop do not wait for it, so the
   * next session has to, or two sessions would drive one tab at once.
   */
  tab: { lastCall: Promise<unknown> };
}

type Interrupt = { kind: 'pause'; reason: PauseReason } | { kind: 'stop' };

interface End {
  reason: StopReason;
  /** Replaces the standard text for this reason. */
  message?: string;
}

/** Thrown to leave the loop when the user pressed Pause or Stop. */
class Interrupted extends Error {}

/** Thrown to leave the loop with a pause the engine itself decided on. */
class PauseRun extends Error {
  constructor(
    readonly reason: PauseReason,
    message: string,
  ) {
    super(message);
  }
}

export const emptyProgress = (): RunProgress => ({
  lastPage: 0,
  lastPageUrl: '',
  lastFingerprint: '',
  savedPages: 0,
  visitedUrls: [],
  fingerprints: [],
  urlChanges: false,
});

/** Address without the part after "#", which does not make it another page. */
function pageAddress(url: string): string {
  try {
    const parsed = new URL(url);
    parsed.hash = '';
    return parsed.href;
  } catch {
    return url;
  }
}

/** Row keys with how often each occurs, so real duplicates are not lost. */
class KeyPool {
  private left = new Map<string, number>();

  constructor(rows: readonly { key: string }[]) {
    for (const { key } of rows) this.left.set(key, (this.left.get(key) ?? 0) + 1);
  }

  get empty(): boolean {
    return this.left.size === 0;
  }

  /** Rows that are not in the pool. The others are used up, one for one. */
  takeOut(rows: readonly RawRow[]): RawRow[] {
    return rows.filter(({ key }) => {
      const n = this.left.get(key);
      if (n === undefined) return true;
      if (n === 1) this.left.delete(key);
      else this.left.set(key, n - 1);
      return false;
    });
  }
}

/** One stretch of a run, from start or resume until it ends or pauses. */
export class RunSession {
  private interrupt: Interrupt | null = null;
  private wake: (() => void) | null = null;
  private driver!: PageDriver;
  private unique: Set<string>;
  private savedBefore: KeyPool;
  /**
   * Set when the site's list moved while the run was paused. From then on rows
   * saved before the pause are left out, and only pages seen since count as
   * repeats: page 7 may now look like the old page 6 without being the end.
   * The price is that a real duplicate of an earlier row can be left out too.
   */
  private moved: { seen: Set<string> } | null = null;

  constructor(
    private deps: SessionDeps,
    private run: RunRecord,
    savedRows: readonly StoredRow[],
    /** When the last page was finished. Null = no page loaded yet. */
    private lastPageAt: number | null,
    private acceptLowMatch: boolean,
  ) {
    this.unique = new Set(savedRows.map((r) => dedupeKey(r, run.pattern.fields)));
    this.savedBefore = new KeyPool(savedRows);
  }

  request(interrupt: Interrupt): void {
    if (this.interrupt?.kind === 'stop') return;
    this.interrupt = interrupt;
    this.wake?.();
  }

  /** Never rejects: every problem ends in a paused run. */
  async execute(): Promise<RunRecord> {
    try {
      return await this.finish(await this.drive());
    } catch (error) {
      try {
        return await this.settle(error);
      } catch (storeError) {
        // Not even the pause could be written, for example because the run was deleted.
        console.warn('Cynetrax: could not save the state of the run.', storeError);
        return { ...this.run, status: 'paused', pauseReason: 'unexpected', message: pauseText('unexpected') };
      }
    }
  }

  // ------------------------------------------------------------- ending --

  private async finish({ reason, message }: End): Promise<RunRecord> {
    return this.patch({
      status: 'done',
      stopReason: reason,
      pauseReason: undefined,
      message: message ?? stopText(reason, this.run),
    });
  }

  private async settle(error: unknown): Promise<RunRecord> {
    let reason: PauseReason = 'unexpected';
    let message: string | undefined;
    if (error instanceof Interrupted && this.interrupt) {
      if (this.interrupt.kind === 'stop') return this.finish({ reason: 'user' });
      reason = this.interrupt.reason;
    } else if (error instanceof PauseRun) {
      reason = error.reason;
      message = error.message;
    } else if (error instanceof DriverError) {
      reason = error.kind;
    } else {
      console.warn('Cynetrax: the run paused on an unexpected error.', error);
    }
    return this.patch({
      status: 'paused',
      pauseReason: reason,
      stopReason: undefined,
      message: message ?? pauseText(reason),
    });
  }

  private async patch(patch: Partial<RunRecord>): Promise<RunRecord> {
    this.run = await this.deps.store.updateRun(this.run.id, { ...patch, updatedAt: this.deps.now() });
    return this.run;
  }

  // ------------------------------------------------------------- the loop --

  private async drive(): Promise<End> {
    // The panel may have died between saving the final page and closing the run.
    const end = this.limitReached();
    if (end) return end;

    this.show('opening', this.run.progress.lastPage || 1);
    await this.race(() => this.deps.tab.lastCall);
    this.driver = await this.race(() => this.deps.driver());

    const { type } = this.run.next;
    return type === 'loadmore' || type === 'scroll' ? this.driveList() : this.drivePages();
  }

  /** Next buttons, numbered pages and single pages. */
  private async drivePages(): Promise<End> {
    let page = this.run.progress.lastPage;
    let end: End | null;
    if (page > 0) {
      end = await this.reopen();
    } else {
      page = await this.openFirst();
      end = await this.visit(page);
    }
    for (;;) {
      end ??= this.limitReached();
      if (end) return end;
      page += 1;
      end = (await this.step(page)) ?? (await this.visit(page));
    }
  }

  /**
   * Load more and infinite scroll. After a reload these start from the top, so
   * a resumed run goes through the list again and leaves out saved rows. How
   * many items one scroll adds can differ from last time, so rows are compared
   * and batches are not counted.
   */
  private async driveList(): Promise<End> {
    const catchingUp = this.run.progress.savedPages > 0;
    if (!catchingUp) this.run = { ...this.run, progress: emptyProgress() };
    let batchesToSkip = this.firstPage - 1;
    let emptyTries = 0;

    await this.load(this.run.startUrl, 1, catchingUp ? 'skipping' : 'opening');
    for (let first = true; ; first = false) {
      const page = this.run.progress.lastPage + 1;
      const skipping = batchesToSkip > 0 || !this.savedBefore.empty;
      const read = await this.read('new', page, skipping ? 'skipping' : 'reading');

      if (read.rows.length > 0) {
        emptyTries = 0;
        const print = fingerprint(read.rows);
        if (batchesToSkip > 0) {
          batchesToSkip -= 1;
          if (!catchingUp) {
            if (this.run.progress.fingerprints.includes(print)) return { reason: 'same-items' };
            await this.stepPast(read, page, print);
          }
        } else {
          const rows = this.savedBefore.takeOut(read.rows);
          const allNew = rows.length === read.rows.length;
          if (allNew && this.run.progress.fingerprints.includes(print)) return { reason: 'same-items' };
          if (rows.length > 0) {
            this.checkFirstPage(read.rows.length, page);
            await this.save(read, rows, page, allNew ? print : fingerprint(rows));
          }
        }
      } else if (first) {
        this.checkFirstPage(0, 1);
      } else if (++emptyTries === 2) {
        return { reason: 'nothing-added' };
      }

      const end = this.limitReached() ?? (await this.step(this.run.progress.lastPage + 1));
      if (end) return end;
    }
  }

  private get firstPage(): number {
    return this.run.next.type === 'none' ? 1 : (this.run.limits.fromPage ?? 1);
  }

  private limitReached(): End | null {
    const { limits, progress, uniqueRowCount, next } = this.run;
    if (limits.maxRows !== undefined && uniqueRowCount >= limits.maxRows) return { reason: 'row-limit' };
    if (next.type === 'none') return progress.lastPage > 0 ? { reason: 'single-page' } : null;
    if (limits.maxPages !== undefined && progress.savedPages >= limits.maxPages) return { reason: 'page-limit' };
    if (limits.toPage !== undefined && progress.lastPage >= limits.toPage) return { reason: 'range-end' };
    return null;
  }

  // -------------------------------------------------------- moving around --

  /** Open the first page to read and return its number. */
  private async openFirst(): Promise<number> {
    const { startUrl, next } = this.run;
    if (next.type === 'none' && (await this.pageIsReady())) return 1;

    await this.load(startUrl, 1, 'opening');
    const from = this.firstPage;
    if (from === 1) return 1;
    const url = await this.call(() => this.driver.pageUrl(next, from));
    if (url === null) return 1;
    if (pageAddress(url) !== pageAddress(startUrl)) await this.load(url, from, 'opening');
    return from;
  }

  /**
   * A single page may show its items only after the user clicked something, and
   * loading the address again would lose them. So use the page as it is when
   * it is the right one.
   */
  private async pageIsReady(): Promise<boolean> {
    try {
      await this.call(() => this.driver.open(null, this.run.pattern));
      const read = await this.call(() => this.driver.read(this.run.pattern, 'all'));
      return read.rows.length > 0 && pageAddress(read.url) === pageAddress(this.run.startUrl);
    } catch (error) {
      if (error instanceof DriverError) return false;
      throw error;
    }
  }

  /** Get back to the last finished page, so the next step leads to a new one. */
  private async reopen(): Promise<End | null> {
    const { progress, startUrl } = this.run;
    const { lastPage, lastPageUrl } = progress;
    // An address shared by several pages does not lead back to this one.
    const address = pageAddress(lastPageUrl);
    const ownAddress = progress.visitedUrls.filter((u) => u === address).length === 1;

    if (progress.urlChanges && ownAddress) {
      await this.load(lastPageUrl, lastPage, 'opening');
    } else {
      await this.load(startUrl, 1, 'skipping');
      for (let page = 2; page <= lastPage; page++) {
        const end = await this.step(page, true);
        if (end) return end;
      }
    }

    const read = await this.read('all', lastPage, 'skipping');
    if (read.rows.length === 0) throw this.noItems(lastPage);
    const print = fingerprint(read.rows);
    if (print === progress.lastFingerprint || lastPage < this.firstPage) return null;

    // The list moved while the run was paused. If items were removed, this page
    // now holds some that were never read: save those. If items were added, the
    // next pages repeat rows that are saved already: `moved` leaves them out.
    this.moved = { seen: new Set([print]) };
    const rows = this.savedBefore.takeOut(read.rows);
    if (rows.length > 0) await this.save(read, rows, lastPage, print);
    return null;
  }

  private async load(url: string, page: number, phase: RunPhase): Promise<void> {
    await this.delay(page);
    this.show(phase, page);
    await this.call(() => this.driver.open(url, this.run.pattern));
    this.lastPageAt = this.deps.now();
  }

  /** Go one page (or batch) further, after the delay. */
  private async step(page: number, catchingUp = false, again = false): Promise<End | null> {
    const { next, pattern, progress } = this.run;
    const isList = next.type === 'loadmore' || next.type === 'scroll';
    const state = await this.call(() => this.driver.nextState(next, pattern));
    if (state.status !== 'ready') return { reason: 'no-next' };
    if (!isList && !catchingUp && state.href && !state.inPlace) {
      const target = pageAddress(state.href);
      const sameDocument = state.href.includes('#') && target === pageAddress(progress.lastPageUrl);
      if (!sameDocument && progress.visitedUrls.includes(target)) return { reason: 'already-visited' };
    }

    await this.delay(page);
    const skipping = catchingUp || page < this.firstPage || (isList && !this.savedBefore.empty);
    this.show(skipping ? 'skipping' : 'advancing', page);
    const outcome = await this.call(() => this.driver.advance(next, pattern));
    this.lastPageAt = this.deps.now();
    // Lists are judged by what the next read returns.
    if (isList || outcome.changed) return null;
    if (page === 2 && !again && (await this.isSecondAddress())) return this.step(page, catchingUp, true);
    return { reason: 'same-items' };
  }

  /**
   * On some sites Next leads from "/list" to "/list?page=1", which is the first
   * page once more under its full address. That is not the end of the list.
   */
  private async isSecondAddress(): Promise<boolean> {
    const { url } = await this.call(() => this.driver.read(this.run.pattern, 'all'));
    const { progress } = this.run;
    if (progress.visitedUrls.includes(pageAddress(url))) return false;
    this.run = {
      ...this.run,
      progress: { ...progress, lastPageUrl: url, visitedUrls: [...progress.visitedUrls, pageAddress(url)] },
    };
    return true;
  }

  /** Random pause before a new page, counted from the end of the previous one. */
  private async delay(page: number): Promise<void> {
    if (this.lastPageAt === null) return;
    const { minMs, maxMs } = this.run.delay;
    const wanted = Math.ceil(minMs + this.deps.random() * Math.max(0, maxMs - minMs));
    const now = this.deps.now();
    // Capped, in case the clock was set back since the last page.
    const rest = Math.min(wanted, this.lastPageAt + wanted - now);
    if (rest <= 0) return;
    this.show('waiting', page, now + rest);
    await this.race(() => this.deps.sleep(rest));
  }

  // ------------------------------------------------------ reading, saving --

  /** Read a page of a paged site, then save it or step past it. */
  private async visit(page: number): Promise<End | null> {
    const skipping = page < this.firstPage;
    const read = await this.read('all', page, skipping ? 'skipping' : 'reading');
    const { progress } = this.run;

    if (read.rows.length === 0 && progress.lastPage > 0) {
      return { reason: 'no-next', message: `Stopped after page ${progress.lastPage}: the page after it has no items.` };
    }
    if (!skipping || read.rows.length === 0) this.checkFirstPage(read.rows.length, page);

    const print = fingerprint(read.rows);
    let rows = read.rows;
    if (this.moved) {
      if (this.moved.seen.has(print)) return { reason: 'same-items' };
      this.moved.seen.add(print);
      rows = this.savedBefore.takeOut(rows);
    } else if (progress.fingerprints.includes(print)) {
      return { reason: 'same-items' };
    }

    if (skipping || rows.length === 0) await this.stepPast(read, page, print);
    else await this.save(read, rows, page, print);
    return null;
  }

  private async read(mode: 'all' | 'new', page: number, phase: RunPhase): Promise<PageRead> {
    this.show(phase, page);
    // Only Stop cuts a read short. After Pause the page is still saved.
    return this.call(() => this.driver.read(this.run.pattern, mode), 'stop');
  }

  /** R17, and an empty page where the run should begin. */
  private checkFirstPage(found: number, page: number): void {
    const expected = this.run.expectedFirstPageItems;
    const isFirst = this.run.progress.savedPages === 0;
    if (isFirst && expected && !this.acceptLowMatch && found < expected * LOW_MATCH_RATIO) {
      throw new PauseRun(
        'low-match',
        `Paused because the first page has ${found === 0 ? 'no items' : `only ${count(found, 'item')}`}, compared with ${expected} last time: continue anyway, or pick the items again.`,
      );
    }
    if (found === 0) throw this.noItems(page);
  }

  private noItems(page: number): PauseRun {
    return new PauseRun(
      'unexpected',
      `Paused because no items were found on page ${page}: check that the page shows your list, then press Resume.`,
    );
  }

  private async save(read: PageRead, candidates: readonly RawRow[], page: number, print: string): Promise<void> {
    const { run } = this;
    const { maxRows } = run.limits;
    const rows: StoredRow[] = [];
    for (const { key, cells } of candidates) {
      const seq = run.rowCount + rows.length;
      rows.push({ runId: run.id, seq, pageNumber: page, pageUrl: read.url, key, cells });
      this.unique.add(dedupeKey({ cells }, run.pattern.fields));
      if (maxRows !== undefined && this.unique.size >= maxRows) break;
    }

    const updated: RunRecord = {
      ...run,
      title: run.progress.savedPages === 0 && read.title ? read.title : run.title,
      progress: this.progressAfter(read, page, print, true),
      rowCount: run.rowCount + rows.length,
      uniqueRowCount: this.unique.size,
      firstPageItems: run.firstPageItems ?? read.rows.length,
      updatedAt: this.deps.now(),
    };
    try {
      await this.deps.store.savePage(updated, rows);
    } catch (error) {
      console.warn('Cynetrax: a page could not be saved.', error);
      throw new PauseRun(
        'unexpected',
        `Paused because page ${page} could not be saved on this device: check that there is free disk space, then press Resume.`,
      );
    }
    // Read back, because the user may have renamed columns in the meantime.
    this.run = (await this.deps.store.getRun(run.id)) ?? updated;
    this.lastPageAt = this.deps.now();
    this.deps.emit('rows', rows);
    this.show(this.phase, page);
  }

  private async stepPast(read: PageRead, page: number, print: string): Promise<void> {
    await this.patch({ progress: this.progressAfter(read, page, print, false) });
    this.lastPageAt = this.deps.now();
  }

  private progressAfter(read: PageRead, page: number, print: string, saved: boolean): RunProgress {
    const before = this.run.progress;
    const again = page === before.lastPage;
    const url = pageAddress(read.url);
    const visited = [...before.visitedUrls];
    if (visited.length === 0) {
      const start = pageAddress(this.run.startUrl);
      if (start !== url) visited.push(start);
    }
    // One entry per page, even when pages share an address: see reopen().
    if (!again) visited.push(url);
    return {
      lastPage: page,
      lastPageUrl: read.url,
      lastFingerprint: print,
      savedPages: before.savedPages + (saved && !again ? 1 : 0),
      visitedUrls: visited,
      fingerprints: [...before.fingerprints, print],
      urlChanges: before.urlChanges || visited.some((v) => v !== url),
    };
  }

  // ----------------------------------------------------------- interrupts --

  private phase: RunPhase = 'opening';

  private show(phase: RunPhase, page: number, waitUntil?: number): void {
    this.phase = phase;
    this.deps.emit('snapshot', { run: this.run, phase, page, ...(waitUntil === undefined ? {} : { waitUntil }) });
  }

  /** A call on the tab that the next session must wait for. */
  private call<T>(start: () => Promise<T>, by: 'any' | 'stop' = 'any'): Promise<T> {
    return this.race(() => {
      const op = start();
      this.deps.tab.lastCall = op.catch(() => undefined);
      return op;
    }, by);
  }

  /** Wait for something, but leave at once when Pause or Stop is pressed. */
  private async race<T>(start: () => Promise<T>, by: 'any' | 'stop' = 'any'): Promise<T> {
    const interrupted = () => this.interrupt !== null && (by === 'any' || this.interrupt.kind === 'stop');
    if (interrupted()) throw new Interrupted();
    try {
      return await new Promise<T>((resolve, reject) => {
        this.wake = () => {
          if (interrupted()) reject(new Interrupted());
        };
        start().then(resolve, reject);
      });
    } finally {
      this.wake = null;
    }
  }
}
