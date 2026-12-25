import { describe, expect, it } from 'vitest';
import { createPickSession, findItems, offersLinkChoice, readItems } from '@/core/matching';
import {
  $, BOOKS_1, BOOKS_2, column, COUNTRIES, HOCKEY_1, HOCKEY_2, page, QUOTES_1, QUOTES_2, quote, quotesPage, table,
} from './matching-pages';

describe('Quotes to Scrape', () => {
  it('reads quote, author, author link and tags, and works on page 2', () => {
    const doc = page(QUOTES_1, 'https://quotes.toscrape.com/');
    const s = createPickSession(doc);
    expect(s.pick($(doc, 'span.text')).itemCount).toBe(5);
    s.pick($(doc, 'small.author'));
    s.pick($(doc, '.quote span > a'));
    const about = s.state().fields[2]!;
    expect(about.companions).toContain('link');
    s.addCompanion(about.id, 'link');
    const state = s.pick($(doc, '.quote a.tag', 2));
    expect(state.error).toBeUndefined();
    expect(state.fields.map((f) => f.name)).toEqual(['Text', 'Author', 'Text 2', 'Text 2 link', 'Tags']);
    const rows = table(doc, state.pattern);
    expect(rows[0]).toEqual({
      Text: ['“The world”'],
      Author: ['Albert Einstein'],
      'Text 2': ['(about)'],
      'Text 2 link': ['https://quotes.toscrape.com/author/Albert-Einstein'],
      Tags: ['change', 'deep-thoughts', 'thinking', 'world'],
    });
    expect(rows[3]!.Tags).toEqual(['aliteracy']);
    expect(rows[4]!.Tags).toEqual([]);
    for (const f of state.pattern!.fields) {
      expect(f.locators.length).toBeGreaterThanOrEqual(2);
      expect(f.locators.length).toBeLessThanOrEqual(3);
    }
    expect(state.pattern!.item.selectors.length).toBeGreaterThanOrEqual(2);

    const two = page(QUOTES_2);
    expect(table(two, state.pattern).map((r) => [r.Author![0], r.Tags])).toEqual([
      ['Marilyn Monroe', ['friends', 'heartbreak']], ['J.K. Rowling', []], ['Albert Einstein', ['simplicity']],
    ]);
  });

  it('starts from a tag: one row per quote, the sidebar tags stay out', () => {
    const doc = page(QUOTES_1);
    const state = createPickSession(doc).pick($(doc, '.quote a.tag'));
    expect(column(doc, state.pattern)).toEqual(['change | deep-thoughts | thinking | world', 'abilities | choices', 'inspirational | life | live', 'aliteracy']);
  });

  it('keeps every fallback selector exact', () => {
    const doc = page(QUOTES_1);
    const { pattern } = createPickSession(doc).pick($(doc, 'span.text'));
    for (const selector of pattern!.item.selectors) {
      expect(findItems(doc, { ...pattern!, item: { selectors: [selector], exclude: [] } }), selector).toHaveLength(5);
    }
  });
});

