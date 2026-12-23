/** Moving to the next items and waiting until the list is complete. */
import type { AdvanceOutcome } from '@/shared/contracts';
import { DEFAULT_WAIT_MS, type NextSpec } from '@/shared/types';
import { detectBlock } from './block';
import { nextState, resolveControl, resolvePager } from './control';
import { clickElement, commonAncestor, isHidden, styleOf } from './dom';
import { rememberClick } from './pager';
import type { ListTracker, TrackedItem } from './tracker';

export interface WaitOptions {
  waitMs?: number;
  settleMs?: number;
}

const DEFAULT_SETTLE_MS = 400;

/** Tells whether the document changed since the last look, and sleeps in between. */
class Watcher {
  private changed = true;
  private observer: MutationObserver | null = null;
  private lastLook = 0;

  constructor(doc: Document) {
    const Observer = doc.defaultView?.MutationObserver ?? globalThis.MutationObserver;
    if (!Observer) return;
    this.observer = new Observer(() => (this.changed = true));
    this.observer.observe(doc, { childList: true, subtree: true, attributes: true, characterData: true });
  }

  /** True at most once per change; also now and then without one, for changes no observer reports. */
  look(): boolean {
    const due = this.changed || Date.now() - this.lastLook > 1000;
    if (due) {
      this.changed = false;
      this.lastLook = Date.now();
    }
    return due;
  }

  stop(): void {
    this.observer?.disconnect();
  }
}

const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

interface SettleOptions {
  watcher: Watcher;
  tracker: ListTracker;
  waitMs: number;
  settleMs: number;
  /** Has what we wait for happened? */
  ready: () => boolean;
  /** Return true to stop waiting early. */
  giveUp?: () => boolean;
  /** Called when nothing has happened for a while. */
  nudge?: () => Promise<void>;
}

/** Waits for `ready`, then until the list has been the same for `settleMs`. */
async function settle(o: SettleOptions): Promise<boolean> {
  const start = Date.now();
  const poll = Math.max(10, Math.min(100, o.settleMs / 4));
  const nudgeEvery = Math.max(o.settleMs * 3, o.waitMs / 8);
  let stableSince = start;
  let lastNudge = start;
  let signature: string | null = null;
  for (;;) {
    if (o.watcher.look()) {
      o.tracker.harvest();
      const now = `${o.tracker.blanks}|${o.tracker.current().map((t) => t.key).join('|')}`;
      if (now !== signature) {
        signature = now;
        stableSince = Date.now();
      }
    }
    const ready = o.ready();
    if (ready && Date.now() - stableSince >= o.settleMs) return true;
    // A list that never stops changing still has to be read at some point.
    if (Date.now() - start >= o.waitMs) return ready;
    if (!ready && o.giveUp?.()) return false;
    if (!ready && o.nudge && Date.now() - lastNudge >= nudgeEvery) {
      await o.nudge();
      lastNudge = Date.now();
    }
    await sleep(poll);
  }
}

const LOADERS = '[aria-busy="true"], [role="progressbar"], [class*="spinner" i], [class*="loader" i], [class*="loading" i]';
const isLoading = (doc: Document) => Array.from(doc.querySelectorAll(LOADERS)).slice(0, 20).some((el) => !isHidden(el));

/**
 * The control may come back a little later than the items, e.g. when a loader
 * stands in for the button. Without this the run would see "no next control".
 */
async function waitForControl(doc: Document, back: () => boolean, settleMs: number): Promise<void> {
  const start = Date.now();
  while (!back()) {
    const waited = Date.now() - start;
    if (waited > settleMs * (isLoading(doc) ? 12 : 2.5)) return;
    await sleep(Math.max(10, Math.min(100, settleMs / 4)));
  }
}

/** Runs one step to the next items. A click that loads a new document ends this script; the caller handles that. */
export async function advanceInPage(
  doc: Document,
  spec: NextSpec,
  tracker: ListTracker,
  opts: WaitOptions = {},
): Promise<AdvanceOutcome> {
  const waitMs = opts.waitMs ?? DEFAULT_WAIT_MS;
  const settleMs = opts.settleMs ?? DEFAULT_SETTLE_MS;
  if (spec.type === 'none') return { changed: false, added: 0 };

  tracker.harvest();
  const watcher = new Watcher(doc);
  try {
    if (spec.type === 'scroll') return await scrollForMore(doc, tracker, watcher, waitMs, settleMs);
    return await clickForMore(doc, spec, tracker, watcher, waitMs, settleMs);
  } finally {
    watcher.stop();
  }
}

