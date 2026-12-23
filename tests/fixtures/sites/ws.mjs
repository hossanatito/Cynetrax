// Copies of webscraper.io test sites: pagination, load more and scroll, plus a virtualised list.
import { cap, each, esc, html, image, json, layout, pageNo, pageOf, range, rng, words, xhr } from './util.mjs';

export const SIZE = 6;
export const PAGES = 17;
const r = rng(66);
const make = (from) => (i) => ({
  id: from + i,
  title: `${r.pick(['Acer', 'Lumen', 'Packard', 'Nimbus', 'Vertex', 'Orion'])} ${cap(words(r, 1))} ${r.int(100, 999)}`,
  price: `$${(r.int(4999, 189999) / 100).toFixed(2)}`,
  description: `${r.int(11, 17)}.${r.int(0, 9)}", ${cap(words(r, 2))}, ${r.pick([4, 8, 16])}GB, ${r.pick([128, 256, 500])}GB SSD`,
  reviews: r.int(0, 14),
  rating: r.int(1, 5),
});
export const products = range(16 * SIZE + 3).map(make(1));
export const moreItems = range(45).map(make(201));
export const scrollItems = range(60).map(make(301));
export const virtualItems = range(500).map((i) => ({
  id: `SKU-${String(i + 1).padStart(5, '0')}`,
  name: `${cap(words(r, 2))} ${i + 1}`,
  city: cap(words(r, 1)),
  price: `$${(r.int(100, 99999) / 100).toFixed(2)}`,
}));

// Plain functions with no outside names: the browser runs the same source (see clientCard).
function cardHtml(p) {
  var e = function (s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); };
  return '<div class="col-md-4 col-xl-4 col-lg-4">\n<div class="product-wrapper card thumbnail">\n' +
    '<img class="img-fluid card-img-top image img-responsive" alt="item" src="/ws/images/' + p.id + '.png">\n' +
    '<div class="caption card-body">\n' +
    '<h4 class="price float-end card-title pull-right"><span itemprop="price">' + p.price + '</span></h4>\n' +
    '<h4><a href="/ws/product/' + p.id + '" class="title" title="' + e(p.title) + '">' + e(p.title) + '</a></h4>\n' +
    '<p class="description card-text">' + e(p.description) + '</p>\n</div>\n' +
    '<div class="ratings">\n<p class="review-count float-end">' + p.reviews + ' reviews</p>\n' +
    '<p data-rating="' + p.rating + '">' + '<span class="ws-icon ws-icon-star"></span>'.repeat(p.rating) + '</p>\n</div>\n</div>\n</div>';
}

const frame = (title, main) => layout({
  title: `${title} | Web Scraper Test Sites`,
  body: `<div class="wrapper"><header role="banner" class="navbar"><div class="container"><a href="/ws/" class="navbar-brand">Test Sites</a></div></header>
<div class="container test-site"><div class="row">
<div class="col-md-3 sidebar"><div class="sidebar-nav navbar-collapse"><ul class="nav" id="side-menu">
  <li><a href="/ws/pagination">Pagination</a></li><li><a href="/ws/load-more">Load more</a></li><li><a href="/ws/scroll">Scroll</a></li>
</ul></div></div>
<div class="col-md-9">
<h1 class="page-header">${title}</h1>
${main}
</div></div></div></div>`,
});

/** Laravel's pager: three pages each side, both ends, and dots between. */
export function windowed(page, last, side = 3) {
  if (last < side * 2 + 8) return range(last, 1);
  const w = side + 4;
  if (page <= w) return [...range(w + side, 1), '...', last - 1, last];
  if (page > last - w) return [1, 2, '...', ...range(w + side, last - w - side + 1)];
  return [1, 2, '...', ...range(side * 2 + 1, page - side), '...', last - 1, last];
}

const arrow = (to, sign, rel, label) => to
  ? `<li class="page-item"><a class="page-link" href="${to}" rel="${rel}" aria-label="${label}">${sign}</a></li>`
  : `<li class="page-item disabled" aria-disabled="true" aria-label="${label}"><span class="page-link" aria-hidden="true">${sign}</span></li>`;

function pagination({ q, origin }) {
  const page = Math.min(PAGES, pageNo(q.get('page')));
  const href = (n) => (n >= 1 && n <= PAGES ? `${origin}/ws/pagination?page=${n}` : '');
  const item = (n) => {
    if (n === '...') return '<li class="page-item disabled" aria-disabled="true"><span class="page-link">...</span></li>';
    if (n === page) return `<li class="page-item active" aria-current="page"><span class="page-link">${n}</span></li>`;
    return `<li class="page-item"><a class="page-link" href="${href(n)}">${n}</a></li>`;
  };
  return html(frame('Pagination', `<div class="row">
${each(pageOf(products, page, SIZE), cardHtml)}
</div>
<nav>
  <ul class="pagination">
    ${arrow(href(page - 1), '&lsaquo;', 'prev', '&laquo; Previous')}
    ${each(windowed(page, PAGES), item)}
    ${arrow(href(page + 1), '&rsaquo;', 'next', 'Next &raquo;')}
  </ul>
</nav>`));
}

