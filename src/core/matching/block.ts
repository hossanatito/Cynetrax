/** Finding the repeating block (card, list item, table row) around a picked element. */
import { classClues } from './selectors';
import {
  chainBetween,
  countLeaves,
  followChain,
  hasOtherContent,
  isCell,
  likeness,
  type Shapes,
} from './structure';

const INLINE = new Set('a span small b strong em i u s time button label img picture code abbr cite p svg mark'.split(' '));
/** Enough lists of the same kind to tell a fixed layout from a coincidence. */
const MIN_ROOTS = 3;
const MAX_ROOTS = 30;

export function similarSiblings(el: Element, shapes: Shapes): Element[] {
  const parent = el.parentElement;
  if (!parent) return [el];
  return Array.from(parent.children).filter((c) => shapes.similar(el, c));
}

/**
 * Smallest repeating part first, the search moves outwards to the largest
 * block that still holds a single one of the picked thing. Returns every block
 * in the same list, or null when nothing repeats.
 */
export function inferBlocks(el: Element, shapes: Shapes): { block: Element; blocks: Element[] } | null {
  const ancestors: Element[] = [];
  for (let e: Element | null = el; e && e.localName !== 'body' && e.localName !== 'html'; e = e.parentElement) {
    ancestors.push(e);
  }
  let best = -1;
  for (let j = 0; j < ancestors.length; j++) {
    const siblings = similarSiblings(ancestors[j]!, shapes);
    if (siblings.length < 2) continue;
    const roots = [ancestors[j]!, ...siblings.filter((s) => s !== ancestors[j])].slice(0, MAX_ROOTS);
    const inner = ancestors.slice(0, j).findLastIndex((a) => isOwnItem(a, roots, shapes));
    if (inner >= 0) {
      // The only card in the last row of a grid has no siblings of its own.
      best = Math.max(best, inner);
      break;
    }
    best = j;
  }
  if (best < 0) return null;

  let block = ancestors[best]!;
  let blocks = withOtherRows(block, similarSiblings(block, shapes), shapes);
  if (blocks.length < 2) return null;
  // "li > article.product": the inner element has the better name.
  while (block !== el && block.childElementCount === 1 && !hasSemantic(block) && hasSemantic(block.firstElementChild!)) {
    const child = block.firstElementChild!;
    if (hasOtherContent(block, [child])) break;
    block = child;
    blocks = blocks.map((b) => b.firstElementChild).filter((c): c is Element => !!c && shapes.sameKind(child, c));
  }
  return { block, blocks };
}

function hasSemantic(el: Element): boolean {
  return classClues(el).some((c) => c.semantic);
}

/**
 * `inner` sits inside `roots[0]`. True when it repeats within the roots as an
 * item in its own right, so the roots are lists rather than items. Tags on a
 * card, table cells and unnamed parts of a card repeat too, but are not items.
 */
function isOwnItem(inner: Element, roots: Element[], shapes: Shapes): boolean {
  const chain = chainBetween(roots[0]!, inner);
  const found = roots.map((r) => followChain(r, chain, shapes));
  const most = Math.max(...found.map((f) => f.length));
  if (most < 2 || isCell(inner)) return false;

  const others = roots.some((r, i) => hasOtherContent(r, found[i]!));
  const constant = (others || roots.length >= MIN_ROOTS) && found.every((f) => f.length === most);
  const leaves = countLeaves(inner, 4);
  if (leaves <= 1 && INLINE.has(inner.localName)) {
    if (others) return false;
    // Two or three links in every block are its parts; more are a list of links.
    return inner.localName === 'a' ? !constant || most > 3 : hasSemantic(inner) && !constant;
  }
  if (leaves >= 3) return true;
  if (hasSemantic(inner) || inner.localName === 'li') return !(leaves <= 1 && constant && others && most <= 6);
  return leaves <= 1 ? !constant : !(constant && others);
}

/** True when the container holds nothing but blocks like this one. */
function holdsOnly(container: Element, block: Element, shapes: Shapes): boolean {
  let n = 0;
  for (const c of Array.from(container.children)) {
    if (shapes.similar(block, c)) n++;
    else if (countLeaves(c, 1) > 0) return false;
  }
  return n > 0;
}

/** The container itself plus its siblings of the same kind that hold only such blocks. */
export function rowWrappers(container: Element, block: Element, shapes: Shapes): Element[] {
  const parent = container.parentElement;
  if (!parent || container.localName === 'body' || !holdsOnly(container, block, shapes)) return [container];
  // Two plain lists side by side are two lists; a named class says they belong together.
  if (/^(ul|ol|table)$/.test(container.localName) && !hasSemantic(container)) return [container];
  return Array.from(parent.children).filter(
    (c) => c === container || (shapes.sameKind(container, c) && holdsOnly(c, block, shapes)),
  );
}

/** Adds the blocks of a grid that sit in other row or column wrappers. */
function withOtherRows(block: Element, siblings: Element[], shapes: Shapes): Element[] {
  const parent = block.parentElement!;
  const rows = rowWrappers(parent, block, shapes);
  if (rows.length < 2) return siblings;
  return rows.flatMap((row) => (row === parent ? siblings : Array.from(row.children).filter((c) => shapes.similar(block, c))));
}

/** The element that holds the whole list an item belongs to, looking past row wrappers. */
export function listRoot(item: Element, shapes: Shapes): Element | null {
  const parent = item.parentElement;
  if (!parent) return null;
  return rowWrappers(parent, item, shapes).length > 1 ? parent.parentElement : parent;
}

/**
 * The block around `el` that best corresponds to the blocks already matched.
 * `reads` says how many fields can be read from a block.
 */
export function findBlockLike(
  el: Element,
  items: Element[],
  examples: Element[],
  reads: (block: Element) => number,
  shapes: Shapes,
): Element | null {
  const parents = new Set(items.map((i) => i.parentElement));
  let best: Element | null = null;
  let bestScore = 0;
  for (let b: Element | null = el; b && b.localName !== 'body' && b.localName !== 'html'; b = b.parentElement) {
    if (items.some((i) => b!.contains(i))) break;
    // A direct neighbour of the matched blocks, however different it looks.
    if (parents.has(b.parentElement)) return b;
    for (const example of examples) {
      if (example.localName !== b.localName) continue;
      const named = hasSemantic(b) && hasSemantic(example) && shapes.sameKind(example, b);
      const close = likeness(example, b, shapes);
      if (!named && !shapes.similar(example, b) && close < 0.35) continue;
      const score = reads(b) * 2 + close + (named ? 1 : 0);
      if (score > bestScore) {
        best = b;
        bestScore = score;
      }
    }
  }
  return best;
}

/** Two examples directly: the children of their closest common ancestor are the blocks. */
export function pairBlocks(a: Element, b: Element, shapes: Shapes): Element[] | null {
  let common: Element | null = a;
  while (common && !common.contains(b)) common = common.parentElement;
  if (!common || common === a || common === b) return null;
  const one = chainBetween(common, a)[0]!;
  const two = chainBetween(common, b)[0]!;
  if (one.localName !== two.localName) return null;
  return Array.from(common.children).filter(
    (c) => c === one || c === two || shapes.similar(one, c) || shapes.similar(two, c),
  );
}
