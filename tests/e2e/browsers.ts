/**
 * One small interface over Chrome (Playwright) and Firefox (Selenium), so every
 * run is tested the same way in both.
 *
 * The panel is opened as a page with ?tab=<id>: neither tool can click inside
 * the browser's own side panel. Site access is granted in the test copy of the
 * manifest, because the browser's permission prompt cannot be clicked either.
 */
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';
import { Builder, By, type WebDriver } from 'selenium-webdriver';
import firefox from 'selenium-webdriver/firefox.js';

export type BrowserName = 'chrome' | 'firefox';

export interface Side {
  goto(url: string): Promise<void>;
  url(): Promise<string>;
  /** Run a function body in the page. `arg` is available as `arg`. May return a promise. */
  eval<T>(body: string, arg?: unknown): Promise<T>;
}

export interface TestBrowser {
  name: BrowserName;
  page: Side & {
    /** Real mouse click in the middle of the nth match, optionally inside a frame. */
    click(selector: string, n?: number, frame?: string): Promise<void>;
    /** Real mouse drag over the text of the nth match, from/to as shares of its width. */
    drag(selector: string, n: number, from: number, to: number): Promise<void>;
    /** Real key press, sent to the focused element of the page or of a frame in it. */
    key(key: string, frame?: string): Promise<void>;
    close(): Promise<void>;
  };
  panel: Side;
  /** New target tab, with the panel attached to it (as after a closed tab or a restart). */
  reopen(url: string): Promise<void>;
  downloads: string;
  quit(): Promise<void>;
}

const HOSTS = [
  'http://127.0.0.1/*', 'http://localhost/*',
  // tests/live
  'https://quotes.toscrape.com/*', 'https://books.toscrape.com/*', 'https://www.scrapethissite.com/*', 'https://webscraper.io/*',
];

function testBuild(name: BrowserName): string {
  const source = resolve(`.output/${name}-mv3`);
  if (!existsSync(source)) throw new Error(`Missing ${source}: run "npm run build" first.`);
  const dir = mkdtempSync(join(tmpdir(), `cynetrax-${name}-`));
  cpSync(source, dir, { recursive: true });
  const file = join(dir, 'manifest.json');
  const manifest = JSON.parse(readFileSync(file, 'utf8'));
  manifest.host_permissions = HOSTS;
  // Tests never look for a newer release.
  delete manifest.browser_specific_settings?.gecko?.update_url;
  writeFileSync(file, JSON.stringify(manifest));
  return dir;
}

/** The add-on id Firefox knows the test build by. */
function geckoId(dir: string): string {
  return JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')).browser_specific_settings.gecko.id;
}

export function launch(name: BrowserName): Promise<TestBrowser> {
  return name === 'chrome' ? launchChrome() : launchFirefox();
}

const wrap = (body: string) => `(async (arg) => { ${body} })`;

