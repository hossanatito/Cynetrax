import { fitColumns } from '@/core/runner/columns';
import type { StartConfig } from '@/core/runner';
import { PAGE_NUMBER_COLUMN, PAGE_URL_COLUMN } from '@/shared/types';
import type {
  ColumnType,
  ColumnView,
  DelayRange,
  ExtractionPattern,
  FieldKind,
  FieldSpec,
  NextSpec,
  NextType,
  Recipe,
  RecipeFile,
  RunLimits,
  RunRecord,
} from '@/shared/types';

const MAX_FILE_BYTES = 200 * 1024;
const MAX_FIELDS = 100;
const MAX_LOCATORS = 20;
const MAX_EXCLUDES = 200;
const MAX_LOCATOR_LENGTH = 2000;
const MAX_NAME_LENGTH = 200;
const MAX_URL_LENGTH = 4000;
const MAX_LIMIT = 10_000_000;
const MAX_DELAY_MS = 10 * 60 * 1000;
const MAX_TIME = 8.64e15;

const NEXT_TYPES: readonly NextType[] = ['next', 'numbered', 'loadmore', 'scroll', 'none'];
const FIELD_KINDS: readonly FieldKind[] = ['text', 'link', 'image', 'email'];
const COLUMN_TYPES: readonly ColumnType[] = ['auto', 'text', 'number', 'date'];

export function recipeFromRun(run: RunRecord, name: string): Recipe {
  const now = Date.now();
  const expected = run.firstPageItems ?? run.expectedFirstPageItems;
  return structuredClone({
    id: crypto.randomUUID(),
    name,
    site: run.site,
    startUrl: run.startUrl,
    pattern: run.pattern,
    next: run.next,
    limits: run.limits,
    delay: run.delay,
    columns: run.columns,
    ...(expected === undefined ? {} : { expectedFirstPageItems: expected }),
    createdAt: now,
    updatedAt: now,
  });
}

/** The columns come along as an extra key, so a rerun starts with the same names and order. */
export function configFromRecipe(r: Recipe): StartConfig {
  return structuredClone({
    startUrl: r.startUrl,
    pattern: r.pattern,
    next: r.next,
    limits: r.limits,
    delay: r.delay,
    columns: r.columns,
    ...(r.expectedFirstPageItems === undefined ? {} : { expectedFirstPageItems: r.expectedFirstPageItems }),
    recipeId: r.id,
  });
}

export function recipeToFile(r: Recipe): string {
  const file: RecipeFile = {
    format: 'cynetrax-recipe',
    version: 1,
    recipe: {
      name: r.name,
      site: r.site,
      startUrl: r.startUrl,
      pattern: r.pattern,
      next: r.next,
      limits: r.limits,
      delay: r.delay,
      columns: r.columns,
      ...(r.expectedFirstPageItems === undefined ? {} : { expectedFirstPageItems: r.expectedFirstPageItems }),
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    },
  };
  return JSON.stringify(file, null, 2);
}

