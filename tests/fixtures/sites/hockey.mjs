// Copy of scrapethissite.com/pages/forms/: a table with numbered pages. Teams and results are invented.
import { each, esc, html, layout, pageNo, pageOf, range, rng } from './util.mjs';

const CITIES = 'Aldermoor,Brackwater,Cedar Falls,Dunmere,Eastport,Fairhaven,Glenrock,Hartley,Ironbridge,Juniper Bay,Kingsford,Larkspur,Millbrook,Northgate,Oakridge,Pinehurst,Quarry Hill,Redstone,Silverton,Thornbury,Upton,Vale City,Westmarch,Yarrow,Zephyr Cove,Ashdown,Birchwood,Coldwater'.split(',');
const NAMES = 'Bears,Comets,Kites,Foxes,Anvils,Herons,Miners'.split(',');
const TOTAL = 582;

const r = rng(22);
const make = (i) => {
  const per = CITIES.length;
  const year = 1990 + Math.floor(i / per);
  const wins = r.int(9, 62);
  const losses = r.int(8, 82 - wins);
  const gf = r.int(150, 369);
  const ga = r.int(150, 369);
  return {
    name: `${CITIES[i % per]} ${NAMES[i % NAMES.length]}`,
    year: String(year),
    wins: String(wins),
    losses: String(losses),
    otLosses: year < 1999 ? '' : String(r.int(0, 14)),
    pct: String(Number((wins / 82).toFixed(3))),
    gf: String(gf),
    ga: String(ga),
    diff: String(gf - ga),
  };
};
export const rows = range(TOTAL).map(make);

const tone = (good) => (good ? 'text-success' : 'text-danger');
const tr = (t) => `<tr class="team">
  <td class="name">
    ${esc(t.name)}
  </td>
  <td class="year">${t.year}</td>
  <td class="wins">${t.wins}</td>
  <td class="losses">${t.losses}</td>
  <td class="ot-losses">
    ${t.otLosses}
  </td>
  <td class="pct ${tone(t.pct >= 0.5)}">
    ${t.pct}
  </td>
  <td class="gf">${t.gf}</td>
  <td class="ga">${t.ga}</td>
  <td class="diff ${tone(t.diff >= 0)}">
    ${t.diff}
  </td>
</tr>`;

export function handle({ path, q }) {
  if (!/^\/hockey\/?$/.test(path)) return null;
  const term = (q.get('q') ?? '').toLowerCase();
  const list = term ? rows.filter((t) => t.name.toLowerCase().includes(term)) : rows;
  const size = [25, 50, 100].includes(Number(q.get('per_page'))) ? Number(q.get('per_page')) : 25;
  const pages = Math.max(1, Math.ceil(list.length / size));
  const page = pageNo(q.get('page_num'));
  // As on the real site: without a page number in the address no number is
  // marked as current, and Next leads to page 1 once more.
  const bare = !q.has('page_num');
  const href = (n) => esc(`/hockey/?page_num=${n}${q.has('per_page') ? `&per_page=${size}` : ''}${term ? `&q=${encodeURIComponent(term)}` : ''}`);
  const step = (n, label, sign) => `<li><a href="${href(n)}" aria-label="${label}"><span aria-hidden="true">${sign}</span></a></li>`;
  return html(layout({
    title: 'Hockey Teams: Forms, Searching and Pagination',
    body: `<section id="hockey"><div class="container">
<div class="row"><div class="col-md-12"><h1>Hockey Teams: Forms, Searching and Pagination <small>${list.length} items</small></h1><hr></div></div>
<div class="row"><div class="col-md-12">
  <form action="/hockey/" class="form form-inline" method="GET">
    <label for="q">Search for Teams: </label>
    <input class="form-control" id="q" name="q" placeholder="Search for Teams" type="text">
    <input class="btn btn-primary" type="submit" value="Search">
  </form><hr></div></div>
<table class="table">
<tr>
  ${each(['Team Name', 'Year', 'Wins', 'Losses', 'OT Losses', 'Win %', 'Goals For (GF)', 'Goals Against (GA)', '+ / -'], (h) => `<th>${h}</th>`)}
</tr>
${each(pageOf(list, page, size), tr)}
</table>
<div class="row pagination-area">
  <div class="col-md-10 text-center">
    <ul class="pagination">
      ${page > 1 ? step(page - 1, 'Previous', '&laquo;') : ''}
      ${each(range(pages, 1), (n) => `<li><a href="${href(n)}">${n === page && !bare ? `<strong>${n}</strong>` : n}</a></li>`)}
      ${page < pages ? step(bare ? 1 : page + 1, 'Next', '&raquo;') : ''}
    </ul>
  </div>
  <div class="col-md-2"><label for="per_page">Per page:</label>
    <select class="form-control" id="per_page" name="per_page">${each([25, 50, 100], (n) => `<option value="${n}"${n === size ? ' selected' : ''}>${n}</option>`)}</select>
  </div>
</div>
</div></section>`,
  }));
}
