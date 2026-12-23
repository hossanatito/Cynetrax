// Small helpers shared by the fixture sites.

export const esc = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const range = (n, from = 0) => Array.from({ length: n }, (_, i) => i + from);
export const each = (list, fn) => list.map(fn).join('\n');
export const pageOf = (list, page, size) => list.slice((page - 1) * size, page * size);
export const slug = (s) =>
  s.normalize('NFD').replace(/ø/g, 'o').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** JSON that is safe inside a <script> element. */
export const json = (v) => JSON.stringify(v).replace(/</g, '\\u003c');

/** Page number from a query or path value; anything odd becomes 1. */
export const pageNo = (v) => Math.max(1, Number.parseInt(v, 10) || 1);

/** Seeded random source (mulberry32), so content is the same on every start. */
export function rng(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (min, max) => min + Math.floor(next() * (max - min + 1));
  const pick = (list) => list[int(0, list.length - 1)];
  const sample = (list, n) => {
    const pool = [...list];
    return range(Math.min(n, pool.length)).map(() => pool.splice(int(0, pool.length - 1), 1)[0]);
  };
  return { next, int, pick, sample };
}

const WORDS =
  'quiet river lantern morning paper garden signal copper window winter market harbour engine silver thread orchard mirror station velvet compass meadow puzzle ribbon shadow timber anchor bridge candle desert ember forest granite hollow island journal kettle ladder marble needle ocean pocket quartz saddle temple violet wagon'.split(' ');

export const cap = (s) => s[0].toUpperCase() + s.slice(1);
export const words = (r, n) => r.sample(WORDS, n).join(' ');
export const sentence = (r, min = 8, max = 14) => cap(words(r, r.int(min, max))) + '.';

export const FIRST = ['Amélie', 'Björn', 'Chloë', 'Dmitri', 'Esther', 'Fátima', 'Goran', 'Hana', 'Íñigo', 'Jun', 'Katya', 'Lucía', 'Marek', 'Noor', 'Örjan', 'Priya'];
export const LAST = ['Aldana', 'Brückner', 'Castellví', 'Dvořák', 'Eriksen', 'Fontaine', 'Grønning', 'Hartwell', 'Ibáñez', 'Jansen', 'Kowalska', 'Lindqvist', 'Marchetti', 'Novák', 'Okafor', 'Pellegrini'];

export const html = (body, extra = {}) => ({ type: 'text/html; charset=utf-8', body, ...extra });
/** A JSON answer for XHR; the server waits `delay` ms, or ?delay=ms when given. */
export const xhr = (data, delay = 200) => ({ type: 'application/json; charset=utf-8', body: JSON.stringify(data), delay });
export const redirect = (location, headers = {}) => ({ status: 302, type: 'text/plain', body: '', headers: { Location: location, ...headers } });

export const layout = ({ title, body, head = '', bodyAttrs = '' }) => `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<link rel="stylesheet" href="/static/site.css">
${head}</head>
<body${bodyAttrs ? ' ' + bodyAttrs : ''}>
${body}
</body>
</html>`;

