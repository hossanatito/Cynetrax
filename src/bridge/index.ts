/** Everything the panel can do to the web page and the browser. */
import { browser } from 'wxt/browser';
import type { ActiveSite, Bridge, BridgeEvents, PickState } from '@/shared/contracts';
import { createDriver } from './driver';
import { isEvent } from './protocol';
import { explainUnreachable, hasAccess, inject, originPatternOf, send, sleep } from './tab';

const CLOSED_HOSTS = ['chromewebstore.google.com', 'addons.mozilla.org'];

export async function createBridge(): Promise<Bridge> {
  // Opened as a normal page with ?tab=<id>, the panel works on that tab. Used by tests.
  const fixedTab = Number(new URLSearchParams(location.search).get('tab')) || null;
  const windowId = (await browser.windows.getCurrent()).id;

  const listeners: { [K in keyof BridgeEvents]: Set<(d: BridgeEvents[K]) => void> } = {
    site: new Set(),
    pick: new Set(),
    nextPicked: new Set(),
    pickEnded: new Set(),
  };
  function emit<K extends keyof BridgeEvents>(event: K, data: BridgeEvents[K]): void {
    for (const cb of listeners[event]) cb(data);
  }

  /** The tab and frame being picked in. */
  let target: { tabId: number; frameId: number } | null = null;
  let picking = false;

  async function activeTab() {
    if (fixedTab) return browser.tabs.get(fixedTab);
    const [tab] = await browser.tabs.query({ active: true, windowId });
    return tab;
  }

  async function getSite(): Promise<ActiveSite> {
    const tab = await activeTab();
    const tabId = tab?.id ?? -1;
    const url = tab?.url;
    // Without access the browser hides the address, so there is nothing to ask for yet.
    if (!url) return { tabId, hasAccess: false, unsupported: false };
    const originPattern = originPatternOf(url);
    const hostname = new URL(url).hostname;
    if (!originPattern || CLOSED_HOSTS.includes(hostname)) {
      return { tabId, url, title: tab?.title, hasAccess: false, unsupported: true };
    }
    return { tabId, url, originPattern, hostname, title: tab?.title, hasAccess: await hasAccess(url), unsupported: false };
  }

  let siteTimer: ReturnType<typeof setTimeout> | undefined;
  function siteChanged(): void {
    clearTimeout(siteTimer);
    siteTimer = setTimeout(() => void getSite().then((s) => emit('site', s)), 100);
  }

  browser.tabs.onActivated.addListener((info) => {
    if (info.windowId === windowId) siteChanged();
  });
  browser.tabs.onUpdated.addListener((tabId, change) => {
    if (change.status || change.url || change.title) siteChanged();
    if (picking && change.status === 'complete' && tabId === target?.tabId) void checkStillThere();
  });
  browser.tabs.onRemoved.addListener((tabId) => {
    if (picking && tabId === target?.tabId) endPicking();
  });
  browser.permissions.onAdded.addListener(siteChanged);
  browser.permissions.onRemoved.addListener(siteChanged);

  function endPicking(): void {
    picking = false;
    target = null;
    emit('pickEnded', { reason: 'page-left' });
  }

  async function checkStillThere(): Promise<void> {
    if (!target) return;
    try {
      await send(target.tabId, target.frameId, 'ping', undefined);
    } catch {
      endPicking();
    }
  }

  browser.runtime.onMessage.addListener((message: unknown, sender) => {
    if (!isEvent(message)) return undefined;
    if (message.name === 'toolbar') {
      siteChanged();
      return undefined;
    }
    // Every open panel hears every page: keep only our own tab.
    if (!target || sender.tab?.id !== target.tabId) return undefined;
    if (message.name === 'escape') {
      picking = false;
      void stopEverywhere(true);
      emit('pickEnded', { reason: 'escape' });
      return undefined;
    }
    const frameId = sender.frameId ?? 0;
    if (message.name === 'pick') {
      if (frameId !== target.frameId) {
        const old = target;
        target = { tabId: old.tabId, frameId };
        // One extraction reads one frame: picks in the previous frame are dropped.
        void send(old.tabId, old.frameId, 'resetPick', undefined).catch(() => {});
      }
      emit('pick', message.data);
    } else {
      if (message.data) picking = false;
      emit('nextPicked', message.data);
    }
    return undefined;
  });

  async function stopEverywhere(keepOutlines: boolean): Promise<void> {
    if (!target) return;
    const { tabId } = target;
    const frames = await inject(tabId).catch(() => [] as number[]);
    await Promise.all(frames.map((f) => send(tabId, f, 'stopPicking', { keepOutlines }).catch(() => null)));
  }

  /** The frame in use, or the top frame of the current tab. */
  async function ensureTarget(): Promise<{ tabId: number; frameId: number }> {
    if (target) return target;
    const tab = await activeTab();
    if (tab?.id === undefined) throw new Error('No tab is open.');
    try {
      await inject(tab.id);
    } catch (e) {
      return explainUnreachable(tab.id, null, e);
    }
    return (target = { tabId: tab.id, frameId: 0 });
  }

  type StateCommand = 'addCompanion' | 'removeField' | 'renameField' | 'undoPick' | 'resetPick';
  async function change(name: StateCommand, args?: object): Promise<PickState> {
    const t = await ensureTarget();
    return send(t.tabId, t.frameId, name, args as never);
  }

  return {
    getSite,
    requestAccess: (originPattern) => {
      const origins = [originPattern];
      // Firefox refuses to ask outside a click, even when access was already given.
      return browser.permissions.request({ origins }).catch(() => browser.permissions.contains({ origins }));
    },
    async removeAccess(originPattern) {
      await browser.permissions.remove({ origins: [originPattern] });
    },
    async listAccess() {
      return (await browser.permissions.getAll()).origins ?? [];
    },
    async blockedFrames() {
      const t = await ensureTarget();
      const sources = await send(t.tabId, 0, 'crossFrames', undefined);
      const found = new Map<string, string>();
      for (const src of sources) {
        const originPattern = originPatternOf(src);
        if (originPattern && !(await hasAccess(src))) found.set(originPattern, new URL(src).hostname);
      }
      return [...found].map(([originPattern, hostname]) => ({ originPattern, hostname }));
    },

    async startPicking(mode) {
      const tab = await activeTab();
      if (tab?.id === undefined) throw new Error('No tab is open.');
      if (target && target.tabId !== tab.id) {
        await stopEverywhere(false);
        target = null;
      }
      const t = await ensureTarget();
      picking = true;
      // Before anything is picked, every frame listens; afterwards only the one in use.
      const frames = await inject(t.tabId);
      const current = await send(t.tabId, t.frameId, 'startPicking', { mode });
      const others = frames.filter((f) => f !== t.frameId);
      if (!current.pattern) {
        await Promise.all(others.map((f) => send(t.tabId, f, 'startPicking', { mode }).catch(() => null)));
      }
      return current;
    },
    async stopPicking(opts) {
      picking = false;
      await stopEverywhere(opts?.keepOutlines ?? false);
    },
    addCompanion: (fieldId, kind) => change('addCompanion', { fieldId, kind }),
    removeField: (fieldId) => change('removeField', { fieldId }),
    renameField: (fieldId, name) => change('renameField', { fieldId, name }),
    undoPick: () => change('undoPick'),
    resetPick: () => change('resetPick'),

    async findNext(pattern) {
      const t = await ensureTarget();
      return send(t.tabId, t.frameId, 'findNext', { pattern });
    },
    async showNext(spec) {
      const t = await ensureTarget();
      await send(t.tabId, t.frameId, 'showNext', { spec });
    },

    async navigate(url) {
      const tab = await activeTab();
      if (tab?.id === undefined) throw new Error('No tab is open.');
      const tabId = tab.id;
      target = null;
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => finish(() => reject(new Error('The page took too long to load.'))), 60_000);
        let started = false;
        const onUpdated = (id: number, info: { status?: string }) => {
          if (id !== tabId) return;
          if (info.status === 'loading') started = true;
          if (info.status === 'complete' && started) finish(resolve);
        };
        const finish = (then: () => void) => {
          clearTimeout(timer);
          browser.tabs.onUpdated.removeListener(onUpdated);
          then();
        };
        browser.tabs.onUpdated.addListener(onUpdated);
        browser.tabs.update(tabId, { url }).catch((e) => finish(() => reject(e)));
      });
      await sleep(50);
    },

    async driver() {
      const tab = await activeTab();
      if (tab?.id === undefined) throw new Error('No tab is open.');
      picking = false;
      target = null;
      return createDriver(tab.id);
    },

    on(event, cb) {
      listeners[event].add(cb);
      return () => void listeners[event].delete(cb);
    },
  };
}
