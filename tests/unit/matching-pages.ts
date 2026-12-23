/** Markup modelled on the PRD's test sites, for the matching tests. */
import { JSDOM } from 'jsdom';
import { readItems } from '@/core/matching';
import type { ExtractionPattern } from '@/shared/types';

export function page(body: string, url = 'https://site.test/list/'): Document {
  return new JSDOM(`<!doctype html><html><head><title>t</title></head><body>${body}</body></html>`, { url }).window.document;
}

export function $(doc: Document, selector: string, n = 0): Element {
  const el = doc.querySelectorAll(selector)[n];
  if (!el) throw new Error(`No ${selector} [${n}]`);
  return el;
}

/** Rows as plain objects, keyed by column name. */
export function table(doc: Document, pattern: ExtractionPattern | null): Record<string, string[]>[] {
  if (!pattern) return [];
  return readItems(doc, pattern).map(({ row }) =>
    Object.fromEntries(pattern.fields.map((f) => [f.name, row.cells[f.id]!])),
  );
}

export function column(doc: Document, pattern: ExtractionPattern | null, n = 0): (string | undefined)[] {
  return pattern ? readItems(doc, pattern).map(({ row }) => row.cells[pattern.fields[n]!.id]!.join(' | ') || undefined) : [];
}

export const quote = (text: string, author: string, tags: string[]) => `
  <div class="quote" itemscope itemtype="http://schema.org/CreativeWork">
    <span class="text" itemprop="text">“${text}”</span>
    <span>by <small class="author" itemprop="author">${author}</small>
    <a href="/author/${author.replace(/\W+/g, '-')}">(about)</a></span>
    <div class="tags">Tags:
      <meta class="keywords" itemprop="keywords" content="${tags.join(',')}">
      ${tags.map((t) => `<a class="tag" href="/tag/${t}/page/1/">${t}</a>`).join('\n')}
    </div>
  </div>`;

export const quotesPage = (quotes: string[], sidebarQuotes = '') => `
  <div class="container">
    <div class="row header-box"><div class="col-md-8"><h1><a href="/" style="text-decoration: none">Quotes to Scrape</a></h1></div>
      <div class="col-md-4"><p><a href="/login">Login</a></p></div></div>
    <div class="row">
      <div class="col-md-8">${quotes.join('')}
        <nav><ul class="pager"><li class="next"><a href="/page/2/">Next <span aria-hidden="true">→</span></a></li></ul></nav>
      </div>
      <div class="col-md-4 tags-box"><h2>Top Ten tags</h2>
        ${['love', 'inspirational', 'life', 'humor'].map((t) => `<span class="tag-item"><a class="tag" style="font-size: 28px" href="/tag/${t}/">${t}</a></span>`).join('\n')}
        ${sidebarQuotes}
      </div>
    </div>
  </div>
  <footer class="footer"><div class="container"><p class="text-muted">Quotes by: <a href="https://www.goodreads.com/quotes">GoodReads.com</a></p></div></footer>`;

export const QUOTES_1 = quotesPage([
  quote('The world', 'Albert Einstein', ['change', 'deep-thoughts', 'thinking', 'world']),
  quote('It is our choices', 'J.K. Rowling', ['abilities', 'choices']),
  quote('There are only two ways', 'Albert Einstein', ['inspirational', 'life', 'live']),
  quote('The person', 'Jane Austen', ['aliteracy']),
  quote('A day without sunshine', 'Steve Martin', []),
]);
export const QUOTES_2 = quotesPage([
  quote('This life', 'Marilyn Monroe', ['friends', 'heartbreak']),
  quote('It takes', 'J.K. Rowling', []),
  quote('If you cannot explain', 'Albert Einstein', ['simplicity']),
]);

const country = (name: string, capital: string, population: string, area: string) => `
  <div class="col-md-4 country">
    <h3 class="country-name"><i class="flag-icon flag-icon-${name.slice(0, 2).toLowerCase()}"></i> ${name}</h3>
    <div class="country-info">
      <strong>Capital:</strong> <span class="country-capital">${capital}</span><br>
      <strong>Population:</strong> <span class="country-population">${population}</span><br>
      <strong>Area (km<sup>2</sup>):</strong> <span class="country-area">${area}</span><br>
    </div>
  </div>`;