describe('link text: text, address or both', () => {
  it('asks only for link text that is not picked yet', () => {
    const doc = page(QUOTES_1, 'https://quotes.toscrape.com/');
    expect(offersLinkChoice($(doc, '.quote a.tag'))).toBe(true);
    expect(offersLinkChoice($(doc, 'span.text'))).toBe(false);
    const s = createPickSession(doc);
    s.pick($(doc, '.quote a.tag'));
    const picked = s.matches().values.map((v) => v.el);
    expect(offersLinkChoice($(doc, '.quote a.tag', 1), picked)).toBe(false);
    expect(offersLinkChoice($(doc, '.quote span > a'), picked)).toBe(true);
  });

  it('treats a heading made of one link as the link', () => {
    const doc = page(BOOKS_1, 'https://books.toscrape.com/');
    expect(offersLinkChoice($(doc, '.product_pod h3'))).toBe(true);
    const state = createPickSession(doc).pick($(doc, '.product_pod h3'), 'link');
    expect(state.fields.map((f) => f.kind)).toEqual(['link']);
    expect(table(doc, state.pattern)[0]![state.fields[0]!.name]![0]).toMatch(/^https:\/\/books\.toscrape\.com\/.+index\.html$/);
  });

  it('collects the address alone', () => {
    const doc = page(QUOTES_1, 'https://quotes.toscrape.com/');
    const state = createPickSession(doc).pick($(doc, '.quote span > a'), 'link');
    expect(state.fields.map((f) => f.kind)).toEqual(['link']);
    expect(table(doc, state.pattern)[0]).toEqual({ [state.fields[0]!.name]: ['https://quotes.toscrape.com/author/Albert-Einstein'] });
  });

  it('collects both as two columns, undone in one step', () => {
    const doc = page(QUOTES_1, 'https://quotes.toscrape.com/');
    const s = createPickSession(doc);
    s.pick($(doc, 'span.text'));
    const state = s.pick($(doc, '.quote span > a'), 'both');
    expect(state.error).toBeUndefined();
    expect(state.fields.map((f) => [f.name, f.kind])).toEqual([
      ['Text', 'text'], ['Text 2', 'text'], ['Text 2 link', 'link'],
    ]);
    expect(table(doc, state.pattern)[0]!['Text 2 link']).toEqual(['https://quotes.toscrape.com/author/Albert-Einstein']);
    expect(s.undo().fields.map((f) => f.name)).toEqual(['Text']);
  });

  it('collects both from the first pick', () => {
    const doc = page(QUOTES_1, 'https://quotes.toscrape.com/');
    const state = createPickSession(doc).pick($(doc, '.quote span > a'), 'both');
    expect(state.itemCount).toBe(5);
    expect(state.fields.map((f) => f.kind)).toEqual(['text', 'link']);
  });
});

describe('Countries', () => {
  it('matches across row wrappers with the right columns', () => {
    const doc = page(COUNTRIES);
    const s = createPickSession(doc);
    expect(s.pick($(doc, '.country-name')).itemCount).toBe(7);
    s.pick($(doc, '.country-capital', 1));
    s.pick($(doc, '.country-population', 1));
    const state = s.pick($(doc, '.country-area', 6));
    expect(state.fields.map((f) => f.name)).toEqual(['Name', 'Capital', 'Population', 'Area']);
    expect(table(doc, state.pattern)[4]).toEqual({ Name: ['Anguilla'], Capital: ['The Valley'], Population: ['13254'], Area: ['102.0'] });
  });

  it('matches from the last row, which holds a single card', () => {
    const doc = page(COUNTRIES);
    expect(createPickSession(doc).pick($(doc, '.country-capital', 6)).itemCount).toBe(7);
  });
});

describe('Hockey table', () => {
  it('leaves the header out, names columns from it, and ignores win/loss colours', () => {
    const doc = page(HOCKEY_1);
    const s = createPickSession(doc);
    s.pick($(doc, 'td.name'));
    s.pick($(doc, 'td.pct'));
    s.pick($(doc, 'td.diff', 3));
    const state = s.pick($(doc, 'td.year'));
    expect(state.itemCount).toBe(4);
    expect(state.fields.map((f) => f.name)).toEqual(['Team Name', 'Win %', '+ / -', 'Year']);
    expect(column(doc, state.pattern, 1)).toEqual(['0.55', '0.388', '0.575', '0.425']);
    expect(column(doc, state.pattern, 2)).toEqual(['35', '14', '-81', '-25']);
    expect(column(page(HOCKEY_2), state.pattern, 1)).toEqual(['0.25', '0.625']);
  });

  it('works on a table without any classes', () => {
    const plain = (rows: string[][]) => page(
      `<table><tr><th>Name</th><th>City</th><th>Age</th></tr>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}<tr><td colspan="3">Total: 3 people</td></tr></table>`,
    );
    const doc = plain([['Ann', 'Oslo', '30'], ['Bob', 'Rome', '31'], ['Cat', '', '32']]);
    const s = createPickSession(doc);
    s.pick($(doc, 'td', 1));
    const state = s.pick($(doc, 'td', 0));
    expect(state.itemCount).toBe(3);
    expect(table(doc, state.pattern)).toEqual([
      { City: ['Oslo'], Name: ['Ann'] }, { City: ['Rome'], Name: ['Bob'] }, { City: [], Name: ['Cat'] },
    ]);
    expect(column(plain([['Dan', 'Bern', '5']]), state.pattern)).toEqual(['Bern']);
  });
});

