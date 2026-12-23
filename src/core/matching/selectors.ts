/** Building CSS selectors from stable clues. Shared by matching and pagination. */

const HASHY = [
  /^(css|sc|jsx|emotion|styled|svelte|astro|data-v|chakra|mui|jss|makeStyles)-?[\w]*\d/i,
  /__[A-Za-z0-9_-]{5,}$/, // CSS modules: title__3xYz9
  /^[a-z]{1,3}[A-Z0-9][A-Za-z0-9]{3,}$/, // styled-components: bXkdZq
  /[a-f0-9]{6,}/i,
  /\d{3,}/,
];
const STATE = /^(active|current|selected|open|hover|focus|disabled|visited|first|last|odd|even|is-|has-|js-)/i;

/** True for a class name or id a person would write and a rebuild would keep. */
export function isStableToken(token: string): boolean {
  if (!token || token.length > 40) return false;
  if (STATE.test(token)) return false;
  if (HASHY.some((re) => re.test(token) && !/^[a-z]+([-_][a-z]+)*$/.test(token))) return false;
  // Long runs without vowels are generated.
  if (/[bcdfghjklmnpqrstvwxz]{6,}/i.test(token)) return false;
  return true;
}

export function stableClasses(el: Element): string[] {
  return Array.from(el.classList).filter(isStableToken);
}

export function escapeCss(value: string): string {
  const css = (globalThis as { CSS?: { escape?: (v: string) => string } }).CSS;
  if (css?.escape) return css.escape(value);
  return value.replace(/^(\d)/, '\\3$1 ').replace(/[^\w\-\u0080-\uffff\\ ]/g, '\\$&');
}

/** "div.quote", "a[rel~="next"]", "li[role="listitem"]": one element, no position. */
export function simpleSelector(el: Element): string {
  const tag = el.localName;
  const classes = stableClasses(el).slice(0, 3).map((c) => `.${escapeCss(c)}`);
  const role = el.getAttribute('role');
  return tag + classes.join('') + (classes.length === 0 && role ? `[role="${escapeCss(role)}"]` : '');
}

/** Position among siblings of the same tag. */
export function nthOfType(el: Element): string {
  let n = 1;
  for (let s = el.previousElementSibling; s; s = s.previousElementSibling) if (s.localName === el.localName) n++;
  return `${el.localName}:nth-of-type(${n})`;
}

export function safeQueryAll(root: ParentNode, selector: string): Element[] {
  try {
    return Array.from(root.querySelectorAll(selector));
  } catch {
    return [];
  }
}

/**
 * Up to three selectors that find exactly `el` inside `root`, best first:
 * attributes and classes, then a class path, then pure position.
 */
export function uniqueSelectors(el: Element, root: Document | Element): string[] {
  const out: string[] = [];
  const isDoc = root.nodeType === 9;
  const push = (s: string) => {
    if (out.includes(s)) return;
    const found = safeQueryAll(root, isDoc ? s : `:scope ${s}`);
    if (found.length === 1 && found[0] === el) out.push(isDoc ? s : `:scope ${s}`);
  };

  if (isStableToken(el.id)) push(`#${escapeCss(el.id)}`);
  for (const attr of ['rel', 'itemprop', 'data-testid', 'aria-label', 'name']) {
    const v = el.getAttribute(attr);
    if (v && v.length < 60) push(`${el.localName}[${attr}="${v.replace(/["\\]/g, '\\$&')}"]`);
  }
  push(simpleSelector(el));

  let path = simpleSelector(el);
  for (let p = el.parentElement; p && p !== root && p.localName !== 'html'; p = p.parentElement) {
    if (isStableToken(p.id)) {
      push(`#${escapeCss(p.id)} ${path}`);
      break;
    }
    path = `${simpleSelector(p)} > ${path}`;
    push(path);
    if (out.length >= 2) break;
  }

  let pos = nthOfType(el);
  for (let p = el.parentElement; p && p !== root && p.localName !== 'html'; p = p.parentElement) {
    pos = `${p.localName === 'body' ? 'body' : nthOfType(p)} > ${pos}`;
  }
  const abs = isDoc ? pos : `> ${pos}`;
  if (out.length >= 3) out.length = 2;
  push(abs);
  return out;
}