export const svg = (label, hue, w = 120, h = 90) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="100%" height="100%" fill="hsl(${hue} 55% 78%)"/><text x="50%" y="54%" text-anchor="middle" font-family="sans-serif" font-size="14" fill="#333">${esc(label)}</text></svg>`;
export const image = (label, hue, w, h) => ({ type: 'image/svg+xml', body: svg(label, hue, w, h) });

// Just enough of Bootstrap's layout for the copies to look and flow like the originals.
export const CSS = `
*{box-sizing:border-box}body{margin:0;font:14px/1.43 "Helvetica Neue",Helvetica,Arial,sans-serif;color:#333}
a{color:#337ab7;text-decoration:none}a:hover{text-decoration:underline}img{max-width:100%}h1{font-size:30px}h2{font-size:24px}h3{font-size:20px}h4{font-size:17px}
.container{width:1140px;max-width:100%;margin:0 auto;padding:0 15px}.row{margin:0 -15px}.row::after,.clearfix::after{content:"";display:table;clear:both}
[class*="col-"]{float:left;padding:0 15px;min-height:1px}
.col-xs-6{width:50%}.col-md-2{width:16.66%}.col-md-3,.col-sm-4.col-md-3{width:25%}.col-md-4{width:33.33%}.col-md-8{width:66.66%}.col-md-9,.col-sm-8{width:75%}.col-md-10{width:83.33%}.col-md-12{width:100%}
ol.row{list-style:none;padding:0}ol.row>li{width:25%}
.text-center{text-align:center}.text-success{color:#3c763d}.text-danger{color:#a94442}.text-muted{color:#777}.pull-right,.float-end{float:right}
.table{width:100%;border-collapse:collapse}.table th,.table td{padding:8px;border-top:1px solid #ddd;text-align:left}
.btn{display:inline-block;padding:6px 12px;border:1px solid #2e6da4;border-radius:4px;background:#337ab7;color:#fff;cursor:pointer}.btn-block{display:block;width:100%;text-align:center}
.pagination{display:inline-block;padding:0;margin:20px 0}.pagination>li{display:inline}.pagination>li>*{float:left;padding:6px 12px;margin-left:-1px;border:1px solid #ddd}
.pagination>.active>*{background:#337ab7;color:#fff}.pagination>.disabled>*{color:#777}
.pager{padding:0;margin:20px 0;text-align:center;list-style:none}.pager li{display:inline}.pager li>a{display:inline-block;padding:5px 14px;border:1px solid #ddd;border-radius:15px}.pager .next>a{float:right}.pager .previous>a{float:left}
.quote{padding:10px;margin-bottom:30px;border:1px solid #333;border-radius:5px;box-shadow:2px 2px 3px #333}.quote .text{display:block;margin-bottom:5px;font:italic 18px Georgia,serif}.author{font-weight:bold;color:#3677e8}.tag{padding:2px 5px;border-radius:5px;background:#7ca3e6;color:#fff}.tag-item{display:block}
.country{height:150px}.product_pod{height:375px;overflow:hidden}.image_container{height:160px}.star-rating{color:#e6ce31}
.card{border:1px solid #ddd;border-radius:4px;padding:12px;margin-bottom:20px}.product-wrapper{height:390px}.product-wrapper img{height:180px;width:100%}
.glyphicon-flag::before{content:"\\2691"}.glyphicon-refresh::before{content:"\\21bb"}.glyphicon-refresh,.loader,.spinner{font-size:32px}
.vlist{height:480px;width:760px;overflow-y:auto;border:1px solid #ccc;position:relative}.vlist-inner{position:relative}.vrow{position:absolute;left:0;right:0;height:40px;display:flex;gap:20px;align-items:center;padding:0 10px;border-bottom:1px solid #eee}.vrow>*{width:160px}
#__next main{width:760px;margin:0 auto}[class^="Card_card"]{border-bottom:1px solid #ddd;padding:12px 0}[class^="Pagination_button"]{display:inline-block;padding:8px 16px;margin:16px 8px 16px 0;border-radius:6px;background:#111;color:#fff}[class*="Pagination_disabled"]{background:#bbb}
.pg-btn{padding:6px 12px;margin-right:4px}.pg-btn.active{font-weight:bold;background:#337ab7;color:#fff}
.edge-list{list-style:none;padding:0}.edge-list>li,.feed>.item{padding:10px 0;border-bottom:1px solid #eee}.ad{background:#fff7dd;padding:10px}
.grid{display:grid}.grid-cols-3{grid-template-columns:repeat(3,1fr)}.gap-6{gap:24px}.rounded-lg{border-radius:8px}.p-4{padding:16px}.shadow{box-shadow:0 1px 3px #0003}.h-40{height:160px}.w-full{width:100%}.flex{display:flex}.justify-between{justify-content:space-between}.font-semibold{font-weight:600}
`;
