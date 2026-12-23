import { describe, expect, it } from 'vitest';
import { createPickSession, elementFromSelection, pickTarget } from '@/core/matching';
import { classClues, isStableToken, simpleSelector, uniqueSelectors } from '@/core/matching/selectors';
import { emailsIn, imageAddress, linkAddress, visibleText } from '@/core/matching/values';
import { $, page } from './matching-pages';

describe('class names', () => {
  it('keeps names a person wrote', () => {
    for (const name of [
      'quote', 'country-capital', 'card__title', 'navItem', 'product_pod', 'opening-hours', 'first-name', 'schedule', 'score',
      'text-gray-500', 'col-md-4', 'mt-2', 'MuiTypography-h5', 'feedback', 'last-name',
    ]) expect(isStableToken(name), name).toBe(true);
  });
  it('drops generated and state names', () => {
    for (const name of [
      'css-1x2y3z', 'sc-bXkdZq', 'bXkdZq', 'Blog_title__a8B2c', 'post-12345', 'svelte-1abc2de', 'active', 'is-open', 'odd',
      'nav__item--active', 'jss123', 'kLmPqR', 'hover:shadow-lg', 'a1b2c3d4', 'Card__Title-sc-1abc2-0',
    ]) expect(isStableToken(name), name).toBe(false);
  });
  it('uses the readable start of CSS modules', () => {
    const d = page('<h2 class="Card_title__3xYz9">A</h2><h2 class="card__title">B</h2><h2 class="_title_1x2yz_5">C</h2>');
    expect(classClues($(d, 'h2')).map((c) => c.css)).toEqual(['[class*="Card_title__"]']);
    expect(classClues($(d, 'h2', 1)).map((c) => c.css)).toEqual(['.card__title']);
    expect(classClues($(d, 'h2', 2)).map((c) => c.css)).toEqual(['[class*="_title_"]']);
    expect(d.querySelectorAll(simpleSelector($(d, 'h2')))).toHaveLength(1);
  });
  it('uniqueSelectors finds exactly the element', () => {
    const d = page('<ul class="pager"><li><a href="/1">1</a></li><li class="next"><a href="/2">Next</a></li></ul>');
    const el = $(d, '.next a');
    const found = uniqueSelectors(el, d);
    expect(found.length).toBeGreaterThanOrEqual(2);
    for (const s of found) expect(Array.from(d.querySelectorAll(s))).toEqual([el]);
  });
});

describe('visible text', () => {
  const text = (html: string) => visibleText(page(`<div id="x">${html}</div>`).getElementById('x')!);
  it('puts a space between blocks and lines, not inside words', () => {
    expect(text('<p>One</p><p>Two</p>')).toBe('One Two');
    expect(text('One<br>Two')).toBe('One Two');
    expect(text('ca<b>t</b>s')).toBe('cats');
    expect(text('  a&nbsp;\n  b\u200b ')).toBe('a b');
  });
  it('skips code and hidden parts', () => {
    expect(text('A<script>x()</script><style>b{}</style><noscript>n</noscript><template>t</template>')).toBe('A');
    expect(text('A<span hidden>b</span><span style="display: none">c</span><span class="sr-only">d</span>')).toBe('A');
  });
});

