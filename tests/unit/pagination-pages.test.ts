import { JSDOM } from 'jsdom';
import { describe, expect, it } from 'vitest';
import { detectBlock, pageUrlFor } from '@/core/pagination';

describe('pageUrlFor', () => {
  const s = 'https://site.test';
  it.each([
    // current, next, n, expected
    ['/?page_num=1', '/?page_num=2', 7, '/?page_num=7'],
    ['/pages/forms/', '/pages/forms/?page_num=2', 5, '/pages/forms/?page_num=5'],
    ['/pages/forms/', '/pages/forms/?page_num=2', 1, '/pages/forms/'],
    ['/', '/page/2/', 4, '/page/4/'],
    ['/', '/page/2/', 1, '/'],
    ['/page/3/', '/page/4/', 9, '/page/9/'],
    ['/page/3/', '/page/4/', 3, '/page/3/'],
    ['/page/3/', '/page/4/', 1, '/page/1/'],
    ['/', '/catalogue/page-2.html', 50, '/catalogue/page-50.html'],
    ['/index.html', '/catalogue/page-2.html', 3, '/catalogue/page-3.html'],
    ['/c/books_1/index.html', '/c/books_1/page-2.html', 3, '/c/books_1/page-3.html'],
    ['/catalogue/page-2.html', '/catalogue/page-3.html', 10, '/catalogue/page-10.html'],
    ['/blog', '/blog/2', 3, '/blog/3'],
    ['/list.html', '/list-2.html', 3, '/list-3.html'],
    ['/s?q=a%20b&start=0', '/s?q=a%20b&start=20', 4, '/s?q=a%20b&start=60'],
    ['/s?q=x', '/s?q=x&start=10', 3, '/s?q=x&start=20'],
    ['/s?start=1', '/s?start=21', 3, '/s?start=41'],
    ['/s?start=40', '/s?start=60', 2, '/s?start=20'],
    ['/news', '/news?page=1', 5, '/news?page=4'],
    ['/news?page=0', '/news?page=1', 5, '/news?page=4'],
    ['/p-01.html', '/p-02.html', 12, '/p-12.html'],
    ['/p-01.html', '/p-02.html', 3, '/p-03.html'],
  ])('%s, %s, page %i', (a, b, n, want) => {
    expect(pageUrlFor(s + a, s + b, n)).toBe(s + want);
  });

  it.each([
    ['same address', '/list?page=2', '/list?page=2'],
    ['two numbers change', '/l?page=1&start=0', '/l?page=2&start=20'],
    ['a cursor', '/l', '/l?after=abc123'],
    ['a cursor beside the page', '/l', '/l?page=2&after=abc'],
    ['going back', '/l?page=5', '/l?page=4'],
    ['pages skipped', '/l?page=1', '/l?page=4'],
    ['another path', '/a', '/b/2'],
    ['page size', '/l?per_page=20', '/l?per_page=40'],
    ['an id', '/l?id=5', '/l?id=6'],
    ['uneven offset', '/l?start=7', '/l?start=27'],
  ])('null for %s', (_, a, b) => {
    expect(pageUrlFor(s + a, s + b, 3)).toBeNull();
  });

  it('null for another site, junk and bad numbers', () => {
    expect(pageUrlFor(s, 'https://other.test/?page=2', 3)).toBeNull();
    expect(pageUrlFor('x', 'y', 3)).toBeNull();
    expect(pageUrlFor(`${s}/?page=1`, `${s}/?page=2`, 0)).toBeNull();
  });
});

describe('detectBlock', () => {
  const block = (body: string, title = '', url = 'https://site.test/') =>
    detectBlock(new JSDOM(`<!doctype html><title>${title}</title><body>${body}</body>`, { url, pretendToBeVisual: true }).window.document);
  const article = '<p>Plenty of ordinary words about ordinary things.</p>'.repeat(60);
  const login = '<form><input name="u"><input type="password"><button>Login</button></form>';

  it.each([
    ['Cloudflare', '<h1>site.test</h1><p>Checking your browser before accessing</p>', 'Just a moment...'],
    ['a phrase', '<p>Please verify you are human to continue</p>', ''],
    ['only a widget', '<div class="g-recaptcha"></div><button>Submit</button>', 'site.test'],
    ['Turnstile', '<p>Verify that you are not a robot</p><div class="cf-turnstile"></div>', ''],
    ['403 with a challenge', '<h1>Access denied</h1><p>Complete the security check</p><div class="h-captcha"></div>', ''],
  ])('captcha: %s', (_, body, title) => expect(block(body, title)).toBe('captcha'));

  it('login page', () => {
    expect(block(`<h1>Quotes to Scrape</h1>${login}`)).toBe('login');
    expect(block(`<h1>Sign in to GitHub</h1>${'<p>Some help text. </p>'.repeat(40)}${login}`)).toBe('login');
  });

  it.each([
    ['<h1>404 Not Found</h1><hr>nginx', '404 Not Found'], ['<h1>Oops</h1>', '503 Service Unavailable'],
    ['<h1>Access denied</h1>', ''], ['<h1>Error 429</h1>', ''], ['Too many requests', ''], ['<h1>500</h1>', ''],
  ])('error page: %s', (body, title) => expect(block(body, title)).toBe('error-page'));

  it.each([
    ['a normal page', article, 'News'],
    ['a contact form with reCAPTCHA', `${article}<form><textarea></textarea><div class="g-recaptcha"></div></form>`, 'Contact'],
    ['a short contact form', '<h1>Contact</h1><form><input type="email"><textarea></textarea><div class="g-recaptcha"></div></form>', ''],
    ['login box in a header', `${login}<h1>Shop</h1>${article}`, 'Shop'],
    ['hidden login box', `<div style="display:none">${login}</div><p>Hello</p>`, 'Shop'],
    ['article about 404 pages', `<h1>404 not found: a history</h1>${article}`, ''],
    ['a film with a number', '<h1>500 Days of Summer</h1><p>2009</p>', '500 Days of Summer'],
    ['an empty page', '', ''],
  ])('not blocked: %s', (_, body, title) => expect(block(body, title)).toBeNull());
});
