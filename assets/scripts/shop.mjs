/** A made-up bookshop for the store pictures: 139 books on 12 pages. Every name in it is invented. */
import http from 'node:http';

const PER_PAGE = 12;
const TOTAL = 139;
const FIRST = ['Salt', 'Winter', 'Paper', 'Copper', 'Quiet', 'Northern', 'Borrowed', 'Glass', 'Hollow', 'Late', 'Orchard', 'Second'];
const LAST = ['Atlas', 'Harbour', 'Letters', 'Inheritance', 'Weather', 'Museum', 'Garden', 'Signals', 'Kitchen', 'Crossing', 'Almanac', 'House'];
const GIVEN = ['Ines', 'Tobias', 'Amara', 'Jonas', 'Mei', 'Rafael', 'Greta', 'Kwame', 'Leila', 'Oskar', 'Nadia'];
const FAMILY = ['Varga', 'Lindholm', 'Okonjo', 'Pereira', 'Tanaka', 'Moreau', 'Halloran', 'Bauer', 'Castellan'];
const COVERS = [
  ['#e9b44c', '#1b1b1b'], ['#1d3557', '#f4f1de'], ['#d1495b', '#ffffff'], ['#f2efe6', '#1b1b1b'], ['#8ecae6', '#12263a'], ['#3a3a3a', '#f2c14e'], ['#f7b2ad', '#4a1526'],
];

const books = Array.from({ length: TOTAL }, (_, i) => ({
  title: `${FIRST[(i * 5 + Math.floor(i / 12)) % 12]} ${LAST[(i * 7 + Math.floor(i / 12) * 5) % 12]}`,
  author: `${GIVEN[(i * 4) % 11]} ${FAMILY[(i * 2 + 1) % 9]}`,
  price: `£${(7.99 + ((i * 37) % 13) * 1.5).toFixed(2)}`,
  published: `${1 + ((i * 11) % 28)} ${['Sep', 'Oct', 'Nov', 'Dec'][(i * 3) % 4]} 2026`,
  cover: COVERS[(i * 3) % COVERS.length],
  shape: i % 4,
}));

const SHAPES = [
  '<circle cx="50" cy="96" r="30"/>',
  '<path d="M0 150V96L34 70l30 24 36-34v90Z"/>',
  '<path d="M18 62h64v9H18zM18 80h64v9H18zM18 98h40v9H18z"/>',
  '<path d="M50 62 82 128H18Z"/>',
];
const cover = (b) => `<svg class="cover" viewBox="0 0 100 140" aria-hidden="true"><rect width="100" height="140" fill="${b.cover[0]}"/><g fill="${b.cover[1]}">${SHAPES[b.shape]}</g>${b.title
  .split(' ').map((w, i) => `<text x="10" y="${24 + i * 14}" font-size="13" font-weight="700" fill="${b.cover[1]}">${w}</text>`).join('')}</svg>`;

function render(page) {
  const pages = Math.ceil(TOTAL / PER_PAGE);
  const link = (n, text, extra = '') => `<a href="/new?page=${n}" ${extra}>${text}</a>`;
  return `<!doctype html><html lang="en"><meta charset="utf-8"><title>New books, Harbour Books</title><style>
*{box-sizing:border-box;margin:0}body{font:15px/1.4 Georgia,'Liberation Serif',serif;color:#1b1b1b;background:#fff}a{color:inherit;text-decoration:none}
header{display:flex;justify-content:space-between;align-items:baseline;padding:20px 30px 16px;border-bottom:1px solid #ddd}header b{font-size:23px}header span{color:#555;margin-left:20px}
h1{font-size:25px;font-weight:400;padding:20px 30px 14px}ul{list-style:none;padding:0 30px;display:grid;grid-template-columns:repeat(4,1fr);gap:24px 22px}
.cover{display:block;width:100%;margin-bottom:9px}.cover text{font-family:'Liberation Sans',Arial,sans-serif}.title{font-weight:700;font-size:15.5px;line-height:1.25}.author{color:#555}.price{font-size:15px}.published{color:#555;font-size:13.5px}
.title,.author,.price,.published{display:block;width:fit-content}nav{display:flex;gap:8px;justify-content:center;padding:34px 0 40px}nav a,nav b{padding:7px 13px;border:1px solid #ccc}nav b{background:#1b1b1b;color:#fff;border-color:#1b1b1b}
</style><header><b>Harbour Books</b><div><span>New</span><span>Fiction</span><span>Travel</span><span>Basket</span></div></header><h1>New books</h1>
<ul>${books.slice((page - 1) * PER_PAGE, page * PER_PAGE).map((b, i) => `<li class="book">${cover(b)}<a class="title" href="/book/${(page - 1) * PER_PAGE + i + 1}">${b.title}</a><span class="author">${b.author}</span><span class="price">${b.price}</span><span class="published">${b.published}</span></li>`).join('')}</ul>
<nav class="pager">${[1, 2, 3, 4].map((n) => (n === page ? `<b>${n}</b>` : link(n, n))).join('')}${page < pages ? link(page + 1, 'Next', 'class="next" rel="next"') : ''}</nav></html>`;
}

export async function startShop() {
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://shop');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(render(Number(u.searchParams.get('page')) || 1));
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  return { port: server.address().port, close: () => new Promise((ok) => server.close(ok)) };
}