describe('Books to Scrape', () => {
  it('reads titles, links, images and prices', () => {
    const doc = page(BOOKS_1, 'https://books.toscrape.com/');
    const s = createPickSession(doc);
    const first = s.pick($(doc, 'h3 a'));
    expect(first.itemCount).toBe(4);
    expect(first.pattern!.item.selectors[0]).toContain('product_pod');
    s.addCompanion(first.fields[0]!.id, 'link');
    s.pick($(doc, '.price_color', 2));
    const state = s.pick($(doc, 'article img', 1));
    expect(state.fields.map((f) => [f.name, f.kind])).toEqual([['Title', 'text'], ['Title link', 'link'], ['Price', 'text'], ['Image', 'image']]);
    expect(table(doc, state.pattern)[0]).toEqual({
      Title: ['A Light in the Att ...'],
      'Title link': ['https://books.toscrape.com/catalogue/a-light-in-the-attic_1/index.html'],
      Price: ['£51.77'],
      Image: ['https://books.toscrape.com/media/cache/20.jpg'],
    });
    expect(column(page(BOOKS_2), state.pattern, 2)).toEqual(['£12.84', '£37.32']);
  });

  it('says that a star rating without text is empty', () => {
    const doc = page(BOOKS_1);
    const s = createPickSession(doc);
    s.pick($(doc, 'h3 a'));
    const state = s.pick($(doc, 'p.star-rating'));
    expect(state.error).toBe('empty');
    expect(state.fields).toHaveLength(1);
  });
});

const post = (title: string, date: string | null, excerpt: string, cls = true) => `
  <article${cls ? ' class="post"' : ''}><h2><a href="/p/${title}">${title}</a></h2>
  ${date ? `<p${cls ? ' class="date small"' : ''}>${date}</p>` : ''}<p${cls ? ' class="excerpt small"' : ''}>${excerpt}</p></article>`;

describe('missing optional fields', () => {
  for (const cls of [true, false]) {
    it(`gives a blank date, never the excerpt (${cls ? 'with' : 'without'} classes)`, () => {
      const doc = page(`<main>${post('A', '1 May', 'aaa', cls)}${post('B', null, 'bbb', cls)}${post('C', '3 May', 'ccc', cls)}</main>`);
      const s = createPickSession(doc);
      s.pick($(doc, 'h2 a'));
      const state = s.pick($(doc, 'p'));
      expect(state.itemCount).toBe(3);
      expect(column(doc, state.pattern, 1)).toEqual(['1 May', undefined, '3 May']);
      expect(state.fields[1]!.filled).toBe(2);
    });
  }

  it('stays blank on a later page when page 1 had every date', () => {
    for (const cls of [true, false]) {
      const doc = page(`<main>${post('A', '1 May', 'aaa', cls)}${post('B', '2 May', 'bbb', cls)}</main>`);
      const s = createPickSession(doc);
      s.pick($(doc, 'h2 a'));
      const { pattern } = s.pick($(doc, 'p'));
      const two = page(`<main>${post('C', null, 'ccc', cls)}${post('D', '4 May', 'ddd', cls)}</main>`);
      expect(column(two, pattern, 1)).toEqual([undefined, '4 May']);
    }
  });

  it('survives a class rename through the fallback locators', () => {
    const html = `<main>${post('A', '1 May', 'aaa')}${post('B', '2 May', 'bbb')}</main>`;
    const doc = page(html);
    const s = createPickSession(doc);
    s.pick($(doc, 'h2 a'));
    const { pattern } = s.pick($(doc, 'p.date'));
    const renamed = page(html.replaceAll('class="date small"', 'class="when"').replaceAll('class="post"', 'class="entry"'));
    expect(column(renamed, pattern, 1)).toEqual(['1 May', '2 May']);
  });

  it('lets a second example cover items with another number of parts', () => {
    const doc = page('<ul><li><span>Ann</span><span>Oslo</span></li><li><span>Bob</span></li><li><span>Cat</span><span>Rome</span></li></ul>');
    const s = createPickSession(doc);
    expect(column(doc, s.pick($(doc, 'li span')).pattern)).toEqual(['Ann', 'Cat']);
    const state = s.pick($(doc, 'li span', 2));
    expect(state.fields).toHaveLength(1);
    expect(column(doc, state.pattern)).toEqual(['Ann', 'Bob', 'Cat']);
  });
});

