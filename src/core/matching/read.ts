/** Applying a pattern to a page. */
import type { ItemRead } from '@/shared/contracts';
import { hashString, type CellMap, type ExtractionPattern, type FieldKind, type FieldSpec } from '@/shared/types';
import { safeQueryAll } from './selectors';
import { isHidden, valuesOf } from './values';

export function findItems(doc: Document, pattern: ExtractionPattern): Element[] {
  for (const selector of pattern.item.selectors) {
    const found = safeQueryAll(doc, selector);
    if (found.length) return found.filter((el) => !isExcluded(el, pattern.item.exclude));
  }
  return [];
}

export function matchesSafely(el: Element, selector: string): boolean {
  try {
    return el.matches(selector);
  } catch {
    return false;
  }
}

function isExcluded(el: Element, exclude: string[]): boolean {
  return exclude.some((selector) => matchesSafely(el, selector));
}

export interface FieldRead {
  els: Element[];
  values: string[];
}

/** For nested items (replies to a comment): a value belongs to the closest item only. */
function nestedOwners(items: Element[]): Set<Element> | null {
  const nested = items.some((item, i) => i > 0 && items[i - 1]!.contains(item));
  return nested ? new Set(items) : null;
}

function ownedBy(el: Element, item: Element, owners: Set<Element>): boolean {
  let e: Element | null = el;
  while (e && !owners.has(e)) e = e.parentElement;
  return e === item;
}

function readAt(item: Element, locator: string, kind: FieldKind, owners: Set<Element> | null): FieldRead {
  let els = locator === ':scope' ? [item] : safeQueryAll(item, locator);
  if (owners) els = els.filter((el) => ownedBy(el, item, owners));
  if (els.length > 1) {
    els = els.filter((el, i) => i === 0 || !els[i - 1]!.contains(el));
    // Sites often hold a second, hidden copy for small screens.
    const shown = els.filter((el) => !isHidden(el));
    if (shown.length) els = shown;
  }
  const used: Element[] = [];
  let values: string[] = [];
  for (const el of els) {
    const found = valuesOf(el, item, kind);
    if (found.length) {
      used.push(el);
      values.push(...found);
    }
  }
  if (values.length > 1 && kind !== 'text') values = [...new Set(values)];
  return { els: used, values };
}

/**
 * Reads one field from every item. The first locator that finds a value
 * anywhere on the page is used for all items: the others are for when the site
 * has changed, not for filling the gaps of items that lack the field.
 */
export function readField(items: Element[], field: FieldSpec): FieldRead[] {
  const owners = nestedOwners(items);
  for (const locator of field.locators) {
    const reads = items.map((item) => readAt(item, locator, field.kind, owners));
    if (reads.some((r) => r.values.length)) return reads;
  }
  return items.map(() => ({ els: [], values: [] }));
}

export interface PageItems {
  items: Element[];
  /** Per field, one entry per item. */
  fields: FieldRead[][];
}

/** Items with at least one value, and what each field found in them. */
export function readPage(doc: Document, pattern: ExtractionPattern): PageItems {
  const all = findItems(doc, pattern);
  const reads = pattern.fields.map((field) => readField(all, field));
  const keep = all.map((_, i) => reads.some((field) => field[i]!.values.length > 0));
  return {
    items: all.filter((_, i) => keep[i]),
    fields: reads.map((field) => field.filter((_, i) => keep[i])),
  };
}

export function toRows(pattern: ExtractionPattern, page: PageItems): ItemRead[] {
  return page.items.map((el, i) => {
    const cells: CellMap = {};
    pattern.fields.forEach((field, f) => {
      cells[field.id] = page.fields[f]![i]!.values;
    });
    return { el, row: { key: hashString(JSON.stringify(pattern.fields.map((f) => [f.id, cells[f.id]]))), cells } };
  });
}

export function readItems(doc: Document, pattern: ExtractionPattern): ItemRead[] {
  return toRows(pattern, readPage(doc, pattern));
}
