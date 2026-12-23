/** Building CSS selectors from stable clues. Shared by matching and pagination. */

/** Layout and styling classes (Bootstrap, Tailwind): kept across builds, but they say nothing about content. */
const UTILITY = (() => {
  // Prefixes that are only ever styling.
  const always =
    'bg|gap|justify|leading|tracking|whitespace|z|overflow|opacity|shadow|rounded|divide|ring|line-clamp|transition|' +
    'duration|animate|cursor|pointer-events|decoration|underline-offset|aspect|grid-cols|grid-rows|grid-flow|col-span|' +
    'row-span|space-[xy]|flex|fw|fs|lh|(min-|max-)?[wh]';
  // Prefixes that also start ordinary names ("order-number"), so the value must be a styling one.
  const sometimes =
    'col|cols|row|offset|order|grid|basis|grow|shrink|items|content|self|place|align|break|top|left|right|bottom|inset|' +
    'object|border|outline|from|to|via|fill|stroke|delay|ease|select|float|clear|pull|push|d|table|btn|display|font|list|' +
    'origin|scale|rotate|translate|size|text|img|-?[mp][xytrblse]?';
  const value =
    '(\\d+|auto|px|none|full|screen|fit|min|max|xs|sm|md|lg|\\d?xl|x|y|t|b|l|r|start|end|center|left|right|top|bottom|' +
    'middle|between|around|evenly|stretch|baseline|cover|contain|fill|fluid|thumbnail|responsive|striped|bordered|' +
    'condensed|hover|muted|primary|secondary|success|danger|warning|info|light|dark|white|black|link|default|outline|' +
    'block|inline|flex|grid|table|cell|hidden|solid|dashed|thin|normal|medium|semibold|bold|extrabold|mono|sans|serif|' +
    'italic|truncate|nowrap|wrap|balance|pretty|uppercase|lowercase|capitalize|current|transparent|base|disc|decimal|' +
    'inside|outside|words|all|(gray|grey|slate|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|' +
    'sky|blue|indigo|violet|purple|fuchsia|pink|rose)(-\\d{2,3})?)';
  const single =
    'row|flex|grid|block|inline|inline-block|inline-flex|hidden|relative|absolute|fixed|sticky|static|container|' +
    'container-fluid|clearfix|truncate|uppercase|lowercase|capitalize|underline|no-underline|italic|antialiased|rounded|' +
    'shadow|border|transition|group|peer|sr-only|btn|small|lead|well|list-unstyled|contents|isolate|grow|shrink';
  return new RegExp(`^((${always})-[\\w-]+|(${sometimes})(-${value})+|${single})$`);
})();

const STATE = new RegExp(
  '^(active|current|selected|open|opened|closed|hover|hovered|focus|focused|disabled|enabled|visited|first|last|odd|even|' +
    'collapsed|expanded|loading|loaded|lazyload|lazyloaded|lazyloading|show|shown|in|fade)$' +
    '|^(is|has|js)-' +
    '|^(first|last|odd|even)-(child|item|row|col|column)$' +
    '|(--|__|-|_)(active|selected|current|hover|odd|even|open|disabled|first|last)$',
  'i',
);

/** True for text a build tool generated rather than a person wrote. */
function looksGenerated(token: string): boolean {
  if (/^\d|\d{3,}/.test(token)) return true;
  if (/(?=[a-f0-9]*\d)[a-f0-9]{6,}/i.test(token)) return true;
  // Long runs without vowels.
  if (/[bcdfghjklmnpqrstvwxz]{6,}/i.test(token)) return true;
  return token.split(/[-_]+/).some((part) => {
    // Letters after digits ("1abc2"); "col2" and "heading12" are fine.
    if (part.length >= 5 && /\d[a-z]/i.test(part)) return true;
    if (!/[a-z]/.test(part) || !/[A-Z]/.test(part.slice(1))) return false;
    const words = part.match(/[A-Z]?[a-z]+/g) ?? [];
    const longest = Math.max(...words.map((w) => w.length));
    const capitals = part.replace(/[^A-Z]/g, '').length;
    return part.length >= 4 && (words[0]!.length === 1 || (capitals >= 2 && longest < 4));
  });
}