export function recipeFileName(r: Recipe): string {
  const clean = (s: string) =>
    s
      .replace(/[\p{Cc}\p{Cf}\\/:*?"<>|]+/gu, ' ')
      .replace(/\s+/g, ' ')
      .replace(/^[. ]+/, '')
      .slice(0, 80)
      .replace(/[. ]+$/, '');
  // The extra word also keeps names Windows reserves, such as "con", usable.
  return `${clean(r.name) || clean(r.site) || 'Cynetrax'} recipe.json`;
}

// --------------------------------------------------------- reading files --
// Files come from other people. Every value is checked and copied one by one
// into new objects, so unknown keys never get in.

class Invalid extends Error {}

export function recipeFromFile(text: string): { ok: true; recipe: Recipe } | { ok: false; error: string } {
  try {
    return { ok: true, recipe: parseFile(text) };
  } catch (error) {
    if (error instanceof Invalid) return { ok: false, error: error.message };
    return { ok: false, error: 'This recipe file could not be read.' };
  }
}

function parseFile(text: string): Recipe {
  if (text.length > MAX_FILE_BYTES || new TextEncoder().encode(text).length > MAX_FILE_BYTES) {
    throw new Invalid('This file is too large to be a Cynetrax recipe.');
  }
  let data: unknown;
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new Invalid('This is not a Cynetrax recipe file, or the file is damaged.');
  }
  if (!isObject(data) || own(data, 'format') !== 'cynetrax-recipe') {
    throw new Invalid('This is not a Cynetrax recipe file.');
  }
  if (own(data, 'version') !== 1) {
    throw new Invalid('This recipe was made with a different version of Cynetrax. Update Cynetrax and try again.');
  }

  const source = object(own(data, 'recipe'), 'the recipe');
  const startUrl = webAddress(own(source, 'startUrl'), 'the start address');
  const pattern = parsePattern(object(own(source, 'pattern'), 'the item pattern'));
  const expected = own(source, 'expectedFirstPageItems');
  return {
    id: crypto.randomUUID(),
    name: label(own(source, 'name'), 'the recipe name'),
    // Taken from the address, so a file cannot pose as a recipe for another site.
    site: new URL(startUrl).hostname,
    startUrl,
    pattern,
    next: parseNext(object(own(source, 'next'), 'the next page control')),
    limits: parseLimits(object(own(source, 'limits'), 'the limits')),
    delay: parseDelay(object(own(source, 'delay'), 'the delay')),
    columns: parseColumns(own(source, 'columns'), pattern),
    ...(expected === undefined ? {} : { expectedFirstPageItems: wholeNumber(expected, 'the expected item count') }),
    createdAt: time(own(source, 'createdAt'), 'the creation date'),
    updatedAt: time(own(source, 'updatedAt'), 'the change date'),
  };
}

function parsePattern(source: object): ExtractionPattern {
  const item = object(own(source, 'item'), 'the item pattern');
  const list = array(own(source, 'fields'), 'the columns to collect', MAX_FIELDS);
  if (list.length === 0) throw new Invalid('This recipe has no columns to collect.');
  const ids = new Set<string>();
  const fields = list.map((entry, i): FieldSpec => {
    const what = `column ${i + 1}`;
    const field = object(entry, what);
    const id = fieldId(own(field, 'id'), what);
    if (ids.has(id)) throw damaged(what);
    ids.add(id);
    return {
      id,
      name: label(own(field, 'name'), `the name of ${what}`),
      kind: oneOf(own(field, 'kind'), FIELD_KINDS, `the kind of ${what}`),
      locators: locators(own(field, 'locators'), what, 1),
    };
  });
  const frameUrl = own(source, 'frameUrl');
  return {
    item: {
      selectors: locators(own(item, 'selectors'), 'the item pattern', 1),
      exclude: locators(own(item, 'exclude'), 'the removed items', 0, MAX_EXCLUDES),
    },
    fields,
    ...(frameUrl === undefined ? {} : { frameUrl: webAddress(frameUrl, 'the frame address') }),
  };
}

function parseNext(source: object): NextSpec {
  const what = 'the next page control';
  const type = oneOf(own(source, 'type'), NEXT_TYPES, what);
  const text = own(source, 'label');
  const needsControl = type !== 'scroll' && type !== 'none';
  return {
    type,
    locators: locators(own(source, 'locators'), what, needsControl ? 1 : 0),
    // Buttons that show only an icon can have an empty label.
    ...(text === undefined || text === '' ? {} : { label: label(text, `the label of ${what}`) }),
  };
}

function parseLimits(source: object): RunLimits {
  const limits: RunLimits = {};
  for (const key of ['maxPages', 'maxRows', 'fromPage', 'toPage'] as const) {
    const value = own(source, key);
    if (value !== undefined) limits[key] = wholeNumber(value, 'the limits');
  }
  if ((limits.fromPage ?? 1) > (limits.toPage ?? Infinity)) {
    throw new Invalid('This recipe has a page range that ends before it starts.');
  }
  return limits;
}

function parseDelay(source: object): DelayRange {
  const clamp = (value: unknown): number => {
    if (typeof value !== 'number' || !Number.isFinite(value)) throw damaged('the delay');
    return Math.min(MAX_DELAY_MS, Math.max(0, Math.round(value)));
  };
  const minMs = clamp(own(source, 'minMs'));
  return { minMs, maxMs: Math.max(minMs, clamp(own(source, 'maxMs'))) };
}

function parseColumns(value: unknown, pattern: ExtractionPattern): ColumnView[] {
  const known = new Set([...pattern.fields.map((f) => f.id), PAGE_URL_COLUMN, PAGE_NUMBER_COLUMN]);
  const view = array(value, 'the preview columns', MAX_FIELDS + 2).map((entry, i): ColumnView => {
    const what = `preview column ${i + 1}`;
    const column = object(entry, what);
    const id = own(column, 'id');
    // Deleting makes a repeated id fail as well.
    if (typeof id !== 'string' || !known.delete(id)) throw damaged(what);
    const hidden = own(column, 'hidden');
    if (typeof hidden !== 'boolean') throw damaged(what);
    return {
      id,
      name: label(own(column, 'name'), `the name of ${what}`),
      type: oneOf(own(column, 'type'), COLUMN_TYPES, `the type of ${what}`),
      kind: 'text', // fitColumns sets the real kind from the pattern
      hidden,
    };
  });
  return fitColumns(pattern, view);
}

// ----------------------------------------------------------- value checks --

const damaged = (what: string) => new Invalid(`This recipe file is damaged: there is a problem with ${what}.`);

function isObject(value: unknown): value is object {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Own properties only, so nothing is ever read from a prototype. */
function own(source: object, key: string): unknown {
  return Object.hasOwn(source, key) ? (source as Record<string, unknown>)[key] : undefined;
}

function object(value: unknown, what: string): object {
  if (!isObject(value)) throw damaged(what);
  return value;
}

function array(value: unknown, what: string, max: number): unknown[] {
  if (!Array.isArray(value)) throw damaged(what);
  if (value.length > max) throw new Invalid(`This recipe has too many entries in ${what}: the most is ${max}.`);
  return value;
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], what: string): T {
  const match = allowed.find((a) => a === value);
  if (match === undefined) throw damaged(what);
  return match;
}

/** Text shown to the user. Control and direction characters become spaces. */
function label(value: unknown, what: string): string {
  if (typeof value !== 'string' || value.length > MAX_NAME_LENGTH) throw damaged(what);
  const clean = value.replace(/[\p{Cc}\u2028\u2029\u202A-\u202E\u2066-\u2069]/gu, ' ');
  if (clean.trim() === '') throw damaged(what);
  return clean;
}

/**
 * Field ids become object keys, so names every object already has, such as
 * "constructor" or "__proto__", are refused.
 */
function fieldId(value: unknown, what: string): string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(value) || value in {}) {
    throw damaged(what);
  }
  return value;
}

