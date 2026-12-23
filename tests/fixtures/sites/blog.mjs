// A small blog built the way Next.js builds one: server-rendered on a full load,
// then Next and Previous swap the posts in place through history.pushState and fetch.
import { cap, html, json, layout, pageNo, pageOf, range, rng, sentence, slug, words, xhr } from './util.mjs';

const SIZE = 8;
export const PAGES = 5;
const r = rng(88);
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const posts = range(PAGES * SIZE).map((i) => {
  const title = `${cap(words(r, r.int(3, 6)))}${i % 7 === 0 ? ' & more' : ''}`;
  const [month, day] = [11 - Math.floor(i / 4), r.int(1, 28)];
  const dated = i % 6 !== 2;
  return {
    slug: `${slug(title).toLowerCase()}-${i + 1}`,
    title,
    excerpt: `${sentence(r)} ${sentence(r)}`,
    date: dated ? `${MONTHS[month]} ${day}, 2025` : null,
    iso: dated ? `2025-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}` : null,
  };
});
const propsFor = (page) => ({ posts: pageOf(posts, page, SIZE), page, pages: PAGES });

// Runs on the server and in the browser, like a React component; it must not use outside names.
function render(p) {
  var e = function (s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'); };
  var step = function (n, label) {
    return n >= 1 && n <= p.pages
      ? '<a class="Pagination_button__aV3sD" href="/blog?page=' + n + '">' + label + '</a>'
      : '<span class="Pagination_button__aV3sD Pagination_disabled__m9QwZ" aria-disabled="true">' + label + '</span>';
  };
  return '<div class="Blog_list__Qp3r9">' + p.posts.map(function (post) {
    return '<article class="Card_card__x7Yz1"><h2 class="Card_title__B2nKe"><a class="Card_link__9fHt4" href="/blog/' + post.slug + '">' + e(post.title) + '</a></h2>' +
      (post.date ? '<time class="Card_date__uL0pW" dateTime="' + post.iso + '">' + post.date + '</time>' : '') +
      '<p class="Card_excerpt__c5RtY">' + e(post.excerpt) + '</p></article>';
  }).join('') + '</div><nav class="Pagination_nav__k2LmN">' + step(p.page - 1, 'Previous') +
    '<span class="Pagination_status__tG7jX">Page <!-- -->' + p.page + '<!-- --> of <!-- -->' + p.pages + '</span>' + step(p.page + 1, 'Next') + '</nav>';
}

const client = `
${render}
var root = document.getElementById('blog-root');
function go(url, push) {
  var here = new URLSearchParams(location.search).get('delay');
  fetch('/_next/data/dev-build/blog.json' + url.search + (url.search ? '&' : '?') + (here ? 'delay=' + here : '')).then(function (r) { return r.json(); }).then(function (d) {
    if (push) history.pushState({ as: url.href }, '', url.href + (here ? '&delay=' + here : ''));
    root.innerHTML = render(d.pageProps);
    scrollTo(0, 0);
  });
}
root.addEventListener('click', function (e) {
  var a = e.target.closest('a[href^="/blog?"]');
  if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
  e.preventDefault();
  go(new URL(a.href), true);
});
addEventListener('popstate', function () { go(new URL(location.href), false); });`;

export function handle({ path, q }) {
  if (path === '/_next/data/dev-build/blog.json') return xhr({ pageProps: propsFor(pageNo(q.get('page'))), __N_SSP: true }, 150);
  if (path === '/blog' || path === '/blog/') {
    const props = propsFor(Math.min(PAGES, pageNo(q.get('page'))));
    return html(layout({
      title: 'The Test Blog',
      head: '<meta name="next-head-count" content="2">\n',
      body: `<div id="__next"><header class="Layout_header__w8XcV"><nav class="container"><a href="/blog">The Test Blog</a> <a href="/blog/about">About</a></nav></header>
<main class="Blog_main__h4Jd2"><h1 class="Blog_heading__zN6bM">Latest posts</h1><div id="blog-root">${render(props)}</div></main>
<footer class="Layout_footer__o1PqA"><p>Built for testing</p></footer></div>
<script id="__NEXT_DATA__" type="application/json">${json({ props: { pageProps: props, __N_SSP: true }, page: '/blog', query: q.has('page') ? { page: q.get('page') } : {}, buildId: 'dev-build', isFallback: false })}</script>
<script>${client}</script>`,
    }));
  }
  const m = path.match(/^\/blog\/([\w-]+)$/);
  const post = m && posts.find((p) => p.slug === m[1]);
  if (post) return html(layout({ title: post.title, body: `<div id="__next"><main><h1>${post.title}</h1><p>${post.excerpt}</p><a href="/blog">Back</a></main></div>` }));
  return path === '/blog/about' ? html(layout({ title: 'About', body: '<div id="__next"><main><h1>About</h1></main></div>' })) : null;
}

export const rows = posts.map((p) => ({ title: p.title, link: `/blog/${p.slug}`, excerpt: p.excerpt, date: p.date ?? '' }));
