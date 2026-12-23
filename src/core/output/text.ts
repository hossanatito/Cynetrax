const CONTROL = /[\u0000-\u0008\u000E-\u001F\u007F\uFFFE\uFFFF]/g;
/** Zero-width space, word joiner, byte order mark, soft hyphen. */
const INVISIBLE = /[\u200B\u2060\uFEFF\u00AD]/g;
/** Joiners and direction marks matter inside emoji and some scripts, so only loose ones go. */
const LOOSE_MARKS = /(^|\s)[\u200C-\u200F]+|[\u200C-\u200F]+(?=\s|$)/g;
/** Matches only surrogates without a partner, which cannot be written as UTF-8. */
const LONE_SURROGATE = /\p{Surrogate}/gu;

export function cleanText(input: string): string {
  return input
    .replace(CONTROL, '')
    .replace(INVISIBLE, '')
    .replace(LONE_SURROGATE, '\uFFFD')
    .replace(LOOSE_MARKS, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Marks that never carry meaning inside a number or a date. */
export function stripMarks(input: string): string {
  return input.replace(/[\u200C-\u200F\u202A-\u202E\u2066-\u2069]/g, '');
}

/** True for text a spreadsheet could run as a formula (including the full-width signs). */
export function looksLikeFormula(text: string): boolean {
  return /^[=+\-@\t\r\uFF1D\uFF0B\uFF0D\uFF20]/.test(text);
}

/** For CSV and the clipboard, where the receiving spreadsheet decides what a cell is. */
export function formulaSafe(text: string): string {
  return looksLikeFormula(text) ? `'${text}` : text;
}
