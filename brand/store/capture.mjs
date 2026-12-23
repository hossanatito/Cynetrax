/** Runs the built extension on the made-up shop and keeps what it shows. Nothing in the pictures is drawn by hand. */
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ExcelJS from 'exceljs';
import { chromium } from 'playwright';
import { startShop } from './shop.mjs';

const HOST = 'harbourbooks.example';
const build = fileURLToPath(new URL('../../.output/chrome-mv3', import.meta.url));

/** A cell as a spreadsheet shows it, for the two formats the file uses. */
function shown(value, format = '') {
  if (value instanceof Date) return { text: value.toISOString().slice(0, 10), right: true };
  if (typeof value !== 'number') return { text: String(value ?? '') };
  const sign = format.match(/[£$€]/)?.[0];
  return { text: sign ? sign + value.toFixed(2) : String(value), right: true };
}

export async function capture() {
  const dir = mkdtempSync(join(tmpdir(), 'cynetrax-store-'));
  const ext = join(dir, 'ext');
  cpSync(build, ext, { recursive: true });
  // Site access is given up front, because no one is there to answer the browser's question.
  const manifest = JSON.parse(readFileSync(join(ext, 'manifest.json'), 'utf8'));
  manifest.host_permissions = [`http://${HOST}/*`];
  writeFileSync(join(ext, 'manifest.json'), JSON.stringify(manifest));

  const shop = await startShop();
  const context = await chromium.launchPersistentContext(join(dir, 'profile'), {
    channel: 'chromium',
    deviceScaleFactor: 3,
    acceptDownloads: true,
    args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--no-proxy-server', `--host-resolver-rules=MAP ${HOST}:80 127.0.0.1:${shop.port}`],
  });
  const shots = {};
  try {
    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
    const site = context.pages()[0];
    await site.setViewportSize({ width: 700, height: 509 });
    await site.goto(`http://${HOST}/new`);
    const tab = await worker.evaluate(async () => (await chrome.tabs.query({})).find((t) => t.url.includes('/new')).id);
    const panel = await context.newPage();
    const size = (width, height) => panel.setViewportSize({ width, height });
    await size(350, 509);
    await panel.goto(`chrome-extension://${new URL(worker.url()).host}/sidepanel.html?tab=${tab}`);
    const $ = (id) => panel.getByTestId(id);
    const keep = async (name, page = panel) => {
      await panel.mouse.move(0, 0);
      await page.waitForTimeout(500);
      shots[name] = (await page.screenshot()).toString('base64');
    };
    const click = async (selector) => {
      const box = await site.locator(selector).first().boundingBox();
      await site.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await site.mouse.down();
      await site.mouse.up();
      await site.waitForTimeout(350);
    };

    await $('start-picking').click();
    await $('cancel-picking').waitFor();
    for (const part of ['.title', '.author', '.price', '.published']) await click(`.book ${part}`);
    // The pointer rests on the second title, which outlines it in black.
    await site.locator('.book .title').nth(1).hover();
    await keep('pickSite', site);
    await keep('pickPanel');

    await $('done-picking').click();
    await $('next-candidate').first().waitFor();
    await site.evaluate(() => scrollTo(0, document.body.scrollHeight));
    await keep('nextSite', site);
    await keep('nextPanel');

    await size(380, 700);
    await $('delay-min').fill('0.6');
    await $('delay-max').fill('0.9');
    await $('start-run').click();
    await panel.waitForFunction(() => document.querySelector('[data-testid=row-count]')?.dataset.count >= 96);
    await keep('runPanel');
    await $('stop-reason').waitFor();
    await size(380, 760);
    await keep('resultPanel');

    const [file] = await Promise.all([panel.waitForEvent('download'), $('export-xlsx').click()]);
    const book = new ExcelJS.Workbook();
    await book.xlsx.readFile(await file.path());
    const sheet = book.worksheets[0];
    shots.file = file.suggestedFilename();
    shots.formats = [3, 4].map((c) => sheet.getRow(2).getCell(c).numFmt);
    shots.rows = [];
    sheet.eachRow((row) => shots.rows.push(row.values.slice(1).map((v, i) => shown(v?.text ?? v, row.getCell(i + 1).numFmt))));

    await $('recipe-name').fill('New books with prices');
    await $('save-recipe').click();
    await $('recipe-status').getByText('Saved').waitFor();
    await $('tab-recipes').click();
    await panel.getByLabel('More for New books with prices').click();
    const [saved] = await Promise.all([panel.waitForEvent('download'), $('recipe-export').click()]);
    const recipe = JSON.parse(readFileSync(await saved.path(), 'utf8'));
    for (const [name, host, limits] of [
      ['Flats to rent, city centre', 'lettings.example', { maxPages: 20 }],
      ['Conference speakers', 'summit.example', {}],
    ]) {
      const path = join(dir, `${host}.json`);
      writeFileSync(path, JSON.stringify({ ...recipe, recipe: { ...recipe.recipe, name, site: host, startUrl: `https://${host}/`, limits } }));
      await $('recipe-file').setInputFiles(path);
      await panel.getByText(name, { exact: true }).waitFor();
    }
    // Opened afresh, so no message about the import is left on screen.
    await $('tab-history').click();
    await $('tab-recipes').click();
    await size(340, 620);
    await keep('recipesPanel');
  } finally {
    await context.close();
    await shop.close();
    rmSync(dir, { recursive: true, force: true });
  }
  return shots;
}
