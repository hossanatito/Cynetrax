<img src="assets/icon/icon.svg" alt="" width="72">

# Cynetrax

[![CI](https://github.com/hossanatito/cynetrax/actions/workflows/ci.yml/badge.svg)](https://github.com/hossanatito/cynetrax/actions/workflows/ci.yml)

A Chrome and Firefox extension that turns one or two selected items on a web page into a clean CSV or Excel file, across as many pages as you allow. Everything runs in the browser: no accounts, no servers, no monthly cost.

- [How to use it](docs/HELP.md)
- [Privacy](docs/PRIVACY.md)
- Support: support@cynosurictechlabs.net
- [Logo, icons and store pictures](assets/README.md)
- [Product requirements](docs/PRD.md)
- [Build phases and module map](docs/PHASES.md)

## Install

Cynetrax is not in the Chrome Web Store or on addons.mozilla.org. Download it from the [latest release](https://github.com/hossanatito/cynetrax/releases/latest).

- **Chrome, Edge or another Chromium browser, version 116 or later:**
  1. Unzip `cynetrax-<version>-chrome.zip` into a folder you will keep. The browser loads Cynetrax from there.
  2. Open `chrome://extensions` (or `edge://extensions`) and turn on **Developer mode**.
  3. Choose **Load unpacked** and select the folder.
  - To update, unzip the new version over the same folder and press the reload button on the Cynetrax card. Chromium browsers only update extensions from their stores by themselves.
- **Firefox 140 or later:** open `cynetrax-<version>-firefox.xpi` from the release page and choose **Add**. The file is signed by Mozilla, so it stays installed. New versions install by themselves.

### From source

```
npm install
npm run build
```

- **Chrome:** load `.output/chrome-mv3` with **Load unpacked**, as above.
- **Firefox:** open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on** and select `.output/firefox-mv3/manifest.json`. A temporary add-on goes away when Firefox closes.

## Releasing

Every push to `main` and every pull request runs [CI](.github/workflows/ci.yml): types, unit tests, both builds, and the end-to-end tests in Chromium and Firefox. The built zips are attached to each run for 14 days.

To publish a version:

1. Set `version` in `package.json` (for example `0.2.0`) and commit. Each version must be higher than the last one Mozilla signed.
2. Tag that commit and push the tag: `git tag v0.2.0 && git push origin v0.2.0`.

The [release workflow](.github/workflows/release.yml) runs CI again, then:

- builds both browsers;
- has Mozilla sign the Firefox build as an unlisted add-on (it is not published on addons.mozilla.org);
- publishes a GitHub Release with the Chrome zip, the signed Firefox `.xpi`, the `updates.json` Firefox checks for new versions, and install steps.

One-time setup for signing:

1. Sign in at [addons.mozilla.org](https://addons.mozilla.org/developers/) and open **Tools → Manage API Keys**.
2. In this repository, open **Settings → Secrets and variables → Actions** and add the two values as `AMO_JWT_ISSUER` and `AMO_JWT_SECRET`.

Without these secrets the release still goes out, with an unsigned Firefox zip that only loads as a temporary add-on.

The Firefox add-on id is `cynetrax@hossanatito.github.io`, set in `wxt.config.ts`. Mozilla ties every signed version to it, so it must never change.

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

The end-to-end tests need Playwright's Chromium (`npx playwright install chromium`), Firefox and geckodriver. Set `FIREFOX_BIN` and `GECKODRIVER_BIN` if they are not in the usual place. If Playwright's Chromium cannot be downloaded, set `CHROME_BIN` to another Chromium-based browser, such as Edge. To run one browser: `npx vitest run -c vitest.e2e.config.ts chrome`.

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