describe('lists with other things around and between', () => {
  const card = (n: number) => `<div class="post"><h3 class="title"><a href="/${n}">Post ${n}</a></h3><p>Text ${n}</p></div>`;
  const doc = () => page(`
    <div class="wrap"><div class="main">${card(1)}${card(2)}<div class="ad-slot"><a href="/buy"><img src="/ad.png"></a></div>${card(3)}</div>
    <div class="sidebar"><h4>Popular</h4>${card(11)}${card(12)}${card(13)}</div></div>`);

  it('does not match a sidebar with the same markup', () => {
    const d = doc();
    const s = createPickSession(d);
    s.pick($(d, '.main h3 a'));
    const state = s.pick($(d, '.main h3 a', 2));
    expect(state.fields).toHaveLength(1);
    expect(column(d, state.pattern)).toEqual(['Post 1', 'Post 2', 'Post 3']);
  });

  it('generalises over an example from the sidebar, and remove() drops the whole sidebar', () => {
    const d = doc();
    const s = createPickSession(d);
    s.pick($(d, '.main h3 a'));
    expect(s.pick($(d, '.sidebar h3 a')).itemCount).toBe(6);
    const state = s.remove($(d, '.sidebar h3 a', 1));
    expect(column(d, state.pattern)).toEqual(['Post 1', 'Post 2', 'Post 3']);
    expect(state.pattern!.item.exclude).toEqual([]);
    expect(s.undo().itemCount).toBe(6);
    expect(s.undo().itemCount).toBe(3);
    expect(s.undo().pattern).toBeNull();
    expect(s.state().canUndo).toBe(false);
  });

  it('keeps plain ads with the same tag out through their structure', () => {
    const li = (n: number) => `<li><h3>Item ${n}</h3><p>Text</p></li>`;
    const ad = '<li><iframe src="/ad"></iframe></li>';
    const d = page(`<ul>${li(1)}${ad}${li(2)}${li(3)}</ul>`);
    const state = createPickSession(d).pick($(d, 'h3'));
    expect(column(d, state.pattern)).toEqual(['Item 1', 'Item 2', 'Item 3']);
  });
});

describe('blocks without names', () => {
  it('paragraphs of one article, with and without formatting', () => {
    const d = page('<article><h1>T</h1><p>one</p><p>two <b>x</b></p><p>three <a href="/">y</a></p></article>');
    expect(column(d, createPickSession(d).pick($(d, 'p')).pattern)).toEqual(['one', 'two x', 'three y']);
  });

  it('blocks that hold nothing but two links', () => {
    const block = (n: number) => `<div><a href="/a${n}">Name ${n}</a><a href="/b${n}">Buy ${n}</a></div>`;
    const d = page(`<section>${block(1)}${block(2)}${block(3)}</section>`);
    const s = createPickSession(d);
    s.pick($(d, 'a'));
    const state = s.pick($(d, 'a', 1));
    expect(table(d, state.pattern)[1]).toEqual({ Text: ['Name 2'], 'Text 2': ['Buy 2'] });
  });

  it('two sections as examples take in the section between them', () => {
    const card = (name: string) => `<div><img src="/i.png"><h3>${name}</h3><p>$5</p></div>`;
    const section = (h: string) => `<section><h2>${h}</h2><div>${[1, 2, 3, 4].map((k) => card(h + k)).join('')}</div></section>`;
    const d = page(`<main>${section('A')}${section('B')}${section('C')}</main>`);
    const s = createPickSession(d);
    expect(s.pick($(d, 'h3')).itemCount).toBe(4);
    expect(s.pick($(d, 'h3', 9)).itemCount).toBe(12);
  });
});