async function launchChrome(): Promise<TestBrowser> {
  const ext = testBuild('chrome');
  const profile = mkdtempSync(join(tmpdir(), 'cynetrax-profile-'));
  const downloads = mkdtempSync(join(tmpdir(), 'cynetrax-dl-'));
  const context = await chromium.launchPersistentContext(profile, {
    // CHROME_BIN: a local Chromium-based browser, when Playwright's own cannot be downloaded.
    ...(process.env.CHROME_BIN ? { executablePath: process.env.CHROME_BIN } : { channel: 'chromium' }),
    headless: true,
    viewport: { width: 1200, height: 800 },
    acceptDownloads: true,
    // Newer Chrome builds ignore --load-extension, so the extension is installed
    // through the DevTools protocol, which this switch allows.
    args: ['--enable-unsafe-extension-debugging'],
    ignoreDefaultArgs: ['--disable-extensions'],
  });
  const browserSession = await context.browser()!.newBrowserCDPSession();
  const started = context.waitForEvent('serviceworker', (w) => w.url().startsWith('chrome-extension://'));
  await browserSession.send('Extensions.loadUnpacked', { path: ext });
  const worker = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://')) ?? (await started);
  const id = new URL(worker.url()).host;
  let target = context.pages()[0] ?? (await context.newPage());
  const panel = await context.newPage();
  panel.on('download', (d) => void d.saveAs(join(downloads, d.suggestedFilename())));
  // The system save dialog cannot be clicked, so exports take the download path, as in Firefox.
  await panel.addInitScript(() => Object.defineProperty(window, 'showSaveFilePicker', { value: undefined, configurable: true }));
  panel.on('pageerror', (e) => console.error('panel error:', e.message));

  async function attach(url: string) {
    await target.goto(url);
    const tab = await worker.evaluate(
      async (u) => {
        const { tabs } = (globalThis as unknown as { chrome: { tabs: { query(q: object): Promise<{ id: number; url?: string }[]> } } }).chrome;
        return (await tabs.query({})).filter((t) => t.url === u).pop()?.id;
      },
      target.url(),
    );
    await panel.goto(`chrome-extension://${id}/sidepanel.html?tab=${tab}`);
    await target.bringToFront();
  }

  const box = async (selector: string, n: number, frame?: string) => {
    const root = frame ? target.frameLocator(frame) : target;
    const el = root.locator(selector).nth(n);
    await el.scrollIntoViewIfNeeded();
    const b = await el.boundingBox();
    if (!b) throw new Error(`${selector} [${n}] is not visible`);
    return b;
  };

  return {
    name: 'chrome',
    downloads,
    page: {
      goto: async (url) => void (await target.goto(url)),
      url: async () => target.url(),
      eval: (body, arg) => target.evaluate(`${wrap(body)}(${JSON.stringify(arg ?? null)})`),
      async click(selector, n = 0, frame) {
        const b = await box(selector, n, frame);
        await target.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 2 });
        await target.mouse.down();
        await target.mouse.up();
      },
      async drag(selector, n, from, to) {
        const b = await box(selector, n);
        await target.mouse.move(b.x + b.width * from, b.y + b.height / 2);
        await target.mouse.down();
        await target.mouse.move(b.x + b.width * to, b.y + b.height / 2, { steps: 6 });
        await target.mouse.up();
      },
      key: (key) => target.keyboard.press(key),
      close: () => target.close(),
    },
    panel: {
      goto: async (url) => void (await panel.goto(url)),
      url: async () => panel.url(),
      eval: (body, arg) => panel.evaluate(`${wrap(body)}(${JSON.stringify(arg ?? null)})`),
    },
    async reopen(url) {
      if (target.isClosed()) target = await context.newPage();
      await attach(url);
    },
    async quit() {
      await context.close();
      for (const d of [ext, profile, downloads]) rmSync(d, { recursive: true, force: true });
    },
  };
}

