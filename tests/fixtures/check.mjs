// Walks every test site in headless Chromium and compares what is on screen with expected.mjs.
// Usage: node tests/fixtures/check.mjs [folder for screenshots]
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { chromium } from 'playwright';
import { expected as E, withOrigin } from './expected.mjs';
import { startServer } from './server.mjs';

const WORKERS = 8;
const shots = process.argv[2];
const server = await startServer();
const browser = await chromium.launch();

// A field is a selector, read as text; "sel@prop" reads a property; "sel*" reads every match as a list.
const PRODUCT = { title: '.title', link: '.title@href', price: '.price', description: '.description', reviews: '.review-count', image: 'img@src' };
const ENTRY = { title: '.title', note: '.note' };
const texts = (...names) => Object.fromEntries(names.map((n) => [n, `.${n}`]));

const read = (root, item, fields) => root.locator(item).evaluateAll((els, spec) => els.map((el) => Object.fromEntries(
  Object.entries(spec).map(([name, how]) => {
    const text = (n) => n.textContent.replace(/\s+/g, ' ').trim();
    if (how.endsWith('*')) return [name, [...el.querySelectorAll(how.slice(0, -1))].map(text)];
    const [selector, prop] = how.split('@');
    const node = selector ? el.querySelector(selector) : el;
    return [name, node ? (prop ? node[prop] : text(node)) : ''];
  }),
)), fields);

/** Follows `next` with real clicks until it is gone, reading each page. */
async function walk(page, item, fields, next, { limit = 100, inPlace = false } = {}) {
  const pages = [];
  for (;;) {
    await page.locator(item).first().waitFor({ state: 'attached' });
    pages.push(await read(page, item, fields));
    const control = page.locator(next);
    if (pages.length >= limit || !(await control.count())) return pages;
    const before = await page.locator(item).first().elementHandle();
    await control.first().click();
    if (inPlace) await page.waitForFunction((el) => !el.isConnected, before);
  }
}

const checks = [];
const check = (name, site, run) => checks.push({ name, site, run });
const equal = (actual, wanted, what = 'rows') => {
  if (isDeepStrictEqual(actual, wanted)) return;
  const i = Array.isArray(actual) && Array.isArray(wanted) ? wanted.findIndex((row, n) => !isDeepStrictEqual(row, actual[n])) : -1;
  throw new Error(`${what} differ (got ${actual?.length ?? actual}, wanted ${wanted?.length ?? wanted})${i >= 0 ? ` at ${i}:\n    got    ${JSON.stringify(actual[i])}\n    wanted ${JSON.stringify(wanted[i])}` : ''}`);
};

const paged = (name, item, fields, next, options) => check(name, E[name], async (page, site) => {
  const pages = await walk(page, item, fields, next, options);
  equal(pages.length, site.pages, 'page counts');
  equal(pages.flat(), site.want);
  return `${pages.length} pages`;
});
const single = (name, item, fields, prepare) => check(name, E[name], async (page, site) => {
  const root = (await prepare?.(page)) ?? page;
  await root.locator(item).first().waitFor({ state: 'attached' });
  equal(await read(root, item, fields), site.want);
});

paged('quotes', 'div.quote', { text: '.text', author: '.author', authorLink: 'a[href*="/author/"]@href', tags: '.tags a.tag*' }, 'li.next > a');
paged('quotesJs', 'div.quote', { text: '.text', author: '.author', tags: '.tags a.tag*' }, 'li.next > a');
const COUNTRY = { name: '.country-name', capital: '.country-capital', population: '.country-population', area: '.country-area' };
single('countries', '.row > .col-md-4.country', COUNTRY);
single('countriesFlat', '.row > .col-md-4.country', COUNTRY);
// From the bare address, Next leads to page 1 again (as on the real site).
E.hockey.path = '/hockey/?page_num=1';
paged('hockey', 'tr.team', { name: '.name', year: '.year', wins: '.wins', losses: '.losses', otLosses: '.ot-losses', pct: '.pct', gf: '.gf', ga: '.ga', diff: '.diff' }, 'a[aria-label="Next"]');
paged('books', 'article.product_pod', { title: 'h3 a', fullTitle: 'h3 a@title', link: 'h3 a@href', image: 'img@src', price: '.price_color', availability: '.availability' }, 'li.next > a');
paged('wsPagination', '.product-wrapper.card', PRODUCT, 'a[rel="next"]');
paged('blog', 'article', { title: 'h2', link: 'h2 a@href', excerpt: 'p', date: 'time' }, 'nav a:text-is("Next")', { inPlace: true });
paged('inplace', '.note', { title: '.note-title', note: '.note-text' }, '.pg-btn.active + .pg-btn', { inPlace: true });

