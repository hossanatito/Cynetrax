/**
 * Shared data contracts. Everything here is plain JSON-serialisable data: it
 * crosses the panel/page boundary, is stored in IndexedDB, and (for recipes) is
 * written to files. Never put functions, DOM nodes or code strings in it.
 */

// ---------------------------------------------------------------- patterns --

export type FieldKind = 'text' | 'link' | 'image' | 'email';
export type ColumnType = 'auto' | 'text' | 'number' | 'date';

export interface FieldSpec {
  /** Stable id, unique within a pattern, e.g. "f1". */
  id: string;
  name: string;
  kind: FieldKind;
  /**
   * CSS selectors relative to the item block, best first (2 or 3 of them, so a
   * recipe survives small site changes). ":scope" means the item itself.
   */
  locators: string[];
}

export interface ItemPattern {
  /** CSS selectors relative to the document, best first. Each finds every item block. */
  selectors: string[];
  /** Blocks matching any of these selectors are dropped (manual fixes, R4). */
  exclude: string[];
}

export interface ExtractionPattern {
  item: ItemPattern;
  fields: FieldSpec[];
  /**
   * Set when the items live in an embedded frame: origin + pathname of that
   * frame, used to find it again. Undefined = the top document.
   */
  frameUrl?: string;
}

// -------------------------------------------------------------------- rows --

/** Field id -> every value found in the item, in page order. Missing field = []. */
export type CellMap = Record<string, string[]>;

export interface RawRow {
  /** Hash of the item's cells. Equal content gives equal keys. */
  key: string;
  cells: CellMap;
}

export interface StoredRow extends RawRow {
  runId: string;
  /** 0-based position in the run. (runId, seq) is the primary key. */
  seq: number;
  pageNumber: number;
  pageUrl: string;
}

// -------------------------------------------------------------- pagination --

export type NextType = 'next' | 'numbered' | 'loadmore' | 'scroll' | 'none';

export interface NextSpec {
  type: NextType;
  /**
   * CSS selectors for the control, best first. For `numbered` they find the
   * pager CONTAINER, and the control is the number after the current one.
   * Empty for `scroll` and `none`.
   */
  locators: string[];
  /** Visible label, for display and as a tie-breaker between matches. */
  label?: string;
}

export interface NextCandidate {
  spec: NextSpec;
  score: number;
  /** Which clues matched, in plain words, e.g. "marked as next by the page". */
  reasons: string[];
}

export type NextStatus = 'ready' | 'missing' | 'hidden' | 'disabled';

export interface NextState {
  status: NextStatus;
  /** Absolute address the control leads to, when it is a real link. */
  href?: string;
  /** True when the link only changes content in place (#, javascript:, button). */
  inPlace: boolean;
}

// -------------------------------------------------------------------- runs --

export interface RunLimits {
  /** Number of pages to save. */
  maxPages?: number;
  /** Number of unique rows to save. */
  maxRows?: number;
  /** 1-based inclusive page range. Rows of earlier pages are never saved. */
  fromPage?: number;
  toPage?: number;
}

export interface DelayRange {
  minMs: number;
  maxMs: number;
}

export const DEFAULT_DELAY: DelayRange = { minMs: 1000, maxMs: 3000 };
export const DEFAULT_WAIT_MS = 15_000;
/** R17: warn when the first page finds less than this share of last time. */
export const LOW_MATCH_RATIO = 0.5;

export type RunStatus = 'running' | 'paused' | 'done';

export type PauseReason =
  | 'user'
  | 'panel-closed'
  | 'tab-closed'
  | 'captcha'
  | 'login'
  | 'error-page'
  | 'offline'
  | 'needs-access'
  | 'left-site'
  | 'low-match'
  | 'unexpected';

