# PRD: Cynetrax

Dec 23, 2026 · @Hossana Tito

Cynetrax is a Chrome and Firefox extension that turns one or two selected items on a web page into a clean CSV or Excel file, across as many pages as the user allows. Everything runs in the browser, so there are no monthly running costs.

## Goals and scope

Version 1 is a personal tool, built to a standard that allows a public store release later.

**Goals**

- Point at one or two items and get every similar item on the page.
- Follow the next page automatically, and stop at the last page or at a limit the user set.
- Export a spreadsheet that needs no manual cleanup.
- Work on any site that shows its content as normal page text, whatever it was built with.
- Cost nothing per month to run.

**In version 1**

- Several text columns per row, plus link URLs, image URLs and email addresses shown on the page
- Next buttons, numbered pages, load more buttons and infinite scroll
- CSV, Excel and copy to clipboard
- Saved recipes, past extractions, and recipe files that can be shared

**Not in version 1**

- Opening each item’s own page to collect more details
- Direct export to Google Sheets, and JSON export
- Running in a background tab, or on a schedule
- Solving CAPTCHAs or getting past logins, paywalls or blocks
- User accounts, cloud sync or payments

## How a run works

The user confirms the matches and the next page control once. After that, the extension reads, saves and moves on until it reaches a limit or the last page.

*Diagram: After two checks by the user, the run continues by itself (One extraction run, from picking items to a saved recipe)*

+ Pick items · click or highlight
+ Check matches · outlined and counted
+ Check next page · and set limits
+ Read the page · save its rows
+ Paused · rows are kept
+ Limit or last page?
+ Tidy the preview · rename or reorder
+ Export · CSV, Excel or copy
+ Save a recipe · to rerun later
+ Pick items → Check matches
+ Check matches → Check next page
+ Check next page → Read the page
+ Read the page → Limit or last page?
+ Limit or last page? → Read the page: no
+ Limit or last page? → Tidy the preview: yes
+ Tidy the preview → Export
+ Export → Save a recipe
+ Paused ↔ Read the page: interrupted, then resumed

The run happens in the current tab with the side panel open beside it. Closing the panel pauses the run.

## Requirements

Every row below is needed for version 1.

| ID | Feature | Rule | Done when |
| --- | --- | --- | --- |
| R1 | Click to pick | Hovering outlines an item; clicking selects it and does not open its link. | Picking a linked title stays on the page. |
| R2 | Highlight to pick | Highlighted text selects the smallest page element that contains it. The whole element is extracted, not part of its text. | Highlighting half a title selects the full title. |
| R3 | Match similar items | One example gives a suggested match; a second example refines it. Matches are outlined and counted before anything is extracted. | Two titles picked on a list page match every title in that list and nothing else. |
| R4 | Fix a match | Users can remove a wrong match or add a missed one, and the pattern updates. | Removing a sidebar title drops the other sidebar titles too. |
| R5 | Several columns | Fields picked inside the same item share a row. A missing field leaves a blank cell. | A post without a date does not shift the next post’s date up. |
| R6 | Links and images | A picked link or image can add its full web address as a column. | Shortened page links come out as complete addresses. |
| R7 | Emails | Addresses in visible text or email links can be a column. | An email link gives `name@site.com`, without the `mailto:` prefix. |
| R8 | Next page | The best guess is outlined for the user to confirm, or the user picks the control. | All four pagination types pass their test site. |
| R9 | Stop limits | Users can set a number of pages, a number of rows, or a page range. The first limit reached ends the run. | A 40-row limit gives exactly 40 rows. |
| R10 | Pause and resume | An interruption pauses the run and keeps every collected row. | Closing the tab on page 6 and resuming gives no lost or repeated rows. |
| R11 | Preview | Rows appear in the side panel as they arrive. Columns can be renamed, reordered and deleted. | The exported file matches the preview’s names and order. |
| R12 | Export | CSV, Excel, and copy for pasting into Google Sheets or Excel. | The copied table pastes into separate cells. |
| R13 | Recipes | Save the columns, next page control and limits for a site, then rerun them. | A saved recipe reruns after a browser restart. |
| R14 | Share recipes | Export and import a recipe as a file. Imported files are checked and can never contain runnable code. | A recipe made in Chrome works in Firefox. |
| R15 | History | Past extractions stay on the device until the user deletes them. They can be reopened and exported again. | Deleting a run removes its rows from the device. |
| R16 | Column type menu | Each column in the preview can be set to Auto, Text, Number or Date. Auto is the default. | Setting a price column to Text exports the original text. |
| R17 | Low-match warning | A recipe that finds less than half as many items on its first page as last time stops and warns the user. Half is a starting value to tune in testing. | A list that drops from 20 items to 5 shows the warning, with the choice to continue or pick again. |
| R18 | Delay between pages | The run waits a random 1 to 3 seconds before each new page. Users can change the range, and recipes save it. | A 5-second setting leaves at least 5 seconds between pages. |

