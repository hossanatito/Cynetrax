import { JSDOM } from 'jsdom';
import { describe, expect, it } from 'vitest';
import { addressOfPage, describeControl, findNextCandidates, nextState, resolveControl } from '@/core/pagination';
import type { NextSpec } from '@/shared/types';

const page = (body: string, url = 'https://site.test/list', head = '') =>
  new JSDOM(`<!doctype html><html><head>${head}</head><body>${body}</body></html>`, { url, pretendToBeVisual: true }).window.document;

const list = (inside = '') =>
  `<div class="list">${[1, 2, 3, 4].map((i) => `<div class="item"><h2>Item ${i}</h2>${inside}</div>`).join('')}</div>`;
const itemsOf = (doc: Document) => Array.from(doc.querySelectorAll('.item'));
const find = (doc: Document) => findNextCandidates(doc, itemsOf(doc));
const controls = (doc: Document) => find(doc).filter((c) => c.spec.type !== 'none' && c.spec.type !== 'scroll');

const hockey = (current: number, total = 6) => `
  <table class="table">${[1, 2, 3].map((i) => `<tr class="item"><td>Team ${current}-${i}</td><td>${i}</td></tr>`).join('')}</table>
  <div class="row"><div class="col-md-10"><ul class="pagination">
  ${current > 1 ? `<li><a href="/pages/forms/?page_num=${current - 1}" aria-label="Previous"><span aria-hidden="true">«</span></a></li>` : ''}
  ${Array.from({ length: total }, (_, i) => i + 1)
    .map((n) => `<li><a href="/pages/forms/?page_num=${n}">${n === current ? `<strong>${n}</strong>` : n}</a></li>`)
    .join('')}
  ${current < total ? `<li><a href="/pages/forms/?page_num=${current + 1}" aria-label="Next"><span aria-hidden="true">»</span></a></li>` : ''}
  </ul></div></div>`;
const hockeyUrl = (n: number) => `https://www.scrapethissite.com/pages/forms/${n > 1 ? `?page_num=${n}` : ''}`;

const quotes = (n: number, last = 10) => `
  <div class="row"><div class="col-md-8 list">${[1, 2, 3].map((i) => `<div class="quote item">q${n}-${i}</div>`).join('')}
  <nav><ul class="pager">
  ${n > 1 ? `<li class="previous"><a href="/page/${n - 1}/"><span aria-hidden="true">←</span> Previous</a></li>` : ''}
  ${n < last ? `<li class="next"><a href="/page/${n + 1}/">Next <span aria-hidden="true">→</span></a></li>` : ''}
  </ul></nav></div><div class="col-md-4 tags-box"><span class="tag"><a href="/tag/love/">love</a></span></div></div>`;

const books = (n: number) => `
  <ol class="row">${[1, 2, 3].map((i) => `<li class="item"><a href="b${i}">Book ${n}-${i}</a></li>`).join('')}</ol>
  <div><ul class="pager">
  ${n > 1 ? `<li class="previous"><a href="page-${n - 1}.html">previous</a></li>` : ''}
  <li class="current">Page ${n} of 50</li>
  ${n < 50 ? `<li class="next"><a href="${n === 1 ? 'catalogue/' : ''}page-${n + 1}.html">next</a></li>` : ''}
  </ul></div>`;

const bootstrap = (n: number, last = 17) => `
  <div class="row">${[1, 2, 3].map((i) => `<div class="col item">P${n}-${i}</div>`).join('')}</div>
  <nav><ul class="pagination">
  ${n > 1 ? `<li class="page-item"><a class="page-link" href="?page=${n - 1}">‹</a></li>` : '<li class="page-item disabled"><span class="page-link">‹</span></li>'}
  ${[n - 1, n, n + 1]
    .filter((k) => k >= 1 && k <= last)
    .map((k) => (k === n ? `<li class="page-item active"><span class="page-link">${k}</span></li>` : `<li class="page-item"><a class="page-link" href="?page=${k}">${k}</a></li>`))
    .join('')}
  ${n < last ? `<li class="page-item"><a class="page-link" href="?page=${n + 1}">›</a></li>` : '<li class="page-item disabled"><span class="page-link">›</span></li>'}
  </ul></nav>`;

/** Follow a control through the site the way a run would. */
function walk(spec: NextSpec, render: (n: number) => Document, stopAfter = 60): number {
  let n = 1;
  for (; n < stopAfter; n++) {
    const state = nextState(render(n), spec);
    if (state.status !== 'ready') return n;
    expect(state.href, `page ${n}`).toMatch(new RegExp(`\\b${n + 1}\\b`));
  }
  return n;
}

