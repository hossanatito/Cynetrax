import { JSDOM } from 'jsdom';
import { describe, expect, it } from 'vitest';
import { createPickSession } from '@/core/matching';
import { findNextCandidates } from '@/core/pagination';
import { makeColumns } from '@/core/runner';
import { DEFAULT_DELAY, type Recipe } from '@/shared/types';
import { recipeFromFile, recipeToFile } from '@/storage';
import { respond } from '../fixtures/server.mjs';

// Recipe files only accept what looks like a plain selector. Everything the
// matcher and the next page finder produce has to get through.
const PAGES: [string, string[]][] = [
  ['/quotes/', ['.quote .text', '.quote .author', '.quote .tag']],
  ['/countries/', ['.country-name', '.country-capital']],
  ['/hockey/', ['tr.team .name', 'tr.team .pct']],
  ['/books/', ['.product_pod h3 a', '.product_pod img']],
  ['/ws/pagination', ['a.title', 'h4.price']],
  ['/ws/load-more', ['a.title']],
  ['/blog', ['article h2', 'article time']],
  ['/edge/tailwind', ['.grid h3 a', '.grid img']],
  ['/edge/ads', ['.item .title']],
  ['/edge/flat', ['.results h3']],
];

describe('recipe files', () => {
  it.each(PAGES)('keep every selector made on %s', (path, picks) => {
    const url = `http://127.0.0.1${path}`;
    const doc = new JSDOM(String(respond({ url: path }).body), { url }).window.document;
    const session = createPickSession(doc);
    for (const p of picks) session.pick(doc.querySelector(p)!);
    // Fixes add exclusions, which use the more unusual selectors.
    const second = doc.querySelectorAll(picks[0]!)[1];
    if (second) session.remove(second);
    const { pattern } = session.state();
    const next = findNextCandidates(doc, session.matches().items)[0]!.spec;
    const recipe: Recipe = {
      id: 'r', name: 'Test', site: '127.0.0.1', startUrl: url, pattern: pattern!, next, limits: {},
      delay: DEFAULT_DELAY, columns: makeColumns(pattern!), createdAt: 1, updatedAt: 1,
    };
    const back = recipeFromFile(recipeToFile(recipe));
    expect(back).toMatchObject({ ok: true, recipe: { pattern, next } });
  });
});
