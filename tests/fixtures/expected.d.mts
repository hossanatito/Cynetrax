/** Cell text by field name; only quotes have a list (tags). */
export type ExpectedRow = Record<string, string | string[]>;

export interface ExpectedSite {
  path: string;
  rows: ExpectedRow[];
  perPage: number;
  count: number;
  pages: number;
}

type Plain =
  | 'quotes' | 'quotesJs' | 'countries' | 'countriesFlat' | 'hockey' | 'books'
  | 'wsPagination' | 'wsLoadMore' | 'wsLoadMoreStuck' | 'wsScroll' | 'wsScrollVirtual' | 'blog' | 'inplace'
  | 'edgeDates' | 'edgeDatesDmy' | 'edgeDatesAmbiguous' | 'edgeDatesMixed'
  | 'edgePrices' | 'edgePricesCall' | 'edgePricesEu' | 'edgeFormulas' | 'edgeIds'
  | 'edgeLoop' | 'edgeSame' | 'edgeFrameSame' | 'edgeFrameCross' | 'edgeSlow' | 'edgeAds' | 'edgeFlat' | 'edgeTailwind';

export const expected: Record<Plain, ExpectedSite> & {
  oscars: ExpectedSite & { rowsByYear: Record<string, ExpectedRow[]> };
  emails: ExpectedSite & { addresses: string[] };
  edgeDuplicates: ExpectedSite & { uniqueRows: ExpectedRow[] };
  edgeCaptcha: ExpectedSite & { stopsAt: number };
  edgeLogin: ExpectedSite & { stopsAt: number };
  edgeError: ExpectedSite & { stopsAt: number };
  edgeCanvas: ExpectedSite & { drawn: string[] };
  edgeShrink: ExpectedSite & { allRows: ExpectedRow[] };
};
export function pageRows(site: ExpectedSite, page: number): ExpectedRow[];
export function withOrigin(rows: ExpectedRow[], origin: string): ExpectedRow[];
