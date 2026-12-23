import { createRunController } from '@/core/runner';
import type { RunControllerDeps } from '@/core/runner';
import { DriverError } from '@/shared/contracts';
import type { PageDriver, PageRead, RunStore } from '@/shared/contracts';
import { hashString } from '@/shared/types';
import type { NextState, NextType, RawRow, RunConfig } from '@/shared/types';

export const ROOT = 'https://shop.test/list';

export function row(name: string): RawRow {
  const cells = { f1: [name] };
  return { key: hashString(JSON.stringify(cells)), cells };
}

export const names = (rows: readonly { cells: Record<string, string[]> }[]) => rows.map((r) => r.cells.f1?.[0]);

/** Pages of unique items: "p1-1", "p1-2", ... */
export const makePages = (pages: number, perPage: number) =>
  Array.from({ length: pages }, (_, p) => Array.from({ length: perPage }, (_, i) => `p${p + 1}-${i + 1}`));

export interface SiteOptions {
  type: NextType;
  /** Items per page, or per batch for lists. */
  pages: string[][];
  /** Pages have their own address (?page=2). */
  urls?: boolean;
  /** Give the next control an href and mark it in-place or not. */
  nextState?: (page: number, usual: NextState) => NextState;
  /** pageUrl() can work out addresses. */
  numberedUrls?: boolean;
  /** The next control never goes away, and clicking it changes nothing. */
  endless?: boolean;
  /** From the bare address, Next first leads to page 1 again, as "?page=1". */
  secondAddress?: boolean;
}

/** A website in one tab. State lives in the tab, as in a real browser. */
export class FakeSite {
  page = 1;
  /** Items a list has handed out since the document loaded. */
  private taken = 0;
  private loaded = false;
  /** On "?page=1" instead of the bare address. */
  private full = false;
  calls: string[] = [];
  /** Runs before every driver call; throw or return a promise to interfere. */
  before: (call: number, name: string) => void | Promise<void> = () => {};

  constructor(public options: SiteOptions) {}

  private get isList() {
    return this.options.type === 'loadmore' || this.options.type === 'scroll';
  }

  url(page = this.page) {
    if (this.options.secondAddress && page === 1 && this.full) return `${ROOT}?page=1`;
    return this.options.urls && page > 1 ? `${ROOT}?page=${page}` : ROOT;
  }

  closeTab() {
    this.loaded = false;
    this.page = 1;
    this.taken = 0;
  }

  private async enter(name: string) {
    this.calls.push(name);
    await this.before(this.calls.length, name);
    if (!this.loaded && !name.startsWith('open')) throw new DriverError('tab-closed');
  }

  driver: PageDriver = {
    open: async (url) => {
      await this.enter(`open ${url}`);
      if (url === null) {
        if (!this.loaded) throw new DriverError('tab-closed');
        return;
      }
      this.loaded = true;
      this.taken = 0;
      this.full = url.includes('?page=');
      this.page = this.options.urls ? Number(new URL(url).searchParams.get('page') ?? 1) : 1;
    },
    read: async (_pattern, mode): Promise<PageRead> => {
      await this.enter(`read ${mode}`);
      const all = this.isList
        ? this.options.pages.slice(0, this.page).flat()
        : (this.options.pages[this.page - 1] ?? []);
      const items = mode === 'new' ? all.slice(this.taken) : all;
      if (mode === 'new') this.taken = all.length;
      return { url: this.url(), title: 'Shop', rows: items.map(row) };
    },
    nextState: async () => {
      await this.enter('nextState');
      const more = this.page < this.options.pages.length || this.options.endless || this.options.type === 'scroll';
      const usual: NextState = this.options.urls
        ? { status: more ? 'ready' : 'missing', href: this.options.secondAddress && !this.full ? `${ROOT}?page=1` : this.url(this.page + 1), inPlace: false }
        : { status: more ? 'ready' : 'missing', inPlace: true };
      return this.options.nextState?.(this.page, usual) ?? usual;
    },
    advance: async () => {
      await this.enter('advance');
      if (this.options.secondAddress && !this.full) {
        this.full = true;
        return { changed: false, added: 0 };
      }
      if (this.page >= this.options.pages.length) return { changed: false, added: 0 };
      this.page += 1;
      return { changed: true, added: this.isList ? this.options.pages[this.page - 1]!.length : 0 };
    },
    pageUrl: async (_next, n) => {
      await this.enter('pageUrl');
      return this.options.numberedUrls ? this.url(n) : null;
    },
  };
}

export function config(type: NextType, extra: Partial<RunConfig> = {}): RunConfig {
  return {
    startUrl: ROOT,
    pattern: {
      item: { selectors: ['.item'], exclude: [] },
      fields: [{ id: 'f1', name: 'Name', kind: 'text', locators: ['.name'] }],
    },
    next: { type, locators: type === 'scroll' || type === 'none' ? [] : ['.next'] },
    limits: {},
    delay: { minMs: 1000, maxMs: 3000 },
    ...extra,
  };
}

/** A clock that jumps ahead instead of waiting. */
export class FakeClock {
  time = 1_000_000;
  slept: number[] = [];
  now = () => this.time;
  sleep = async (ms: number) => {
    this.slept.push(ms);
    this.time += ms;
  };
}

export function controller(site: FakeSite, store: RunStore, clock: FakeClock, extra: Partial<RunControllerDeps> = {}) {
  return createRunController({
    driver: async () => site.driver,
    store,
    sleep: clock.sleep,
    now: clock.now,
    random: () => 0.5,
    ...extra,
  });
}
