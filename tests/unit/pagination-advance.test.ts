import { JSDOM } from 'jsdom';
import { afterEach, describe, expect, it } from 'vitest';
import { advanceInPage, ListTracker, waitForItems } from '@/core/pagination';
import type { ItemRead } from '@/shared/contracts';
import type { NextSpec } from '@/shared/types';

const fast = { waitMs: 500, settleMs: 40 };
const open: JSDOM[] = [];
afterEach(() => open.splice(0).forEach((d) => d.window.close()));

function page(body: string): Document {
  const dom = new JSDOM(`<!doctype html><body>${body}</body>`, { url: 'https://site.test/', pretendToBeVisual: true });
  open.push(dom);
  return dom.window.document;
}
const reader = (doc: Document) => (): ItemRead[] =>
  Array.from(doc.querySelectorAll('.item')).map((el) => {
    const t = el.querySelector('.t')?.textContent ?? el.textContent ?? '';
    const img = el.querySelector('img')?.getAttribute('src');
    const cells: Record<string, string[]> = { t: t ? [t] : [], img: img ? [img] : [] };
    return { el, row: { key: JSON.stringify(cells), cells } };
  });
const setup = (body: string) => {
  const doc = page(body);
  return { doc, box: doc.querySelector('#list') as HTMLElement, tracker: new ListTracker(reader(doc)) };
};
const html = (...names: (string | number)[]) => names.map((n) => `<div class="item">${n}</div>`).join('');
const texts = (rows: { cells: Record<string, string[]> }[]) => rows.map((r) => r.cells.t![0]);
const later = (ms: number, fn: () => void) => setTimeout(fn, ms);

describe('ListTracker', () => {
  it('returns added items once, in page order', () => {
    const { box, tracker } = setup(`<div id="list">${html('a', 'b')}</div>`);
    expect(texts(tracker.takeAll())).toEqual(['a', 'b']);
    expect(tracker.takeNew()).toEqual([]);
    box.insertAdjacentHTML('beforeend', html('c', 'd'));
    expect(texts(tracker.takeNew())).toEqual(['c', 'd']);
    expect(texts(tracker.takeAll())).toEqual(['a', 'b', 'c', 'd']);
    expect(tracker.keys()).toHaveLength(4);
  });

  it('returns two identical items that are there together', () => {
    const { box, tracker } = setup(`<div id="list">${html('a', 'a', 'b')}</div>`);
    expect(texts(tracker.takeNew())).toEqual(['a', 'a', 'b']);
    box.insertAdjacentHTML('beforeend', html('b', 'a'));
    expect(texts(tracker.takeNew())).toEqual(['b', 'a']);
  });

  it('is not fooled by a list that is rendered again with more items', () => {
    const { box, tracker } = setup(`<div id="list">${html('a', 'a', 'b')}</div>`);
    tracker.takeAll();
    box.innerHTML = html('a', 'a', 'b', 'a', 'c');
    expect(texts(tracker.takeNew())).toEqual(['a', 'c']);
  });

  const data = Array.from({ length: 60 }, (_, i) => (i % 7 === 3 ? 'same' : `row ${i}`));

  it('virtualised list that creates new elements', () => {
    const { box, tracker } = setup('<div id="list"></div>');
    for (let top = 0; top <= 52; top += 5) {
      box.innerHTML = html(...data.slice(top, top + 8));
      tracker.harvest();
    }
    expect(texts(tracker.takeNew())).toEqual(data.slice(0, 58));
    // Back up and down again: nothing new.
    for (const top of [40, 20, 45, 50]) {
      box.innerHTML = html(...data.slice(top, top + 8));
      tracker.harvest();
    }
    expect(tracker.takeNew()).toEqual([]);
  });

  it.each([4, 7])('virtualised list that reuses its elements, %i rows at a time', (step) => {
    const { box, tracker } = setup(`<div id="list">${html(...data.slice(0, 8))}</div>`);
    for (let top = 0; top <= 52; top += step) {
      Array.from(box.children).forEach((el, i) => (el.textContent = data[top + i]!));
      tracker.harvest();
    }
    expect(texts(tracker.takeNew())).toEqual(data.slice(0, step === 4 ? 60 : 57));
  });

  it('virtualised list that drops and adds rows at the ends', () => {
    const { box, tracker } = setup(`<div id="list">${html(...data.slice(0, 8))}</div>`);
    tracker.harvest();
    for (let end = 8; end < 60; end += 3) {
      for (let k = 0; k < 3; k++) box.firstElementChild!.remove();
      box.insertAdjacentHTML('beforeend', html(...data.slice(end, end + 3)));
      tracker.harvest();
    }
    expect(texts(tracker.takeNew())).toEqual(data);
  });

  it('late pictures do not make an item new; placeholders are skipped', () => {
    const { box, tracker } = setup(
      '<div id="list"><div class="item"><b class="t">a</b><img src="data:x"></div><div class="item"><b class="t"></b></div></div>',
    );
    expect(texts(tracker.takeNew())).toEqual(['a']);
    box.querySelector('img')!.src = '/a.png';
    box.querySelectorAll('.t')[1]!.textContent = 'b';
    expect(texts(tracker.takeNew())).toEqual(['b']);
  });
});

