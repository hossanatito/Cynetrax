// Draws the toolbar icons from the SVG files. Run: npm run icons
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const browser = await chromium.launch();
for (const size of [16, 32, 48, 96, 128]) {
  // 16px has a drawing of its own: larger, with an eye of exactly one pixel.
  const svg = readFileSync(here(size === 16 ? '../icon/icon-16.svg' : '../icon/icon.svg'), 'utf8');
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`);
  const png = await page.screenshot({ omitBackground: true });
  // The extension is built from public/. The copy keeps all the artwork in one place.
  writeFileSync(here(`../../public/icon/${size}.png`), png);
  writeFileSync(here(`../icon/icon-${size}.png`), png);
  await page.close();
}
await browser.close();
