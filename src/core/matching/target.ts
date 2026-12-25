/** From what the user pointed at or highlighted to the element that is meant. */
import type { PickErrorCode } from '@/shared/contracts';
import type { FieldKind } from '@/shared/types';
import { emailsIn, imageAddress, imagesOf, isMailto, linkAddress, linkOf, visibleText } from './values';

/** Formatting inside running text, never a field of its own. */
const FORMATTING = new Set(['b', 'i', 'em', 'strong', 'u', 's', 'mark', 'sub', 'sup', 'wbr', 'br', 'font', 'abbr']);

function hasOwnText(el: Element): boolean {
  return Array.from(el.childNodes).some((n) => n.nodeType === 3 && /[\p{L}\p{N}]/u.test(n.nodeValue ?? ''));
}

/** Element to outline and pick for a hovered node. */
export function pickTarget(el: Element): Element {
  const svg = el.closest('svg');
  if (svg) {
    // An icon: what matters is the link or text it belongs to.
    const link = svg.closest('a[href]');
    if (link) return link;
    const parent = svg.parentElement;
    return parent && visibleText(parent) && parent.childElementCount <= 2 ? parent : svg;
  }
  if (el.localName === 'source' || el.localName === 'picture') {
    return el.closest('picture')?.querySelector('img') ?? el;
  }
  let target = el;
  while (
    FORMATTING.has(target.localName) &&
    target.classList.length === 0 &&
    target.parentElement &&
    target.parentElement.localName !== 'body' &&
    hasOwnText(target.parentElement)
  ) {
    target = target.parentElement;
  }
  return target;
}

/** What a picked element gives: the element to read and the kind of value, or why not. */
export function resolvePick(picked: Element): { el: Element; kind: FieldKind } | { error: PickErrorCode } {
  let el = picked.closest('svg') ?? pickTarget(picked);
  if (el.localName === 'canvas') return { error: 'canvas' };
  if (el.localName === 'img') return imageAddress(el) ? { el, kind: 'image' } : { error: 'empty' };

  const text = visibleText(el);
  const emails = emailsIn(el, el);
  if (isMailto(el) || (emails.length === 1 && text.toLowerCase() === emails[0]!.toLowerCase())) {
    return emails.length ? { el, kind: 'email' } : text ? { el, kind: 'text' } : { error: 'empty' };
  }
  if (text) return { el, kind: 'text' };

  const images = imagesOf(el).filter((img) => imageAddress(img));
  if (images.length === 1) return { el: images[0]!, kind: 'image' };
  if (images.length) return { el, kind: 'image' };
  if (el.querySelector('canvas')) return { error: 'canvas' };
  if (emails.length) return { el, kind: 'email' };
  if (el.localName === 'a' && linkAddress(el)) return { el, kind: 'link' };
  return { error: 'empty' };
}

/**
 * The link that picked text belongs to: the link around it, or the one link
 * that makes up all of its text, as in <h3><a>Title</a></h3>.
 */
export function linkOfText(el: Element): Element | null {
  const around = el.closest('a[href]');
  if (around) return linkAddress(around) ? around : null;
  const inside = el.querySelectorAll('a[href]');
  if (inside.length !== 1) return null;
  const a = inside[0]!;
  return linkAddress(a) && visibleText(a) === visibleText(el) ? a : null;
}

/**
 * A click on link text can mean the text, the address or both, so the user is
 * asked. Not when the place is already one of the `picked` values: that click
 * only confirms it.
 */
export function offersLinkChoice(target: Element, picked: readonly Element[] = []): boolean {
  const resolved = resolvePick(target);
  if ('error' in resolved || resolved.kind !== 'text') return false;
  const { el } = resolved;
  if (!linkOfText(el)) return false;
  return !picked.some((v) => v === el || ((v.contains(el) || el.contains(v)) && visibleText(v) === visibleText(el)));
}

const COMPANIONS: Record<FieldKind, FieldKind[]> = {
  text: ['link', 'image', 'email'],
  link: ['image'],
  image: ['link'],
  email: [],
};

/** Other values that can be read from the same element. */
export function companionKinds(el: Element, item: Element, kind: FieldKind): FieldKind[] {
  return COMPANIONS[kind].filter((other) => {
    if (other === 'link') return linkOf(el, item) !== null;
    if (other === 'image') return imagesOf(el).some((img) => imageAddress(img) !== null);
    return emailsIn(el, item).length > 0;
  });
}

/** R2: the smallest element that contains the highlighted text. */
export function elementFromSelection(sel: Selection): Element | null {
  if (sel.rangeCount === 0 || sel.isCollapsed) return null;
  const range = sel.getRangeAt(0);
  const root = range.commonAncestorContainer;
  if (root.nodeType === 3) return root.nodeValue!.slice(range.startOffset, range.endOffset).trim() ? root.parentElement : null;

  // The browser's range often ends at the start of the next block (a triple
  // click does), so only text nodes with selected characters count.
  const walker = root.ownerDocument!.createTreeWalker(root, 4 /* SHOW_TEXT */);
  let first: Node | null = null;
  let last: Node | null = null;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!range.intersectsNode(node)) continue;
    const from = node === range.startContainer ? range.startOffset : 0;
    const to = node === range.endContainer ? range.endOffset : node.nodeValue!.length;
    if (!node.nodeValue!.slice(from, to).trim()) continue;
    first ??= node;
    last = node;
  }
  if (first && last) {
    let el = first.parentElement;
    while (el && !el.contains(last)) el = el.parentElement;
    return el;
  }
  // No text: a highlighted picture.
  if (root.nodeType !== 1) return null;
  const images = Array.from((root as Element).querySelectorAll('img')).filter((img) => range.intersectsNode(img));
  return images.length === 1 ? images[0]! : null;
}