describe('advanceInPage', () => {
  const next: NextSpec = { type: 'next', locators: ['#next'], label: 'Next' };
  const more: NextSpec = { type: 'loadmore', locators: ['#more'], label: 'Load more' };

  it('clicks once, with the events frameworks listen to, and reads the new page', async () => {
    const { doc, box, tracker } = setup(`<div id="list">${html(1, 2)}</div><button id="next">Next</button>`);
    const events: string[] = [];
    for (const e of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
      doc.querySelector('#next')!.addEventListener(e, () => events.push(e));
    }
    doc.querySelector('#next')!.addEventListener('click', () => later(30, () => (box.innerHTML = html(3, 4))));
    tracker.takeAll();
    expect(await advanceInPage(doc, next, tracker, fast)).toEqual({ changed: true, added: 2 });
    expect(events).toEqual(['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']);
    expect(texts(tracker.takeAll())).toEqual(['3', '4']);
  });

  it('waits through an emptied table until all rows are there (Oscar films)', async () => {
    const { doc, box, tracker } = setup(`<div id="list">${html(1, 2)}</div><button id="next">Next</button>`);
    doc.querySelector('#next')!.addEventListener('click', () => {
      box.innerHTML = '<div class="spinner"></div>';
      later(200, () => (box.innerHTML = html(3)));
      later(225, () => box.insertAdjacentHTML('beforeend', html(4, 5)));
    });
    expect((await advanceInPage(doc, next, tracker, fast)).changed).toBe(true);
    expect(texts(tracker.takeAll())).toEqual(['3', '4', '5']);
  });

  it('gives up when the click does nothing or only empties the list', async () => {
    const { doc, box, tracker } = setup(`<div id="list">${html(1, 2)}</div><button id="next">Next</button>`);
    const start = Date.now();
    expect(await advanceInPage(doc, next, tracker, fast)).toEqual({ changed: false, added: 0 });
    expect(Date.now() - start).toBeGreaterThanOrEqual(480);
    doc.querySelector('#next')!.addEventListener('click', () => (box.innerHTML = ''));
    expect(await advanceInPage(doc, next, tracker, fast)).toEqual({ changed: false, added: 0 });
  });

  it('does not click a disabled or missing control', async () => {
    const { doc, tracker } = setup(`<div id="list">${html(1)}</div><button id="next" disabled>Next</button>`);
    const start = Date.now();
    expect((await advanceInPage(doc, next, tracker, fast)).changed).toBe(false);
    expect((await advanceInPage(doc, more, tracker, fast)).changed).toBe(false);
    expect(Date.now() - start).toBeLessThan(100);
  });

  it('numbered pages without any mark on the current one', async () => {
    const { doc, box, tracker } = setup(
      `<div id="list">${html('1a')}</div><div id="p"><button>1</button><button>2</button><button>3</button></div>`,
    );
    doc.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => (box.innerHTML = html(`${b.textContent}a`))));
    const spec: NextSpec = { type: 'numbered', locators: ['#p'] };
    for (const want of ['2a', '3a']) {
      expect((await advanceInPage(doc, spec, tracker, fast)).changed).toBe(true);
      expect(texts(tracker.takeAll())).toEqual([want]);
    }
    expect((await advanceInPage(doc, spec, tracker, fast)).changed).toBe(false);
  });

  it('load more: counts only added items and waits for the button to return', async () => {
    const { doc, box, tracker } = setup(`<div id="list">${html(1, 2)}</div><button id="more">Load more</button>`);
    const button = doc.querySelector('#more') as HTMLElement;
    button.addEventListener('click', () => {
      button.style.display = 'none';
      button.insertAdjacentHTML('afterend', '<div class="loader"></div>');
      later(60, () => box.insertAdjacentHTML('beforeend', html(3, 4, 5)));
      later(200, () => {
        doc.querySelector('.loader')!.remove();
        button.style.display = '';
      });
    });
    tracker.takeAll();
    expect(await advanceInPage(doc, more, tracker, fast)).toEqual({ changed: true, added: 3 });
    expect(button.style.display).toBe('');
    expect(texts(tracker.takeNew())).toEqual(['3', '4', '5']);
  });

  it('none does nothing', async () => {
    const { doc, tracker } = setup(`<div id="list">${html(1)}</div>`);
    expect(await advanceInPage(doc, { type: 'none', locators: [] }, tracker, fast)).toEqual({ changed: false, added: 0 });
  });
});