describe('test sites', () => {
  it('Quotes to Scrape: Next link, stops at the page without one', () => {
    const doc = page(quotes(1), 'https://quotes.toscrape.com/');
    const best = find(doc)[0]!;
    expect(best.spec).toMatchObject({ type: 'next', label: 'Next →' });
    expect(walk(best.spec, (n) => page(quotes(n), `https://quotes.toscrape.com/page/${n}/`))).toBe(10);
    expect(nextState(page(quotes(10)), best.spec)).toEqual({ status: 'missing', inPlace: false });
  });

  it('Books to Scrape: all 50 pages', () => {
    const best = find(page(books(1), 'https://books.toscrape.com/'))[0]!;
    expect(best.spec.type).toBe('next');
    const url = (n: number) => `https://books.toscrape.com/${n === 1 ? '' : `catalogue/page-${n}.html`}`;
    expect(walk(best.spec, (n) => page(books(n), url(n)))).toBe(50);
  });

  it('Hockey teams: Next first, numbers second, both reach the last page', () => {
    const all = controls(page(hockey(1), hockeyUrl(1)));
    expect(all.map((c) => c.spec.type)).toEqual(['next', 'numbered']);
    expect(all[0]!.spec.label).toBe('Next');
    for (const c of all) expect(walk(c.spec, (n) => page(hockey(n), hockeyUrl(n)))).toBe(6);
  });

  it('Web Scraper pagination: stops at page 17', () => {
    const all = controls(page(bootstrap(1), 'https://webscraper.io/test-sites/e-commerce/static/laptops'));
    expect(all.map((c) => [c.spec.type, c.spec.label])).toEqual([['next', '›'], ['numbered', '1 2']]);
    for (const c of all) expect(walk(c.spec, (n) => page(bootstrap(n), `https://webscraper.io/x?page=${n}`))).toBe(17);
  });

  it('Web Scraper load more: hidden at the end', () => {
    const doc = page(`${list()}<a class="btn btn-lg ecomerce-items-scroll-more" href="#">More</a>`);
    const best = find(doc)[0]!;
    expect(best.spec.type).toBe('loadmore');
    expect(nextState(doc, best.spec)).toEqual({ status: 'ready', inPlace: true });
    (doc.querySelector('.btn') as HTMLElement).style.display = 'none';
    expect(nextState(doc, best.spec).status).toBe('hidden');
  });

  it('Web Scraper scroll: offers scrolling when the page shows signs of it', () => {
    const doc = page(`<div class="row ecomerce-items ecomerce-items-scroll">${list()}</div>`);
    const all = find(doc);
    expect(all[0]!.spec.type).toBe('scroll');
    expect(all[0]!.score).toBeGreaterThan(20);
    expect(find(page(`${list()}<div class="loading-spinner"></div>`))[0]!.score).toBeGreaterThan(20);
  });

  it('scroll is a good guess when an empty marker follows the list', () => {
    // As on webscraper.io/test-sites/scroll.
    const all = find(page(`${list()}<div class="pagination-test-sites scroll-more" data-next-page="2"></div>`));
    expect(all[0]!.spec.type).toBe('scroll');
  });

  it('single page: none first, weak scroll last', () => {
    const all = find(page(list()));
    expect(all.map((c) => c.spec.type)).toEqual(['none', 'scroll']);
    expect(all[0]!.score).toBeLessThan(10);
  });
});

