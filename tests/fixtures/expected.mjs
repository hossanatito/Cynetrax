// What a correct extraction gives for each test site. Rows are in page order and hold the text as shown.
// Links and images are paths; withOrigin() turns them into full addresses for a running server.
import * as quotes from './sites/quotes.mjs';
import * as countries from './sites/countries.mjs';
import * as hockey from './sites/hockey.mjs';
import * as oscars from './sites/oscars.mjs';
import * as books from './sites/books.mjs';
import * as ws from './sites/ws.mjs';
import * as emails from './sites/emails.mjs';
import * as blog from './sites/blog.mjs';
import * as inplace from './sites/inplace.mjs';
import * as edge from './sites/edge.mjs';

/** perPage is the size of a page, or of a batch for lists that load more. */
const site = (path, rows, perPage = rows.length, extra = {}) => ({ path, rows, perPage, count: rows.length, pages: Math.ceil(rows.length / perPage), ...extra });
const distinct = (rows) => [...new Map(rows.map((row) => [JSON.stringify(row), row])).values()];

export const expected = {
  quotes: site('/quotes/', quotes.rows, 10),
  quotesJs: site('/quotes/js/', quotes.jsRows, 10),
  countries: site('/countries/', countries.rows),
  countriesFlat: site('/countries/flat/', countries.rows),
  hockey: site('/hockey/', hockey.rows, 25),
  /** Rows for 2015, the first link; every year is in rowsByYear. */
  oscars: site('/oscars/', oscars.rowsByYear[2015], undefined, { rowsByYear: oscars.rowsByYear }),
  books: site('/books/', books.rows, 20),
  wsPagination: site('/ws/pagination', ws.rows, 6),
  wsLoadMore: site('/ws/load-more', ws.loadMoreRows, 6),
  wsLoadMoreStuck: site('/ws/load-more-stuck', ws.loadMoreRows, 6),
  wsScroll: site('/ws/scroll', ws.scrollRows, 6),
  wsScrollVirtual: site('/ws/scroll-virtual', ws.virtualRows),
  emails: site('/emails/', emails.rows, undefined, { addresses: emails.rows.map((p) => p.email).filter(Boolean) }),
  blog: site('/blog', blog.rows, 8),
  inplace: site('/inplace/', inplace.rows, 10),

  edgeDates: site('/edge/dates', edge.values.dates),
  edgeDatesDmy: site('/edge/dates-dmy', edge.values['dates-dmy']),
  edgeDatesAmbiguous: site('/edge/dates-ambiguous', edge.values['dates-ambiguous']),
  edgeDatesMixed: site('/edge/dates-mixed', edge.values['dates-mixed']),
  edgePrices: site('/edge/prices', edge.values.prices),
  edgePricesCall: site('/edge/prices-call', edge.values['prices-call']),
  edgePricesEu: site('/edge/prices-eu', edge.values['prices-eu']),
  edgeFormulas: site('/edge/formulas', edge.values.formulas),
  edgeIds: site('/edge/ids', edge.values.ids),
  /** rows has the repeats; uniqueRows is what is left once they are removed. */
  edgeDuplicates: site('/edge/duplicates/', edge.paged.duplicates, 10, { uniqueRows: distinct(edge.paged.duplicates) }),
  edgeLoop: site('/edge/loop/', edge.paged.loop, 10),
  edgeSame: site('/edge/same/', edge.paged.same, 10),
  edgeCaptcha: site('/edge/captcha/', edge.paged.captcha, 10, { stopsAt: 3 }),
  edgeLogin: site('/edge/login/', edge.paged.login, 10, { stopsAt: 3 }),
  edgeError: site('/edge/error/', edge.paged.error, 10, { stopsAt: 3 }),
  edgeCanvas: site('/edge/canvas', [], 1, { pages: 1, drawn: edge.canvasLines }),
  edgeFrameSame: site('/edge/frame-same', edge.frameItems),
  edgeFrameCross: site('/edge/frame-cross', edge.frameItems),
  /** For ?n=20, the default; allRows has the 100 that ?n can ask for. */
  edgeShrink: site('/edge/shrink', edge.shrinkItems.slice(0, 20), undefined, { allRows: edge.shrinkItems }),
  edgeSlow: site('/edge/slow', edge.slowItems),
  edgeAds: site('/edge/ads', edge.adItems),
  edgeFlat: site('/edge/flat', edge.flatItems),
  edgeTailwind: site('/edge/tailwind', edge.tiles),
};

/** Rows of page n, counted from 1. */
export const pageRows = (s, n) => s.rows.slice((n - 1) * s.perPage, n * s.perPage);

/** Copies rows with link and image paths as full addresses. */
export const withOrigin = (rows, origin) => rows.map((row) => Object.fromEntries(
  Object.entries(row).map(([k, v]) => [k, /^(link|image|authorLink)$/.test(k) && v ? new URL(v, origin).href : v]),
));