/** jsdom has no layout, so sizes and scrolling are simulated on one element. */
function fakeScroll(el: Element, view: number, height: () => number, onScroll: (top: number) => void) {
  let top = 0;
  const log: number[] = [];
  Object.defineProperties(el, {
    clientHeight: { get: () => view },
    scrollHeight: { get: height },
    scrollTop: {
      get: () => top,
      set: (v: number) => {
        const to = Math.max(0, Math.min(v, height() - view));
        if (to === top) return;
        top = to;
        log.push(top);
        onScroll(top);
      },
    },
    scrollTo: { value: (o: { top: number }) => ((el as HTMLElement).scrollTop = o.top) },
  });
  return log;
}

describe('scrolling', () => {
  const scroll: NextSpec = { type: 'scroll', locators: [] };

  it('page that loads a batch at the end, until nothing is left', async () => {
    const { doc, box, tracker } = setup(`<div id="list">${html(...Array.from({ length: 10 }, (_, i) => i))}</div>`);
    let busy = false;
    const height = () => box.childElementCount * 100;
    const root = doc.documentElement;
    Object.defineProperty(doc, 'scrollingElement', { value: root });
    const log = fakeScroll(root, 300, height, (top) => {
      if (busy || top + 300 < height() - 10 || box.childElementCount >= 30) return;
      busy = true;
      later(50, () => {
        const n = box.childElementCount;
        box.insertAdjacentHTML('beforeend', html(...Array.from({ length: 10 }, (_, i) => n + i)));
        busy = false;
      });
    });
    tracker.takeAll();
    for (const from of [10, 20]) {
      expect(await advanceInPage(doc, scroll, tracker, fast)).toEqual({ changed: true, added: 10 });
      expect(texts(tracker.takeNew())).toEqual(Array.from({ length: 10 }, (_, i) => String(from + i)));
    }
    expect(Math.max(...log.map((t, i) => t - (log[i - 1] ?? 0)))).toBeLessThanOrEqual(240);
    expect(await advanceInPage(doc, scroll, tracker, fast)).toEqual({ changed: false, added: 0 });
  });

  it('virtualised list in its own scroll box: every row, also those gone again', async () => {
    const { doc, box, tracker } = setup('<div id="box" style="overflow-y:auto"><div id="list"></div></div>');
    const total = 80;
    const render = (top: number) => {
      const first = Math.floor(top / 20);
      box.innerHTML = html(...Array.from({ length: Math.min(6, total - first) }, (_, i) => first + i));
    };
    render(0);
    fakeScroll(doc.querySelector('#box')!, 100, () => total * 20, (top) => later(5, () => render(top)));
    const got = [...texts(tracker.takeAll())];
    for (let i = 0; i < 5; i++) {
      const { changed } = await advanceInPage(doc, scroll, tracker, fast);
      got.push(...texts(tracker.takeNew()));
      if (!changed) break;
    }
    expect(got).toEqual(Array.from({ length: total }, (_, i) => String(i)));
  });

  it('moves up and down when being at the end is not enough', async () => {
    const { doc, box, tracker } = setup(`<div id="list">${html(1, 2, 3, 4)}</div>`);
    Object.defineProperty(doc, 'scrollingElement', { value: doc.documentElement });
    let ups = 0;
    let last = 0;
    fakeScroll(doc.documentElement, 200, () => 400, (top) => {
      if (top < last) ups++;
      else if (ups === 1) box.insertAdjacentHTML('beforeend', html(5));
      last = top;
    });
    expect(await advanceInPage(doc, scroll, tracker, fast)).toEqual({ changed: true, added: 1 });
  });
});

describe('waitForItems', () => {
  it('waits for a list built by script, in parts', async () => {
    const { doc, box, tracker } = setup('<div id="list"></div>');
    later(80, () => (box.innerHTML = html(1, 2)));
    later(110, () => box.insertAdjacentHTML('beforeend', html(3)));
    expect(await waitForItems(doc, tracker, fast)).toBe(3);
  });

  it('0 only after the wait', async () => {
    const { doc, tracker } = setup('<div id="list"><div class="item"></div></div><p>Nothing here</p>');
    const start = Date.now();
    expect(await waitForItems(doc, tracker, { waitMs: 200, settleMs: 20 })).toBe(0);
    expect(Date.now() - start).toBeGreaterThanOrEqual(190);
  });

  it('0 sooner on a CAPTCHA page', async () => {
    const { doc, tracker } = setup('<h1>Verify you are human</h1>');
    if (doc.readyState !== 'complete') await new Promise((r) => doc.defaultView!.addEventListener('load', r));
    const start = Date.now();
    expect(await waitForItems(doc, tracker, { waitMs: 2000, settleMs: 20 })).toBe(0);
    expect(Date.now() - start).toBeLessThan(500);
  });
});
