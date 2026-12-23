/** Every test site: what a user clicks, and the rows that must come out. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { expected, withOrigin, type ExpectedRow, type ExpectedSite } from '../fixtures/expected.mjs';
import { startServer } from '../fixtures/server.mjs';
import { type BrowserName, type TestBrowser, launch } from './browsers';
import { Flow, type Limits, type Pick } from './flow';

export interface SiteCase {
  name: string;
  site: ExpectedSite;
  /** One pick per column, in the order of `columns`. */
  picks: Pick[];
  /** Link and image addresses added to a picked column. */
  companions?: [index: number, kind: 'link' | 'image'][];
  columns: string[];
  next?: 'best' | 'none' | 'scroll';
  /** What the best guess must be. */
  type: string;
  stop: string;
  frame?: string;
  limits?: Limits;
  rows?: ExpectedRow[];
}

export const CASES: SiteCase[] = [
  {
    name: 'Quotes to Scrape', site: expected.quotes, type: 'next', stop: 'no-next',
    picks: [['.quote .text'], ['.quote .author'], ['.quote .tag']],
    companions: [], columns: ['text', 'author', 'tags'],
  },
  {
    name: 'Quotes, script version', site: expected.quotesJs, type: 'next', stop: 'no-next',
    picks: [['.quote .text'], ['.quote .author'], ['.quote .tag']], columns: ['text', 'author', 'tags'],
  },
  {
    name: 'Countries', site: expected.countries, type: 'none', stop: 'single-page',
    picks: [['.country-name'], ['.country-capital'], ['.country-population'], ['.country-area']],
    columns: ['name', 'capital', 'population', 'area'],
  },
  {
    name: 'Countries, one row', site: expected.countriesFlat, type: 'none', stop: 'single-page',
    picks: [['.country-name'], ['.country-capital'], ['.country-population'], ['.country-area']],
    columns: ['name', 'capital', 'population', 'area'],
  },
  {
    name: 'Hockey teams', site: expected.hockey, type: 'next', stop: 'no-next',
    picks: [['tr.team .name'], ['tr.team .year'], ['tr.team .wins'], ['tr.team .losses'], ['tr.team .pct'], ['tr.team .diff']],
    columns: ['name', 'year', 'wins', 'losses', 'pct', 'diff'],
  },
  {
    name: 'Books to Scrape', site: expected.books, type: 'next', stop: 'no-next',
    picks: [['.product_pod h3 a'], ['.product_pod img'], ['.product_pod .price_color']],
    companions: [[0, 'link']], columns: ['title', 'link', 'image', 'price'],
  },
  {
    name: 'Web Scraper pagination', site: expected.wsPagination, type: 'next', stop: 'no-next',
    picks: [['a.title'], ['h4.price'], ['p.description']], columns: ['title', 'price', 'description'],
  },
  {
    name: 'Web Scraper load more', site: expected.wsLoadMore, type: 'loadmore', stop: 'no-next',
    picks: [['a.title'], ['h4.price']], columns: ['title', 'price'],
  },
  {
    name: 'Web Scraper scroll', site: expected.wsScroll, type: 'scroll', stop: 'nothing-added',
    picks: [['a.title'], ['h4.price']], columns: ['title', 'price'],
  },
  {
    name: 'Next.js blog', site: expected.blog, type: 'next', stop: 'no-next',
    picks: [['article h2'], ['article p'], ['article time']], columns: ['title', 'excerpt', 'date'],
  },
  {
    name: 'Numbers that never change the address', site: expected.inplace, type: 'numbered', stop: 'no-next',
    picks: [['.notes li > *', 0], ['.notes li > *', 1]], columns: ['title', 'note'],
  },
];

const ENTRY: Pick[] = [['.entry .title'], ['.entry .note']];
const TITLE_NOTE = ['title', 'note'];

/** Awkward pages: odd endings, late or recycled items, frames, adverts. */
export const EDGE_CASES: SiteCase[] = [
  {
    name: 'load more that stops adding', site: expected.wsLoadMoreStuck, type: 'loadmore', stop: 'nothing-added',
    picks: [['a.title'], ['h4.price']], columns: ['title', 'price'],
  },
  {
    name: 'list that only keeps visible rows', site: expected.wsScrollVirtual, type: 'scroll', stop: 'nothing-added', next: 'scroll',
    picks: [['.vlist a'], ['.vlist .price']], columns: ['name', 'price'],
  },
  {
    name: 'emails', site: expected.emails, type: 'none', stop: 'single-page',
    picks: [['.person-name'], ['.person-contact a']], columns: ['name', 'email'],
  },
  { name: 'Next that loops to page 1', site: expected.edgeLoop, type: 'next', stop: 'same-items', picks: ENTRY, columns: TITLE_NOTE },
  { name: 'Next that repeats the last page', site: expected.edgeSame, type: 'next', stop: 'same-items', picks: ENTRY, columns: TITLE_NOTE },
  { name: 'repeated rows', site: expected.edgeDuplicates, type: 'next', stop: 'no-next', picks: ENTRY, columns: TITLE_NOTE },
  {
    name: 'list in a frame', site: expected.edgeFrameSame, type: 'none', stop: 'single-page', frame: 'iframe',
    picks: ENTRY, columns: TITLE_NOTE,
  },
  {
    name: 'adverts in the list', site: expected.edgeAds, type: 'none', stop: 'single-page',
    picks: [['.item .title'], ['.item .note']], columns: TITLE_NOTE,
  },
  {
    name: 'utility classes only', site: expected.edgeTailwind, type: 'none', stop: 'single-page',
    picks: [['.grid h3 a'], ['.grid img']], columns: ['title', 'image'],
  },
];

export function siteTests(name: BrowserName, cases = CASES): void {
  describe(`${name}: test sites`, () => {
    let b: TestBrowser;
    let server: Awaited<ReturnType<typeof startServer>>;
    beforeAll(async () => {
      server = await startServer(0);
      b = await launch(name);
    });
    afterAll(async () => {
      await b?.quit();
      await server?.close();
    });

    for (const c of cases) {
      it(c.name, async () => {
        const flow = new Flow(b, server.url.replace(/\/$/, ''));
        await flow.open(c.site.path);
        await flow.pick(c.picks, c.frame);
        for (const [i, kind] of c.companions ?? []) await flow.companion(i, kind);
        await flow.start(c.next, c.limits);
        const run = await flow.finished();
        expect({ status: run.status, stop: run.stopReason, message: run.message }).toMatchObject({ status: 'done', stop: c.stop });
        expect(run.next).toBe(c.type);
        const want = withOrigin(c.rows ?? c.site.rows, server.url).map((r) =>
          c.columns.map((k) => (Array.isArray(r[k]) ? (r[k] as string[]).join(', ') : (r[k] as string))),
        );
        const got = await flow.rows();
        expect(got.length).toBe(want.length);
        expect(got).toEqual(want);
      });
    }
  });
}
