/**
 * Interfaces between the lanes. Each block names the module that implements it
 * and the modules that may only depend on the interface.
 */
import type {
  ColumnView,
  ExtractionPattern,
  FieldKind,
  NextCandidate,
  NextSpec,
  NextState,
  PauseReason,
  RawRow,
  Recipe,
  RunRecord,
  StoredRow,
} from './types';

// ------------------------------------------ core/matching (runs in the page) --

export type PickErrorCode =
  | 'canvas' // text drawn as image or canvas: not supported
  | 'no-repeat' // nothing similar on the page; still usable as one item
  | 'no-common' // the second example has nothing in common with the first
  | 'empty'; // nothing extractable in the element

export interface PickFieldState {
  id: string;
  name: string;
  kind: FieldKind;
  /** Items in which this field has a value. */
  filled: number;
  /** First value, for display. */
  sample: string;
  /** Extra columns this field can add: link address, image address, email. */
  companions: FieldKind[];
}

/** Serialisable snapshot of picking, sent to the panel after every change. */
export interface PickState {
  pattern: ExtractionPattern | null;
  itemCount: number;
  fields: PickFieldState[];
  /** First few rows, for a live preview. */
  sampleRows: RawRow[];
  /** Set when the last action could not be applied; the state is unchanged by it. */
  error?: PickErrorCode;
  canUndo: boolean;
}

/** What a click on link text collects: its text, its address, or both as two columns. */
export type PickWant = 'text' | 'link' | 'both';

/** Live picking session. Holds DOM nodes, so it stays in the page. */
export interface PickSession {
  /**
   * Main action (R1, R2, R3, R5). The rules:
   * - nothing picked yet: infer the item block and create the first field;
   * - element inside an already matched item, at a place no field covers: new field;
   * - element at a place a field covers, or outside every matched item: second
   *   example for the matching/active field, and the pattern is refined.
   * `want` matters only for link text; `both` is one step for undo.
   */
  pick(el: Element, want?: PickWant): PickState;
  /** R4. Element (or any part of its item) is a wrong match: drop it and those like it. */
  remove(el: Element): PickState;
  /** R4. Element was missed: widen the pattern to include it. */
  add(el: Element): PickState;
  addCompanion(fieldId: string, kind: FieldKind): PickState;
  removeField(fieldId: string): PickState;
  renameField(fieldId: string, name: string): PickState;
  undo(): PickState;
  reset(): PickState;
  state(): PickState;
  /** Elements to outline: item blocks, and the value elements per field. */
  matches(): { items: Element[]; values: { fieldId: string; el: Element }[] };
}

export interface ItemRead {
  el: Element;
  row: RawRow;
}

// ---------------------------------------- core/pagination (runs in the page) --

export interface AdvanceOutcome {
  /** Item set differs from before the action. */
  changed: boolean;
  /** Items that were not in the list before (load more / scroll). */
  added: number;
}

// ------------------------------- core/runner uses it, bridge implements it --

export type DriverErrorKind = Exclude<PauseReason, 'user' | 'panel-closed' | 'low-match'>;

/** Thrown by a PageDriver when the run cannot go on. The runner pauses. */
export class DriverError extends Error {
  constructor(
    readonly kind: DriverErrorKind,
    message?: string,
  ) {
    super(message ?? kind);
    this.name = 'DriverError';
  }
}

export interface PageRead {
  url: string;
  title: string;
  /**
   * `mode: 'all'`: every item on the page now.
   * `mode: 'new'`: only items not returned by an earlier read since the
   * document loaded, including any a virtualised list has since removed.
   */
  rows: RawRow[];
}

/** One browser tab, seen as a list of pages. All methods may throw DriverError. */
export interface PageDriver {
  /**
   * Load an address (or, with no address, use the page as it is), make sure
   * the page script is there, and wait until items have appeared and settled
   * or the wait time is over.
   */
  open(url: string | null, pattern: ExtractionPattern): Promise<void>;
  read(pattern: ExtractionPattern, mode: 'all' | 'new'): Promise<PageRead>;
  nextState(next: NextSpec, pattern: ExtractionPattern): Promise<NextState>;
  /**
   * Click / click the next number / click load more / scroll, then wait until
   * new items have appeared and the list is stable. Works for full page loads
   * and in-page changes alike. Resolves with changed=false after the wait time
   * (default 15 s) if nothing happened.
   */
  advance(next: NextSpec, pattern: ExtractionPattern): Promise<AdvanceOutcome>;
  /**
   * Address of page `n`, if the page number is in the address; else null.
   * Compares the current address with the next control's address.
   */
  pageUrl(next: NextSpec, n: number): Promise<string | null>;
}

// ------------------------------------------ storage implements, runner + UI use --