describe('remove and add', () => {
  const li = (n: number, cls = '', extra = '') => `<li class="result ${cls}"><h3><a href="/r/${n}">Result ${n}</a></h3><p class="price">$${n}</p>${extra}</li>`;
  const list = (inner: string) => page(`<ul class="results">${inner}</ul>`);

  it('drops one odd item and those like it, also on page 2', () => {
    const d = list(li(1) + li(2, 'sponsored') + li(3) + li(4) + li(5, 'sponsored') + li(6));
    const s = createPickSession(d);
    expect(s.pick($(d, 'h3 a')).itemCount).toBe(6);
    const state = s.remove($(d, 'h3 a', 1));
    expect(column(d, state.pattern)).toEqual(['Result 1', 'Result 3', 'Result 4', 'Result 6']);
    expect(JSON.stringify(state.pattern)).not.toContain('nth-child(2)');
    expect(column(list(li(7, 'sponsored') + li(8)), state.pattern)).toEqual(['Result 8']);
  });

  it('drops only the one item when nothing sets it apart', () => {
    const d = list([1, 2, 3, 4].map((n) => li(n)).join(''));
    const s = createPickSession(d);
    s.pick($(d, 'h3 a'));
    const state = s.remove($(d, 'li', 2));
    expect(column(d, state.pattern)).toEqual(['Result 1', 'Result 2', 'Result 4']);
    expect(column(list(li(5) + li(6) + li(7)), state.pattern)).toHaveLength(3);
  });

  it('drops one card of a grid with rows, not its row', () => {
    const d = page(COUNTRIES);
    const s = createPickSession(d);
    s.pick($(d, '.country-name'));
    expect(s.remove($(d, '.country-name', 4)).itemCount).toBe(6);
  });

  it('works when the removed item is the one picked first', () => {
    const d = list(li(1, '', '<b class="ad-label">Ad</b>') + li(2) + li(3) + li(4));
    const s = createPickSession(d);
    s.pick($(d, 'h3 a'));
    expect(column(d, s.remove($(d, 'h3 a')).pattern)).toEqual(['Result 2', 'Result 3', 'Result 4']);
  });

  it('add() brings back a removed item and takes in a missed one', () => {
    const d = list(li(1) + li(2, 'sponsored') + li(3) + li(4) + '<li class="feature"><div><h3><a href="/big">Big result</a></h3></div></li>');
    const s = createPickSession(d);
    expect(s.pick($(d, 'h3 a')).itemCount).toBe(4);
    s.remove($(d, 'li', 1));
    expect(s.add($(d, 'li h3 a', 1)).itemCount).toBe(4);
    const state = s.add($(d, '.feature h3 a'));
    expect(state.error).toBeUndefined();
    expect(column(d, state.pattern)).toEqual(['Result 1', 'Result 2', 'Result 3', 'Result 4', 'Big result']);
  });

  it('reports no-common for something unlike the items, and changes nothing', () => {
    const d = page(`<h1>Shop</h1><ul class="results">${li(1)}${li(2)}</ul>`);
    const s = createPickSession(d);
    const before = s.pick($(d, 'h3 a'));
    const after = s.pick($(d, 'h1'));
    expect(after.error).toBe('no-common');
    expect(after.pattern).toEqual(before.pattern);
    expect(s.undo().pattern).toBeNull();
  });
});

