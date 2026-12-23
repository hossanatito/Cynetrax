// Draws the toolbar icons from the SVG files. Run: npm run icons
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const browser = await chromium.launch();
for (const size of [16, 32, 48, 96, 128]) {
  // 16px has a drawing of its own: larger, with an eye of exactly one pixel.
  const svg = readFileSync(here(size === 16 ? 'icon-16.svg' : 'icon.svg'), 'utf8');
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`);
  await page.screenshot({ path: here(`../public/icon/${size}.png`), omitBackground: true });
  await page.close();
}
await browser.close();
