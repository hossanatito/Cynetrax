/**
 * Makes the pictures for the Chrome and Firefox stores. Run: npm run build && npm run store
 * The panels, pages and rows come from capture.mjs; this file only arranges them.
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { capture } from './capture.mjs';

const at = (path) => fileURLToPath(new URL(path, import.meta.url));
const data = (path, type) => `data:${type};base64,${readFileSync(at(path)).toString('base64')}`;
const svg = (name) => data(`../${name}.svg`, 'image/svg+xml');
const font = data('../../node_modules/@fontsource-variable/figtree/files/figtree-latin-wght-normal.woff2', 'font/woff2');

const s = await capture();
const img = (name, style = '') => `<img src="data:image/png;base64,${s[name]}" style="${style}">`;

const css = `
@font-face { font-family: Figtree; src: url(${font}); font-weight: 300 900 }
* { box-sizing: border-box; margin: 0 }
body { position: relative; overflow: hidden; font-family: Figtree; color: #000; background: #dbe0e0 }
body.green { background: #007a4d; color: #fff }
img { display: block }
h1 { font-size: 58px; line-height: 1.04; font-weight: 700; letter-spacing: -.028em; text-wrap: balance }
p { font-size: 25px; line-height: 1.36; font-weight: 450; margin-top: 18px; text-wrap: pretty }
.top { padding: 42px 50px 0 }
.top p { margin-top: 10px }
.window { position: absolute; left: 50px; top: 178px; width: 1180px; border-radius: 14px 14px 0 0; overflow: hidden; background: #fff; box-shadow: 0 0 0 1px rgb(0 0 0 / .16) }
.address { display: flex; align-items: center; gap: 14px; height: 50px; padding: 0 16px; background: #ececec; font-size: 16px; color: #444 }
.address span { flex: 1; height: 32px; border-radius: 16px; background: #fff; line-height: 32px; padding: 0 16px }
.split { display: flex; border-top: 1px solid #d0d0d0 }
.split img + img { border-left: 1px solid #cfcfcf }
.side { position: absolute; left: 64px; top: 0; height: 100%; display: grid; align-content: center }
.panel { position: absolute; border-radius: 16px; box-shadow: 0 0 0 1px rgb(0 0 0 / .16); overflow: hidden }
table { border-collapse: collapse; font-size: 17px; background: #fff; width: 100% }
td, th { border: 1px solid #dcdcdc; height: 34px; padding: 0 11px; white-space: nowrap; text-align: left; font-weight: 450 }
thead th, tbody th { background: #f1f1f1; color: #5a5a5a; text-align: center; font-size: 15px }
tbody tr:first-child td { font-weight: 700 }
td.right { text-align: right }
`;

const windowed = (path, page, panel) => `<div class="window"><div class="address"><span>harbourbooks.example/${path}</span><img src="${svg('icon')}" width="28"></div>
<div class="split">${img(page, 'width:787px')}${img(panel, 'width:393px')}</div></div>`;

const COLUMNS = 4;
const grid = `<table><thead><tr><th></th>${[...'ABCDEF'].slice(0, COLUMNS).map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${s.rows.slice(0, 22).map((r, i) => `<tr><th>${i + 1}</th>${r.slice(0, COLUMNS).map((c) => `<td class="${c.right ? 'right' : ''}">${c.text}</td>`).join('')}</tr>`).join('')}</tbody></table>`;

/** The start screen's picture, large: the hound is the pointer. Its green edge keeps it apart from the rows. */
const mark = readFileSync(at('../mark-on-green.svg'), 'utf8').replace(/^<svg[^>]*>|<title>.*<\/title>|<\/svg>\s*$/g, '');
const scene = `<svg style="position:absolute;left:770px;top:0" width="630" height="560" viewBox="0 0 630 560" fill="none">
${[330, 250, 290].map((w, i) => `<g transform="translate(0 ${86 + i * 136})"><rect x="4" y="8" width="96" height="96" rx="16" fill="#fff" fill-opacity=".25"/><rect x="126" y="12" width="${w + 28}" height="54" rx="13" stroke="#fff" stroke-width="5"/><rect x="140" y="27" width="${w}" height="24" rx="6" fill="#fff"/><rect x="140" y="84" width="150" height="16" rx="5" fill="#fff" fill-opacity=".25"/></g>`).join('')}
<g transform="translate(226 128) scale(5.6)"><circle cx="27" cy="22" r="3.2" fill="#007a4d"/><g stroke="#007a4d" stroke-width="5" stroke-linejoin="round">${mark}</g>${mark}</g></svg>`;