async function launchFirefox(): Promise<TestBrowser> {
  const ext = testBuild('firefox');
  const downloads = mkdtempSync(join(tmpdir(), 'cynetrax-dl-'));
  const uuid = crypto.randomUUID();
  const options = new firefox.Options()
    .addArguments('-headless', '--width=1200', '--height=900')
    .setPreference('extensions.webextensions.uuids', JSON.stringify({ [geckoId(ext)]: uuid }))
    .setPreference('browser.download.folderList', 2)
    .setPreference('browser.download.dir', downloads)
    .setPreference('browser.download.useDownloadDir', true);
  if (process.env.FIREFOX_BIN) options.setBinary(process.env.FIREFOX_BIN);
  // Newer versions only open extension pages for a driver with system access.
  const gecko = new firefox.ServiceBuilder(process.env.GECKODRIVER_BIN).addArguments('--allow-system-access').build();
  const address = await gecko.start();
  const driver: WebDriver = await new Builder().usingServer(address).forBrowser('firefox').setFirefoxOptions(options).build();
  await driver.manage().setTimeouts({ script: 120_000 });
  // Installed as a folder: Selenium's own call zips it first, and Firefox 140
  // cannot read page scripts out of a zipped add-on inside some containers.
  const session = (await driver.getSession()).getId();
  const installed = await fetch(`${address.replace(/\/$/, '')}/session/${session}/moz/addon/install`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ path: ext, temporary: true }),
  });
  if (!installed.ok) throw new Error(`Could not install the extension: ${await installed.text()}`);
  // Two windows, so neither the page nor the panel is a throttled background tab.
  let target = await driver.getWindowHandle();
  await driver.switchTo().newWindow('window');
  const panel = await driver.getWindowHandle();
  const base = `moz-extension://${uuid}/sidepanel.html`;

  // Selenium has one focused window, so calls are queued.
  let queue: Promise<unknown> = Promise.resolve();
  const within = <T>(handle: () => string, work: () => Promise<T>): Promise<T> => {
    const next = queue.then(async () => {
      await driver.switchTo().window(handle());
      return work();
    });
    queue = next.catch(() => {});
    return next;
  };
  const evaluate = async <T>(body: string, arg: unknown): Promise<T> => {
    const r = (await driver.executeAsyncScript(
      `const done = arguments[arguments.length - 1];
       ${wrap(body)}(arguments[0]).then((v) => done({ v }), (e) => done({ e: String(e) }));`,
      arg ?? null,
    )) as { v: T; e?: string };
    if (r.e) throw new Error(r.e);
    return r.v;
  };
  const side = (handle: () => string): Side => ({
    goto: (url) => within(handle, () => driver.get(url)),
    url: () => within(handle, () => driver.getCurrentUrl()),
    eval: (body, arg) => within(handle, () => evaluate(body, arg)),
  });
  const find = async (selector: string, n: number) => {
    const el = (await driver.findElements(By.css(selector)))[n];
    if (!el) throw new Error(`${selector} [${n}] not found`);
    await driver.executeScript('arguments[0].scrollIntoView({ block: "center" })', el);
    return el;
  };

  return {
    name: 'firefox',
    downloads,
    page: {
      ...side(() => target),
      click: (selector, n = 0, frame) =>
        within(
          () => target,
          async () => {
            if (frame) await driver.switchTo().frame(await driver.findElement(By.css(frame)));
            const el = await find(selector, n);
            await driver.actions().move({ origin: el }).press().release().perform();
            if (frame) await driver.switchTo().defaultContent();
          },
        ),
      drag: (selector, n, from, to) =>
        within(
          () => target,
          async () => {
            const el = await find(selector, n);
            const { width } = await el.getRect();
            const at = (share: number) => Math.round((share - 0.5) * width);
            await driver
              .actions()
              .move({ origin: el, x: at(from) })
              .press()
              .move({ origin: el, x: at((from + to) / 2) })
              .move({ origin: el, x: at(to) })
              .release()
              .perform();
          },
        ),
      key: (key, frame) =>
        within(
          () => target,
          async () => {
            if (frame) await driver.switchTo().frame(await driver.findElement(By.css(frame)));
            await driver.actions().sendKeys(key).perform();
            if (frame) await driver.switchTo().defaultContent();
          },
        ),
      close: () => within(() => target, () => driver.close()),
    },
    panel: side(() => panel),
    async reopen(url) {
      const open = await driver.getAllWindowHandles();
      if (!open.includes(target)) {
        await driver.switchTo().window(panel);
        await driver.switchTo().newWindow('window');
        target = await driver.getWindowHandle();
      }
      await within(() => target, () => driver.get(url));
      await within(() => panel, async () => {
        await driver.get(base);
        const tab = await evaluate<number>(
          `const here = await browser.tabs.getCurrent();
           return (await browser.tabs.query({})).filter((t) => t.id !== here.id).pop().id;`,
          null,
        );
        await driver.get(`${base}?tab=${tab}`);
      });
    },
    async quit() {
      await driver.quit();
      await gecko.kill();
      for (const d of [ext, downloads]) rmSync(d, { recursive: true, force: true });
    },
  };
}

export async function until<T>(what: string, check: () => Promise<T | null | undefined | false>, ms = 20_000): Promise<T> {
  const end = Date.now() + ms;
  let last: unknown;
  while (Date.now() < end) {
    try {
      const v = await check();
      if (v !== null && v !== undefined && v !== false) return v as T;
    } catch (e) {
      last = e;
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`Timed out waiting for ${what}${last ? `: ${last}` : ''}`);
}

export async function downloaded(dir: string, ext: string): Promise<string> {
  return until(`a ${ext} download`, async () => {
    const names = readdirSync(dir);
    const f = names.find((n) => n.endsWith(ext));
    // Firefox makes an empty file first and fills it at the end.
    return f && !names.some((n) => n.endsWith('.part')) && statSync(join(dir, f)).size > 0 ? join(dir, f) : null;
  });
}
