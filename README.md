<p align="center">
  <img src="assets/icon/icon.svg" alt="Cynetrax logo" width="72">
</p>

<h1 align="center">Cynetrax</h1>

<p align="center">
  <strong>Turn any web page list into a clean Excel or CSV spreadsheet.</strong><br>
  Free, open-source browser extension for Chrome, Microsoft Edge and Firefox on Windows.
</p>

<p align="center">
  <a href="https://cynetrax.appsdyno.com">Website</a> ·
  <a href="https://github.com/hossanatito/cynetrax/releases/latest">Download Latest Release</a> ·
  <a href="docs/HELP.md">Usage Guide</a> ·
  <a href="https://cynetrax.appsdyno.com/privacy.html">Privacy Policy</a>
</p>

<p align="center">
  <a href="https://github.com/hossanatito/cynetrax/actions/workflows/ci.yml"><img src="https://github.com/hossanatito/cynetrax/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-007a4d.svg" alt="MIT License"></a>
</p>

---

Click one item in a list on any web page, and Cynetrax finds every similar item across as many pages as you allow, then exports a ready-to-use Excel (`.xlsx`) or CSV spreadsheet.

Everything runs inside your browser on your own computer: **no accounts, no remote servers, no tracking, and nothing to pay.**

<p align="center">
  <img src="site/public/assets/screenshots/pick.webp" alt="Cynetrax matching repeated items on a web page" width="840">
</p>

## Download & Install (Windows)

Download the latest build from the **[GitHub Releases page](https://github.com/hossanatito/cynetrax/releases/latest)**.

### Chrome or Microsoft Edge (version 116 or later)
1. Download **`cynetrax-<version>-chrome.zip`** from the [latest release](https://github.com/hossanatito/cynetrax/releases/latest) and unzip it into a folder you will keep.
2. Open **`chrome://extensions`** (or **`edge://extensions`**) and turn on **Developer mode** in the top-right corner.
3. Click **Load unpacked** and select the unzipped folder.

> **Updating:** Unzip the new release over the same folder, then click the reload icon on the Cynetrax card.

### Firefox (version 140 or later)
1. Open the [latest release](https://github.com/hossanatito/cynetrax/releases/latest) in Firefox and click **`cynetrax-<version>-firefox.xpi`**.
2. Click **Add** when Firefox prompts you.
3. The file is signed by Mozilla, so it stays installed permanently and updates automatically.

## How to Use

1. **Open any page with a list** (products, listings, tables, directories) and click the Cynetrax icon in your browser toolbar.
2. **Allow access for that site** when prompted, then click **Start picking** and click one item such as a title. Click extra fields (price, author, date) to add columns.
3. **Check the next page.** Cynetrax automatically detects Next buttons, page numbers, Load more controls, and endless scrolling.
4. **Run and export.** Watch rows collect page by page, pause or resume anytime, and export to **Excel (`.xlsx`)**, **CSV**, or your **clipboard**. You can also save a **Recipe** to repeat the same extraction in one click.

See the full **[Usage Guide](docs/HELP.md)** for tips, shortcuts, and limits.

## Privacy

Cynetrax collects **zero data**:
- No accounts, no analytics, and no remote servers.
- Only reads pages on sites where you explicitly click **Allow access to this site**.
- Extracted rows, history, and recipes stay stored locally inside your browser until you delete them.

Read the full **[Privacy Policy](docs/PRIVACY.md)** (also published at [cynetrax.appsdyno.com/privacy](https://cynetrax.appsdyno.com/privacy)).

## Support

Need help or have a question? Email **support@cynosurictechlabs.net** or open an issue on GitHub.

---

<details>
<summary><strong>For Developers (Build from Source, Tests &amp; Releasing)</strong></summary>

### Build from source

```bash
npm install
npm run build
```

- **Chrome / Edge:** Load `.output/chrome-mv3` via **Load unpacked** in `chrome://extensions`.
- **Firefox:** Open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on**, and select `.output/firefox-mv3/manifest.json`.

### Common commands

| Command | Purpose |
| --- | --- |
| `npm run dev` / `npm run dev:firefox` | Run extension in browser with live reload |
| `npm run ui` | Run the side panel UI standalone against a mock page |
| `npm test` | Run unit tests |
| `npm run test:e2e` | Build and run end-to-end tests in Chromium and Firefox |
| `npm run test:live` | Test against public fixture sites |
| `npm run typecheck` | Run TypeScript type checking |

### Project structure

| Folder | Role |
| --- | --- |
| `src/core/matching` | Turns picked elements into repeating item patterns and rows |
| `src/core/pagination` | Detects and advances Next buttons, page links, Load more, and scroll |
| `src/core/runner` | Manages limits, delays, pause, and resume |
| `src/core/output` | Formats numbers/dates, deduplicates rows, exports CSV, Excel, and clipboard |
| `src/storage` | Local IndexedDB storage for runs, rows, and shareable recipes |
| `src/bridge` | Page messaging, selection overlays, picker, and per-site permissions |
| `src/ui` | Extension side panel interface |
| `site/` | Static landing page and Cloudflare Workers configuration |

### Releasing

1. Update `version` in `package.json` and commit.
2. Push a matching tag: `git tag v0.2.0 && git push origin v0.2.0`.
3. The [release workflow](.github/workflows/release.yml) runs CI, signs the Firefox build via Mozilla AMO (when `AMO_JWT_ISSUER` and `AMO_JWT_SECRET` are set), and publishes the GitHub Release.

More technical docs: [Product Requirements](docs/PRD.md) · [Build Phases](docs/PHASES.md) · [Brand Assets](assets/README.md)

</details>

## License

Released under the **[MIT License](LICENSE)**.
