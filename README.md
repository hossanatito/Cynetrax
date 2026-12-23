<img src="assets/icon/icon.svg" alt="" width="72">

# Cynetrax

A Chrome and Firefox extension that turns one or two selected items on a web page into a clean CSV or Excel file, across as many pages as you allow. Everything runs in the browser: no accounts, no servers, no monthly cost.

- [How to use it](docs/HELP.md)
- [Privacy](docs/PRIVACY.md)
- [Logo, icons and store pictures](assets/README.md)
- [Product requirements](docs/PRD.md)
- [Build phases and module map](docs/PHASES.md)

## Install for personal use

```
npm install
npm run build
```

- **Chrome 116 or later:** open `chrome://extensions`, turn on Developer mode, choose **Load unpacked** and select `.output/chrome-mv3`.
- **Firefox 140 or later:** open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on** and select `.output/firefox-mv3/manifest.json`. A temporary add-on goes away when Firefox closes. To keep it, run `npm run zip` and have Mozilla sign the file as an unlisted add-on.

Before signing, change the add-on id `cynetrax@cynetrax.local` in `wxt.config.ts` to one of your own.

## Develop

| Command | What it does |
| --- | --- |
| `npm run dev`, `npm run dev:firefox` | Browser with the extension, reloading on change |
| `npm run ui` | The panel alone, with a made-up page behind it |
| `npm test` | Unit tests |
| `npm run test:e2e` | Builds, then runs every test site in real Chrome and Firefox (about 4 minutes) |
| `npm run test:live` | The PRD's public test sites, compared row by row with the sites themselves |
| `npm run fixtures` | The local test sites on port 4310 |
| `npm run typecheck` | Types |

The end-to-end tests need Playwright's Chromium (`npx playwright install chromium`), Firefox and geckodriver. Set `FIREFOX_BIN` and `GECKODRIVER_BIN` if they are not in the usual place. To run one browser: `npx vitest run -c vitest.e2e.config.ts chrome`.

## How it is put together

| Folder | Role |
| --- | --- |
| `src/shared` | Data types and the interfaces between modules |
| `src/core/matching` | From picked elements to a pattern, and from a pattern to rows |
| `src/core/pagination` | Finding the next page, moving on, and knowing when the last page is reached |
| `src/core/runner` | The run: limits, delays, pause, resume |
| `src/core/output` | Numbers and dates, duplicates, CSV, Excel, clipboard |
| `src/storage` | Rows, runs and recipes in IndexedDB; recipe files |
| `src/bridge` | Messages to the page, outlines, picking, tabs, site access |
| `src/ui` | The side panel |
| `src/entrypoints` | `background` opens the panel, `page` runs inside the web page, `sidepanel` is the panel |
| `tests/fixtures` | Local copies of the PRD's test sites |
