/** "example.com 2026-12-23.xlsx", with the user's local date. */
export function exportFileName(site: string, date: Date, ext: string): string {
  const name = site
    .trim()
    .replace(/^www\./i, '')
    .replace(/[<>:"/\\|?*\u0000-\u001F\u007F]+/g, '-')
    // Systems hide or reject names with dots, dashes or spaces at the edges.
    .replace(/^[.\s~-]+|[.\s-]+$/g, '')
    .slice(0, 100);
  const pad = (n: number) => String(n).padStart(2, '0');
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  return `${name || 'export'} ${day}.${ext.replace(/^\./, '')}`;
}