describe('clues', () => {
  it('ranks them in the order of the PRD', () => {
    const score = (html: string) => controls(page(list() + html))[0]?.score ?? 0;
    const rel = score('<a rel="next" href="/p/2">Continue</a>');
    const words = score('<a href="/p/2">Next page</a>');
    const arrow = score('<a href="/p/2">→</a>');
    expect(score('<a rel="next" href="/p/2">Next</a>')).toBeGreaterThan(rel);
    expect(words).toBeGreaterThan(arrow);
    expect(arrow).toBeGreaterThan(0);
    expect(score('<a href="/about">About</a>')).toBe(0);
  });

  it('uses <link rel=next> only through a link with the same address', () => {
    const head = '<link rel="next" href="/list?page=2">';
    const doc = page(`${list()}<a href="/list?page=2">Onwards</a><a href="/other">Other</a>`, undefined, head);
    expect(controls(doc).map((c) => c.spec.label)).toEqual(['Onwards']);
    expect(controls(page(list(), undefined, head))).toEqual([]);
  });

  it.each([
    ['Older posts', 'next'], ['Page suivante', 'next'], ['Siguiente »', 'next'], ['Nächste Seite', 'next'],
    ['Weiter', 'next'], ['Próxima', 'next'], ['Seguinte', 'next'], ['Pagina successiva', 'next'], ['Volgende', 'next'],
    ['Load more', 'loadmore'], ['Show 20 more', 'loadmore'], ['More results', 'loadmore'], ['Voir plus', 'loadmore'],
    ['Cargar más', 'loadmore'], ['Mehr anzeigen', 'loadmore'], ['Carregar mais', 'loadmore'],
    ['Carica altri', 'loadmore'], ['Meer laden', 'loadmore'], ['Mostra di più', 'loadmore'],
  ])('understands "%s"', (label, type) => {
    const best = controls(page(`${list()}<button>${label}</button>`))[0];
    expect(best?.spec.type).toBe(type);
  });

  it('reads "Show N more" with a changing count', () => {
    const doc = page(`${list()}<button>Show more (40)</button>`);
    const { spec } = controls(doc)[0]!;
    doc.querySelector('button')!.textContent = 'Show more (20)';
    expect(nextState(doc, spec).status).toBe('ready');
    doc.querySelector('button')!.textContent = 'No more results';
    expect(nextState(doc, spec).status).toBe('missing');
  });

  it('"More" with an address opens a page', () => {
    const doc = page(`${list()}<a class="morelink" rel="next" href="?p=2">More</a>`);
    expect(controls(doc)[0]!.spec.type).toBe('next');
    expect(nextState(doc, controls(doc)[0]!.spec)).toEqual({ status: 'ready', href: 'https://site.test/list?p=2', inPlace: false });
  });

  it('finds icon buttons and plain elements with a pointer', () => {
    expect(controls(page(`${list()}<button><i class="fa fa-chevron-right"></i></button>`))[0]?.spec.type).toBe('next');
    expect(controls(page(`${list()}<div style="cursor:pointer">Load more</div>`))[0]?.spec.type).toBe('loadmore');
    expect(controls(page(`${list()}<div>Load more</div>`))).toEqual([]);
  });

  it('"»" beside "›" is the last page', () => {
    const doc = page(`${list()}<div class="p"><a href="?page=2">›</a><a href="?page=9">»</a></div>`);
    expect(controls(doc).map((c) => c.spec.label)).toEqual(['›']);
  });

  it('keeps one of two equal pagers', () => {
    const pager = '<div class="pg"><a href="?page=2">Next</a></div>';
    expect(controls(page(pager + list() + pager))).toHaveLength(1);
  });
});

describe('avoids', () => {
  it.each([
    ['carousel arrows', '<div class="carousel slide"><img><a class="carousel-control-next" href="#c">Next</a></div>'],
    ['slick arrows', '<button class="slick-next slick-arrow" aria-label="Next slide">›</button>'],
    ['previous', '<a class="prev" href="?page=1">« Previous</a><a href="?page=1">‹</a>'],
    ['calendar arrows', '<div class="ui-datepicker"><a class="ui-datepicker-next">Next</a></div>'],
    ['calendar days', `<table class="calendar"><tr>${Array.from({ length: 28 }, (_, i) => `<td><a href="#">${i + 1}</a></td>`).join('')}</tr></table>`],
    ['next month', '<button aria-label="Next month">›</button>'],
    ['page sizes', '<div>Show <a href="?s=10">10</a> <a href="?s=20">20</a> <a href="?s=50">50</a></div>'],
    ['years', '<div><a href="#">2013</a> <a href="#">2014</a> <a href="#">2015</a></div>'],
    ['reading on', '<a href="/post">Read more</a><a href="/about">Learn more</a><a href="/x">Show more filters</a>'],
    ['hidden controls', '<button style="display:none">Next</button><div hidden><a href="?page=2">Next</a></div>'],
  ])('%s', (_, html) => {
    expect(controls(page(list() + html))).toEqual([]);
  });

  it('links inside items', () => {
    expect(controls(page(list('<a href="/a">Show more</a><a rel="next" href="/b">Next</a>')))).toEqual([]);
  });

  it('ranks a far "next article" link below the pager', () => {
    const filler = '<p>text</p>'.repeat(450);
    const doc = page(`${list()}<a href="?page=2">Next</a>${filler}<div class="post-nav"><a rel="next" href="/story">A long story about cats</a></div>`);
    expect(controls(doc)[0]!.spec.label).toBe('Next');
  });
});

