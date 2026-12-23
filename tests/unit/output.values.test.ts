import { describe, expect, it } from 'vitest';
import { buildTable, cellText, toCsv } from '@/core/output';
import type { ColumnType, ColumnView, FieldKind } from '@/shared/types';

function convert(values: (string | string[])[], type: ColumnType = 'auto', kind: FieldKind = 'text') {
  const column: ColumnView = { id: 'f1', name: 'Value', type, kind, hidden: false };
  const rows = values.map((v) => ({
    cells: { f1: Array.isArray(v) ? v : [v] },
    pageNumber: 1,
    pageUrl: 'https://example.com/',
  }));
  const table = buildTable(rows, [column], { includeDuplicates: true });
  return {
    resolved: table.columns[0]!.resolved,
    values: table.rows.map(([c]) => (c!.t === 'blank' ? null : c!.v)),
    formats: table.rows.map(([c]) => (c!.t === 'number' ? c!.format : undefined)),
    shown: table.rows.map(([c]) => cellText(c!)),
    types: table.rows.map(([c]) => c!.t),
    csv: toCsv(table).split('\r\n').slice(1, -1),
  };
}

describe('text', () => {
  it('cleans spaces, line breaks and invisible characters', () => {
    expect(convert(['  The\u00a0big\n\t book\u200b ', '\ufeffx']).values).toEqual(['The big book', 'x']);
  });
  it('keeps joiners inside emoji', () => {
    expect(convert(['👨‍👩‍👧 family']).values).toEqual(['👨‍👩‍👧 family']);
  });
  it('joins repeated values and never converts the joined text', () => {
    expect(convert([['love', ' ', 'life']]).values).toEqual(['love, life']);
    expect(convert([['January 5', '2026']]).resolved).toBe('text');
    expect(convert([['1', '2'], '3']).values).toEqual(['1, 2', '3']);
  });
});

