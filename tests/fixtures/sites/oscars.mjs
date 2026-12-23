// Copy of scrapethissite.com/pages/ajax-javascript/: rows arrive by XHR after a year is clicked. Films are invented.
import { cap, html, layout, range, rng, words, xhr } from './util.mjs';

export const YEARS = [2015, 2014, 2013, 2012, 2011, 2010];
const r = rng(33);
export const films = Object.fromEntries(YEARS.map((year) => [year, range(r.int(12, 16)).map((i) => {
  const nominations = r.int(1, 12);
  return { title: cap(words(r, r.int(1, 3))), year, nominations, awards: r.int(1, nominations), ...(i === 0 ? { best_picture: true } : {}) };
})]));

const client = `
document.querySelectorAll('.year-link').forEach(function (link) {
  link.addEventListener('click', function (e) {
    e.preventDefault();
    var body = document.getElementById('table-body'), loading = document.getElementById('loading');
    document.querySelectorAll('.year-link').forEach(function (l) { l.classList.toggle('active', l === link); });
    body.innerHTML = '';
    loading.style.display = '';
    var delay = new URLSearchParams(location.search).get('delay');
    var x = new XMLHttpRequest();
    x.open('GET', '/oscars/?ajax=true&year=' + link.id + (delay ? '&delay=' + delay : ''));
    x.onload = function () {
      loading.style.display = 'none';
      body.innerHTML = JSON.parse(x.responseText).map(function (f) {
        return '<tr class="film"><td class="film-title">' + f.title + '</td><td class="film-nominations">' + f.nominations +
          '</td><td class="film-awards">' + f.awards + '</td><td class="film-best-picture">' +
          (f.best_picture ? '<i class="glyphicon glyphicon-flag"></i>' : '') + '</td></tr>';
      }).join('');
    };
    x.send();
  });
});`;

export function handle({ path, q }) {
  if (!/^\/oscars\/?$/.test(path)) return null;
  if (q.get('ajax') === 'true') return xhr(films[q.get('year')] ?? [], 1000);
  return html(layout({
    title: 'Oscar Winning Films: AJAX and Javascript',
    body: `<section id="oscars"><div class="container">
<div class="row"><div class="col-md-12"><h1>Oscar Winning Films: AJAX and Javascript</h1><hr></div></div>
<div class="row"><div class="col-md-12 text-center">
  <h3>Choose a Year to View Films</h3>
  ${YEARS.map((y) => `<a href="#" class="year-link" id="${y}">${y}</a>`).join('\n  ')}
  <hr></div></div>
<div class="row"><div class="col-md-12">
  <div class="text-center"><span class="glyphicon glyphicon-refresh" id="loading" style="display: none"></span></div>
  <table class="table">
    <thead><tr><th>Title</th><th>Nominations</th><th>Awards</th><th>Best Picture</th></tr></thead>
    <tbody id="table-body"></tbody>
  </table>
</div></div>
</div></section>
<script>${client}</script>`,
  }));
}

/** Rows by year; bestPicture is only an icon on the page, so it has no text. */
export const rowsByYear = Object.fromEntries(YEARS.map((y) => [y, films[y].map((f) => ({
  title: f.title,
  nominations: String(f.nominations),
  awards: String(f.awards),
  bestPicture: '',
}))]));
