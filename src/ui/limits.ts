import { DEFAULT_DELAY, type DelayRange, type RunLimits } from '@/shared/types';

/** What is typed in the limit boxes. Blank means no limit. */
export interface LimitDraft {
  pages: string;
  rows: string;
  from: string;
  to: string;
  delayMin: string;
  delayMax: string;
}

export const EMPTY_LIMITS: LimitDraft = {
  pages: '',
  rows: '',
  from: '',
  to: '',
  delayMin: String(DEFAULT_DELAY.minMs / 1000),
  delayMax: String(DEFAULT_DELAY.maxMs / 1000),
};

/** The boxes filled from saved limits, as `readLimits` would read them back. */
export function draftOf(limits: RunLimits, delay: DelayRange): LimitDraft {
  const box = (n?: number) => (n === undefined ? '' : String(n));
  return {
    pages: box(limits.maxPages),
    rows: box(limits.maxRows),
    from: box(limits.fromPage),
    to: box(limits.toPage),
    delayMin: String(delay.minMs / 1000),
    delayMax: String(delay.maxMs / 1000),
  };
}

export type LimitErrors = Partial<Record<keyof LimitDraft, string>>;

export function readLimits(d: LimitDraft): {
  limits: RunLimits;
  delay: DelayRange;
  errors: LimitErrors;
} {
  const errors: LimitErrors = {};
  const whole = (key: 'pages' | 'rows' | 'from' | 'to'): number | undefined => {
    const text = d[key].trim();
    if (!text) return undefined;
    if (/^\d+$/.test(text) && Number(text) >= 1 && Number.isSafeInteger(Number(text))) {
      return Number(text);
    }
    errors[key] = 'Use a whole number, 1 or more, or leave it blank.';
    return undefined;
  };
  const seconds = (key: 'delayMin' | 'delayMax', fallback: number): number => {
    const text = d[key].trim().replace(',', '.');
    if (!text) return fallback;
    const n = Number(text);
    if (Number.isFinite(n) && n >= 0 && n <= 3600) return Math.round(n * 1000);
    errors[key] = 'Use a number of seconds from 0 to 3600.';
    return fallback;
  };

  const limits: RunLimits = {};
  const maxPages = whole('pages');
  const maxRows = whole('rows');
  const fromPage = whole('from');
  const toPage = whole('to');
  if (maxPages) limits.maxPages = maxPages;
  if (maxRows) limits.maxRows = maxRows;
  if (fromPage) limits.fromPage = fromPage;
  if (toPage) limits.toPage = toPage;
  if (fromPage && toPage && toPage < fromPage) {
    errors.to = `The last page must be ${fromPage} or later.`;
  }

  const minMs = seconds('delayMin', DEFAULT_DELAY.minMs);
  // A lone long minimum should not fail just because the other box is blank.
  const maxMs = seconds('delayMax', Math.max(minMs, DEFAULT_DELAY.maxMs));
  if (!errors.delayMin && !errors.delayMax && maxMs < minMs) {
    errors.delayMax = 'The longest wait must be at least the shortest.';
  }
  return { limits, delay: { minMs, maxMs }, errors };
}