## Pagination

No single signal proves a page is the last one, so the extension combines several and always tells the user why it stopped.

**Finding the next page.** Controls are scored on these clues, strongest first:

1. The page itself marks the link as “next” in its code.
2. The label or accessibility text says next, older, load more, or shows an arrow.
3. It sits in a row of page numbers, just after the current one.
4. It is close to the end of the matched list.

**How each type advances**

| Type | Action | A “page” means |
| --- | --- | --- |
| Next button | Click it, then wait for new items | One page |
| Numbered pages | Click the number after the current one | One page |
| Load more | Click it, then read only the added items | One click that adds items |
| Infinite scroll | Scroll to the end, then read only the added items | One batch of added items |

**Waiting.** The run continues once new items have appeared and the list has stopped changing. If nothing changes within 15 seconds, it checks the last page signals below. This wait time is a starting value to tune in testing.

**Stopping.** A run ends when any of these is true:

- The next control is missing, hidden or disabled.
- The page after a click has the same items as one already read.
- The next link leads to a page already visited, ignoring links that only change content in place.
- Loading more or scrolling adds nothing after two tries.
- A user limit is reached, or the user presses Stop.

**Page range.** If the page number is in the web address, the run jumps to the first page in the range. Otherwise it steps through the earlier pages without saving their rows.

**Pause and resume.** Progress is saved after every page. A CAPTCHA, login page, error page, lost connection or closed tab pauses the run with a plain message. The user fixes the cause and presses Resume.

Sites with load more or infinite scroll start again from the top after a reload. Resuming there means scrolling back through the list and skipping rows already saved.

## Spreadsheet output

A value is converted only when the result is certain; anything doubtful stays as the original text.

| Content | Excel | CSV |
| --- | --- | --- |
| Text | Extra spaces and line breaks removed | Same |
| Numbers and prices | Real numbers; “$1,200” becomes 1200 with a dollar format | Plain number, 1200 |
| Dates | Real dates | YYYY-MM-DD |
| IDs, phone numbers, leading zeros | Text, so “00417” keeps its zeros | Same |
| Links, images and emails | Clickable | Full address |
| Source page | Page address and page number columns | Same |

**Rules**

- When a field repeats inside one item, such as several tags on a quote, the values share one cell, separated by commas.
- A column becomes numbers or dates only if every filled cell fits. One “Call for price” keeps the column as text.
- Dates such as 03/04/2026 stay as text unless other rows in the column settle the day and month order.
- “3 days ago” stays as text.
- The Excel header row is bold and frozen, with filters and fitted column widths.
- CSV files are saved so that accents and symbols open correctly in Excel.
- Text that a spreadsheet could run as a formula, such as a value starting with “=”, is made safe before export.
- Files are named after the site and date, such as `example.com 2026-12-23.xlsx`.

**Duplicates.** Rows with the same values in every extracted column are removed, ignoring the source page columns. The preview shows how many were removed, with a switch to bring them back.

## Technical design

The extension reads the finished page in the browser, so PHP, plain HTML, React and Next.js sites are all handled the same way.

