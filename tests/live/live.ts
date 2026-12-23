/**
 * The PRD's public test sites. The rows to expect come from the sites
 * themselves, read a second way: each page fetched and parsed without a browser.
 * Run with `npm run test:live`. Needs a connection; be gentle with the sites.
 */
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { JSDOM } from 'jsdom';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type BrowserName, type TestBrowser, launch, until } from '../e2e/browsers';
import { Flow, type Limits, type Pick } from '../e2e/flow';

const clean = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();
const text = (sel: string) => (el: Element) => [...el.querySelectorAll(sel)].map((e) => clean(e.textContent)).join(', ');
const attr = (sel: string, name: 'href' | 'src') => (el: Element) =>
  (el.querySelector(sel) as unknown as Record<string, string> | null)?.[name] ?? '';

type Read = (el: Element) => string;

/** With curl, which also works behind a proxy. */
async function download(url: string): Promise<string> {
  const { stdout } = await promisify(execFile)('curl', ['-sSf', '-m', '30', '--retry', '2', url], { maxBuffer: 1e8 });
  return stdout;
}

const page = async (url: string): Promise<Document> => new JSDOM(await download(url), { url }).window.document;

async function rowsOf(urls: string[], item: string, columns: Read[]): Promise<string[][]> {
  const docs: Document[] = [];
  for (let i = 0; i < urls.length; i += 5) docs.push(...(await Promise.all(urls.slice(i, i + 5).map(page))));
  return docs.flatMap((d) => [...d.querySelectorAll(item)].map((el) => columns.map((read) => read(el))));
}

const range = (n: number, url: (i: number) => string) => Array.from({ length: n }, (_, i) => url(i + 1));

interface LiveCase {
  name: string;
  url: string;
  picks: Pick[];
  companions?: [number, 'link' | 'image'][];
  type: string;
  stop: string;
  limits?: Limits;
  want?: () => Promise<string[][]>;
  check?: (rows: string[][]) => void;
}

const WS: Pick[] = [['.test-sites-card .card-title a'], ['.test-sites-card [itemprop=price]']];
const wsRows = () =>
  rowsOf(range(17, (i) => `https://webscraper.io/test-sites/pagination?page=${i}`), '.test-sites-card', [
    text('.card-title a'), text('[itemprop=price]'),
  ]);

const CASES: LiveCase[] = [
  {
    name: 'Quotes to Scrape', url: 'https://quotes.toscrape.com/', type: 'next', stop: 'no-next',
    picks: [['.quote .text'], ['.quote .author'], ['.quote a[href^="/author"]'], ['.quote .tag']], companions: [[2, 'link']],
    want: () =>
      rowsOf(range(10, (i) => `https://quotes.toscrape.com/page/${i}/`), '.quote', [
        text('.text'), text('.author'), text('a[href^="/author"]'), attr('a[href^="/author"]', 'href'), text('.tag'),
      ]),
  },
  {
    name: 'Quotes, script version', url: 'https://quotes.toscrape.com/js/', type: 'next', stop: 'no-next',
    picks: [['.quote .text'], ['.quote .author'], ['.quote .tag']],
    want: () => rowsOf(range(10, (i) => `https://quotes.toscrape.com/page/${i}/`), '.quote', [text('.text'), text('.author'), text('.tag')]),
  },
  {
    name: 'Countries', url: 'https://www.scrapethissite.com/pages/simple/', type: 'none', stop: 'single-page',
    picks: [['.country-name'], ['.country-capital'], ['.country-population'], ['.country-area']],
    want: () =>
      rowsOf(['https://www.scrapethissite.com/pages/simple/'], '.country', [
        text('.country-name'), text('.country-capital'), text('.country-population'), text('.country-area'),
      ]),
  },
  {
    name: 'Hockey teams', url: 'https://www.scrapethissite.com/pages/forms/', type: 'next', stop: 'no-next',
    picks: [['tr.team .name'], ['tr.team .year'], ['tr.team .wins'], ['tr.team .pct']],
    want: () =>
      rowsOf(range(24, (i) => `https://www.scrapethissite.com/pages/forms/?page_num=${i}`), 'tr.team', [
        text('.name'), text('.year'), text('.wins'), text('.pct'),
      ]),
  },
  {
    name: 'Books to Scrape', url: 'https://books.toscrape.com/', type: 'next', stop: 'no-next',
    picks: [['.product_pod h3 a'], ['.product_pod img'], ['.product_pod .price_color']], companions: [[0, 'link']],
    want: () =>
      rowsOf(range(50, (i) => `https://books.toscrape.com/catalogue/page-${i}.html`), '.product_pod', [
        text('h3 a'), attr('h3 a', 'href'), attr('img', 'src'), text('.price_color'),
      ]),
  },
  { name: 'Web Scraper pagination', url: 'https://webscraper.io/test-sites/pagination', type: 'next', stop: 'no-next', picks: WS, want: wsRows },
  { name: 'Web Scraper load more', url: 'https://webscraper.io/test-sites/load-more', type: 'loadmore', stop: 'no-next', picks: WS, want: wsRows },
  { name: 'Web Scraper scroll', url: 'https://webscraper.io/test-sites/scroll', type: 'scroll', stop: 'nothing-added', picks: WS, want: wsRows },
];

export function liveTests(name: BrowserName): void {
  describe(`${name}: live sites`, () => {
    let b: TestBrowser;
    beforeAll(async () => {
      b = await launch(name);
    });
    afterAll(() => b?.quit());

    for (const c of CASES) {
      it(c.name, async () => {
        const flow = new Flow(b, '');
        await flow.open(c.url);
        await flow.pick(c.picks);
        for (const [i, kind] of c.companions ?? []) await flow.companion(i, kind);
        await flow.start('best', c.limits);
        const [run, want] = await Promise.all([flow.finished(280_000), c.want!()]);
        const got = await flow.rows();
        expect({ status: run.status, stop: run.stopReason, message: run.message, rows: got.length, next: run.next }).toMatchObject({
          status: 'done', stop: c.stop, rows: want.length, next: c.type,
        });
        expect(got).toEqual(want);
      });
    }

    it('Oscar winning films', async () => {
      const flow = new Flow(b, '');
      await flow.open('https://www.scrapethissite.com/pages/ajax-javascript/');
      await b.page.click('.year-link', 1);
      await until('films', () => b.page.eval<boolean>(`return document.querySelectorAll('tr.film').length > 0`));
      await flow.pick([['tr.film .film-title'], ['tr.film .film-nominations'], ['tr.film .film-awards']]);
      await flow.start('none');
      const run = await flow.finished();
      expect(run.stopReason).toBe('single-page');
      const films = JSON.parse(await download('https://www.scrapethissite.com/pages/ajax-javascript/?ajax=true&year=2014')) as {
        title: string;
        nominations: number;
        awards: number;
      }[];
      expect(await flow.rows()).toEqual(films.map((f) => [clean(f.title), String(f.nominations), String(f.awards)]));
    });
  });
}