describe('modern markup', () => {
  const tw = (n: number, sale = false) => `
    <div class="rounded-lg bg-white p-4 shadow hover:shadow-lg">
      <div class="flex items-center"><span class="text-lg font-bold">Lamp ${n}</span></div>
      <div class="flex items-center"><span class="text-sm text-gray-500">$${n}.00</span></div>
      ${sale ? '<div class="absolute top-2"><span class="bg-red-100 text-xs">Sale</span></div>' : ''}
      <a class="text-blue-600 underline" href="/lamp/${n}">View</a>
    </div>`;

  it('Tailwind cards', () => {
    const d = page(`<div class="mx-auto grid grid-cols-3 gap-4">${tw(1)}${tw(2, true)}${tw(3)}${tw(4)}</div>`);
    const s = createPickSession(d);
    expect(s.pick($(d, 'span')).itemCount).toBe(4);
    s.pick($(d, 'span', 1));
    const state = s.pick($(d, 'span.bg-red-100'));
    expect(table(d, state.pattern).map((r) => Object.values(r).map((v) => v.join()))).toEqual([
      ['Lamp 1', '$1.00', ''], ['Lamp 2', '$2.00', 'Sale'], ['Lamp 3', '$3.00', ''], ['Lamp 4', '$4.00', ''],
    ]);
  });

  it('ignores generated class names but uses the readable start of CSS modules', () => {
    const make = (h1: string, h2: string) => page(`<main><ul class="Blog_list__${h1}">${[1, 2, 3].map((n) => `
      <li class="Blog_item__${h1}"><h2 class="Blog_title__${h2} sc-bXkdZq kLmPqR"><a href="/blog/p${n}">Post ${n}</a></h2>
      <time datetime="2026-01-0${n}">Jan ${n}</time><p class="css-1x2y3z">Excerpt ${n}</p></li>`).join('')}</ul></main>`);
    const d = make('3xYz9', 'a8B2c');
    const s = createPickSession(d);
    s.pick($(d, 'h2 a'));
    s.pick($(d, 'time'));
    const state = s.pick($(d, 'p'));
    expect(state.fields.map((f) => f.name)).toEqual(['Title', 'Date', 'Text']);
    expect(JSON.stringify(state.pattern)).not.toMatch(/3xYz9|a8B2c|bXkdZq|kLmPqR|1x2y3z/);
    expect(table(make('Qw7eR', 'zZ91x'), state.pattern)[2]).toEqual({ Title: ['Post 3'], Date: ['Jan 3'], Text: ['Excerpt 3'] });
  });
});

describe('emails', () => {
  it('finds every address once, in links and in text', () => {
    const d = page(`<table><tr><th>Name</th><th>Contact</th></tr>
      <tr><td>Ann</td><td><a href="mailto:ann@site.com?subject=Hi">ann@site.com</a></td></tr>
      <tr><td>Bob</td><td>bob@site.com</td></tr>
      <tr><td>Cat</td><td><a href="mailto:cat%40site.com">Write to Cat</a></td></tr>
      <tr><td>Dan</td><td>no address</td></tr></table>`);
    const s = createPickSession(d);
    s.pick($(d, 'td'));
    const state = s.pick($(d, 'td a'));
    expect(state.fields[1]).toMatchObject({ kind: 'email', name: 'Contact', filled: 3 });
    expect(column(d, state.pattern, 1)).toEqual(['ann@site.com', 'bob@site.com', 'cat@site.com', undefined]);
  });

  it('offers an email column for text that contains one', () => {
    const d = page('<ul><li><p>Ann, ann@a.org.</p></li><li><p>Bob, bob@b.org</p></li></ul>');
    const s = createPickSession(d);
    const state = s.pick($(d, 'p'));
    expect(state.fields[0]!.companions).toContain('email');
    const next = s.addCompanion(state.fields[0]!.id, 'email');
    expect(column(d, next.pattern, 1)).toEqual(['ann@a.org', 'bob@b.org']);
    expect(next.fields[1]!.name).toBe('Text email');
    expect(next.fields[0]!.companions).not.toContain('email');
  });
});

