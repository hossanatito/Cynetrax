// Awkward pages: odd values, odd pagers, interruptions, frames and messy markup.
import { cap, each, esc, html, image, layout, pageNo, pageOf, range, redirect, rng, sentence, words } from './util.mjs';

const r = rng(111);
const item = (i, tag = '') => ({ title: `${cap(words(r, 3))} ${tag}${i + 1}`, note: sentence(r, 4, 8) });
const items = (n, tag) => range(n).map((i) => item(i, tag));

const page = (title, body, extra) => html(layout({ title, body: `<div class="container"><h1>${title}</h1>\n${body}\n</div>` }), extra);
// One list item; keys become class names and empty values leave their element out.
const li = (row) => `<li class="entry">
${Object.entries(row).filter(([, v]) => v !== '').map(([k, v]) => (k === 'title' ? `  <h3 class="title">${esc(v)}</h3>` : `  <span class="${k}">${esc(v)}</span>`)).join('\n')}
</li>`;
const list = (rows) => `<ul class="edge-list entries">\n${each(rows, li)}\n</ul>`;

// --- Values -----------------------------------------------------------------
const withField = (key, values, tag) => values.map((v, i) => ({ title: item(i, tag).title, [key]: v }));
export const values = {
  // Missing dates must stay blank and not pull the next one up.
  dates: withField('date', ['Mar 3, 2025', 'Mar 9, 2025', '', 'Apr 1, 2025', '', 'Apr 17, 2025', 'May 2, 2025', 'May 30, 2025', '', 'Jun 11, 2025'], 'D'),
  // 25/12/2025 settles the order for the rows that could be read both ways.
  'dates-dmy': withField('date', ['03/04/2025', '25/12/2025', '01/02/2025', '', '07/08/2025', '31/01/2025'], 'M'),
  // Nothing here settles the order, so the column stays text.
  'dates-ambiguous': withField('date', ['03/04/2026', '05/06/2026', '01/02/2026', '12/11/2026'], 'A'),
  'dates-mixed': withField('date', ['25/12/2025', '2025-12-26', '27 December 2025', 'Dec 28, 2025', '3 days ago'], 'X'),
  prices: withField('price', ['$1,200', '$89.99', '$1,049.50', '$15', '', '$12,345.00', '$0.99', '$250'], 'P'),
  'prices-call': withField('price', ['$1,200', '$89.99', 'Call for price', '$15', '$12,345.00', '$0.99'], 'C'),
  'prices-eu': withField('price', ['1.200,50 €', '89,99 €', '15,00 €', '12.345,00 €'], 'E'),
  formulas: withField('value', ['=1+1', '+cmd', '-2+3', '@SUM(A1:A9)', '=HYPERLINK("http://example.com","x")', 'plain text', '-5', '+44 20 7946 0000'], 'F'),
  ids: withField('code', ['00417', '00020', '10350', '00003', '04999', '90001'], 'I'),
};
export const formulaTitle = '=SUM(1,2) as a title';
values.formulas.push({ title: formulaTitle, value: 'text' });

// --- Pagers -----------------------------------------------------------------
const SIZE = 10;
const pagers = {
  duplicates: items(25, 'U'),
  loop: items(30, 'L'),
  same: items(40, 'S'),
  captcha: items(50, 'K'),
  login: items(50, 'G'),
  error: items(50, 'R'),
};
// 3 pages of 10: page 2 repeats three rows of page 1, page 3 repeats two rows of page 2.
{
  const u = pagers.duplicates;
  pagers.duplicates = [...u.slice(0, 10), u[1], u[4], u[8], ...u.slice(10, 17), u[11], ...u.slice(17, 21), u[15], ...u.slice(21)];
}
export const paged = pagers;

function pagedPage(name, no) {
  const rows = pagers[name];
  const pages = rows.length / SIZE;
  const base = `/edge/${name}/?p=`;
  let next = no < pages ? no + 1 : 0;
  if (name === 'loop' && no === pages) next = 1;
  if (name === 'same') next = no + 1; // never ends
  const shown = pageOf(rows, name === 'same' ? Math.min(no, pages) : no, SIZE);
  return page(`Edge: ${name}`, `${list(shown)}
<nav class="pager"><ul class="pager">
${no > 1 ? `<li class="previous"><a href="${base}${no - 1}">Previous</a></li>` : ''}
${next ? `<li class="next"><a href="${base}${next}">Next</a></li>` : ''}
</ul></nav>`);
}

