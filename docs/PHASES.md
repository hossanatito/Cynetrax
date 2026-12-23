# Build phases

The PRD's build order is sequential. This plan regroups R1 to R18 by *what they
depend on*, so most of the work runs in parallel against fixed contracts:
`src/shared/types.ts` (data) and `src/shared/contracts.ts` (interfaces).

## Phase 0: foundation (one person, blocks everything)

WXT + TypeScript + React scaffold, Chrome and Firefox manifests, contracts,
selector helpers.

## Phase 1: seven parallel lanes

| Lane | Folder | Requirements | Depends on |
| --- | --- | --- | --- |
| A. Matching | `src/core/matching/` | R1 to R7 (logic) | contracts |
| B. Pagination | `src/core/pagination/` | R8, last page signals, waiting | contracts, `matching/selectors.ts` |
| C. Runs and storage | `src/core/runner/`, `src/storage/` | R9, R10, R13 to R15, R17, R18 | contracts (`PageDriver` faked in tests) |
| D. Output | `src/core/output/` | R12, R16, duplicates | contracts |
| E. Panel UI | `src/ui/`, `src/entrypoints/sidepanel/` | R11 and every control | contracts (`Bridge` faked in dev) |
| F. Browser bridge | `src/bridge/`, `src/entrypoints/{background,page}*` | R1, R2 (overlay), site access, page loads | contracts |
| G. Test sites | `tests/fixtures/` | Local copies of every PRD test site | nothing |

## Phase 2: integration (needs all of phase 1)

Wire the lanes together, then full runs in real Chrome and Firefox against the
local test sites (`tests/e2e/`).

## Phase 3: release (needs phase 2)

Checks on the live public test sites, privacy policy, help page, store text.

## Module entry points

Each lane exports exactly this from its `index.ts`.

**A `@/core/matching`**
- `createPickSession(doc: Document): PickSession`
- `findItems(doc: Document, pattern: ExtractionPattern): Element[]`
- `readItems(doc: Document, pattern: ExtractionPattern): ItemRead[]`
- `elementFromSelection(sel: Selection): Element | null` (R2)
- `pickTarget(el: Element): Element` (element to outline and pick for a hovered node)

**B `@/core/pagination`**
- `findNextCandidates(doc: Document, items: Element[]): NextCandidate[]`
- `describeControl(el: Element, doc: Document, items: Element[]): NextCandidate | null` (picked by hand)
- `resolveControl(doc: Document, spec: NextSpec): Element | null` (the thing to click, even if hidden or disabled)
- `nextState(doc: Document, spec: NextSpec): NextState`
- `class ListTracker { constructor(read: () => ItemRead[]); harvest(): void; takeNew(): RawRow[]; takeAll(): RawRow[]; keys(): string[] }`
- `advanceInPage(doc: Document, spec: NextSpec, tracker: ListTracker, opts?: { waitMs?: number; settleMs?: number }): Promise<AdvanceOutcome>`
- `waitForItems(doc: Document, tracker: ListTracker, opts?: { waitMs?: number; settleMs?: number }): Promise<number>` (item count once settled, 0 after the wait)
- `pageUrlFor(currentUrl: string, nextHref: string, n: number): string | null`
- `detectBlock(doc: Document): 'captcha' | 'login' | 'error-page' | null`

**C `@/core/runner`** and **`@/storage`**
- `createRunController(deps: { driver: () => Promise<PageDriver>; store: RunStore; sleep?; random?; now? }): RunController`
- `makeColumns: MakeColumns`, `stopText(r: StopReason, run: RunRecord): string`, `pauseText(r: PauseReason): string`
- `openStore(dbName?: string): RunStore & RecipeStore`
- `recipeFromRun(run: RunRecord, name: string): Recipe`, `configFromRecipe(r: Recipe): RunConfig`
- `recipeToFile(r: Recipe): string`, `recipeFromFile(text: string): { ok: true; recipe: Recipe } | { ok: false; error: string }`, `recipeFileName(r: Recipe): string`

**D `@/core/output`**
- `buildTable(rows: RawRow-with-page[], columns: ColumnView[], opts: { includeDuplicates: boolean }): OutputTable`
- `toCsv(table: OutputTable): string` (with BOM)
- `toXlsx(table: OutputTable): Promise<Uint8Array>`
- `toClipboard(table: OutputTable): { text: string; html: string }`
- `exportFileName(site: string, date: Date, ext: string): string`
- `cellText(v: CellValue): string` (preview display)

**E `@/ui`**
- `App(props: { bridge: Bridge; store: RunStore & RecipeStore; runs: RunController })`

**F `@/bridge`**
- `createBridge(): Promise<Bridge>`

## Risks settled

- **Site access from the Firefox sidebar** works, checked with the real toolbar button and prompt in Firefox 140 and 162.
- **Excel files inside the extension** work without `eval` in both browsers.

## Checked on the live sites

`npm run test:live` compares every row with a second reading of the site itself.

| Site | Rows | Pages |
| --- | --- | --- |
| Quotes to Scrape, and its script version | 100 | 10 |
| Countries | 250 | 1 |
| Hockey teams | 582 | 24 |
| Oscar winning films (2014) | one table | 1 |
| Books to Scrape | 1,000 | 50 |
| Web Scraper pagination, load more, scroll | 100 | 17 |

Two things only the real sites showed: Next on Hockey teams first leads to page 1
again under another address, and Web Scraper's scroll page has nothing but an
empty marker element to say that it loads more.

## Still open

- Phase 3: store listings, a hosted privacy policy, your own add-on id, and signing for Firefox.

- Pasting into Google Sheets and desktop Excel by hand.
- Lists whose items have no element around them (`/edge/flat`) give one part of each item only.
- Content inside shadow DOM is not read.

## Decisions the PRD leaves open

- A row limit counts unique rows, so a 40-row limit exports exactly 40.
- Duplicates compare every picked field, including columns later deleted in the preview.
- Browser history access is never requested. The panel learns a tab's address from
  the toolbar click (`activeTab`) or from granted site access.
- Embedded frames from other sites are found from the parent page, not with
  `webNavigation`, which would show a browsing history warning.