export const COUNTRIES = `
  <div id="page"><section id="countries"><div class="container">
    <div class="row"><div class="col-md-12"><h1>Countries of the World <small>250 items</small></h1><p class="lead">A single page.</p></div></div>
    <hr>
    <div class="row">${country('Andorra', 'Andorra la Vella', '84000', '468.0')}${country('United Arab Emirates', 'Abu Dhabi', '4975593', '82880.0')}${country('Afghanistan', 'Kabul', '29121286', '647500.0')}</div>
    <div class="row">${country('Antigua', "St. John's", '86754', '443.0')}${country('Anguilla', 'The Valley', '13254', '102.0')}${country('Antarctica', 'None', '0', '1.4E7')}</div>
    <div class="row">${country('Albania', 'Tirana', '2986952', '28748.0')}</div>
  </div></section></div>`;

const team = (name: string, year: number, wins: number, pct: number, diff: number) => `
  <tr class="team"><td class="name">${name}</td><td class="year">${year}</td><td class="wins">${wins}</td>
    <td class="ot-losses"></td>
    <td class="pct ${pct >= 0.5 ? 'text-success' : 'text-danger'}">${pct}</td>
    <td class="diff ${diff >= 0 ? 'text-success' : 'text-danger'}">${diff}</td></tr>`;

export const hockey = (rows: string) => `
  <div class="container"><h1>Hockey Teams</h1>
    <table class="table"><tr><th>Team Name</th><th>Year</th><th>Wins</th><th>OT Losses</th><th>Win %</th><th>+ / -</th></tr>${rows}</table>
    <ul class="pagination"><li><a href="?page_num=1">1</a></li><li><a href="?page_num=2">2</a></li><li><a href="?page_num=3">3</a></li></ul></div>`;
export const HOCKEY_1 = hockey(
  team('Boston Bruins', 1990, 44, 0.55, 35) + team('Buffalo Sabres', 1990, 31, 0.388, 14) + team('Calgary Flames', 1990, 46, 0.575, -81) + team('Detroit', 1990, 34, 0.425, -25),
);
export const HOCKEY_2 = hockey(team('Quebec', 1991, 20, 0.25, -63) + team('Rangers', 1991, 50, 0.625, 75));

export const book = (title: string, price: string, rating = 'Three') => `
  <li class="col-xs-6 col-sm-4 col-md-3 col-lg-3"><article class="product_pod">
    <div class="image_container"><a href="catalogue/${title.toLowerCase().replace(/\W+/g, '-')}_1/index.html"><img src="media/cache/${title.length}.jpg" alt="${title}" class="thumbnail"></a></div>
    <p class="star-rating ${rating}"><i class="icon-star"></i><i class="icon-star"></i></p>
    <h3><a href="catalogue/${title.toLowerCase().replace(/\W+/g, '-')}_1/index.html" title="${title}">${title.slice(0, 18)} ...</a></h3>
    <div class="product_price"><p class="price_color">£${price}</p><p class="instock availability"><i class="icon-ok"></i> In stock</p>
      <form><button type="submit" class="btn btn-primary btn-block" data-loading-text="Adding...">Add to basket</button></form></div>
  </article></li>`;
export const booksPage = (books: string) => `
  <div class="container-fluid page"><div class="page_inner"><div class="row">
    <aside class="sidebar col-sm-4 col-md-3"><div class="side_categories"><ul class="nav nav-list"><li><a href="catalogue/books_1/index.html">Books</a>
      <ul>${['Travel', 'Mystery', 'Poetry'].map((c) => `<li><a href="catalogue/category/${c}/index.html">${c}</a></li>`).join('')}</ul></li></ul></div></aside>
    <div class="col-sm-8 col-md-9"><div class="page-header action"><h1>All products</h1></div>
      <section><div><ol class="row">${books}</ol>
        <div><ul class="pager"><li class="current">Page 1 of 50</li><li class="next"><a href="catalogue/page-2.html">next</a></li></ul></div></div></section></div>
  </div></div></div>`;
export const BOOKS_1 = booksPage(
  book('A Light in the Attic', '51.77') + book('Tipping the Velvet', '53.74', 'One') + book('Soumission is a book', '50.10', 'One') + book('Sharp Objects and others', '47.82', 'Four'),
);
export const BOOKS_2 = booksPage(book('In Her Wake, a long title', '12.84', 'One') + book('How Music Works for all', '37.32', 'Two'));
