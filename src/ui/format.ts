import type { NextCandidate, NextType, RunLimits, RunRecord } from '@/shared/types';

export function count(n: number, one: string, many = `${one}s`): string {
  return `${n.toLocaleString()} ${n === 1 ? one : many}`;
}

export function timeOf(ms: number): string {
  return new Date(ms).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

export function dayOf(ms: number, now = Date.now()): string {
  const days = Math.round((startOfDay(now) - startOfDay(ms)) / 86_400_000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  const d = new Date(ms);
  const sameYear = d.getFullYear() === new Date(now).getFullYear();
  return d.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
}

export function when(ms: number, now = Date.now()): string {
  return `${dayOf(ms, now)}, ${timeOf(ms)}`;
}

function startOfDay(ms: number): number {
  return new Date(ms).setHours(0, 0, 0, 0);
}

const NEXT_NAMES: Record<NextType, string> = {
  next: 'Next button',
  numbered: 'Page numbers',
  loadmore: 'Load more button',
  scroll: 'Infinite scroll',
  none: 'This page only',
};

export function nextName(type: NextType): string {
  return NEXT_NAMES[type];
}

export function candidateDetail(c: NextCandidate): string {
  const label = c.spec.label?.trim();
  const parts = [label ? `“${label}”` : '', c.reasons.join(', ')].filter(Boolean);
  return parts.join(', ');
}

export function limitsText(l: RunLimits): string {
  const parts: string[] = [];
  if (l.fromPage || l.toPage) {
    parts.push(l.toPage ? `pages ${l.fromPage ?? 1} to ${l.toPage}` : `from page ${l.fromPage}`);
  }
  if (l.maxPages) parts.push(`up to ${count(l.maxPages, 'page')}`);
  if (l.maxRows) parts.push(`up to ${count(l.maxRows, 'row')}`);
  return parts.length ? parts.join(', ') : 'no limit';
}

/** Match pattern covering every page of an address's site, as access prompts need it. */
export function originPatternOf(url: string): string | null {
  try {
    const u = new URL(url);
    return /^https?:$/.test(u.protocol) ? `${u.protocol}//${u.hostname}/*` : null;
  } catch {
    return null;
  }
}

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

export function sameAddress(a: string | undefined, b: string): boolean {
  return !!a && a.split('#')[0] === b.split('#')[0];
}

export function duplicatesOf(run: RunRecord): number {
  return Math.max(0, run.rowCount - run.uniqueRowCount);
}