describe('session rules', () => {
  it('adds no second column for the same place', () => {
    const d = page(BOOKS_1);
    const s = createPickSession(d);
    s.pick($(d, 'h3 a'));
    expect(s.pick($(d, 'h3 a')).fields).toHaveLength(1);
    expect(s.pick($(d, 'h3')).fields).toHaveLength(1);
    expect(s.pick($(d, 'h3 a', 2)).fields).toHaveLength(1);
  });

  it('explains what cannot be picked', () => {
    const d = page('<div class="chart"><canvas></canvas></div><canvas></canvas><button><svg><path d="M0"/></svg></button><h1>Only one</h1><p>Price: 5</p>');
    const s = createPickSession(d);
    expect(s.pick($(d, 'canvas')).error).toBe('canvas');
    expect(s.pick($(d, '.chart')).error).toBe('canvas');
    expect(s.pick($(d, 'svg')).error).toBe('empty');
    expect(s.pick($(d, 'path'))).toMatchObject({ error: 'empty', pattern: null, canUndo: false });
    const one = s.pick($(d, 'h1'));
    expect(one).toMatchObject({ error: 'no-repeat', itemCount: 1 });
    const two = s.pick($(d, 'p'));
    expect(two.error).toBeUndefined();
    expect(column(d, two.pattern, 1)).toEqual(['Price: 5']);
  });

  it('uses a second example when one was not enough', () => {
    const d = page('<div><section><h2>One</h2><p>a</p><ul><li>x</li></ul></section><section class="special"><div><h2>Two</h2></div></section></div>');
    const s = createPickSession(d);
    expect(s.pick($(d, 'h2')).error).toBe('no-repeat');
    const state = s.pick($(d, 'h2', 1));
    expect(state.error).toBeUndefined();
    expect(column(d, state.pattern)).toEqual(['One', 'Two']);
  });

  it('renames, removes and undoes; the state can be cloned', () => {
    const d = page(BOOKS_1);
    const s = createPickSession(d);
    const id = s.pick($(d, 'h3 a')).fields[0]!.id;
    s.pick($(d, '.price_color'));
    s.renameField(id, ' Book ');
    expect(s.state().fields[0]!.name).toBe('Book');
    expect(s.removeField(id).fields.map((f) => f.name)).toEqual(['Price']);
    expect(s.undo().fields.map((f) => f.name)).toEqual(['Book', 'Price']);
    expect(s.undo().fields[0]!.name).toBe('Title');
    const state = s.state();
    expect(structuredClone(state)).toEqual(state);
    expect(s.matches().items).toHaveLength(4);
    expect(s.matches().values).toHaveLength(8);
    expect(s.reset()).toMatchObject({ pattern: null, canUndo: false, itemCount: 0 });
  });

  it('gives equal rows equal keys and skips empty items', () => {
    const d = page('<ul><li><b>A</b></li><li><b>A</b></li><li><b></b></li><li><b>B</b></li></ul>');
    const { pattern } = createPickSession(d).pick($(d, 'b'));
    const rows = readItems(d, pattern!);
    expect(rows).toHaveLength(3);
    expect(rows[0]!.row.key).toBe(rows[1]!.row.key);
    expect(rows[0]!.row.key).not.toBe(rows[2]!.row.key);
  });
});

it('reads 1000 items with 5 fields quickly', () => {
  const quotes = Array.from({ length: 1000 }, (_, i) => quote(`Quote ${i}`, `Author ${i}`, i % 7 ? ['a', 'b'] : ['c']));
  const d = page(quotesPage(quotes));
  const s = createPickSession(d);
  s.pick($(d, 'span.text'));
  s.pick($(d, '.author'));
  s.pick($(d, '.quote span > a'));
  s.addCompanion(s.state().fields[2]!.id, 'link');
  const { pattern } = s.pick($(d, '.quote a.tag'));
  readItems(d, pattern!);
  const start = performance.now();
  expect(readItems(d, pattern!)).toHaveLength(1000);
  const ms = performance.now() - start;
  console.log(`readItems: ${ms.toFixed(0)} ms`);
  // jsdom is several times slower than a browser.
  expect(ms).toBeLessThan(2000);
});