describe('auto numbers', () => {
  const cases: [string, string[], number[]][] = [
    ['dollar prices', ['$1,200', '$5'], [1200, 5]],
    ['a lone dollar price', ['$1,200'], [1200]],
    ['pounds and naira', ['£51.77', '₦12,500'], [51.77, 12500]],
    ['yen and rupees in lakhs', ['¥1,200', '₹1,20,000'], [1200, 120000]],
    ['currency codes', ['USD 1,200.50', '99 EUR', '$5 USD'], [1200.5, 99, 5]],
    ['prefixed dollars', ['US$ 1,200', 'A$20'], [1200, 20]],
    ['negatives', ['-5', '\u22127', '-$3', '$-4'], [-5, -7, -3, -4]],
    ['accounting negatives', ['($1,200)', '$50'], [-1200, 50]],
    ['negatives settled by other rows', ['(12.5)', '40.1'], [-12.5, 40.1]],
    ['percentages', ['12%', '7 %', '-3.5%', '0'], [0.12, 0.07, -0.035, 0]],
    ['years', ['1994', '2011'], [1994, 2011]],
    ['win rates', ['0.55', '.482'], [0.55, 0.482]],
    ['areas with exponents', ['468.0', '1.4E7', '0.44', '1.7075E7'], [468, 14000000, 0.44, 17075000]],
    ['big and small populations', ['1330044000', '84000', '0'], [1330044000, 84000, 0]],
    ['grouping settled by a small number', ['1,200', '950'], [1200, 950]],
    ['grouping settled by growing numbers', ['1,200', '331,893'], [1200, 331893]],
    ['grouping settled by millions', ['1,200', '1,200,000'], [1200, 1200000]],
    ['German prices', ['1.200,50 €', '1.200 €'], [1200.5, 1200]],
    ['decimal comma settled by the column', ['1.200', '4,5'], [1200, 4.5]],
    ['decimal point settled by the column', ['1.200', '0.5'], [1.2, 0.5]],
    ['euro thousands settled by a small price', ['1.200 €', '950 €'], [1200, 950]],
    ['fuel prices', ['1,459 €', '0,999 €'], [1.459, 0.999]],
    ['French and Swiss grouping', ['1 234,56 €', '12 500,00 €'], [1234.56, 12500]],
    ['Swiss francs', ["CHF 1'234.50", 'CHF 20.00'], [1234.5, 20]],
    ['each currency in its own style', ['$1,200.50', '1.200,50 €'], [1200.5, 1200.5]],
    ['thin spaces in numbers', ['1\u202f234\u202f567', '12\u00a0500'], [1234567, 12500]],
  ];
  it.each(cases)('%s', (_, input, expected) => {
    const r = convert(input);
    expect(r.values).toEqual(expected);
    expect(r.resolved).toBe('number');
  });

  const text: [string, string[]][] = [
    ['one odd cell', ['$5', 'Call for price']],
    ['leading zeros', ['00417', '12345']],
    ['16 digits or more', ['1234567890123456', '5']],
    ['short phone numbers', ['555-1234']],
    ['international phone numbers', ['+1 555 123 4567', '+15551234567']],
    ['phone numbers as digits', ['5551234567', '15551234567']],
    ['phone numbers in groups of three', ['612 345 678', '655 432 100']],
    ['"1.200" with nothing to settle it', ['1.200', '3.500']],
    ['"1,200" with nothing to settle it', ['1,200']],
    ['"1.200" next to a whole number', ['1.200', '3']],
    ['euro prices that could be fuel', ['1,459 €', '1,699 €']],
    ['both separators as decimals', ['1,20', '1.50']],
    ['"1,200" and "1.200" together', ['1,200', '1.200', '5']],
    ['a price with three odd decimals', ['$1.200', '$5.50']],
    ['review counts in brackets', ['(1,234)', '(12)']],
    ['percentages mixed with numbers', ['12%', '5']],
    ['product codes', ['12E4', '5E3']],
    ['ranges, units and versions', ['1-5', '3 kg', '1.2.3']],
    ['trailing words', ['$5/mo', '$6/mo']],
    ['bad grouping', ['1,2345,678', '12.34,5']],
  ];
  it.each(text)('stays text: %s', (_, input) => {
    const r = convert(input);
    expect(r.resolved).toBe('text');
    expect(r.values).toEqual(input);
  });

  it('ignores blank cells, and an empty column is text', () => {
    expect(convert(['$5', '  ', []]).types).toEqual(['number', 'blank', 'blank']);
    expect(convert(['', []]).resolved).toBe('text');
  });

  it('keeps the look of the page in the format and the preview', () => {
    expect(convert(['$1,200']).formats).toEqual(['"$"#,##0']);
    expect(convert(['$1,200.50']).formats).toEqual(['"$"#,##0.00']);
    expect(convert(['12.5%']).formats).toEqual(['0.0%']);
    expect(convert(['1994']).formats).toEqual([undefined]);
    for (const same of ['$1,200', '€99.00', '12.50%', '-$5', '$1200', '-0.50', '+3', 'USD 7', '99 EUR', '1,234,567.80', '($1,200)']) {
      expect(convert([same]).shown).toEqual([same]);
    }
    expect(convert(['1.200,50 €']).shown).toEqual(['1,200.50 €']);
  });

  it('writes plain numbers to CSV', () => {
    expect(convert(['$1,200', '-$5.50']).csv).toEqual(['1200', '-5.5']);
    expect(convert(['12%', '7%']).csv).toEqual(['0.12', '0.07']);
    expect(convert(['1.5E-9', '1.5E22']).csv).toEqual(['0.0000000015', '15000000000000000000000']);
  });
});