check('blog, full reloads', E.blog, async (page, site) => {
  const rows = [];
  for (let n = 1; n <= site.pages; n++) {
    await page.goto(`${server.url}/blog?page=${n}`);
    rows.push(...await read(page, 'article', { title: 'h2', link: 'h2 a@href', excerpt: 'p', date: 'time' }));
  }
  equal(rows, site.want);
});
check('oscars', E.oscars, async (page, site) => {
  equal(await page.locator('tr.film').count(), 0, 'rows before a click');
  for (const [year, want] of Object.entries(site.rowsByYear)) {
    await page.click(`.year-link[id="${year}"]`);
    await page.locator('tr.film').first().waitFor();
    equal(await read(page, 'tr.film', { title: '.film-title', nominations: '.film-nominations', awards: '.film-awards', bestPicture: '.film-best-picture' }), want, year);
  }
});
for (const name of ['wsLoadMore', 'wsLoadMoreStuck']) {
  check(name, E[name], async (page, site) => {
    const more = page.locator('.ecomerce-items-scroll-more');
    const cards = page.locator('.product-wrapper');
    for (let have = site.perPage; have < site.count; have = await cards.count()) {
      await more.click();
      await page.waitForFunction((n) => document.querySelectorAll('.product-wrapper').length > n, have);
    }
    equal(await read(page, '.product-wrapper', PRODUCT), site.want);
    if (name === 'wsLoadMore') return void await more.waitFor({ state: 'hidden' });
    await more.click();
    await page.waitForTimeout(500);
    equal([await more.isVisible(), await cards.count()], [true, site.count], 'button and count after a useless click');
  });
}
check('wsScroll', E.wsScroll, async (page, site) => {
  for (let have = 0; have < site.count;) {
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForFunction((n) => document.querySelectorAll('.product-wrapper').length > n, have);
    have = await page.locator('.product-wrapper').count();
  }
  equal(await read(page, '.product-wrapper', PRODUCT), site.want);
});
check('wsScrollVirtual', E.wsScrollVirtual, async (page, site) => {
  const seen = new Map();
  const box = page.locator('.vlist');
  for (let top = 0; top <= site.count * 40; top += 400) {
    await box.evaluate((el, y) => new Promise((done) => { el.scrollTop = y; requestAnimationFrame(() => requestAnimationFrame(done)); }), top);
    const rows = await read(page, '.vrow', { sku: '.sku', name: '.name', link: '.name@href', city: '.city', price: '.price' });
    if (rows.length > 30) throw new Error(`${rows.length} rows in the page at once`);
    for (const row of rows) seen.set(row.sku, row);
  }
  equal([...seen.values()].sort((a, b) => a.sku.localeCompare(b.sku)), site.want);
});
check('emails', E.emails, async (page, site) => {
  const rows = await page.locator('.person').evaluateAll((els) => els.map((el) => {
    const link = el.querySelector('a[href^="mailto:"]');
    const found = link ? decodeURIComponent(new URL(link.href).pathname) : el.querySelector('.person-contact').textContent.match(/[\w.+-]+@[\w-]+\.\w+/)?.[0];
    return { name: el.querySelector('h3').textContent, role: el.querySelector('.person-role').textContent, email: found ?? '' };
  }));
  equal(rows, site.want);
});

