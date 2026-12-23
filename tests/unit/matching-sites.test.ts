/** Picks on the first page of each local test site, then reads later pages with the same pattern. */
import { JSDOM } from 'jsdom';
import { expect, it } from 'vitest';
import { createPickSession, readItems } from '@/core/matching';
import type { ExtractionPattern, FieldKind } from '@/shared/types';
import { expected, pageRows, withOrigin, type ExpectedRow } from '../fixtures/expected.mjs';
import { respond } from '../fixtures/server.mjs';
import { $ } from './matching-pages';

const ORIGIN = 'http://127.0.0.1:4310';

function load(path: string): Document {
  const { body, status } = respond({ url: path, host: '127.0.0.1:4310' });
  expect(status ?? 200).toBe(200);
  return new JSDOM(body, { url: ORIGIN + path }).window.document;
}

/** Column in `expected`, selector to pick, which match of it, and for companions the kind. */
type Pick = [name: string, selector: string, n?: number, companion?: FieldKind];

interface Site {
  key: keyof typeof expected;
  picks: Pick[];
  /** Address of page n, for sites with more than one. */
  at?: (n: number) => string;
  pages?: number[];
}

const SITES: Site[] = [
  { key: 'quotes', picks: [['text', 'span.text'], ['author', '.author', 1], ['authorLink', '.quote span > a', 0, 'link'], ['tags', '.quote a.tag', 1]], at: (n) => `/quotes/page/${n}/`, pages: [1, 2, 10] },
  { key: 'countries', picks: [['name', '.country-name', 4], ['capital', '.country-capital'], ['population', '.country-population', 9], ['area', '.country-area']] },
  { key: 'countriesFlat', picks: [['name', '.country-name', 4], ['capital', '.country-capital'], ['population', '.country-population', 9], ['area', '.country-area']] },
  { key: 'hockey', picks: [['name', 'td.name', 2], ['pct', 'td.pct'], ['diff', 'td.diff', 1], ['year', 'td.year'], ['otLosses', 'td.ot-losses', 0]], at: (n) => `/hockey/?page_num=${n}`, pages: [1, 2, 24] },
  { key: 'books', picks: [['title', 'h3 a'], ['link', 'h3 a', 0, 'link'], ['image', 'article img', 3], ['price', '.price_color'], ['availability', '.availability', 2]], at: (n) => (n === 1 ? '/books/' : `/books/catalogue/page-${n}.html`), pages: [1, 2, 50] },
  { key: 'emails', picks: [['name', '.person-name'], ['role', '.person-role', 3], ['email', '.person-contact a']] },
  { key: 'emails', picks: [['email', '.person-contact a', 3], ['name', '.person-name']] },
  { key: 'blog', picks: [['title', 'h2 a'], ['link', 'h2 a', 0, 'link'], ['date', 'time'], ['excerpt', 'article p']], at: (n) => `/blog?page=${n}`, pages: [1, 2, 3] },
  { key: 'wsPagination', picks: [['title', 'a.title'], ['link', 'a.title', 0, 'link'], ['price', '.price span'], ['description', '.description', 1], ['reviews', '.review-count'], ['image', '.thumbnail img']], at: (n) => `/ws/pagination?page=${n}`, pages: [1, 2, 17] },
  { key: 'edgeDates', picks: [['title', '.title'], ['date', '.date']] },
  { key: 'edgePrices', picks: [['title', '.title', 1], ['price', '.price', 1]] },
  { key: 'edgeAds', picks: [['title', '.title a'], ['link', '.title a', 0, 'link'], ['note', '.note', 3]] },
  { key: 'edgeTailwind', picks: [['title', '.grid h3 a'], ['link', '.grid h3 a', 0, 'link'], ['price', '.grid h3 + p', 1], ['image', '.grid img', 2], ['badge', '.grid span.bg-red-100']] },
  { key: 'edgeTailwind', picks: [['price', '.grid h3 + p'], ['title', '.grid h3 a', 2]] },
];

function read(doc: Document, pattern: ExtractionPattern, names: string[]): ExpectedRow[] {
  return readItems(doc, pattern).map(({ row }) =>
    Object.fromEntries(
      pattern.fields.map((f, i) => {
        const values = row.cells[f.id]!;
        return [names[i]!, names[i] === 'tags' ? values : values.join(' | ')];
      }),
    ),
  );
}

for (const site of SITES) {
  it(`${site.key}: ${site.picks.map((p) => p[0]).join(', ')}`, () => {
    const info = expected[site.key];
    const doc = load(site.at?.(1) ?? info.path);
    const session = createPickSession(doc);
    for (const [name, selector, n = 0, companion] of site.picks) {
      const has = session.state();
      if (companion) {
        const last = has.fields[has.fields.length - 1];
        const known = site.picks.some((p) => p[1] === selector && !p[3]);
        const field = known ? last! : session.pick($(doc, selector, n)).fields.at(-1)!;
        expect(session.addCompanion(field.id, companion).error, name).toBeUndefined();
        if (!known) session.removeField(field.id);
      } else if (!$(doc, selector, n).textContent!.trim() && !selector.endsWith('img')) {
        expect(session.pick($(doc, selector, n)).error).toBe('empty');
      } else {
        expect(session.pick($(doc, selector, n)).error, name).toBeUndefined();
      }
    }
    const { pattern } = session.state();
    const names = site.picks.map((p) => p[0]).filter((n) => n !== 'otLosses');
    expect(pattern!.fields).toHaveLength(names.length);
    for (const n of site.pages ?? [1]) {
      const rows = withOrigin(site.pages ? pageRows(info, n) : info.rows, ORIGIN);
      const wanted = rows
        .map((row) => Object.fromEntries(names.map((name) => [name, row[name]!])))
        .filter((row) => Object.values(row).some((v) => v.length));
      expect(read(n === 1 ? doc : load(site.at!(n)), pattern!, names), `page ${n}`).toEqual(wanted);
    }
  });
}
