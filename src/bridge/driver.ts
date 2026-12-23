/** PageDriver for a real browser tab. */
import { browser } from 'wxt/browser';
import { DriverError, type AdvanceOutcome, type PageDriver } from '@/shared/contracts';
import { DEFAULT_WAIT_MS, type ExtractionPattern, type NextSpec } from '@/shared/types';
import type { CommandName, PageCommands, PageInfo } from './protocol';
import { PageGone, explainUnreachable, hasAccess, inject, send, sleep } from './tab';

/** Longest wait for a server that has not answered at all. */
const LOAD_MS = 60_000;
const POLL_MS = 200;

interface Frame extends PageInfo {
  frameId: number;
}

export function createDriver(tabId: number, waitMs = DEFAULT_WAIT_MS): PageDriver {
  let frame: Frame | null = null;
  let host: string | null = null;

  /** The frame that holds the items, or null while it is not there. */
  async function findFrame(pattern: ExtractionPattern): Promise<Frame | null> {
    const ids = pattern.frameUrl ? await inject(tabId) : (await inject(tabId)).filter((id) => id === 0);
    for (const frameId of ids) {
      const info = await send(tabId, frameId, 'ping', undefined).catch(() => null);
      if (!info) continue;
      if (!pattern.frameUrl) return { ...info, frameId };
      const u = new URL(info.url);
      if (frameId !== 0 && u.origin + u.pathname === pattern.frameUrl) return { ...info, frameId };
    }
    return null;
  }

  /** Wait for a document other than `old` to be there and ready. */
  async function waitForDocument(pattern: ExtractionPattern, old: string | null): Promise<Frame> {
    const deadline = Date.now() + LOAD_MS;
    let cause: unknown;
    let settledFailures = 0;
    while (Date.now() < deadline) {
      try {
        const found = await findFrame(pattern);
        if (found && found.instance !== old && found.ready) return found;
        settledFailures = 0;
      } catch (e) {
        cause = e;
        const tab = await browser.tabs.get(tabId).catch(() => null);
        if (!tab) break;
        // While loading, failures are normal. Once loaded, they are final.
        if (tab.status === 'complete' && ++settledFailures >= 5) break;
      }
      await sleep(POLL_MS);
      // A frame from another site stays invisible until it has its own access.
      if (pattern.frameUrl && !cause && !(await hasAccess(pattern.frameUrl))) throw new DriverError('needs-access');
    }
    return explainUnreachable(tabId, host, cause);
  }

  /** Wait for items, following redirects that replace the document meanwhile. */
  async function waitForList(pattern: ExtractionPattern): Promise<number> {
    const deadline = Date.now() + LOAD_MS;
    while (Date.now() < deadline) {
      if (!frame) frame = await waitForDocument(pattern, null);
      try {
        const { count, block } = await send(tabId, frame.frameId, 'waitForItems', { pattern, waitMs });
        if (block && count === 0) throw new DriverError(block);
        if (count === 0 && !navigator.onLine) throw new DriverError('offline');
        return count;
      } catch (e) {
        if (!(e instanceof PageGone)) throw e;
        frame = null;
      }
    }
    return explainUnreachable(tabId, host);
  }

  async function ask<K extends CommandName>(name: K, args: PageCommands[K][0]): Promise<PageCommands[K][1]> {
    if (!frame) return explainUnreachable(tabId, host);
    try {
      return await send(tabId, frame.frameId, name, args);
    } catch (e) {
      if (e instanceof PageGone) return explainUnreachable(tabId, host, e);
      throw e;
    }
  }

  /** True once the document we were talking to is gone. */
  async function documentReplaced(current: Frame): Promise<boolean> {
    try {
      const info = await send(tabId, current.frameId, 'ping', undefined);
      return info.instance !== current.instance;
    } catch {
      return true;
    }
  }

  return {
    async open(url, pattern) {
      if (!navigator.onLine) throw new DriverError('offline');
      if (url) {
        const before = await findFrame(pattern).catch(() => null);
        const tab = await browser.tabs.get(tabId).catch(() => null);
        if (!tab) throw new DriverError('tab-closed');
        host = new URL(url).hostname;
        // Updating to the same address, or only a new #hash, may not load anything.
        const same = tab.url?.split('#')[0] === url.split('#')[0];
        if (same) {
          if (tab.url !== url) await browser.tabs.update(tabId, { url });
          await browser.tabs.reload(tabId);
        } else {
          await browser.tabs.update(tabId, { url });
        }
        frame = await waitForDocument(pattern, before?.instance ?? null);
      } else {
        frame = await waitForDocument(pattern, null);
        host = new URL(frame.url).hostname;
      }
      await ask('begin', undefined);
      await waitForList(pattern);
    },

    read: (pattern, mode) => ask('read', { pattern, mode }),

    nextState: (next) => ask('nextState', { next }),

    pageUrl: (next, n) => ask('pageUrl', { next, n }),

    async advance(next: NextSpec, pattern: ExtractionPattern): Promise<AdvanceOutcome> {
      const before = await ask('keys', { pattern });
      const current = frame!;
      let outcome: AdvanceOutcome | null = null;
      let failure: unknown = null;
      send(tabId, current.frameId, 'advance', { next, pattern, waitMs }).then(
        (o) => (outcome = o),
        (e) => (failure = e),
      );

      // A click either changes the page in place or loads a new document. In the
      // second case the reply may never come, so the document is watched too.
      const deadline = Date.now() + LOAD_MS;
      let replaced = false;
      while (Date.now() < deadline) {
        await sleep(POLL_MS);
        if (failure && !(failure instanceof PageGone)) throw failure;
        replaced = failure !== null || (await documentReplaced(current));
        if (replaced) break;
        if (outcome) {
          const tab = await browser.tabs.get(tabId).catch(() => null);
          if (!tab) throw new DriverError('tab-closed');
          const done = outcome as AdvanceOutcome;
          // Nothing changed yet, but a slow server is still answering: keep waiting.
          if (done.changed || done.added > 0 || tab.status !== 'loading') break;
        }
      }

      if (!replaced) {
        const done: AdvanceOutcome = outcome ?? { changed: false, added: 0 };
        if (!done.changed && done.added === 0) {
          const block = await ask('block', undefined);
          if (block) throw new DriverError(block);
          if (!navigator.onLine) throw new DriverError('offline');
        }
        return done;
      }

      frame = null;
      frame = await waitForDocument(pattern, current.instance);
      if (host && new URL(frame.url).hostname !== host && !pattern.frameUrl) {
        const count = await waitForList(pattern);
        if (count === 0) throw new DriverError('left-site');
      } else {
        await waitForList(pattern);
      }
      const after = await ask('keys', { pattern });
      const old = new Set(before);
      return {
        changed: after.join('|') !== before.join('|'),
        added: after.filter((k) => !old.has(k)).length,
      };
    },
  };
}
