import { stripMarks } from './text';

type Order = 'dmy' | 'mdy';

type Parsed =
  | { iso: string }
  /** 03/04/2026: one or both readings are real dates. */
  | { dmy: string | null; mdy: string | null };

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

const MONTH =
  '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?';
const WEEKDAY = '(?:(sun|mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?)(?:day)?\\.?,? )?';
const DAY = '(\\d{1,2})(?:st|nd|rd|th)?';

const YEAR_FIRST = /^(\d{4})([-/.])(\d{1,2})\2(\d{1,2})$/;
const YEAR_LAST = /^(\d{1,2})([-/.])(\d{1,2})\2(\d{4})$/;
const MONTH_NAME_FIRST = new RegExp(`^${WEEKDAY}${MONTH}[ -]${DAY}(?:, ?|[ -])(\\d{4})$`, 'i');
const DAY_THEN_NAME = new RegExp(`^${WEEKDAY}${DAY}\\.?(?: of)?[ -]?${MONTH}(?:, ?|[ -])(\\d{4})$`, 'i');
const TIME_PART = /(?:T|,? (?:at )?)\d{1,2}:\d{2}.*$/i;

/** ISO date if this day exists, else null. */
function iso(year: number, month: number, day: number): string | null {
  // Outside this range it is more likely a part number than a date.
  if (year < 1000 || year > 2199 || month < 1 || month > 12 || day < 1) return null;
  if (day > new Date(Date.UTC(year, month, 0)).getUTCDate()) return null;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function named(weekday: string | undefined, year: string, month: string, day: string): Parsed | null {
  const date = iso(Number(year), MONTHS.indexOf(month.slice(0, 3).toLowerCase()) + 1, Number(day));
  if (!date) return null;
  // "Monday, January 6, 2026" was a Tuesday, so something is wrong with it.
  if (weekday && WEEKDAYS[new Date(`${date}T00:00:00Z`).getUTCDay()] !== weekday.slice(0, 3).toLowerCase()) return null;
  return { iso: date };
}

function parseDate(input: string): Parsed | null {
  const s = stripMarks(input);
  if (s.length > 40) return null;
  let m = YEAR_FIRST.exec(s);
  if (m) {
    const date = iso(Number(m[1]), Number(m[3]), Number(m[4]));
    return date ? { iso: date } : null;
  }
  m = YEAR_LAST.exec(s);
  if (m) {
    const [a, b, year] = [Number(m[1]), Number(m[3]), Number(m[4])];
    const dmy = iso(year, b, a);
    // Dates with dots are written day first everywhere.
    if (m[2] === '.') return dmy ? { iso: dmy } : null;
    const mdy = iso(year, a, b);
    if (dmy && dmy === mdy) return { iso: dmy };
    return dmy || mdy ? { dmy, mdy } : null;
  }
  m = MONTH_NAME_FIRST.exec(s);
  if (m) return named(m[1], m[4]!, m[2]!, m[3]!);
  m = DAY_THEN_NAME.exec(s);
  if (m) return named(m[1], m[4]!, m[3]!, m[2]!);
  return null;
}

/** Counts cells that can only be read in one order, e.g. 25/12/2025. */
function countOrders(parsed: (Parsed | null)[]): Record<Order, number> {
  const count = { dmy: 0, mdy: 0 };
  for (const p of parsed) {
    if (!p || 'iso' in p) continue;
    if (!p.mdy) count.dmy++;
    if (!p.dmy) count.mdy++;
  }
  return count;
}

/** Every filled cell as an ISO date, or null when the column should stay text. */
export function datesIfCertain(texts: (string | null)[]): (string | null)[] | null {
  const parsed: (Parsed | null)[] = [];
  for (const text of texts) {
    const p = text === null ? null : parseDate(text);
    if (text !== null && !p) return null;
    parsed.push(p);
  }
  if (!parsed.some((p) => p)) return null;
  const { dmy, mdy } = countOrders(parsed);
  if (dmy > 0 && mdy > 0) return null;
  const order: Order | null = dmy > 0 ? 'dmy' : mdy > 0 ? 'mdy' : null;
  if (!order && parsed.some((p) => p && !('iso' in p))) return null;
  return parsed.map((p) => (!p ? null : 'iso' in p ? p.iso : p[order!]));
}

/** Day and month order of the user's own region. */
function localOrder(): Order {
  const parts = new Intl.DateTimeFormat().formatToParts(new Date(2026, 0, 2)).map((p) => p.type);
  return parts.indexOf('day') < parts.indexOf('month') ? 'dmy' : 'mdy';
}

/**
 * For a column the user set to Date: whatever can be read becomes a date. A time
 * is dropped, and an order nothing settles follows the user's region.
 */
export function datesWherePossible(texts: (string | null)[]): (string | null)[] {
  const parsed = texts.map((text) => (text === null ? null : (parseDate(text) ?? parseDate(text.replace(TIME_PART, '')))));
  const { dmy, mdy } = countOrders(parsed);
  const order: Order = dmy > mdy ? 'dmy' : mdy > dmy ? 'mdy' : localOrder();
  return parsed.map((p) => (!p ? null : 'iso' in p ? p.iso : (p[order] ?? p.dmy ?? p.mdy)));
}