export type StopReason =
  | 'no-next' // control missing, hidden or disabled
  | 'same-items' // page after a click has the same items as one already read
  | 'already-visited' // next link leads to a visited page
  | 'nothing-added' // load more / scroll added nothing after two tries
  | 'page-limit'
  | 'row-limit'
  | 'range-end'
  | 'single-page' // next type is `none`
  | 'user';

/** Everything needed to continue a run exactly where it stopped. */
export interface RunProgress {
  /** Last page completely read AND saved (or stepped past). 0 = none yet. */
  lastPage: number;
  /** Address of that page. */
  lastPageUrl: string;
  /** Fingerprint of that page's items. */
  lastFingerprint: string;
  /** Pages whose rows were saved. */
  savedPages: number;
  visitedUrls: string[];
  fingerprints: string[];
  /** True once two pages have been seen under different addresses. */
  urlChanges: boolean;
}

export interface ColumnView {
  /** Field id, or one of the two source columns below. */
  id: string;
  name: string;
  type: ColumnType;
  kind: FieldKind | 'page-url' | 'page-number';
  /** Deleted in the preview. Kept so it can be restored. */
  hidden: boolean;
}

export const PAGE_URL_COLUMN = '__page_url';
export const PAGE_NUMBER_COLUMN = '__page_number';

export interface RunConfig {
  startUrl: string;
  pattern: ExtractionPattern;
  next: NextSpec;
  limits: RunLimits;
  delay: DelayRange;
  /** From the recipe: items on the first page last time (R17). */
  expectedFirstPageItems?: number;
  recipeId?: string;
}

export interface RunRecord extends RunConfig {
  id: string;
  /** Hostname, for history and file names. */
  site: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  status: RunStatus;
  pauseReason?: PauseReason;
  stopReason?: StopReason;
  /** One plain sentence for the user about the pause or stop. */
  message?: string;
  progress: RunProgress;
  rowCount: number;
  uniqueRowCount: number;
  /** Items found on the first saved page, stored into the recipe. */
  firstPageItems?: number;
  columns: ColumnView[];
  /** The "bring duplicates back" switch. */
  includeDuplicates: boolean;
}

// ----------------------------------------------------------------- recipes --

export interface Recipe {
  id: string;
  name: string;
  /** Hostname it was made on. */
  site: string;
  startUrl: string;
  pattern: ExtractionPattern;
  next: NextSpec;
  limits: RunLimits;
  delay: DelayRange;
  columns: ColumnView[];
  expectedFirstPageItems?: number;
  createdAt: number;
  updatedAt: number;
  lastRunAt?: number;
}

export interface RecipeFile {
  format: 'cynetrax-recipe';
  version: 1;
  recipe: Omit<Recipe, 'id' | 'lastRunAt'>;
}

// ------------------------------------------------------------------ output --

export type CellValue =
  | { t: 'blank' }
  | { t: 'text'; v: string }
  /** `format` is an Excel number format, e.g. '"$"#,##0.00'. */
  | { t: 'number'; v: number; format?: string }
  /** ISO yyyy-mm-dd. */
  | { t: 'date'; v: string }
  | { t: 'link'; v: string };

export interface OutputColumn {
  id: string;
  name: string;
  resolved: 'text' | 'number' | 'date' | 'link';
}

export interface OutputTable {
  columns: OutputColumn[];
  rows: CellValue[][];
  /** Duplicate rows found (removed unless includeDuplicates is on). */
  duplicates: number;
}

/** Key for "same values in every extracted column", ignoring source columns. */
export function dedupeKey(row: Pick<RawRow, 'cells'>, fields: readonly { id: string }[]): string {
  return JSON.stringify(fields.map((f) => row.cells[f.id] ?? []));
}

/** Small stable string hash (cyrb53) for row keys and page fingerprints. */
export function hashString(input: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/** Fingerprint of a page = its item keys, in order. */
export function fingerprint(rows: readonly { key: string }[]): string {
  return hashString(rows.map((r) => r.key).join('|'));
}
