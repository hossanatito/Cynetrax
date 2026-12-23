import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { JSDOM } from 'jsdom';
import { expected, pageRows, withOrigin } from '../fixtures/expected.mjs';
import { respond, startServer, type FixtureServer } from '../fixtures/server.mjs';

const dom = (url: string, cookie = '') => new JSDOM(respond({ url, cookie }).body).window.document;
const count = (url: string, selector: string) => dom(url).querySelectorAll(selector).length;

describe('fixture data', () => {
  it('has the sizes the PRD names', () => {
    const size = (s: { count: number; pages: number }) => [s.count, s.pages];
    expect(size(expected.quotes)).toEqual([100, 10]);
    expect(size(expected.countries)).toEqual([250, 1]);
    expect(size(expected.hockey)).toEqual([582, 24]);
    expect(size(expected.books)).toEqual([1000, 50]);
    expect(expected.wsPagination.pages).toBe(17);
    expect(expected.emails.count).toBe(30);
    expect(new Set(expected.emails.addresses).size).toBe(29);
    expect(size(expected.blog)).toEqual([40, 5]);
  });

  it('repeats rows only where a site is meant to', () => {
    for (const [name, site] of Object.entries(expected)) {
      const unique = new Set(site.rows.map((row) => JSON.stringify(row))).size;
      expect([name, unique]).toEqual([name, name === 'edgeDuplicates' ? 25 : site.count]);
    }
  });

  it('keeps the awkward values', () => {
    expect(expected.quotes.rows.filter((q) => q.tags?.length === 0)).toHaveLength(1);
    expect(expected.countries.rows.map((c) => c.area)).toEqual(expect.arrayContaining(['468.0', '1.4E7']));
    expect(expected.hockey.rows.some((t) => t.otLosses === '')).toBe(true);
    expect(expected.blog.rows.some((p) => p.date === '')).toBe(true);
  });

  it('turns paths into full addresses', () => {
    expect(withOrigin(pageRows(expected.books, 2), 'http://localhost:1')[0]?.link).toMatch(/^http:\/\/localhost:1\/books\/catalogue\/.+\/index\.html$/);
  });
});

describe('fixture pages', () => {
  it('shows a full page, a short last page, and no Next at the end', () => {
    expect(count('/quotes/', 'div.quote')).toBe(10);
    expect(count('/quotes/page/9/', 'li.next')).toBe(1);
    expect(count('/quotes/page/10/', 'li.next')).toBe(0);
    expect(count('/hockey/?page_num=24', 'tr.team')).toBe(582 % 25);
    expect(count('/books/catalogue/page-50.html', 'li.next')).toBe(0);
  });

  it('leaves script-built lists out of the HTML', () => {
    expect(count('/quotes/js/', 'div.quote')).toBe(0);
    expect(count('/oscars/', 'tr.film')).toBe(0);
  });

  it('windows the page numbers and disables the last arrow', () => {
    const labels = (n: number) => [...dom(`/ws/pagination?page=${n}`).querySelectorAll('.page-link')].map((el) => el.textContent).join(' ');
    expect(labels(1)).toBe('‹ 1 2 3 4 5 6 7 8 9 10 ... 16 17 ›');
    expect(labels(9)).toBe('‹ 1 2 ... 6 7 8 9 10 11 12 ... 16 17 ›');
    expect(dom('/ws/pagination?page=17').querySelector('.pagination > li:last-child > span')?.textContent).toBe('›');
  });

  it('interrupts page 3 until the cookie is set', () => {
    expect(respond({ url: '/edge/captcha/?p=3' }).status).toBe(403);
    expect(respond({ url: '/edge/login/?p=3' }).headers?.Location).toContain('/edge/login/signin');
    const failed = respond({ url: '/edge/error/?p=3' });
    expect(failed.status).toBe(503);
    expect(failed.headers?.['Set-Cookie']).toContain('edge_error=1');
    for (const name of ['captcha', 'login', 'error']) {
      expect(dom(`/edge/${name}/?p=3`, `edge_${name}=1`).querySelectorAll('.entry')).toHaveLength(10);
    }
  });

  it('puts the cross-site frame on the other name for this machine', () => {
    const src = (host: string) => respond({ url: '/edge/frame-cross', host }).body.match(/<iframe src="([^"]+)"/)?.[1];
    expect(src('127.0.0.1:99')).toBe('http://localhost:99/edge/frame-list');
    expect(src('localhost:99')).toBe('http://127.0.0.1:99/edge/frame-list');
  });

  it('lets ?delay replace the wait of XHR answers only', () => {
    expect(respond({ url: '/oscars/?ajax=true&year=2015' }).delay).toBe(1000);
    expect(respond({ url: '/oscars/?ajax=true&year=2015&delay=5' }).delay).toBe(5);
    expect(respond({ url: '/oscars/?delay=5' }).delay).toBe(0);
  });
});

describe('fixture server', () => {
  let server: FixtureServer;
  beforeAll(async () => { server = await startServer(); });
  afterAll(() => server.close());

  it.each(Object.entries(expected))('serves %s without caching', async (_name, site) => {
    const res = await fetch(server.url + site.path);
    expect([res.status, res.headers.get('cache-control')]).toEqual([200, 'no-store']);
  });

  it('answers 404 for unknown pages', async () => {
    expect((await fetch(`${server.url}/nothing-here`)).status).toBe(404);
  });
});
