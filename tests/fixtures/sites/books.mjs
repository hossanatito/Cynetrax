// Copy of books.toscrape.com. Titles are invented; links and images are relative, as on the real site.
import { cap, each, esc, html, image, layout, pageOf, range, rng, slug, words } from './util.mjs';

const SIZE = 20;
export const PAGES = 50;
const TOTAL = PAGES * SIZE;
const STARS = ['One', 'Two', 'Three', 'Four', 'Five'];
const CATEGORIES = ['Travel', 'Mystery', 'Historical Fiction', 'Classics', 'Philosophy', 'Romance', 'Poetry', 'Science', 'Art', 'Music'];

const r = rng(44);
export const books = range(TOTAL).map((i) => {
  const id = TOTAL - i;
  const title = `${r.pick(['The', 'A', 'Our', 'Beyond the', 'Under a'])} ${words(r, r.int(1, 5)).split(' ').map(cap).join(' ')}${i % 9 === 0 ? `: Notes & Letters (Vol. ${r.int(1, 9)})` : ''}`;
  const hex = range(32).map(() => r.int(0, 15).toString(16)).join('');
  return {
    title,
    dir: `${slug(title).toLowerCase()}_${id}`,
    image: `media/cache/${hex.slice(0, 2)}/${hex.slice(2, 4)}/${hex}.jpg`,
    price: `£${(r.int(1000, 5999) / 100).toFixed(2)}`,
    stars: r.pick(STARS),
  };
});
// The site cuts long titles; the full one stays in the title attribute.
export const shorten = (t) => (t.length > 22 ? `${t.slice(0, 18).trimEnd()} ...` : t);

// `up` leads to the site root, `cat` to the catalogue folder, both relative to the page.
const pod = (b, up, cat) => `<li class="col-xs-6 col-sm-4 col-md-3 col-lg-3">
<article class="product_pod">
  <div class="image_container">
    <a href="${cat}${b.dir}/index.html"><img src="${up}${b.image}" alt="${esc(b.title)}" class="thumbnail"></a>
  </div>
  <p class="star-rating ${b.stars}">
    <i class="icon-star"></i><i class="icon-star"></i><i class="icon-star"></i><i class="icon-star"></i><i class="icon-star"></i>
  </p>
  <h3><a href="${cat}${b.dir}/index.html" title="${esc(b.title)}">${esc(shorten(b.title))}</a></h3>
  <div class="product_price">
    <p class="price_color">${b.price}</p>
    <p class="instock availability">
      <i class="icon-ok"></i>

        In stock

    </p>
    <form><button type="submit" class="btn btn-primary btn-block" data-loading-text="Adding...">Add to basket</button></form>
  </div>
</article>
</li>`;

function listing(page, up, cat) {
  const first = (page - 1) * SIZE + 1;
  return html(layout({
    title: 'All products | Books to Scrape - Sandbox',
    bodyAttrs: 'id="default" class="default"',
    body: `<header class="header container-fluid"><div class="page_inner"><div class="row"><div class="col-sm-8 h1"><a href="${up}index.html">Books to Scrape</a><small> We love being scraped!</small></div></div></div></header>
<div class="container-fluid page"><div class="page_inner container">
<ul class="breadcrumb"><li><a href="${up}index.html">Home</a></li><li class="active">All products</li></ul>
<div class="row">
<aside class="sidebar col-sm-4 col-md-3">
  <div id="promotions_left"></div>
  <div class="side_categories"><ul class="nav nav-list"><li><a href="${cat}category/books_1/index.html">Books</a>
    <ul>${each(CATEGORIES, (c, i) => `<li><a href="${cat}category/books/${slug(c).toLowerCase()}_${i + 2}/index.html">
      ${c}
    </a></li>`)}</ul></li></ul></div>
</aside>
<div class="col-sm-8 col-md-9">
  <div class="page-header action"><h1>All products</h1></div>
  <div id="messages"></div>
  <div id="promotions"></div>
  <form method="get" class="form-horizontal"><strong>${TOTAL}</strong> results - showing <strong>${first}</strong> to <strong>${first + SIZE - 1}</strong>.</form>
  <section>
    <div class="alert alert-warning" role="alert"><strong>Warning!</strong> This is a demo website for web scraping purposes. Prices and ratings here were randomly assigned and have no real meaning.</div>
    <div>
      <ol class="row">
${each(pageOf(books, page, SIZE), (b) => pod(b, up, cat))}
      </ol>
      <div>
        <ul class="pager">
          ${page > 1 ? `<li class="previous"><a href="${cat}page-${page - 1}.html">previous</a></li>` : ''}
          <li class="current">
            Page ${page} of ${PAGES}
          </li>
          ${page < PAGES ? `<li class="next"><a href="${cat}page-${page + 1}.html">next</a></li>` : ''}
        </ul>
      </div>
    </div>
  </section>
</div>
</div></div></div>
<footer class="footer container-fluid"></footer>`,
  }));
}

export function handle({ path }) {
  if (path === '/books') return { status: 301, type: 'text/plain', body: '', headers: { Location: '/books/' } };
  if (path === '/books/' || path === '/books/index.html') return listing(1, '', 'catalogue/');
  let m = path.match(/^\/books\/catalogue\/page-(\d+)\.html$/);
  if (m) return m[1] >= 1 && m[1] <= PAGES ? listing(Number(m[1]), '../', '') : null;
  m = path.match(/^\/books\/media\/cache\/(\w\w)\/.+\.jpg$/);
  if (m) return image('book', (parseInt(m[1], 16) * 360) / 256, 120, 160);
  m = path.match(/^\/books\/catalogue\/.+_(\d+)\/index\.html$/);
  const book = m && !path.includes('/category/') && books[TOTAL - m[1]];
  if (book) return html(layout({ title: book.title, body: `<article class="product_page"><h1>${esc(book.title)}</h1><p class="price_color">${book.price}</p></article>` }));
  if (path.startsWith('/books/catalogue/category/')) return listing(1, '/books/', '/books/catalogue/');
  return null;
}

export const rows = books.map((b) => ({
  title: shorten(b.title),
  fullTitle: b.title,
  link: `/books/catalogue/${b.dir}/index.html`,
  image: `/books/${b.image}`,
  price: b.price,
  availability: 'In stock',
}));
