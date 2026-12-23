/** Working out what sets a wrongly matched item apart from the right ones (R4). */
import { classClues, safeQueryAll } from './selectors';
import { positionSelector } from './items';
import { listRoot, similarSiblings } from './block';
import { chainBetween, type Shapes } from './structure';
import { matchesSafely } from './read';

const AD_WORD = /(^|[^a-z])(ads?|advert\w*|sponsor\w*|promo\w*|banner)([^a-z]|$)/i;

/**
 * When the wrong item sits in another part of the page than the right one:
 * every matched item of that part. Null when both are in the same list.
 */
export function itemsOfOtherList(wrong: Element, right: Element, items: Element[], shapes: Shapes): Element[] | null {
  if (listRoot(wrong, shapes) === listRoot(right, shapes)) return null;
  let common: Element | null = right;
  while (common && !common.contains(wrong)) common = common.parentElement;
  if (!common || common === right || common === wrong) return null;
  const wrongPart = chainBetween(common, wrong)[0]!;
  const rightPart = chainBetween(common, right)[0]!;
  // Many sections of the same kind form one long list.
  if (shapes.sameKind(wrongPart, rightPart)) {
    const alike = similarSiblings(rightPart, shapes).filter((s) => items.some((i) => s.contains(i)));
    if (alike.length >= 3 && alike.includes(wrongPart)) return null;
  }
  return items.filter((i) => wrongPart.contains(i));
}

/**
 * Selector for the wrong item and those like it, never for the examples in
 * `right`. Clues that also hold on the next page come before position.
 */
export function describeOddItem(wrong: Element, right: Element[], items: Element[]): string {
  const limit = Math.max(1, Math.floor(items.length / 3));
  const tag = wrong.localName;
  const fits = (selector: string, max: number) => {
    if (!matchesSafely(wrong, selector) || right.some((r) => matchesSafely(r, selector))) return false;
    return items.filter((i) => matchesSafely(i, selector)).length <= max;
  };

  const candidates: string[] = classClues(wrong).map((c) => tag + c.css);
  for (const { name } of Array.from(wrong.attributes)) {
    if (/^data-[a-z-]+$/.test(name)) candidates.push(`${tag}[${name}]`);
  }
  for (const el of Array.from(wrong.querySelectorAll('*')).slice(0, 80)) {
    const clue = classClues(el).find((c) => c.semantic);
    if (clue) candidates.push(`${tag}:has(${el.localName}${clue.css})`);
    else if (/^(iframe|ins|video|form|table|h[1-6]|button)$/.test(el.localName)) candidates.push(`${tag}:has(${el.localName})`);
  }
  const usable = [...new Set(candidates)].filter((c) => fits(c, limit));
  const chosen = usable.find((c) => AD_WORD.test(c)) ?? usable[0];
  if (chosen) return chosen;

  // It lacks parts that the right ones have.
  const parts = new Set<string>();
  for (const el of Array.from(right[0]?.querySelectorAll('*') ?? []).slice(0, 80)) {
    const clue = classClues(el).find((c) => c.semantic);
    parts.add(el.localName + (clue?.css ?? ''));
  }
  const lacking = [...parts].filter((p) => fits(`${tag}:not(:has(${p}))`, Math.max(1, Math.floor(items.length / 4))));
  for (const part of lacking) {
    const selector = `${tag}:not(:has(${part}))`;
    // One missing part may be an optional field; two mean another kind of item.
    if (lacking.length >= 2 || fits(selector, 1)) return selector;
  }

  for (const [inner, attr] of [['a', 'href'], ['img', 'src']] as const) {
    for (const el of safeQueryAll(wrong, `${inner}[${attr}]`)) {
      const value = el.getAttribute(attr)!;
      const selector = `${tag}:has(${inner}[${attr}="${value.replace(/["\\]/g, '\\$&')}"])`;
      // Recipe files refuse selectors with brackets or script addresses in them.
      if (/[<{}\p{Cc}]|javascript\s*:/iu.test(value)) continue;
      if (value.length > 1 && value.length < 300 && fits(selector, 1)) return selector;
    }
  }
  return positionSelector(wrong);
}