// Loads the next batch into .ecomerce-items; resolves with the number added.
const clientLoad = (kind) => `
${cardHtml}
var box = document.querySelector('.ecomerce-items'), loader = document.querySelector('.loader'), busy = false, done = false;
var delay = new URLSearchParams(location.search).get('delay');
function load() {
  if (busy || done) return;
  busy = true; loader.style.display = '';
  var x = new XMLHttpRequest();
  x.open('GET', '/ws/api/${kind}?offset=' + box.children.length + (delay ? '&delay=' + delay : ''));
  x.onload = function () {
    var got = JSON.parse(x.responseText);
    box.insertAdjacentHTML('beforeend', got.items.map(cardHtml).join(''));
    busy = false; loader.style.display = 'none';
    after(got);
  };
  x.send();
}`;

const itemBox = (list) => `<div class="row ecomerce-items ecomerce-items-scroll">
${each(list.slice(0, SIZE), cardHtml)}
</div>
<div class="loader text-center" style="display: none">Loading…</div>`;

const loadMore = (stuck) => html(frame('Load more', `${itemBox(moreItems)}
<a class="btn btn-lg btn-block btn-primary ecomerce-items-scroll-more" href="#">More</a>
<script>${clientLoad('load-more')}
var more = document.querySelector('.ecomerce-items-scroll-more');
function after(got) { if (!got.more && !${stuck}) more.style.display = 'none'; }
more.addEventListener('click', function (e) { e.preventDefault(); load(); });
</script>`));

const scroll = () => html(frame('Scroll', `${itemBox(scrollItems)}
<script>${clientLoad('scroll')}
function near() { if (innerHeight + scrollY >= document.documentElement.scrollHeight - 100) load(); }
function after(got) { done = !got.more; near(); }
addEventListener('scroll', near);
near();
</script>`));

const ROW = 40;
const virtual = () => html(frame('Virtual list', `<div class="vlist" tabindex="0"><div class="vlist-inner" style="height: ${virtualItems.length * ROW}px"></div></div>
<script>
var items = ${json(virtualItems)}, box = document.querySelector('.vlist'), inner = box.firstElementChild;
var need = Math.ceil(box.clientHeight / ${ROW}) + 6;
// A fixed set of row elements is reused: scrolling only changes their text and position.
for (var i = 0; i < need; i++) inner.insertAdjacentHTML('beforeend', '<div class="vrow"><span class="sku"></span><a class="name"></a><span class="city"></span><span class="price"></span></div>');
function draw() {
  var first = Math.max(0, Math.min(items.length - need, Math.floor(box.scrollTop / ${ROW}) - 3));
  for (var n = first; n < first + need; n++) {
    var el = inner.children[n % need], it = items[n];
    if (el.dataset.index === String(n)) continue;
    el.dataset.index = n;
    el.style.transform = 'translateY(' + n * ${ROW} + 'px)';
    el.children[0].textContent = it.id;
    el.children[1].textContent = it.name;
    el.children[1].href = '/ws/product/' + it.id;
    el.children[2].textContent = it.city;
    el.children[3].textContent = it.price;
  }
}
var queued = false;
box.addEventListener('scroll', function () { if (!queued) { queued = true; requestAnimationFrame(function () { queued = false; draw(); }); } });
draw();
</script>`));

export function handle(ctx) {
  const { path, q } = ctx;
  if (!path.startsWith('/ws')) return null;
  const page = path.replace(/^\/ws\/?/, '').replace(/\/$/, '');
  if (page === '') return html(frame('Test sites', '<p>Pick a test site from the menu.</p>'));
  if (page === 'pagination') return pagination(ctx);
  if (page === 'load-more') return loadMore(false);
  if (page === 'load-more-stuck') return loadMore(true);
  if (page === 'scroll') return scroll();
  if (page === 'scroll-virtual') return virtual();
  const api = { 'api/load-more': moreItems, 'api/scroll': scrollItems }[page];
  if (api) {
    const offset = Math.max(0, Number(q.get('offset')) || 0);
    return xhr({ items: api.slice(offset, offset + SIZE), more: offset + SIZE < api.length });
  }
  const m = page.match(/^(images|product)\/([\w-]+)(?:\.png)?$/);
  if (m?.[1] === 'images') return image(`Item ${m[2]}`, (m[2] * 47) % 360, 300, 180);
  if (m) return html(frame(`Product ${esc(m[2])}`, ''));
  return null;
}

const row = (p) => ({ title: p.title, link: `/ws/product/${p.id}`, price: p.price, description: p.description, reviews: `${p.reviews} reviews`, image: `/ws/images/${p.id}.png` });
export const rows = products.map(row);
export const loadMoreRows = moreItems.map(row);
export const scrollRows = scrollItems.map(row);
export const virtualRows = virtualItems.map((v) => ({ sku: v.id, name: v.name, link: `/ws/product/${v.id}`, city: v.city, price: v.price }));