function wholeNumber(value: unknown, what: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > MAX_LIMIT) {
    throw damaged(what);
  }
  return value;
}

function time(value: unknown, what: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > MAX_TIME) throw damaged(what);
  return value;
}

function webAddress(value: unknown, what: string): string {
  if (typeof value !== 'string' || value.length > MAX_URL_LENGTH || !/^https?:\/\//i.test(value)) {
    throw new Invalid(`This recipe cannot be used: ${what} is not a web address.`);
  }
  if (!URL.canParse(value)) throw new Invalid(`This recipe cannot be used: ${what} is not a web address.`);
  return value;
}

function locators(value: unknown, what: string, min: number, max = MAX_LOCATORS): string[] {
  const list = array(value, what, max);
  if (list.length < min) throw damaged(what);
  return list.map((entry) => {
    if (typeof entry !== 'string' || !isSafeSelector(entry)) throw damaged(what);
    return entry;
  });
}

function isSafeSelector(selector: string): boolean {
  if (selector.trim() === '' || selector.length > MAX_LOCATOR_LENGTH) return false;
  if (/[<{}\p{Cc}]/u.test(selector) || /javascript\s*:/i.test(selector)) return false;
  if (typeof document === 'undefined') return true;
  try {
    document.createDocumentFragment().querySelector(selector);
    return true;
  } catch {
    return false;
  }
}
