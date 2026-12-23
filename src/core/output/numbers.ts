import { stripMarks } from './text';

export interface NumberCell {
  v: number;
  format?: string;
}

type Decimal = '.' | ',';

/** One way to read the digits, under one decimal separator. */
interface Reading {
  /** Plain digits with "." as decimal separator. */
  digits: string;
  intDigits: number;
  decimals: number;
  grouped: boolean;
}

interface Token {
  sign: '' | '-' | '+';
  parens: boolean;
  /** Text before and after the number, as shown, including spacing. */
  prefix: string;
  suffix: string;
  currency: string;
  percent: boolean;
  /** Digits and separators only. */
  body: string;
  exponent: string;
  dot: Reading | null;
  comma: Reading | null;
}

// "Ft" (feet), "R" (part numbers), ALL, TOP and CUP (words) are left out on purpose.
const DOT_CURRENCIES = [
  'US$', 'CA$', 'AU$', 'NZ$', 'HK$', 'NT$', 'MX$', 'C$', 'A$', 'S$', '$', '£', '¥', '￥', '₹', '₦', '₩', '฿',
  '₱', '₪', '₵', 'Rs.', 'Rs', 'S/.', 'S/', '元', '円', '원',
  'USD', 'GBP', 'JPY', 'CNY', 'RMB', 'INR', 'NGN', 'KRW', 'CAD', 'AUD', 'NZD', 'HKD', 'SGD', 'TWD', 'MXN', 'THB',
  'PHP', 'ILS', 'GHS', 'KES', 'ZAR', 'EGP', 'AED', 'SAR', 'QAR', 'KWD', 'BHD', 'OMR', 'JOD', 'PKR', 'BDT', 'LKR',
  'MYR', 'PEN',
];
/** Mostly written with a decimal comma, so "1,200" is not certain for these. */
const COMMA_CURRENCIES = [
  '€', 'kr.', 'kr', 'zł', 'Kč', 'lei', 'лв.', 'лв', 'руб.', 'руб', '₽', '₴', '₺', 'TL', 'R$', '₫', 'Rp',
  'EUR', 'SEK', 'NOK', 'DKK', 'ISK', 'PLN', 'CZK', 'HUF', 'RON', 'BGN', 'RUB', 'UAH', 'TRY', 'BRL', 'VND', 'IDR',
  'CHF', 'ARS', 'CLP', 'COP', 'UYU', 'RSD', 'TND', 'MAD', 'DZD', 'XOF', 'XAF',
];

const CURRENCY = [...DOT_CURRENCIES, ...COMMA_CURRENCIES]
  .sort((a, b) => b.length - a.length)
  .map((c) => c.replace(/[$.]/g, '\\$&'))
  .join('|');

const NUMBER = new RegExp(
  `^([+-])?((?:(?:${CURRENCY}) ?){0,2})([+-])?` +
    `([\\d.](?:[\\d.,'’ ]*\\d)?)([eE][+-]?\\d{1,3})?` +
    `( ?%)?((?: ?(?:${CURRENCY})){0,2})$`,
);

const FIRST_CURRENCY = new RegExp(`^(?:${CURRENCY})`);