describe('numbered pages', () => {
  const numbers = (inner: string, url?: string) => page(`${list()}<div class="pages">${inner}</div>`, url);
  const nextOf = (doc: Document) => {
    const c = controls(doc)[0]!;
    expect(c.spec.type).toBe('numbered');
    return resolveControl(doc, c.spec)?.textContent?.trim();
  };

  it.each([
    ['aria-current', '<a href="?p=1">1</a><a href="?p=2" aria-current="page">2</a><a href="?p=3">3</a>'],
    ['a class', '<a href="?p=1">1</a><a class="is-active" href="?p=2">2</a><a href="?p=3">3</a>'],
    ['a class on the cell', '<ul><li><a href="#">1</a></li><li class="selected"><a href="#">2</a></li><li><a href="#">3</a></li></ul>'],
    ['no link', '<a href="?p=1">1</a> <span>2</span> <a href="?p=3">3</a>'],
    ['bare text', '<a href="?p=1">1</a> [2] <a href="?p=3">3</a>'],
    ['a disabled button', '<button>1</button><button disabled>2</button><button>3</button>'],
    ['screen reader text', '<button>1</button><button>2 <span>(current)</span></button><button>3</button>'],
    ['a different generated class', '<button class="aXb1">1</button><button class="aXb1 Zq9">2</button><button class="aXb1">3</button><button class="aXb1">4</button>'],
  ])('current page marked by %s', (_, html) => {
    expect(nextOf(numbers(html))).toBe('3');
  });

  it('current page from the address', () => {
    const html = '<a href="?p=1">1</a><a href="?p=2">2</a><a href="?p=3">3</a>';
    expect(nextOf(numbers(html, 'https://site.test/list?p=2'))).toBe('3');
    expect(nextOf(numbers(html))).toBe('2');
  });

  it('moving window with dots, up to the last page', () => {
    const render = (n: number) => {
      const shown = [...new Set([1, n - 1, n, n + 1, 24])].filter((k) => k >= 1 && k <= 24);
      const cells = shown.map((k, i) => `${i && k > shown[i - 1]! + 1 ? '<li>…</li>' : ''}<li${k === n ? ' class="active"' : ''}><a href="?p=${k}">${k}</a></li>`);
      return numbers(`<ul>${cells.join('')}</ul>`, `https://site.test/list?p=${n}`);
    };
    const { spec } = controls(render(1))[0]!;
    expect(spec.type).toBe('numbered');
    expect(walk(spec, render)).toBe(24);
    expect(nextState(render(24), spec).status).toBe('missing');
  });

  it('dots that lead to the next block of pages', () => {
    const doc = numbers('<a href="#">8</a><a href="#">9</a><span>10</span><a href="#" id="dots">...</a>');
    expect(resolveControl(doc, controls(doc)[0]!.spec)?.id).toBe('dots');
  });

  it('script-driven rows of li', () => {
    expect(nextOf(numbers('<ul><li class="n active" style="cursor:pointer">1</li><li class="n" style="cursor:pointer">2</li></ul>'))).toBe('2');
    expect(nextOf(numbers('<ul><li class="n active"><a>1</a></li><li class="n"><a>2</a></li></ul>'))).toBe('2');
  });
});

