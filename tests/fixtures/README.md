# Test sites

Local copies of the sites in the PRD, so tests need no network. Markup follows the real sites; content is generated and the same on every start.

```
node tests/fixtures/server.mjs [port]     # http://127.0.0.1:4310/ by default
node tests/fixtures/check.mjs [folder]    # walks every site in Chromium; saves screenshots if given a folder
```

In tests, `startServer(port = 0)` from `server.mjs` gives `{ url, port, close() }`. `expected.mjs` exports `expected`, keyed by site, with `path`, `rows`, `count`, `pages` and `perPage`. Rows are in page order and hold the text as shown, with blanks as `''` and quote tags as a list. Links and images are paths; `withOrigin(rows, url)` makes them full addresses, and `pageRows(site, n)` gives one page.

XHR answers wait a moment. Add `?delay=ms` to a page to change that for the requests it makes. Nothing is cached.

| Path | Key in `expected` | What it tests |
| --- | --- | --- |
| `/quotes/`, `/quotes/page/N/` | `quotes` | Next link, repeated tags, one quote without tags, a tag sidebar to ignore, accents and curly quotes |
| `/quotes/js/`, `/quotes/js/page/N/` | `quotesJs` | The same quotes added by a script when the page loads; no author link |
| `/countries/` | `countries` | 250 items on one page, three to a row; areas such as `468.0` and `1.4E7` |
| `/countries/flat/` | `countriesFlat` | The same items inside a single row element |
| `/hockey/?page_num=N` | `hockey` | Table with 24 numbered pages and empty cells; also takes `per_page` and `q` |
| `/oscars/` | `oscars` | No rows until a year is clicked, then 1 s of loading; `rowsByYear` has every year |
| `/books/`, `/books/catalogue/page-N.html` | `books` | 50 pages, relative links and images, £ prices, titles cut short with the full title in an attribute |
| `/ws/pagination?page=N` | `wsPagination` | Page numbers with gaps, 17 pages, disabled arrow at the end |
| `/ws/load-more` | `wsLoadMore` | More button that goes away after the last batch |
| `/ws/load-more-stuck` | `wsLoadMoreStuck` | More button that stays but adds nothing |
| `/ws/scroll` | `wsScroll` | Infinite scroll |
| `/ws/scroll-virtual` | `wsScrollVirtual` | 500 rows in a scrolling box that reuses about 18 row elements |
| `/emails/` | `emails` | Email links and visible addresses, one person with none; `addresses` lists all 29 |
| `/blog`, `/blog?page=N` | `blog` | Next.js style page: same posts after a full load and after in-page navigation; some without a date |
| `/inplace/` | `inplace` | Page number buttons that never change the address |
| `/edge/dates` | `edgeDates` | Some dates missing |
| `/edge/dates-dmy` | `edgeDatesDmy` | Day first, settled by 25/12/2025 |
| `/edge/dates-ambiguous` | `edgeDatesAmbiguous` | Nothing settles day and month order |
| `/edge/dates-mixed` | `edgeDatesMixed` | Several date formats and "3 days ago" |
| `/edge/prices`, `/edge/prices-call`, `/edge/prices-eu` | `edgePrices`, `edgePricesCall`, `edgePricesEu` | Dollar prices with one missing; one "Call for price"; `1.200,50 €` |
| `/edge/formulas` | `edgeFormulas` | Values such as `=1+1` and `+cmd` |
| `/edge/ids` | `edgeIds` | Leading zeros |
| `/edge/duplicates/?p=N` | `edgeDuplicates` | 30 rows, 5 of them repeats; `uniqueRows` has the 25 |
| `/edge/loop/?p=N` | `edgeLoop` | Next on the last page goes to page 1 |
| `/edge/same/?p=N` | `edgeSame` | After page 4, Next keeps showing page 4 under new addresses |
| `/edge/captcha/?p=N` | `edgeCaptcha` | Challenge (403) at page 3 until `/edge/captcha/solve` is visited |
| `/edge/login/?p=N` | `edgeLogin` | Redirect to a sign-in form at page 3; any submission is accepted |
| `/edge/error/?p=N` | `edgeError` | 503 at page 3 the first time |
| `/edge/canvas` | `edgeCanvas` | Text drawn on a canvas; `drawn` has the lines |
| `/edge/frame-same`, `/edge/frame-cross` | `edgeFrameSame`, `edgeFrameCross` | List in a frame from the same site, or from another (`localhost` against `127.0.0.1`) |
| `/edge/shrink?n=20` | `edgeShrink` | List of `n` items, for the low-match warning; `allRows` has 100 |
| `/edge/slow?ms=3000` | `edgeSlow` | Items that appear late |
| `/edge/ads` | `edgeAds` | Adverts among the items, sharing their class |
| `/edge/flat` | `edgeFlat` | No element around each item, adverts in between, some prices missing |
| `/edge/tailwind` | `edgeTailwind` | Product grid with utility classes only |

The page 3 interruptions are remembered in a cookie. `/edge/captcha/reset`, `/edge/login/reset` and `/edge/error/reset` bring them back.

The real sites could not be reached when these copies were made. Check them by hand before release, above all the pager in Hockey teams, the row wrappers in Countries, and the three Web Scraper pages.
