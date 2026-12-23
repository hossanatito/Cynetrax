// Numbered pages behind buttons that swap the list in place: the address never changes.
import { cap, html, json, layout, range, rng, sentence, words } from './util.mjs';

const SIZE = 10;
export const PAGES = 6;
const r = rng(99);
const items = range(PAGES * SIZE).map((i) => ({ title: `${cap(words(r, 3))} ${i + 1}`, note: sentence(r, 5, 9) }));

export function handle({ path }) {
  if (!/^\/inplace\/?$/.test(path)) return null;
  return html(layout({
    title: 'Notes',
    body: `<div class="container"><h1>Notes</h1>
<ul class="edge-list notes"></ul>
<div class="pages" role="navigation" aria-label="Pages"></div></div>
<script>
var items = ${json(items)}, list = document.querySelector('.notes'), pages = document.querySelector('.pages');
function show(page) {
  list.innerHTML = items.slice((page - 1) * ${SIZE}, page * ${SIZE}).map(function (it) {
    return '<li class="note"><h3 class="note-title">' + it.title + '</h3><p class="note-text">' + it.note + '</p></li>';
  }).join('');
  pages.innerHTML = '';
  for (var n = 1; n <= ${PAGES}; n++) {
    pages.insertAdjacentHTML('beforeend', '<button type="button" class="pg-btn' + (n === page ? ' active" aria-current="page' : '') + '">' + n + '</button>');
  }
}
pages.addEventListener('click', function (e) {
  if (e.target.matches('.pg-btn:not(.active)')) setTimeout(show, 150, Number(e.target.textContent));
});
show(1);
</script>`,
  }));
}

export const rows = items;
