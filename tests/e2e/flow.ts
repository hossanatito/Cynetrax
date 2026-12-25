/** The user's path through the panel, in test form. */
import { type TestBrowser, until } from './browsers';

/** `want` answers the question a click on link text asks: 1 text, 2 link address, 3 both. */
export type Pick = [selector: string, n?: number, want?: 1 | 2 | 3];

export interface Run {
  status: string;
  stopReason?: string;
  pauseReason?: string;
  message?: string;
  rowCount: number;
  uniqueRowCount: number;
  fields: string[];
  names: string[];
  next: string;
}

export interface Limits {
  pages?: number;
  rows?: number;
  from?: number;
  to?: number;
  delay?: [number, number];
}

const SET_VALUE = `
  const el = [...document.querySelectorAll('[data-testid="' + arg.id + '"]')].find((e) => e.offsetParent);
  if (!el) return false;
  const proto = el instanceof HTMLSelectElement ? HTMLSelectElement : HTMLInputElement;
  Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(el, arg.value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  el.focus(); el.blur();
  return true;`;

const DB = `
  const db = await new Promise((ok, no) => {
    const r = indexedDB.open('cynetrax'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
  });
  const all = (store) => new Promise((ok, no) => {
    const r = db.transaction(store).objectStore(store).getAll(); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
  });
  const runs = (await all('runs')).sort((a, b) => a.createdAt - b.createdAt);
  const run = runs.filter((r) => !(arg?.older ?? []).includes(r.id)).at(-1);`;

export class Flow {
  /** Runs that were there before the one being tested. */
  private older: string[] = [];
  constructor(
    readonly b: TestBrowser,
    readonly origin: string,
  ) {}

  async open(path: string): Promise<void> {
    await this.b.reopen(this.origin + path);
    await this.has('tab-extract');
  }

  has(id: string, ms?: number): Promise<true> {
    return until(
      `"${id}" in the panel`,
      () => this.b.panel.eval<true>(`return [...document.querySelectorAll('[data-testid="' + arg + '"]')].some((e) => e.offsetParent)`, id),
      ms,
    ).catch(async (e) => {
      throw new Error(`${e.message}\nThe panel shows: ${await this.b.panel.eval<string>('return document.body.innerText.slice(0, 1500)')}`);
    });
  }

  async tap(id: string, n = 0): Promise<void> {
    await this.has(id);
    await until(`"${id}" to be enabled`, () =>
      this.b.panel.eval<boolean>(
        `const el = [...document.querySelectorAll('[data-testid="' + arg.id + '"]')].filter((e) => e.offsetParent)[arg.n];
         if (!el || el.disabled) return false; el.click(); return true;`,
        { id, n },
      ),
    );
  }

  async fill(id: string, value: string | number): Promise<void> {
    await this.has(id);
    await this.b.panel.eval(SET_VALUE, { id, value: String(value) });
  }

  text(id: string): Promise<string> {
    return this.b.panel.eval(`return [...document.querySelectorAll('[data-testid="' + arg + '"]')].find((e) => e.offsetParent)?.innerText ?? ''`, id);
  }

  count(id: 'item-count' | 'row-count'): Promise<number> {
    return this.b.panel.eval(
      `return Number([...document.querySelectorAll('[data-testid="' + arg + '"]')].find((e) => e.offsetParent)?.dataset.count ?? -1)`,
      id,
    );
  }

  fieldIds(): Promise<string[]> {
    return this.b.panel.eval(
      `return [...document.querySelectorAll('[data-testid="columns"] [data-testid^="field-name-"]')].map((e) => e.dataset.testid.slice(11))`,
    );
  }

  /** Click each target; waits until the panel shows one more column (or `items`). */
  async pick(picks: Pick[], frame?: string): Promise<void> {
    await this.tap('start-picking');
    await this.has('cancel-picking');
    for (const [selector, n = 0, want = 1] of picks) {
      const before = (await this.fieldIds()).length;
      await this.b.page.click(selector, n, frame);
      await this.answer(want, frame, before);
      await until(`a column for ${selector}`, async () => (await this.fieldIds()).length > before, 5000).catch(async (e) => {
        throw new Error(`${e.message}\nThe panel shows: ${await this.b.panel.eval<string>('return document.body.innerText.slice(0, 1200)')}`);
      });
    }
  }

