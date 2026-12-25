/** The script inside the web page. Injected again after every full page load. */
import { browser } from 'wxt/browser';
import { createPickSession, findItems, offersLinkChoice, readItems } from '@/core/matching';
import {
  ListTracker,
  addressOfPage,
  advanceInPage,
  describeControl,
  detectBlock,
  findNextCandidates,
  inScreenOrder,
  nextState,
  resolveControl,
  waitForItems,
} from '@/core/pagination';
import type { PickMode, PickSession, PickState, PickWant } from '@/shared/contracts';
import type { ExtractionPattern, NextSpec } from '@/shared/types';
import { Overlay, type OutlineKind } from '@/bridge/overlay';
import { Picker } from '@/bridge/picker';
import {
  type BlockKind,
  type CommandMessage,
  type CommandName,
  type CommandReply,
  type EventMessage,
  type PageCommands,
  isCommand,
} from '@/bridge/protocol';

type Handlers = {
  [K in CommandName]: (args: PageCommands[K][0]) => PageCommands[K][1] | Promise<PageCommands[K][1]>;
};

export default defineUnlistedScript(() => {
  const scope = globalThis as { __cynetrax?: boolean };
  if (scope.__cynetrax) return;
  scope.__cynetrax = true;
  main();
});

function main(): void {
  const instance = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  const frameUrl = window === window.top ? undefined : location.origin + location.pathname;
  const overlay = new Overlay();
  const picker = new Picker(
    overlay,
    onPick,
    () => {
      picker.stop();
      emit({ cynetrax: 'event', name: 'escape', data: null });
    },
    (el) => mode === 'pick' && offersLinkChoice(el, session?.matches().values.map((v) => v.el) ?? []),
  );
  let session: PickSession | null = null;
  let mode: PickMode = 'pick';
  let shownNext: NextSpec | null = null;
  let tracker: { id: string; list: ListTracker } | null = null;

  function emit(message: EventMessage): void {
    void browser.runtime.sendMessage(message).catch(() => {}); // panel closed
  }

  function getSession(): PickSession {
    return (session ??= createPickSession(document));
  }

  function withFrame(state: PickState): PickState {
    if (state.pattern && frameUrl) return { ...state, pattern: { ...state.pattern, frameUrl } };
    return state;
  }

  function outline(): void {
    const out: { el: Element; kind: OutlineKind }[] = [];
    if (session) {
      const { items, values } = session.matches();
      for (const el of items) if (el !== document.body) out.push({ el, kind: 'item' });
      for (const { el } of values) out.push({ el, kind: 'value' });
    }
    const control = shownNext && shownNext.type !== 'none' ? resolveControl(document, shownNext) : null;
    if (control) out.push({ el: control, kind: 'next' });
    overlay.setOutlines(out);
  }

  function changed(state: PickState): PickState {
    outline();
    return withFrame(state);
  }

  function onPick(el: Element, want?: PickWant): void {
    if (mode === 'next') {
      const items = session?.matches().items ?? [];
      const found = describeControl(el, document, items);
      if (found) {
        shownNext = found.spec;
        picker.stop();
      }
      outline();
      emit({ cynetrax: 'event', name: 'nextPicked', data: found });
      return;
    }
    const s = getSession();
    const state = mode === 'remove' ? s.remove(el) : mode === 'add' ? s.add(el) : s.pick(el, want);
    emit({ cynetrax: 'event', name: 'pick', data: changed(state) });
  }

  function trackerFor(pattern: ExtractionPattern): ListTracker {
    const id = JSON.stringify(pattern);
    if (tracker?.id !== id) tracker = { id, list: new ListTracker(() => inScreenOrder(readItems(document, pattern))) };
    return tracker.list;
  }

  /** What stands between the user and the page, if anything (never bypassed). */
  function block(itemCount: number): BlockKind | null {
    const found = detectBlock(document);
    if (found) return found;
    const nav = performance.getEntriesByType('navigation')[0] as
      | (PerformanceNavigationTiming & { responseStatus?: number })
      | undefined;
    const status = nav?.responseStatus ?? 200;
    return status >= 400 && itemCount === 0 ? 'error-page' : null;
  }

  const handlers: Handlers = {
    ping: () => ({ instance, url: location.href, ready: document.readyState !== 'loading' }),
    startPicking: (a) => {
      mode = a.mode;
      picker.start();
      return changed(getSession().state());
    },
    stopPicking: (a) => {
      picker.stop();
      if (!a.keepOutlines) overlay.clear();
      return null;
    },
    addCompanion: (a) => changed(getSession().addCompanion(a.fieldId, a.kind)),
    removeField: (a) => changed(getSession().removeField(a.fieldId)),
    renameField: (a) => changed(getSession().renameField(a.fieldId, a.name)),
    undoPick: () => changed(getSession().undo()),
    resetPick: () => {
      shownNext = null;
      return changed(getSession().reset());
    },
    crossFrames: () =>
      Array.from(document.querySelectorAll('iframe'))
        .filter((f) => f.getBoundingClientRect().width > 120 && f.getBoundingClientRect().height > 120)
        .map((f) => f.src)
        .filter((src) => /^https?:/.test(src) && new URL(src).origin !== location.origin),
    findNext: (a) => {
      const found = findNextCandidates(document, findItems(document, a.pattern));
      shownNext = found[0]?.spec ?? null;
      outline();
      return found;
    },
    showNext: (a) => {
      shownNext = a.spec;
      outline();
      const control = a.spec && a.spec.type !== 'none' ? resolveControl(document, a.spec) : null;
      control?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return null;
    },
    begin: () => {
      picker.stop();
      overlay.clear();
      tracker = null;
      return null;
    },
    waitForItems: async (a) => {
      const count = await waitForItems(document, trackerFor(a.pattern), { waitMs: a.waitMs });
      return { count, block: block(count) };
    },
    read: (a) => {
      const list = trackerFor(a.pattern);
      return { url: location.href, title: document.title, rows: a.mode === 'new' ? list.takeNew() : list.takeAll() };
    },
    keys: (a) => trackerFor(a.pattern).keys(),
    nextState: (a) => nextState(document, a.next),
    advance: (a) => {
      // A control that opens a new tab would leave the run behind.
      const control = resolveControl(document, a.next);
      const link = control?.closest('a') ?? control?.querySelector('a');
      if (link?.target && link.target !== '_self') link.target = '_self';
      return advanceInPage(document, a.next, trackerFor(a.pattern), { waitMs: a.waitMs });
    },
    pageUrl: (a) => addressOfPage(document, a.next, a.n),
    block: () => block(0),
  };

  async function run<K extends CommandName>(message: CommandMessage<K>): Promise<CommandReply<K>> {
    try {
      return { ok: true, value: await handlers[message.name](message.args) };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
  }

  browser.runtime.onMessage.addListener((message: unknown, _sender, reply: (r: unknown) => void) => {
    if (!isCommand(message)) return undefined;
    void run(message).then(reply);
    return true; // reply comes later
  });
}