const DOT_BODY =
  /^(?:(\d+)|([1-9]\d{0,2}([,'’ ])\d{3}(?:\3\d{3})*|[1-9]\d?(?:,\d{2})+,\d{3}))?(?:\.(\d+))?$/;
const COMMA_BODY = /^(?:(\d+)|([1-9]\d{0,2}([.'’ ])\d{3}(?:\3\d{3})*))(?:,(\d+))?$/;

/** Beyond this many digits a spreadsheet silently changes the number. */
const MAX_INT_DIGITS = 15;
const MAX_DIGITS = 17;

function readBody(body: string, decimal: Decimal): Reading | null {
  const m = (decimal === '.' ? DOT_BODY : COMMA_BODY).exec(body);
  if (!m) return null;
  const whole = (m[1] ?? m[2] ?? '').replace(/\D/g, '');
  const fraction = m[4] ?? '';
  return {
    digits: `${whole || '0'}${fraction ? `.${fraction}` : ''}`,
    intDigits: whole.length,
    decimals: fraction.length,
    grouped: m[2] !== undefined,
  };
}

function parseToken(input: string): Token | null {
  let s = stripMarks(input).replace(/\u2212/g, '-');
  const parens = s.startsWith('(') && s.endsWith(')');
  if (parens) s = s.slice(1, -1).trim();
  // Cheap way out for ordinary text, which is most of what this sees.
  if (s.length > 60 || !/\d/.test(s)) return null;
  const m = NUMBER.exec(s);
  if (!m) return null;
  const sign = m[1] ?? m[3] ?? '';
  if ((m[1] && m[3]) || (parens && sign)) return null;
  const prefix = m[2] ?? '';
  const suffix = m[7] ?? '';
  const percent = m[6] !== undefined;
  const currency = FIRST_CURRENCY.exec(prefix.trim() || suffix.trim())?.[0] ?? '';
  if (percent && currency) return null;
  const body = m[4]!;
  const exponent = m[5] ?? '';
  const dot = readBody(body, '.');
  const comma = exponent ? null : readBody(body, ',');
  if (!dot && !comma) return null;
  return { sign: sign as Token['sign'], parens, prefix, suffix, currency, percent, body, exponent, dot, comma };
}

const isBare = (t: Token) => /^\d+$/.test(t.body);
const isAmbiguous = (t: Token) => !!t.dot && !!t.comma && t.dot.digits !== t.comma.digits;

/**
 * Which decimal separator these cells use, or null when that is not certain.
 *
 * Only a single separator followed by three digits ("1,200", "1.200") is
 * ambiguous; every other cell has one possible reading and settles the rest.
 */
function resolveDecimal(tokens: Token[]): Decimal | null {
  const needsDot = tokens.some((t) => t.dot && !t.comma);
  const needsComma = tokens.some((t) => t.comma && !t.dot);
  if (needsDot && needsComma) return null;

  const ambiguous = tokens.filter(isAmbiguous);
  if (ambiguous.length === 0) return needsComma ? ',' : '.';
  const withComma = ambiguous.filter((t) => t.body.includes(','));
  if (withComma.length > 0 && withComma.length < ambiguous.length) return null;
  const separator: Decimal = withComma.length > 0 ? ',' : '.';

  if (needsDot || needsComma) {
    const decimal: Decimal = needsDot ? '.' : ',';
    // "$1.200" next to "$5.50": a price with three decimals is only believable
    // when every price has three (fuel prices, for example).
    if (decimal === separator && ambiguous.some((t) => t.currency)) {
      const read = (t: Token) => (decimal === '.' ? t.dot : t.comma);
      if (tokens.some((t) => ![0, 3].includes(read(t)?.decimals ?? 0))) return null;
    }
    return decimal;
  }

  // Nothing is written with decimals. Whole numbers below 1,000 next to
  // "1,200" show that the separator groups thousands, unless other thousands
  // are written without it.
  const bareLengths = tokens.filter(isBare).map((t) => t.body.length);
  const consistent = bareLengths.every((n) => n <= 3);
  const hundreds = consistent && bareLengths.includes(3);

  if (separator === ',') {
    const leadLengths = new Set(ambiguous.map((t) => t.body.indexOf(',')));
    const certain = (t: Token) => {
      if (t.currency) return DOT_CURRENCIES.includes(t.currency) || hundreds;
      return consistent && (bareLengths.length > 0 || leadLengths.size > 1);
    };
    return ambiguous.every(certain) ? '.' : null;
  }
  // "1.200" is 1.2 in English and 1200 in German. Only prices can settle it here.
  return hundreds && ambiguous.every((t) => t.currency) ? ',' : null;
}

/** Decimal separator per cell for a column, or null when it is not certain. */
function resolveColumn(tokens: Token[]): Decimal[] | null {
  const whole = resolveDecimal(tokens);
  if (whole) return tokens.map(() => whole);

  // "$1,200.50" and "1.200,50 €" in one column: each currency has its own style.
  const groups = new Map<string, Token[]>();
  for (const t of tokens) {
    const group = groups.get(t.currency);
    if (group) group.push(t);
    else groups.set(t.currency, [t]);
  }
  if (groups.size < 2 || groups.has('')) return null;
  const decided = new Map<string, Decimal>();
  for (const [currency, group] of groups) {
    const d = resolveDecimal(group);
    if (!d) return null;
    decided.set(currency, d);
  }
  return tokens.map((t) => decided.get(t.currency)!);
}

function isZero(t: Token): boolean {
  return !/[1-9]/.test(t.body);
}

/** "(1,234)" next to a star rating is a review count, not a negative number. */
function parensAreNegative(tokens: Token[]): boolean {
  return tokens.some((t) => (t.parens ? t.currency !== '' : !isZero(t)));
}

/** IDs, phone numbers and mixed units: digits that should not become numbers. */
function columnIsDoubtful(tokens: Token[]): boolean {
  for (const t of tokens) {
    if (/^0\d/.test(t.body)) return true;
    if (t.sign === '+' && t.body.replace(/\D/g, '').length >= 7) return true;
    // "12E4" is more likely a product code than 120,000.
    if (t.exponent && !t.body.includes('.')) return true;
  }
  if (tokens.some((t) => t.parens) && !parensAreNegative(tokens)) return true;
  if (tokens.some((t) => t.percent) && tokens.some((t) => !t.percent && !isZero(t))) return true;

  const plain = tokens.every((t) => !t.currency && !t.percent && !t.sign && !t.exponent);
  if (!plain) return false;
  if (tokens.every((t) => isBare(t) && t.body.length >= 10)) return true;
  // "612 345 678" everywhere, always the same length: a phone or register number.
  const first = tokens[0]!.body.length;
  return tokens.every((t) => /^\d{3}([ .'’])\d{3}(\1\d{3})+$/.test(t.body) && t.body.length === first);
}

function toCell(t: Token, decimal: Decimal): NumberCell | null {
  const r = decimal === '.' ? (t.dot ?? t.comma) : (t.comma ?? t.dot);
  if (!r || r.intDigits > MAX_INT_DIGITS) return null;
  if (r.digits.replace(/^0*\.?0*/, '').replace('.', '').length > MAX_DIGITS) return null;
  const exponent = t.percent ? 'e-2' : t.exponent;
  const size = Number(r.digits + exponent);
  if (!Number.isFinite(size)) return null;
  const negative = t.parens || t.sign === '-';
  const v = negative && size !== 0 ? -size : size;
  const format = numberFormat(t, r);
  return format ? { v, format } : { v };
}

/** Excel number format that shows the value the way the page did. */
function numberFormat(t: Token, r: Reading): string | undefined {
  if (t.exponent) return undefined;
  const special = t.currency || t.percent || t.parens || t.sign === '+';
  if (!special && !r.grouped && r.decimals === 0) return undefined;
  const grouped = r.grouped || (t.currency !== '' && r.intDigits <= 3);
  // Excel allows at most 30 decimals in a format.
  const digits = (grouped ? '#,##0' : '0') + (r.decimals ? `.${'0'.repeat(Math.min(r.decimals, 30))}` : '');
  const quote = (s: string) => (s ? `"${s}"` : '');
  const main = quote(t.prefix) + digits + (t.percent ? '%' : '') + quote(t.suffix);
  if (t.parens) return `${main};(${main})`;
  if (t.sign === '+') return `+${main};-${main};${main}`;
  return main;
}

/** Every filled cell as a number, or null when the column should stay text. */
export function numbersIfCertain(texts: (string | null)[]): (NumberCell | null)[] | null {
  const parsed: (Token | null)[] = [];
  for (const text of texts) {
    const token = text === null ? null : parseToken(text);
    if (text !== null && !token) return null;
    parsed.push(token);
  }
  const tokens = parsed.filter((t) => t !== null);
  if (tokens.length === 0 || columnIsDoubtful(tokens)) return null;
  const decimals = resolveColumn(tokens);
  if (!decimals) return null;

  const out: (NumberCell | null)[] = [];
  let i = 0;
  for (const token of parsed) {
    if (!token) {
      out.push(null);
      continue;
    }
    const cell = toCell(token, decimals[i++]!);
    if (!cell) return null;
    out.push(cell);
  }
  return out;
}

/** For a column the user set to Number: whatever can be read becomes a number. */
export function numbersWherePossible(texts: (string | null)[]): (NumberCell | null)[] {
  const parsed = texts.map((text) => (text === null ? null : parseToken(text)));
  const tokens = parsed.filter((t) => t !== null);
  const dots = tokens.filter((t) => t.dot && !t.comma).length;
  const commas = tokens.filter((t) => t.comma && !t.dot).length;
  const usual = dots !== commas ? (dots > commas ? '.' : ',') : tokens.length ? resolveDecimal(tokens) : null;
  const negativeParens = parensAreNegative(tokens);
  return parsed.map((t) => {
    if (!t || (t.parens && !negativeParens)) return null;
    // Last resort: "1,200" and "1.200 €" are thousands, a plain "1.200" is 1.2.
    const guess: Decimal = t.currency && !t.body.includes(',') && isAmbiguous(t) ? ',' : '.';
    return toCell(t, usual ?? guess);
  });
}

/** Digits without an exponent, whatever the size. */
export function plainNumber(v: number): string {
  const s = String(v);
  const m = /^(-?)(\d+)(?:\.(\d+))?e([+-]\d+)$/.exec(s);
  if (!m) return s;
  const [, sign = '', whole = '', fraction = '', exp] = m;
  const digits = whole + fraction;
  const point = whole.length + Number(exp);
  if (point <= 0) return `${sign}0.${'0'.repeat(-point)}${digits}`;
  if (point >= digits.length) return sign + digits + '0'.repeat(point - digits.length);
  return `${sign}${digits.slice(0, point)}.${digits.slice(point)}`;
}

/** Shows a number in one of the formats made by `numberFormat`. */
export function formatNumber(v: number, format?: string): string {
  if (!format) return plainNumber(v);
  const [positive = '', negative, zero] = format.split(';');
  let section = positive;
  let sign = v < 0 ? '-' : '';
  if (v < 0 && negative) {
    section = negative;
    sign = '';
  } else if (v === 0 && zero) {
    section = zero;
  }
  const digits = /(#,##0|0)(?:\.(0+))?/;
  // Placeholders inside quoted text are not digits, so match quoted parts first.
  const body = section.replace(/"([^"]*)"|(#,##0|0)(?:\.(0+))?/g, (part, literal: string | undefined) => {
    if (literal !== undefined) return literal;
    const m = digits.exec(part)!;
    const size = Math.abs(section.includes('%') ? v * 100 : v).toFixed(m[2]?.length ?? 0);
    if (m[1] === '0') return size;
    const [whole = '', fraction] = size.split('.');
    return whole.replace(/\B(?=(\d{3})+$)/g, ',') + (fraction ? `.${fraction}` : '');
  });
  return sign + body;
}