for (const [name, field] of [['edgeDates', 'date'], ['edgeDatesDmy', 'date'], ['edgeDatesAmbiguous', 'date'], ['edgeDatesMixed', 'date'], ['edgePrices', 'price'], ['edgePricesCall', 'price'], ['edgePricesEu', 'price'], ['edgeFormulas', 'value'], ['edgeIds', 'code']]) {
  single(name, '.entry', texts('title', field));
}
paged('edgeDuplicates', '.entry', ENTRY, '.next a');
single('edgeSlow', '.entry', ENTRY);
single('edgeAds', '.item:not(.ad)', { ...ENTRY, link: '.title a@href' });
single('edgeTailwind', '.grid > div', { title: 'h3', link: 'h3 a@href', image: 'img@src', price: 'p', badge: 'span.inline-flex' });
single('edgeFrameSame', '.entry', ENTRY, (page) => page.frameLocator('iframe'));
single('edgeFrameCross', '.entry', ENTRY, async (page) => {
  const src = await page.locator('iframe').evaluate((f) => f.src);
  equal(new URL(src).hostname, 'localhost', 'frame host');
  return page.frameLocator('iframe');
});
check('edgeShrink', E.edgeShrink, async (page, site) => {
  equal(await read(page, '.entry', ENTRY), site.want);
  await page.goto(`${server.url}/edge/shrink?n=5`);
  equal(await read(page, '.entry', ENTRY), site.allRows.slice(0, 5));
});
check('edgeFlat', E.edgeFlat, async (page, site) => {
  equal(await page.locator('.results > h3').evaluateAll((els) => els.map((h) => {
    const row = { title: h.textContent, note: '', link: h.firstElementChild.href, price: '' };
    for (let n = h.nextElementSibling; n && n.tagName !== 'HR'; n = n.nextElementSibling) row[n.className === 'price' ? 'price' : 'note'] = n.textContent;
    return row;
  })), site.want);
});
check('edgeCanvas', E.edgeCanvas, async (page) => {
  const text = await page.locator('body').innerText();
  equal(E.edgeCanvas.drawn.filter((l) => text.includes(l)), [], 'canvas text in the page');
  equal(await page.locator('canvas').evaluate((c) => c.getContext('2d').getImageData(0, 0, c.width, c.height).data.some(Boolean)), true, 'ink');
});
check('edgeLoop', E.edgeLoop, async (page, site) => {
  const pages = await walk(page, '.entry', ENTRY, '.next a', { limit: site.pages + 1 });
  equal(pages.slice(0, -1).flat(), site.want);
  equal(pages.at(-1), pages[0], 'page after the last');
  equal(new URL(page.url()).search, '?p=1', 'address');
});
check('edgeSame', E.edgeSame, async (page, site) => {
  const pages = await walk(page, '.entry', ENTRY, '.next a', { limit: site.pages + 2 });
  equal(pages.slice(0, site.pages).flat(), site.want);
  equal([pages.at(-1), pages.at(-2)], [pages[site.pages - 1], pages[site.pages - 1]], 'repeated pages');
  equal(new URL(page.url()).search, `?p=${site.pages + 2}`, 'address');
});
for (const [name, fix] of [
  ['edgeCaptcha', async (page) => { equal(await page.locator('.g-recaptcha').count(), 1, 'challenge'); await page.click('button'); }],
  ['edgeLogin', async (page) => { equal(await page.locator('input[type=password]').count(), 1, 'password field'); await page.click('button'); }],
  ['edgeError', async (page) => { equal(await page.title(), '503 Service Unavailable', 'title'); await page.reload(); }],
]) {
  check(name, E[name], async (page, site) => {
    const rows = [];
    for (let n = 1; n < site.stopsAt; n++) {
      rows.push(...await read(page, '.entry', ENTRY));
      await page.click('.next a');
    }
    equal(await page.locator('.entry').count(), 0, 'rows on the interrupted page');
    await fix(page);
    await page.locator('.entry').first().waitFor();
    rows.push(...(await walk(page, '.entry', ENTRY, '.next a')).flat());
    equal(rows, site.want);
  });
}

const missing = Object.keys(E).filter((k) => !checks.some((c) => c.site === E[k]));
if (missing.length) throw new Error(`No check for ${missing.join(', ')}`);

const started = Date.now();
const failures = [];
const queue = [...checks].sort((a, b) => b.site.pages - a.site.pages);
await Promise.all(Array.from({ length: WORKERS }, async () => {
  for (let job; (job = queue.shift());) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    page.setDefaultTimeout(15_000);
    const problems = [];
    page.on('pageerror', (e) => problems.push(`script error: ${e.message}`));
    page.on('response', (res) => { if (res.status() === 404 || res.status() === 500) problems.push(`${res.status()} ${res.url()}`); });
    try {
      await page.goto(server.url + job.site.path);
      if (shots) await page.screenshot({ path: join(shots, `${job.name.replace(/\W+/g, '-')}.png`) });
      const note = await job.run(page, { ...job.site, want: withOrigin(job.site.rows, server.url) });
      if (problems.length) throw new Error(problems.join('\n    '));
      console.log(`ok    ${job.name}: ${job.site.count} rows${note ? `, ${note}` : ''}`);
    } catch (error) {
      failures.push(job.name);
      console.log(`FAIL  ${job.name}: ${error.message}`);
    }
    await context.close();
  }
}));
await browser.close();
await server.close();
console.log(`${checks.length - failures.length} of ${checks.length} passed in ${((Date.now() - started) / 1000).toFixed(1)} s`);
process.exit(failures.length ? 1 : 0);