const PICTURES = [
  ['screenshot-1-pick', 1280, 800, 'green', `<div class="top"><h1>Click one. Get the whole list.</h1><p>Pick a title or a price, and Cynetrax finds every item like it.</p></div>${windowed('new', 'pickSite', 'pickPanel')}`],
  ['screenshot-2-next-page', 1280, 800, '', `<div class="top"><h1>It finds the next page too.</h1><p>Next buttons, page numbers, Load more and endless scrolling.</p></div>${windowed('new', 'nextSite', 'nextPanel')}`],
  ['screenshot-3-run', 1280, 800, '', `<div class="side" style="width:560px"><h1>Then it reads every page for you.</h1><p>Watch the rows come in, page by page. Pause when you like, and carry on later from the same place.</p></div>${img('runPanel', 'width:520px').replace('<img', '<img class="panel"').replace('style="', 'style="left:690px;top:56px;')}`],
  ['screenshot-4-export', 1280, 800, '', `<div class="top"><h1>A clean spreadsheet, ready to use.</h1><p>Real numbers and dates. Export to Excel or CSV, or copy.</p></div>
    ${img('resultPanel').replace('<img', '<img class="panel"').replace('style="', 'style="left:50px;top:186px;width:400px;')}
    <div class="panel" style="left:486px;top:186px;width:744px;background:#fff"><div style="height:46px;line-height:46px;padding:0 16px;font-size:17px;font-weight:600">${s.file}</div>${grid}</div>`],
  ['screenshot-5-recipes', 1280, 800, 'green', `<div class="side" style="width:560px"><img src="${svg('mark-on-green')}" width="104" style="margin:0 0 34px -4px"><h1>Save it once. Run it again in one click.</h1><p>Your recipes and rows stay on your computer. No account, and nothing to pay.</p></div>${img('recipesPanel').replace('<img', '<img class="panel"').replace('style="', 'style="left:712px;top:56px;width:500px;')}`],
  ['banner-1400x560', 1400, 560, 'green', `<div style="position:absolute;left:84px;top:168px;font-size:124px;line-height:1;font-weight:750;letter-spacing:-.012em">Cynetrax</div><p style="position:absolute;left:92px;top:302px;font-size:38px;line-height:1.2;font-weight:550;letter-spacing:-.012em">Turn lists on the web<br>into spreadsheets</p>${scene}`],
  ['tile-440x280', 440, 280, 'green', `<img src="${svg('mark-on-green')}" style="position:absolute;left:158px;top:44px;width:124px"><div style="position:absolute;left:0;width:100%;top:184px;text-align:center;font-size:47px;line-height:1;font-weight:750;letter-spacing:-.008em">Cynetrax</div>`],
];

mkdirSync(at('images'), { recursive: true });
const browser = await chromium.launch();
await Promise.all(
  PICTURES.map(async ([name, width, height, look, body]) => {
    const page = await browser.newPage({ viewport: { width, height } });
    await page.setContent(`<style>${css}body{width:${width}px;height:${height}px}</style><body class="${look}">${body}`);
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([...document.images].map((i) => i.decode()));
    });
    await page.screenshot({ path: at(`images/${name}.png`) });
  }),
);
// Chrome wants 96px of artwork with 16px of nothing around it.
const page = await browser.newPage({ viewport: { width: 128, height: 128 } });
await page.setContent(`<style>body{margin:16px}img{display:block;width:96px}</style><img src="${svg('icon')}">`);
await page.screenshot({ path: at('images/icon-128.png'), omitBackground: true });
await browser.close();
console.log(`Made ${PICTURES.length + 1} pictures. The file's formats: ${s.formats.join(', ')}`);