*Diagram: Everything runs on the user’s device, with no server (The parts of the extension and where data goes)*

+ Chrome or Firefox
+ Side panel · Controls, limits and live preview · Runs the extraction, page by page · Cleans values and builds the files
+ Script inside the web page · Outlines and picks items · Finds similar items and reads their values · Clicks next, load more, or scrolls
+ Storage on the device · Rows, run progress, recipes and history
+ Downloads and clipboard · CSV, Excel, copied table and recipe files
+ Side panel ↔ Script inside the web page
+ Side panel ↔ Storage on the device: saves after every page
+ Side panel → Downloads and clipboard: exports

The side panel runs the extraction because browsers can shut down an extension’s background script when it is idle. A full page load also removes the script inside the page, so it is added again on every new page.

| Part | Choice | Reason |
| --- | --- | --- |
| Framework | WXT, TypeScript and React | One codebase with separate Chrome and Firefox builds |
| Extension format | Manifest V3 in both browsers | Chrome needs it for side panels |
| Interface | Chrome side panel, Firefox sidebar | Stays open while the user works on the page |
| Storage | IndexedDB | Holds large extractions on the device |
| Excel files | ExcelJS (MIT license) | Supports frozen rows, filters, styles and links |
| Oldest versions | Chrome 116, Firefox 140 | Needed to open the side panel from code, and for Firefox’s built-in data notice |
| Tests | Vitest, Playwright for Chrome, Selenium for Firefox | Matching rules tested alone, full runs tested in real browsers |

**Matching similar items**

1. Start from the picked element and find the repeating block around it, such as a card, list item or table row.
2. With two examples, keep only what they have in common.
3. Prefer stable clues: element type, position, roles and readable class names. Ignore random-looking class names, which can change with every site update.
4. Read each field relative to its own block, so the values in a row always belong together.
5. Save two or three ways to find each field, so a recipe can survive small site changes.

**Harder pages**

- **Lists that only keep visible rows:** read while scrolling and save as it goes.
- **Content in an embedded frame:** supported, though a frame from another site needs its own access prompt.
- **Text drawn as an image or canvas:** not supported. The extension says so and does not return empty rows.

## Permissions, privacy and cost

No extracted data leaves the user’s device unless they export or share it themselves.

**Permissions**

- The browser asks for access the first time the extension is used on each site.
- The extension asks for no access to browsing history, and none to all sites at install.
- Users can remove a site’s access at any time.

**Privacy**

- There are no accounts, analytics or external services.
- Firefox requires new extensions to state what data they collect; this one declares “none”.
- Emails and names are personal data. Before a public release, the store page should remind users to follow each site’s terms and local privacy law.
- A public release needs a short privacy policy page, which can sit on free hosting such as GitHub Pages.

**Cost**

| Item | Cost | When |
| --- | --- | --- |
| Hosting, database and APIs | $0 | Never needed |
| Personal use in Chrome | $0 | Loaded from a folder in developer mode |
| Personal use in Firefox | $0 | Signed by Mozilla without a public listing |
| Chrome Web Store developer account | $5, one time (2020 figure; confirm at sign-up) | Before public release |
| Firefox Add-ons listing | $0 | Before public release |

## Test sites

Version 1 is ready when every row below passes in both Chrome and Firefox. Quotes to Scrape is the main test site, and the others cover what it lacks.