describe('nextState', () => {
  const spec: NextSpec = { type: 'next', locators: ['.go'], label: 'Next' };
  const state = (html: string) => nextState(page(html), spec);

  it.each([
    ['disabled attribute', '<button class="go" disabled>Next</button>'],
    ['aria-disabled', '<a class="go" href="/2" aria-disabled="true">Next</a>'],
    ['class on the li', '<ul><li class="disabled"><a class="go" href="/2">Next</a></li></ul>'],
    ['pointer-events', '<a class="go" href="/2" style="pointer-events:none">Next</a>'],
  ])('disabled by %s', (_, html) => expect(state(html).status).toBe('disabled'));

  it('is not disabled by a neighbour', () => {
    expect(state('<div class="disabled-x"><button disabled>Previous</button><button class="go">Next</button></div>').status).toBe('ready');
    expect(state('<button class="go disabled:opacity-50">Next</button>').status).toBe('ready');
  });

  it('hidden and missing', () => {
    expect(state('<div style="display:none"><a class="go" href="/2">Next</a></div>').status).toBe('hidden');
    expect(state('<a class="go" href="/2" style="visibility:hidden">Next</a>').status).toBe('hidden');
    expect(state('<p>end</p>').status).toBe('missing');
  });

  it('missing when only Previous is left in its place', () => {
    expect(state('<a class="go" href="/1">Previous</a>').status).toBe('missing');
    expect(state('<a class="go" href="/1">‹</a>').status).toBe('missing');
  });

  it('tells links from in-place controls', () => {
    expect(state('<a class="go" href="/2">Next</a>')).toEqual({ status: 'ready', href: 'https://site.test/2', inPlace: false });
    for (const a of ['href="#"', 'href="#page-2"', 'href="javascript:void(0)"', 'href="/list#2"', 'href=""']) {
      expect(state(`<a class="go" ${a}>Next</a>`)).toEqual({ status: 'ready', inPlace: true });
    }
  });

  it('prefers the visible one of two', () => {
    const doc = page('<a class="go" href="/2" id="a">Next</a><a class="go" href="/2" style="display:none">Next</a>');
    expect(resolveControl(doc, spec)?.id).toBe('a');
  });

  it('survives a pager without any names, where Previous takes the first place', () => {
    const render = (n: number) =>
      page(`${list()}<div><div>${n > 1 ? '<button>Back</button>' : ''}${n < 4 ? '<button>Next</button>' : ''}</div></div>`);
    const s = controls(render(1))[0]!.spec;
    expect([1, 2, 3, 4].map((n) => nextState(render(n), s).status)).toEqual(['ready', 'ready', 'ready', 'missing']);
  });

  it('scroll is always ready, none never', () => {
    expect(nextState(page(''), { type: 'scroll', locators: [] }).status).toBe('ready');
    expect(nextState(page(''), { type: 'none', locators: [] }).status).toBe('missing');
  });
});

describe('describeControl', () => {
  it('accepts any part of the control', () => {
    const doc = page(quotes(1), 'https://quotes.toscrape.com/');
    const picked = describeControl(doc.querySelector('.next span')!, doc, itemsOf(doc))!;
    expect(picked.spec.type).toBe('next');
    expect(resolveControl(doc, picked.spec)?.getAttribute('href')).toBe('/page/2/');
    expect(describeControl(doc.querySelector('li.next')!, doc, itemsOf(doc))!.spec).toEqual(picked.spec);
  });

  it('turns a number into its row', () => {
    const doc = page(hockey(1), hockeyUrl(1));
    const picked = describeControl(doc.querySelector('a[href$="=3"]')!, doc, itemsOf(doc))!;
    expect(picked.spec.type).toBe('numbered');
    expect(nextState(doc, picked.spec).href).toMatch(/page_num=2$/);
  });

  it('accepts a control with an unknown label', () => {
    const doc = page(`${list()}<button class="fwd">Onwards</button>`);
    const picked = describeControl(doc.querySelector('.fwd')!, doc, itemsOf(doc))!;
    expect(picked.spec).toMatchObject({ type: 'next', label: 'Onwards' });
    expect(nextState(doc, picked.spec).status).toBe('ready');
    doc.querySelector('.fwd')!.textContent = 'Back to start';
    expect(nextState(doc, picked.spec).status).toBe('missing');
  });

  it('refuses the whole page', () => {
    const doc = page(list());
    expect(describeControl(doc.body, doc, [])).toBeNull();
  });
});

describe('address of a page', () => {
  const links = (at: number | null, next: number) =>
    `${list()}<ul class="pagination">${[1, 2, 3, 4]
      .map((n) => `<li><a href="/list?page=${n}">${n === at ? `<strong>${n}</strong>` : n}</a></li>`)
      .join('')}<li><a href="/list?page=${next}" aria-label="Next">»</a></li></ul>`;

  it('trusts the page numbers, not a Next that leads to page 1 again', () => {
    const doc = page(links(null, 1));
    const spec = controls(doc).find((c) => c.spec.type === 'next')!.spec;
    expect(addressOfPage(doc, spec, 3)).toBe('https://site.test/list?page=3');
    expect(addressOfPage(doc, spec, 9)).toBe('https://site.test/list?page=9');
  });

  it('works from Next alone', () => {
    const doc = page(quotes(1), 'https://quotes.toscrape.com/');
    expect(addressOfPage(doc, controls(doc)[0]!.spec, 4)).toBe('https://quotes.toscrape.com/page/4/');
  });
});