  /** Whether the page asks what to collect from a link, in the page or in the frame. */
  asking(frame?: string): Promise<boolean> {
    return this.b.page.eval(
      `const doc = arg ? document.querySelector(arg)?.contentDocument : document;
       return !!doc?.querySelector('cynetrax-overlay[data-asking]');`,
      frame ?? null,
    );
  }

  /** After a click: answers the link question if one comes, before the column does. */
  async answer(want: 1 | 2 | 3, frame: string | undefined, before: number): Promise<void> {
    const asked = await until(
      'the click to be taken',
      async () => ((await this.asking(frame)) ? 'asked' : (await this.fieldIds()).length > before ? 'picked' : null),
      5000,
    ).catch(() => null);
    if (asked === 'asked') await this.b.page.key(String(want), frame);
  }

  async companion(index: number, kind: 'link' | 'image' | 'email'): Promise<void> {
    const ids = await this.fieldIds();
    await this.tap(`companion-${ids[index]}-${kind}`);
    await until('the added column', async () => (await this.fieldIds()).length > ids.length);
  }

  /** From the picks to a started run. */
  async start(next: 'best' | 'none' | 'scroll' = 'best', limits: Limits = {}): Promise<void> {
    await this.tap('done-picking');
    await this.has('next-candidate');
    if (next !== 'best') {
      // Already among the suggestions: then there is no separate button.
      const words = next === 'scroll' ? 'scroll' : 'only this page|no more';
      const n = await this.b.panel.eval<number>(
        `return [...document.querySelectorAll('[data-testid="next-candidate"]')].findIndex((e) => new RegExp(arg, 'i').test(e.innerText))`,
        words,
      );
      await (n >= 0 ? this.tap('next-candidate', n) : this.tap(`next-${next}`));
      await new Promise((r) => setTimeout(r, 200));
    }
    if (limits.pages) await this.fill('limit-pages', limits.pages);
    if (limits.rows) await this.fill('limit-rows', limits.rows);
    if (limits.from) await this.fill('range-from', limits.from);
    if (limits.to) await this.fill('range-to', limits.to);
    {
      const [min, max] = limits.delay ?? [0, 0];
      const shown = await this.b.panel.eval<boolean>(`return !!document.querySelector('[data-testid="delay-min"]')?.offsetParent`);
      if (shown) {
        await this.fill('delay-min', min);
        await this.fill('delay-max', max);
      }
    }
    await this.newRun();
    await this.tap('start-run');
  }

  /** From here on, only a run that does not exist yet counts. */
  async newRun(): Promise<void> {
    this.older = await this.b.panel.eval<string[]>(`${DB} return runs.map((r) => r.id);`);
  }

  /** The newest run; undefined until the one just started is stored. */
  run(): Promise<Run> {
    return this.b.panel.eval(`${DB}
      return run && { status: run.status, stopReason: run.stopReason, pauseReason: run.pauseReason, message: run.message,
        rowCount: run.rowCount, uniqueRowCount: run.uniqueRowCount, fields: run.pattern.fields.map((f) => f.id),
        names: run.columns.map((c) => c.name), next: run.next.type };`, { older: this.older });
  }

  /** Values of the newest run, one list per row in column order, repeated values joined. */
  rows(): Promise<string[][]> {
    return this.b.panel.eval(`${DB}
      const ids = run.pattern.fields.map((f) => f.id);
      return (await all('rows')).filter((r) => r.runId === run.id).sort((a, b) => a.seq - b.seq)
        .map((r) => ids.map((id) => (r.cells[id] ?? []).join(', ')));`, { older: this.older });
  }

  pages(): Promise<number[]> {
    return this.b.panel.eval(`${DB}
      return [...new Set((await all('rows')).filter((r) => r.runId === run.id).map((r) => r.pageNumber))];`, { older: this.older });
  }

  async finished(ms = 90_000): Promise<Run> {
    await until('the run to end', async () => ['done', 'paused'].includes((await this.run())?.status), ms);
    const run = await this.run();
    await this.has(run.status === 'done' ? 'stop-reason' : 'paused', 5000);
    return run;
  }
}
