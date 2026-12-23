# Store pages

The text is in [LISTING.md](LISTING.md). To make the pictures again after a change to the panel: `npm run build && npm run store`.

| File | Chrome Web Store | Firefox Add-ons |
| --- | --- | --- |
| `screenshot-1` to `screenshot-5` (1280 × 800) | Screenshots, in this order | Screenshots, in this order |
| `tile-440x280.png` | Small promo tile | Not used |
| `banner-1400x560.png` | Marquee promo tile | Not used |
| `icon-128.png` | Store icon, with the clear edge Chrome asks for | Icon |

- `../scripts/shop.mjs` is a made-up bookshop, so no real site, book or person is shown.
- `../scripts/capture.mjs` runs the built extension on it. The panels, outlines and rows are what the extension really shows and exports.
- `../scripts/store.mjs` adds the headlines and frames. The browser window and the spreadsheet around the real rows are drawn, and the sheet leaves out the last two columns, "Source page" and "Page number".
