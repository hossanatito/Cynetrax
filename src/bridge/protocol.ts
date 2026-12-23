/** Messages between the panel and the script inside the web page. */
import type { AdvanceOutcome, PageRead, PickMode, PickState } from '@/shared/contracts';
import type { ExtractionPattern, FieldKind, NextCandidate, NextSpec, NextState } from '@/shared/types';

export type BlockKind = 'captcha' | 'login' | 'error-page';

export interface PageInfo {
  /** New for every document, so a page load can be told from an in-page change. */
  instance: string;
  url: string;
  ready: boolean;
}

/** Panel -> page. Each entry is [arguments, result]. */
export interface PageCommands {
  ping: [undefined, PageInfo];
  startPicking: [{ mode: PickMode }, PickState];
  stopPicking: [{ keepOutlines: boolean }, null];
  addCompanion: [{ fieldId: string; kind: FieldKind }, PickState];
  removeField: [{ fieldId: string }, PickState];
  renameField: [{ fieldId: string; name: string }, PickState];
  undoPick: [undefined, PickState];
  resetPick: [undefined, PickState];
  crossFrames: [undefined, string[]];
  findNext: [{ pattern: ExtractionPattern }, NextCandidate[]];
  showNext: [{ spec: NextSpec | null }, null];
  /** Clear outlines and forget which items were already read. */
  begin: [undefined, null];
  waitForItems: [{ pattern: ExtractionPattern; waitMs: number }, { count: number; block: BlockKind | null }];
  read: [{ pattern: ExtractionPattern; mode: 'all' | 'new' }, PageRead];
  keys: [{ pattern: ExtractionPattern }, string[]];
  nextState: [{ next: NextSpec }, NextState];
  advance: [{ next: NextSpec; pattern: ExtractionPattern; waitMs: number }, AdvanceOutcome];
  pageUrl: [{ next: NextSpec; n: number }, string | null];
  block: [undefined, BlockKind | null];
}

export type CommandName = keyof PageCommands;

export interface CommandMessage<K extends CommandName = CommandName> {
  cynetrax: 'command';
  name: K;
  args: PageCommands[K][0];
}

export type CommandReply<K extends CommandName = CommandName> =
  | { ok: true; value: PageCommands[K][1] }
  | { ok: false; error: string };

/** Page or background -> panel. */
export type EventMessage =
  | { cynetrax: 'event'; name: 'pick'; data: PickState }
  | { cynetrax: 'event'; name: 'nextPicked'; data: NextCandidate | null }
  | { cynetrax: 'event'; name: 'escape'; data: null }
  | { cynetrax: 'event'; name: 'toolbar'; data: { tabId: number } };

export function isCommand(m: unknown): m is CommandMessage {
  return typeof m === 'object' && m !== null && (m as CommandMessage).cynetrax === 'command';
}

export function isEvent(m: unknown): m is EventMessage {
  return typeof m === 'object' && m !== null && (m as EventMessage).cynetrax === 'event';
}