export interface RunStore {
  createRun(run: RunRecord): Promise<void>;
  /** Append rows and update the run in ONE transaction, so a crash cannot split them. */
  savePage(run: RunRecord, rows: StoredRow[]): Promise<void>;
  updateRun(id: string, patch: Partial<RunRecord>): Promise<RunRecord>;
  getRun(id: string): Promise<RunRecord | undefined>;
  /** Newest first. */
  listRuns(): Promise<RunRecord[]>;
  getRows(runId: string): Promise<StoredRow[]>;
  /** Deletes the run and every one of its rows. */
  deleteRun(id: string): Promise<void>;
  /** Deletes every run and its rows, except the runs named in `keep`, in one transaction. */
  clearRuns(keep?: readonly string[]): Promise<void>;
}

export interface RecipeStore {
  saveRecipe(recipe: Recipe): Promise<void>;
  getRecipe(id: string): Promise<Recipe | undefined>;
  /** Newest first; optionally only those of one hostname. */
  listRecipes(site?: string): Promise<Recipe[]>;
  deleteRecipe(id: string): Promise<void>;
}

// ------------------------------------------------ bridge implements, UI uses --

export interface ActiveSite {
  tabId: number;
  /** Unknown until the user clicks the toolbar button on that tab or grants access. */
  url?: string;
  /** e.g. "https://example.com/*" */
  originPattern?: string;
  hostname?: string;
  title?: string;
  hasAccess: boolean;
  /** Browser pages, stores, PDFs: extensions can never run there. */
  unsupported: boolean;
}

export type PickMode = 'pick' | 'remove' | 'add' | 'next';

export interface FrameNotice {
  /** Origin pattern of an embedded frame from another site that needs its own prompt. */
  originPattern: string;
  hostname: string;
}

export interface BridgeEvents {
  /** The tab, its address or its access changed. */
  site: ActiveSite;
  pick: PickState;
  /** The user picked the next control by hand. */
  nextPicked: NextCandidate | null;
  /** Escape was pressed in the page, or the page went away while picking. */
  pickEnded: { reason: 'escape' | 'page-left' };
}

/** Everything the panel can do to the web page and the browser. */
export interface Bridge {
  getSite(): Promise<ActiveSite>;
  /** MUST be called directly in a click handler, before any await. */
  requestAccess(originPattern: string): Promise<boolean>;
  removeAccess(originPattern: string): Promise<void>;
  listAccess(): Promise<string[]>;
  /** Cross-site frames on the page that Cynetrax cannot see yet. */
  blockedFrames(): Promise<FrameNotice[]>;

  startPicking(mode: PickMode): Promise<PickState>;
  /** Stop intercepting clicks. `keepOutlines` leaves the matches outlined. */
  stopPicking(opts?: { keepOutlines?: boolean }): Promise<void>;
  addCompanion(fieldId: string, kind: FieldKind): Promise<PickState>;
  removeField(fieldId: string): Promise<PickState>;
  renameField(fieldId: string, name: string): Promise<PickState>;
  undoPick(): Promise<PickState>;
  resetPick(): Promise<PickState>;

  /** Best guesses, strongest first. The first one gets outlined in the page. */
  findNext(pattern: ExtractionPattern): Promise<NextCandidate[]>;
  /** Outline a control, or clear with null. */
  showNext(spec: NextSpec | null): Promise<void>;

  /** Open an address in the current tab and wait for it to load. */
  navigate(url: string): Promise<void>;
  driver(): Promise<PageDriver>;

  on<K extends keyof BridgeEvents>(event: K, cb: (data: BridgeEvents[K]) => void): () => void;
}

// ---------------------------------------------------- core/runner, UI uses --

export type RunPhase =
  | 'opening'
  | 'reading'
  | 'waiting' // delay between pages
  | 'advancing'
  | 'skipping' // stepping through pages before the range, or catching up on resume
  | 'idle';

export interface RunSnapshot {
  run: RunRecord;
  phase: RunPhase;
  /** Page being worked on, 1-based. */
  page: number;
  /** While phase is `waiting`: when the next page starts (epoch ms). */
  waitUntil?: number;
}

export interface RunnerEvents {
  snapshot: RunSnapshot;
  rows: StoredRow[];
}

/** Default preview/export columns for a pattern: every field, then the two source columns. */
export type MakeColumns = (pattern: ExtractionPattern) => ColumnView[];

export interface RunController {
  /** Resolves when the run ends or pauses. Rejects only on programmer error. */
  start(config: import('./types').RunConfig): Promise<RunRecord>;
  /** R17: `acceptLowMatch` continues past the low-match pause. */
  resume(runId: string, opts?: { acceptLowMatch?: boolean }): Promise<RunRecord>;
  /** Finishes saving the current page if it was already read, then pauses. */
  pause(reason?: PauseReason): void;
  stop(): void;
  on<K extends keyof RunnerEvents>(event: K, cb: (data: RunnerEvents[K]) => void): () => void;
}