async function clickForMore(
  doc: Document,
  spec: NextSpec,
  tracker: ListTracker,
  watcher: Watcher,
  waitMs: number,
  settleMs: number,
): Promise<AdvanceOutcome> {
  const pager = spec.type === 'numbered' ? resolvePager(doc, spec) : null;
  const el = pager ? pager.next : resolveControl(doc, spec);
  if (!el || nextState(doc, spec).status !== 'ready') return { changed: false, added: 0 };

  const seenBefore = tracker.seen;
  const before = new Set<TrackedItem>(tracker.current());
  const fresh = () => tracker.current().filter((t) => !before.has(t)).length;

  rememberClick(doc, pager, el);
  clickElement(el);

  const append = spec.type === 'loadmore';
  // An emptied list is not a new page: keep waiting until it is filled again.
  const ready = append ? () => tracker.seen > seenBefore : () => fresh() > 0;
  const arrived = await settle({ watcher, tracker, waitMs, settleMs, ready });

  if (arrived) {
    await waitForControl(
      doc,
      () =>
        nextState(doc, spec).status === 'ready' &&
        (spec.type !== 'numbered' || resolvePager(doc, spec)?.current !== pager?.current),
      settleMs,
    );
    tracker.harvest();
  }
  if (append) {
    const added = tracker.seen - seenBefore;
    return { changed: added > 0, added };
  }
  const now = new Set(tracker.current());
  const changed = now.size > 0 && (fresh() > 0 || [...before].some((t) => !now.has(t)));
  return { changed, added: fresh() };
}

interface Scroller {
  top(): number;
  view(): number;
  height(): number;
  to(top: number): void;
}

function scrollerFor(el: Element): Scroller {
  return {
    top: () => el.scrollTop,
    view: () => el.clientHeight,
    height: () => el.scrollHeight,
    to: (top) => {
      // `instant` overrides scroll-behavior: smooth, which would lag behind the reads.
      if (typeof el.scrollTo === 'function') el.scrollTo({ top, behavior: 'instant' as ScrollBehavior });
      else el.scrollTop = top;
    },
  };
}

function findScrollers(doc: Document, items: readonly Element[]): { list: Scroller; page: Scroller } {
  const root = doc.scrollingElement ?? doc.documentElement;
  const page = scrollerFor(root);
  const start = commonAncestor([...items]);
  for (let p = start; p && p !== root && p !== doc.documentElement; p = p.parentElement) {
    if (/auto|scroll|overlay/.test(styleOf(p)?.overflowY ?? '') && p.scrollHeight > p.clientHeight + 4) {
      return { list: scrollerFor(p), page };
    }
  }
  return { list: page, page };
}

/** Steps in one batch once something was added, so that very long virtual lists are saved in parts. */
const BATCH_STEPS = 50;
const MAX_STEPS = 1000;

async function scrollForMore(
  doc: Document,
  tracker: ListTracker,
  watcher: Watcher,
  waitMs: number,
  settleMs: number,
): Promise<AdvanceOutcome> {
  const seenBefore = tracker.seen;
  const added = () => tracker.seen - seenBefore;
  const { list, page } = findScrollers(doc, tracker.elements());
  const pause = Math.max(10, Math.min(120, settleMs / 3));
  const atEnd = (s: Scroller) => s.top() + s.view() >= s.height() - 2;
  const goal = list.height();
  let normalBlanks = tracker.blanks;

  /** Small steps, so that no row of a virtualised list is passed over unseen. */
  const stepDown = async (): Promise<boolean> => {
    const from = list.top();
    list.to(Math.min(from + Math.max(1, list.view() * 0.8), Math.max(0, list.height() - list.view())));
    const moved = list.top() !== from;
    await sleep(pause);
    tracker.harvest();
    // Rows that are still placeholders would be lost by scrolling on.
    for (const start = Date.now(); tracker.blanks > normalBlanks && Date.now() - start < settleMs * 5; ) {
      await sleep(pause);
      tracker.harvest();
    }
    normalBlanks = tracker.blanks;
    return moved;
  };

  for (let steps = 1; steps <= MAX_STEPS && !atEnd(list); steps++) {
    if (!(await stepDown())) break;
    if (added() > 0 && (steps >= BATCH_STEPS || list.top() + list.view() >= goal)) break;
  }

  const toEnd = () => {
    list.to(list.height());
    if (list !== page) page.to(page.height());
  };
  if (added() === 0) toEnd();
  await settle({
    watcher,
    tracker,
    waitMs,
    settleMs,
    ready: () => added() > 0,
    // Some pages only react to movement, not to already being at the end.
    nudge: async () => {
      list.to(Math.max(0, list.top() - list.view() * 0.3));
      await sleep(pause);
      toEnd();
      tracker.harvest();
    },
  });
  return { changed: added() > 0, added: added() };
}

/** Waits until a freshly loaded page shows its items. Resolves with their number. */
export async function waitForItems(doc: Document, tracker: ListTracker, opts: WaitOptions = {}): Promise<number> {
  const waitMs = opts.waitMs ?? DEFAULT_WAIT_MS;
  const settleMs = opts.settleMs ?? DEFAULT_SETTLE_MS;
  const watcher = new Watcher(doc);
  let blockedSince: number | null = null;
  try {
    await settle({
      watcher,
      tracker,
      waitMs,
      settleMs,
      ready: () => tracker.current().length > 0 && doc.readyState !== 'loading',
      giveUp: () => {
        // The page may still be building itself, so a block has to last a moment.
        if (doc.readyState !== 'complete' || !detectBlock(doc)) blockedSince = null;
        else blockedSince ??= Date.now();
        return blockedSince !== null && Date.now() - blockedSince >= settleMs * 2;
      },
    });
    return tracker.current().length === 0 ? 0 : tracker.current().length + tracker.blanks;
  } finally {
    watcher.stop();
  }
}
