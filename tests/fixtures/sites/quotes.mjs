// Copy of quotes.toscrape.com, plus its /js/ version. Quotes and authors are invented.
import { FIRST, LAST, each, esc, html, json, layout, pageNo, pageOf, range, rng, sentence, slug } from './util.mjs';

const TAGS = ['love', 'inspirational', 'life', 'humor', 'books', 'reading', 'friendship', 'friends', 'truth', 'simile', 'deep-thoughts', 'be-yourself', 'change', 'courage', 'world', 'misattributed-phrase'];
const TOP = TAGS.slice(0, 10);
const SIZE = 10;
export const PAGES = 10;
export const NO_TAGS = 6; // index of the quote without tags

const r = rng(11);
const authors = range(26).map((i) => `${FIRST[i % 16]} ${LAST[(i * 5 + (i >> 4)) % 16]}`);
const SPECIAL = {
  0: '“Naïve plans age well in a café — sharp ones don’t.”',
  3: '“She said ‘wait’, and the whole street waited.”',
  NO: '“A shelf is a promise you make to your future self…”',
};
export const quotes = range(PAGES * SIZE).map((i) => ({
  text: SPECIAL[i] ?? (i === NO_TAGS ? SPECIAL.NO : `“${sentence(r)}”`),
  author: r.pick(authors),
  tags: i === NO_TAGS ? [] : r.sample(TAGS, r.int(1, 5)),
}));

const frame = (main, side = '') => layout({
  title: 'Quotes to Scrape',
  body: `<div class="container">
  <div class="row header-box">
    <div class="col-md-8"><h1><a href="/quotes/" style="text-decoration: none">Quotes to Scrape</a></h1></div>
    <div class="col-md-4"><p><a href="/quotes/login">Login</a></p></div>
  </div>
  <div class="row">
    <div class="col-md-8">
${main}
    </div>
${side}
  </div>
</div>
<footer class="footer"><div class="container">
  <p class="text-muted">Quotes by: <a href="/quotes/">Nobody in particular</a></p>
  <p class="copyright">Made with <span class="zyte">❤</span> for tests</p>
</div></footer>`,
});

const pager = (base, page) => `<nav>
  <ul class="pager">
    ${page > 1 ? `<li class="previous"><a href="${base}page/${page - 1}/"><span aria-hidden="true">&larr;</span> Previous</a></li>` : ''}
    ${page < PAGES ? `<li class="next"><a href="${base}page/${page + 1}/">Next <span aria-hidden="true">&rarr;</span></a></li>` : ''}
  </ul>
</nav>`;

const quote = (q) => `<div class="quote" itemscope itemtype="http://schema.org/CreativeWork">
  <span class="text" itemprop="text">${esc(q.text)}</span>
  <span>by <small class="author" itemprop="author">${esc(q.author)}</small>
  <a href="/quotes/author/${slug(q.author)}">(about)</a>
  </span>
  <div class="tags">
    Tags:
    <meta class="keywords" itemprop="keywords" content="${esc(q.tags.join(','))}">
    ${each(q.tags, (t) => `<a class="tag" href="/quotes/tag/${t}/page/1/">${t}</a>`)}
  </div>
</div>`;

const sidebar = `<div class="col-md-4 tags-box">
  <h2>Top Ten tags</h2>
  ${each(TOP, (t, i) => `<span class="tag-item"><a class="tag" style="font-size: ${28 - i * 2}px" href="/quotes/tag/${t}/">${t}</a></span>`)}
</div>`;

// The array is in the page source; the quotes only enter the page once it has loaded.
const jsQuotes = (list) => `<script>
var data = ${json(list.map((q) => ({ tags: q.tags, author: { name: q.author, goodreads_link: '/author/show/' + slug(q.author), slug: slug(q.author) }, text: q.text })))};
window.addEventListener('load', function () {
  var nav = document.querySelector('nav');
  for (var i in data) {
    var d = data[i];
    var tags = d.tags.map(function (t) { return "<a class='tag'>" + t + "</a>"; }).join(" ");
    nav.insertAdjacentHTML('beforebegin', "<div class='quote'><span class='text'>" + d.text + "</span><span>by <small class='author'>" + d.author.name + "</small></span><div class='tags'>Tags: " + tags + "</div></div>");
  }
});
</script>`;

export function handle({ path }) {
  let m = path.match(/^\/quotes\/(js\/)?(?:page\/(\d+)\/?)?$/);
  if (m) {
    const page = pageNo(m[2]);
    const list = pageOf(quotes, page, SIZE);
    if (m[1]) return html(frame(jsQuotes(list) + pager('/quotes/js/', page)));
    return html(frame((list.length ? each(list, quote) : 'No quotes found!') + pager('/quotes/', page), sidebar));
  }
  m = path.match(/^\/quotes\/tag\/([\w-]+)\//);
  if (m) return html(frame(each(quotes.filter((q) => q.tags.includes(m[1])).slice(0, SIZE), quote), sidebar));
  m = path.match(/^\/quotes\/author\/([\w-]+)\/?$/);
  if (m) return html(frame(`<div class="author-details"><h3 class="author-title">${esc(authors.find((a) => slug(a) === m[1]) ?? m[1])}</h3></div>`));
  if (path === '/quotes/login') return html(frame('<form method="post"><label>Username <input name="username"></label> <label>Password <input type="password" name="password"></label></form>'));
  return null;
}

export const rows = quotes.map((q) => ({
  text: q.text,
  author: q.author,
  authorLink: `/quotes/author/${slug(q.author)}`,
  tags: q.tags,
}));
export const jsRows = rows.map(({ text, author, tags }) => ({ text, author, tags }));