describe('auto dates', () => {
  it('reads every certain style', () => {
    const r = convert([
      '2026-01-05', '2026/01/05', '05.01.2026', 'January 5, 2026', '5 Jan 2026', 'Jan 5 2026', 'Jan. 5th, 2026',
      '5-Jan-2026', '5th of January 2026', 'Monday, January 5, 2026',
    ]);
    expect(r.resolved).toBe('date');
    expect(new Set(r.values)).toEqual(new Set(['2026-01-05']));
    expect(r.csv[0]).toBe('2026-01-05');
  });
  it('settles day and month order from the column', () => {
    expect(convert(['03/04/2026', '25/12/2025']).values).toEqual(['2026-04-03', '2025-12-25']);
    expect(convert(['03/04/2026', '12/25/2025']).values).toEqual(['2026-03-04', '2025-12-25']);
    expect(convert(['05/05/2026']).values).toEqual(['2026-05-05']);
  });
  const text: [string, string[]][] = [
    ['unsettled order', ['03/04/2026', '05/06/2026']],
    ['conflicting order', ['25/12/2025', '12/25/2025']],
    ['days that do not exist', ['2026-02-31', '2026-01-01']],
    ['30 February', ['30/02/2026']],
    ['the wrong weekday', ['Monday, January 6, 2026']],
    ['relative dates', ['3 days ago']],
    ['a time that would be lost', ['2026-01-05T10:00:00Z']],
    ['month and year', ['January 2026']],
    ['two-digit years', ['25/12/25']],
    ['part numbers', ['10-13-4567']],
    ['one odd cell', ['2026-01-05', 'soon']],
  ];
  it.each(text)('stays text: %s', (_, input) => {
    const r = convert(input);
    expect(r.resolved).toBe('text');
    expect(r.values).toEqual(input);
  });
  it('accepts leap days only in leap years', () => {
    expect(convert(['29 Feb 2024']).resolved).toBe('date');
    expect(convert(['29 Feb 2025']).resolved).toBe('text');
  });
});

describe('column type menu', () => {
  it('text exports the original text', () => {
    expect(convert(['$1,200', '2026-01-05'], 'text').values).toEqual(['$1,200', '2026-01-05']);
  });
  it('number converts what fits and leaves the rest', () => {
    const r = convert(['$1,200', 'Call for price', '1.200', '00417', '12%'], 'number');
    expect(r.values).toEqual([1200, 'Call for price', 1.2, 417, 0.12]);
    expect(r.resolved).toBe('number');
    expect(convert(['1.200', '3,5', '7,5', '1.5'], 'number').values).toEqual([1200, 3.5, 7.5, 1.5]);
    expect(convert(['1.200 €'], 'number').values).toEqual([1200]);
    expect(convert(['12345678901234567'], 'number').values).toEqual(['12345678901234567']);
  });
  it('date converts what fits and drops times', () => {
    expect(convert(['25/12/2025', '03/04/2026', 'soon', '2026-01-05T23:30:00-05:00'], 'date').values).toEqual([
      '2025-12-25', '2026-04-03', 'soon', '2026-01-05',
    ]);
    const dayFirst = new Intl.DateTimeFormat().format(new Date(2026, 0, 2)).startsWith('2');
    expect(convert(['03/04/2026'], 'date').values).toEqual([dayFirst ? '2026-04-03' : '2026-03-04']);
  });
  it('applies to link columns too', () => {
    expect(convert(['https://a.com/'], 'text', 'link').types).toEqual(['text']);
  });
});

describe('links', () => {
  it('makes links of web addresses only', () => {
    const r = convert(['https://a.com/x', 'javascript:void(0)', []], 'auto', 'link');
    expect(r.types).toEqual(['link', 'text', 'blank']);
    expect(r.resolved).toBe('link');
  });
  it('several addresses are text, the same one twice is a link', () => {
    expect(convert([['https://a.com/', 'https://b.com/']], 'auto', 'image').types).toEqual(['text']);
    expect(convert([['https://a.com/', 'https://a.com/']], 'auto', 'link').values).toEqual(['https://a.com/']);
  });
  it('shows emails without mailto:', () => {
    const r = convert(['mailto:jo%2Bx@a.com?subject=Hi', 'b@c.org'], 'auto', 'email');
    expect(r.values).toEqual(['jo+x@a.com', 'b@c.org']);
    expect(r.types).toEqual(['link', 'link']);
  });
});