| Site | What it tests | Pass |
| --- | --- | --- |
| [Quotes to Scrape](https://quotes.toscrape.com/) (main site) | Next link, several columns, repeated tags, a sidebar to ignore | Quote, author, author link and tags land in their own columns. The “Top Ten tags” sidebar is never picked up. The run stops at the page with no Next link. |
| [Quotes, script version](https://quotes.toscrape.com/js) | Pages built by JavaScript | Same quotes, authors and tags as the main site. |
| [Countries of the World](https://www.scrapethissite.com/pages/simple/) | Several columns on one page | One row per country, with name, capital, population and area in the right columns. The run ends after one page. |
| [Hockey teams](https://www.scrapethissite.com/pages/forms/) | Numbered pages in a table | All pages read, with no repeated rows. |
| [Oscar winning films](https://www.scrapethissite.com/pages/ajax-javascript/) | Content that loads after a click | Rows are read only after the films appear. |
| [Books to Scrape](https://books.toscrape.com/) | Next button, links, images and prices | 1,000 books from 50 pages, with prices as numbers. |
| [Web Scraper pagination](https://webscraper.io/test-sites/pagination) | Finding the last page | Stops by itself after page 17. |
| [Web Scraper load more](https://webscraper.io/test-sites/load-more) | Load more button | Stops when the button adds nothing new. |
| [Web Scraper scroll](https://webscraper.io/test-sites/scroll) | Infinite scroll | No missing or repeated items. |
| Email test page, made for this project | Emails in visible text and in email links | Every address is found once, without the `mailto:` prefix. |
| Next.js test blog, made for this project | Titles, excerpts and links | Same result after a full reload and after in-page navigation. |

The last two are small local pages, because none of the public sites above is known to cover them.

Page and item counts for Books to Scrape and Web Scraper come from Web Scraper’s published guide to test sites. Confirm them by hand before using them as pass marks.

## Build order

Matching comes first because everything else depends on it. Each phase ends with something usable.

1. **Foundations.** Side panel, per-site access and page script working in both browsers. Test two risks here: asking for site access from the Firefox sidebar, and creating an Excel file inside the extension.
2. **One page.** Picking, matching, several columns, preview and CSV export (R1 to R7, R11). Ready when Countries, the first page of Quotes to Scrape, and the email test page pass.
3. **Many pages.** Next buttons and numbered pages, limits, last page checks, page delay, pause and resume (R8 to R10, R18). Ready when Quotes to Scrape, Books to Scrape, Hockey teams and the Next.js test blog pass.
4. **Loading lists.** Load more and infinite scroll (R8). Ready when both Web Scraper tests pass.
5. **Finished spreadsheets.** Number and date handling, column type menu, styled Excel, duplicates and copy (R12, R16).
6. **Reuse.** Recipes, recipe files, low-match warning and history (R13 to R15, R17). Personal use starts in full here.
7. **Public release.** Store listings, privacy policy, help page, and a second round of tests on real sites.

## Risks

The biggest risk is matching the wrong items on messy pages, which is why users confirm matches before every new run.

| Risk | Response |
| --- | --- |
| Wrong or missed matches | Second example, manual fixes, and a visible count before the run |
| Site redesign breaks a recipe | Several ways to find each field, and a warning with the choice to pick again |
| Site blocks fast page loads | Delay between pages; pause on a block and never bypass it |
| Free competitors such as Instant Data Scraper | Exact picking, reusable recipes, pause and resume, cleaner files |
| Store review questions the access requested | Per-site access, no data collection, clear listing |

## Sources

Pages opened in full:

- [Quotes to Scrape](https://quotes.toscrape.com/), for the main test site’s fields, Next link and sidebar
- [Web Scraper: best web scraping test sites](https://webscraper.io/blog/best-web-scraping-test-sites), for page and item counts
- [Firefox Extension Workshop: built-in data consent](https://extensionworkshop.com/documentation/develop/firefox-builtin-data-consent/), for the “none” declaration and Firefox 140

Read as search excerpts only:

- [Chrome side panel reference](https://developer.chrome.com/docs/extensions/reference/api/sidePanel), for Chrome versions
- [WXT side panel guide](https://wxt.dev/entrypoints/sidepanel), for Chrome and Firefox support
- [ExcelJS](https://www.npmjs.com/package/exceljs), for frozen rows and filters
- [9to5Google: Chrome Web Store fee](https://9to5google.com/2020/03/12/chrome-web-store-fee/), for the $5 fee reported in 2020
- [Instant Data Scraper](https://chrome.google.com/webstore/detail/ofaokhiedipichpaobibbnahnkdoiiah), for competitor features