describe('addresses', () => {
  const first = (html: string) => page(html, 'https://a.test/x/y').body.querySelector('a, img')!;
  it('links', () => {
    expect(linkAddress(first('<a href="../b?q=1#z">x</a>'))).toBe('https://a.test/b?q=1#z');
    for (const href of ['#', 'javascript:void(0)', 'mailto:a@b.co', 'tel:123', '']) {
      expect(linkAddress(first(`<a href="${href}">x</a>`)), href).toBeNull();
    }
    const based = page('<a href="p">x</a>', 'https://a.test/x/');
    based.head.innerHTML = '<base href="https://cdn.test/root/">';
    expect(linkAddress($(based, 'a'))).toBe('https://cdn.test/root/p');
  });
  it('images, with lazy loading and srcset', () => {
    expect(imageAddress(first('<img src="i.png">'))).toBe('https://a.test/x/i.png');
    expect(imageAddress(first('<img src="data:image/gif;base64,R0" data-src="/real.jpg">'))).toBe('https://a.test/real.jpg');
    expect(imageAddress(first('<img srcset="/s.jpg 200w, /w_1,h_2/l.jpg 800w">'))).toBe('https://a.test/w_1,h_2/l.jpg');
    expect(imageAddress(first('<img data-srcset="/a.jpg 1x, /b.jpg 2x" src="/spinner.gif">'))).toBe('https://a.test/b.jpg');
    expect(imageAddress(first('<picture><source srcset="/p.webp"><img alt=""></picture>'))).toBe('https://a.test/p.webp');
    expect(imageAddress(first('<img src="data:image/gif;base64,R0">'))).toBeNull();
  });
  it('emails', () => {
    const mails = (html: string) => {
      const d = page(`<div id="x">${html}</div>`);
      return emailsIn(d.getElementById('x')!, d.body);
    };
    expect(mails('<a href="MAILTO:Ann.B%2Bx@Site.com?subject=a@b.com">ann.b+x@site.com</a>')).toEqual(['Ann.B+x@Site.com']);
    expect(mails('Mail a@b.co, c-d@e.example.org. Not @me or x@y')).toEqual(['a@b.co', 'c-d@e.example.org']);
    expect(mails('<a href="mailto:a@b.co,c@d.co">Both</a>')).toEqual(['a@b.co', 'c@d.co']);
    expect(mails('<a href="mailto:?subject=x">Share</a>')).toEqual([]);
  });
});

describe('pointing and highlighting', () => {
  it('pickTarget looks past formatting and into icons', () => {
    const d = page('<p>Some <em>nice</em> text</p><a href="/x"><svg><path/></svg></a><picture><source><img src="/a.png"></picture><p><strong>Alone</strong></p>');
    expect(pickTarget($(d, 'em'))).toBe($(d, 'p'));
    expect(pickTarget($(d, 'path'))).toBe($(d, 'a'));
    expect(pickTarget($(d, 'source'))).toBe($(d, 'img'));
    expect(pickTarget($(d, 'strong'))).toBe($(d, 'strong'));
  });

  const select = (d: Document, from: [Node, number], to: [Node, number]) => {
    const sel = d.getSelection()!;
    sel.setBaseAndExtent(from[0], from[1], to[0], to[1]);
    return elementFromSelection(sel);
  };
  it('takes the smallest element around the highlighted text', () => {
    const d = page('<div class="card"><h3>A long <i>title</i> here</h3><p>Next block</p></div>');
    const h3 = $(d, 'h3');
    expect(select(d, [h3.firstChild!, 2], [h3.firstChild!, 5])).toBe(h3);
    expect(select(d, [h3.firstChild!, 2], [$(d, 'i').firstChild!, 3])).toBe(h3);
    // A triple click ends at the start of the next block.
    expect(select(d, [h3.firstChild!, 0], [$(d, 'p'), 0])).toBe(h3);
    expect(select(d, [h3.firstChild!, 0], [$(d, 'p').firstChild!, 4])).toBe($(d, '.card'));
    expect(select(d, [h3.firstChild!, 2], [h3.firstChild!, 2])).toBeNull();
  });
});

it('a linked image gives an image column that offers its link', () => {
  const d = page([1, 2, 3].map((n) => `<div class="tile"><a href="/${n}"><img src="/${n}.png"></a><h3>T${n}</h3></div>`).join(''));
  const state = createPickSession(d).pick($(d, 'a'));
  expect(state.fields[0]).toMatchObject({ kind: 'image', name: 'Image', filled: 3, companions: ['link'] });
});