// Interruptions wait at page 3 until the cookie says they were dealt with.
const cookie = (name, on) => ({ 'Set-Cookie': `${name}=${on ? '1; Max-Age=86400' : '; Max-Age=0'}; Path=/edge/` });
const safeNext = (q, fallback) => (/^\/edge\/[\w/?=-]*$/.test(q.get('next') ?? '') ? q.get('next') : fallback);

const interrupts = {
  captcha: () => html(layout({
    title: 'Just a moment…',
    body: `<div class="container text-center"><h1>Verify you are human</h1>
<p>We have seen unusual traffic. Please complete the security check to continue.</p>
<form id="challenge-form" action="/edge/captcha/solve"><input type="hidden" name="next" value="/edge/captcha/?p=3">
<div class="g-recaptcha" data-sitekey="local-test"><label><input type="checkbox"> I'm not a robot</label></div>
<button type="submit">Continue</button></form></div>`,
  }), { status: 403 }),
  login: () => redirect('/edge/login/signin?next=/edge/login/?p=3'),
  error: () => ({ ...page('503 Service Unavailable', '<p>The server is temporarily unable to handle the request. Try again later.</p>'), status: 503, headers: cookie('edge_error', true) }),
};

// --- Lists with messy markup --------------------------------------------------
const AD = (n) => `<p class="label">Sponsored</p><a href="https://ads.example.com/${n}">Great offer number ${n}</a>`;
export const adItems = items(12, 'N').map((it, i) => ({ ...it, link: `/edge/item/n${i + 1}` }));
export const flatItems = items(12, 'H').map((it, i) => ({ ...it, link: `/edge/item/h${i + 1}`, price: i % 5 === 3 ? '' : `$${r.int(5, 90)}.00` }));
export const tiles = range(12).map((i) => ({ title: `${cap(words(r, 2))} T${i + 1}`, link: `/edge/item/t${i + 1}`, image: `/edge/image/t${i + 1}.svg`, price: `$${r.int(10, 300)}.00`, badge: i % 4 === 0 ? 'Sale' : '' }));
export const frameItems = items(8, 'Q');
export const shrinkItems = items(100, 'Z');
export const slowItems = items(10, 'W');
export const canvasLines = ['Copper lantern $12.00', 'Velvet compass $30.00', 'Marble kettle $45.00'];

const adsList = () => page('Edge: list with ads', `<div class="feed">
${each(adItems, (it, i) => `${i % 4 === 2 ? `<div class="item ad">${AD(i)}</div>\n` : ''}<div class="item"><h3 class="title"><a href="${it.link}">${esc(it.title)}</a></h3><p class="note">${esc(it.note)}</p></div>`)}
</div>`);

// No element wraps an item: each one is a heading and the siblings after it.
const flatList = () => page('Edge: flat list', `<div class="results">
${each(flatItems, (it, i) => `${i % 4 === 2 ? `<div class="ad">${AD(i)}</div>\n` : ''}<h3><a href="${it.link}">${esc(it.title)}</a></h3>
<p>${esc(it.note)}</p>
${it.price ? `<span class="price">${it.price}</span>` : ''}
<hr>`)}
</div>`);

const tailwind = () => page('Edge: utility classes', `<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 grid-cols-3 gap-6 mt-8">
${each(tiles, (t, i) => `<div class="group relative flex-col rounded-lg bg-white p-4 shadow hover:shadow-lg transition-shadow duration-200${i === 0 ? ' ring-2 ring-indigo-500' : ''} w-[calc(100%-0.5rem)]">
  <a href="${t.link}" class="block overflow-hidden rounded-md">
    <img src="${t.image}" alt="" class="h-40 w-full object-cover group-hover:scale-105">
  </a>
  <div class="mt-4 flex justify-between">
    <h3 class="text-sm font-semibold text-gray-700"><a href="${t.link}"><span aria-hidden="true" class="inset-0"></span>${esc(t.title)}</a></h3>
    <p class="text-sm font-medium text-gray-900">${t.price}</p>
  </div>
  ${t.badge ? `<span class="inline-flex rounded-full bg-red-100 px-2 py-0.5 text-xs">${t.badge}</span>` : ''}
</div>`)}
</div>`);