/** Frameworks whose generated class names always start this way. */
const GENERATED_PREFIX = /^((css|sc|jsx|jss|emotion|svelte|astro)-[\w-]+|(data-v|styled|chakra|mui|makeStyles)-?\w*\d\w*)$/i;

/** Class names with a readable, stable start and a generated end: "Card_title__3xYz9". */
const PREFIXED = [
  /^([A-Za-z][\w-]*?_{2,3})([A-Za-z0-9+-][\w+-]{4,})$/, // CSS modules
  /^(_[A-Za-z][\w-]*?_)([a-z0-9]{5}_\d+)$/, // CSS modules built by Vite
  /^([A-Za-z][\w-]*?-sc-)([a-z0-9]+-\d+)$/, // styled-components with names
];

function generatedPrefix(token: string): string | null {
  for (const re of PREFIXED) {
    const m = re.exec(token);
    // "card__title" is a hand-written (BEM) name, not a generated one.
    if (m && looksGenerated(m[2]!) && !looksGenerated(m[1]!)) return m[1]!;
  }
  return null;
}

export function isUtilityClass(token: string): boolean {
  return UTILITY.test(token);
}

/** True for a class name or id a person would write and a rebuild would keep. */
export function isStableToken(token: string): boolean {
  if (!token || token.length > 40) return false;
  if (/[^\w\-\u0080-\uffff]/.test(token)) return false;
  if (STATE.test(token)) return false;
  if (isUtilityClass(token)) return true;
  return !GENERATED_PREFIX.test(token) && !looksGenerated(token);
}

export function stableClasses(el: Element): string[] {
  return Array.from(el.classList).filter(isStableToken);
}

/** One stable clue taken from a class attribute. */
export interface ClassClue {
  /** Selector fragment: ".quote" or '[class*="Card_title__"]'. */
  css: string;
  /** The readable part, for naming. */
  name: string;
  /** False for layout and styling classes. */
  semantic: boolean;
}

/** Every stable class clue, meaningful names first. */
export function classClues(el: Element): ClassClue[] {
  const semantic: ClassClue[] = [];
  const utility: ClassClue[] = [];
  for (const token of Array.from(el.classList)) {
    if (isStableToken(token)) {
      const isUtility = isUtilityClass(token);
      (isUtility ? utility : semantic).push({ css: `.${escapeCss(token)}`, name: token, semantic: !isUtility });
      continue;
    }
    const prefix = generatedPrefix(token);
    if (prefix) semantic.push({ css: `[class*="${prefix}"]`, name: prefix, semantic: true });
  }
  return [...semantic, ...utility];
}

export function escapeCss(value: string): string {
  const css = (globalThis as { CSS?: { escape?: (v: string) => string } }).CSS;
  if (css?.escape) return css.escape(value);
  return value.replace(/^(\d)/, '\\3$1 ').replace(/[^\w\-\u0080-\uffff\\ ]/g, '\\$&');
}

/** "div.quote", "a[rel~="next"]", "li[role="listitem"]": one element, no position. */
export function simpleSelector(el: Element): string {
  const tag = el.localName;
  const classes = classClues(el).slice(0, 3).map((c) => c.css);
  const role = el.getAttribute('role');
  return tag + classes.join('') + (classes.length === 0 && role ? `[role="${escapeCss(role)}"]` : '');
}

/** Position among siblings of the same tag. */
export function nthOfType(el: Element): string {
  return `${el.localName}:nth-of-type(${typeIndex(el)})`;
}

/** 1-based position among siblings of the same tag. */
export function typeIndex(el: Element): number {
  let n = 1;
  for (let s = el.previousElementSibling; s; s = s.previousElementSibling) if (s.localName === el.localName) n++;
  return n;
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
