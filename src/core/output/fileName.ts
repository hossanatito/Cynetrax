/** A name every system accepts: no reserved characters, nothing hidden at the edges. */
export function cleanFileName(name: string): string {
  return (
    name
      .trim()
      .replace(/[<>:"/\\|?*\u0000-\u001F\u007F]+/g, '-')
      // Systems hide or reject names with dots, dashes or spaces at the edges.
      .replace(/^[.\s~-]+|[.\s-]+$/g, '')
      .slice(0, 100)
      .replace(/[.\s-]+$/g, '')
  );
}

/** "example.com 2026-12-23.xlsx", with the user's local date. */
export function exportFileName(site: string, date: Date, ext: string): string {
  const name = cleanFileName(site.trim().replace(/^www\./i, ''));
  const pad = (n: number) => String(n).padStart(2, '0');
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  return `${name || 'export'} ${day}.${ext.replace(/^\./, '')}`;
}

/** The name the user typed, made safe, with the extension. Null when nothing usable is left. */
export function namedFile(typed: string, ext: string): string | null {
  const bare = ext.replace(/^\./, '');
  const name = cleanFileName(typed.trim().replace(new RegExp(`\\.${bare}$`, 'i'), ''));
  return name ? `${name}.${bare}` : null;
}