const slow = (q) => {
  const ms = Math.min(60000, Number(q.get('ms') ?? 3000) || 0);
  return page('Edge: slow list', `<div class="spinner" role="status">Loading…</div>
<ul class="edge-list entries"></ul>
<template>${each(slowItems, li)}</template>
<script>setTimeout(function () {
  document.querySelector('.entries').append(document.querySelector('template').content);
  document.querySelector('.spinner').remove();
}, ${ms});</script>`);
};

const canvas = () => page('Edge: canvas', `<canvas class="drawing" width="600" height="${canvasLines.length * 50}"></canvas>
<script>
var c = document.querySelector('canvas').getContext('2d');
c.font = '24px sans-serif';
${canvasLines.map((l, i) => `c.fillText(${JSON.stringify(l)}, 10, ${i * 50 + 32});`).join('\n')}
</script>`);

const framed = (title, src) => page(title, `<p>The list below is inside a frame.</p>\n<iframe src="${esc(src)}" title="List" width="700" height="640"></iframe>`);

/** Same port, other name for this machine, which browsers treat as another site. */
const otherOrigin = (origin) => {
  const u = new URL(origin);
  u.hostname = u.hostname === 'localhost' ? '127.0.0.1' : 'localhost';
  return u.origin;
};

const plain = {
  '': () => page('Edge cases', `<ul>${each([...Object.keys(values), ...Object.keys(pagers), 'canvas', 'frame-same', 'frame-cross', 'shrink', 'slow', 'ads', 'flat', 'tailwind'], (n) => `<li><a href="/edge/${n}">${n}</a></li>`)}</ul>`),
  ads: adsList,
  flat: flatList,
  tailwind,
  canvas,
  slow: ({ q }) => slow(q),
  shrink: ({ q }) => page('Edge: shrinking list', list(shrinkItems.slice(0, Math.max(0, Number(q.get('n') ?? 20) || 0)))),
  'frame-list': () => page('Framed list', list(frameItems)),
  'frame-same': () => framed('Edge: frame, same site', '/edge/frame-list'),
  'frame-cross': ({ origin }) => framed('Edge: frame, other site', `${otherOrigin(origin)}/edge/frame-list`),
  'captcha/solve': ({ q }) => redirect(safeNext(q, '/edge/captcha/?p=3'), cookie('edge_captcha', true)),
  'captcha/reset': () => redirect('/edge/captcha/', cookie('edge_captcha', false)),
  'login/reset': () => redirect('/edge/login/', cookie('edge_login', false)),
  'error/reset': () => redirect('/edge/error/', cookie('edge_error', false)),
  'login/signin': ({ q, method }) => method === 'POST'
    ? { ...redirect(safeNext(q, '/edge/login/?p=3'), cookie('edge_login', true)), status: 303 }
    : page('Sign in', '<p>Please sign in to continue.</p>\n<form method="post" class="login-form"><p><label>Email <input type="email" name="email" autocomplete="username"></label></p><p><label>Password <input type="password" name="password" autocomplete="current-password"></label></p><button type="submit">Sign in</button></form>'),
};

export function handle(ctx) {
  const { path, q, cookies } = ctx;
  if (!path.startsWith('/edge')) return null;
  const name = path.replace(/^\/edge\/?/, '').replace(/\/$/, '');
  if (Object.hasOwn(values, name)) return page(`Edge: ${name}`, list(values[name]));
  if (Object.hasOwn(plain, name)) return plain[name](ctx);
  if (Object.hasOwn(pagers, name)) {
    const no = pageNo(q.get('p'));
    if (no === 3 && interrupts[name] && !cookies[`edge_${name}`]) return interrupts[name]();
    return pagedPage(name, no);
  }
  const m = name.match(/^(item|image)\/(\w)(\d+)(?:\.svg)?$/);
  if (m?.[1] === 'image') return image(m[2] + m[3], (m[3] * 40) % 360, 320, 160);
  return m ? page(`Item ${m[2]}${m[3]}`, '') : null;
}
