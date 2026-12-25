/**
 * Getting data out of the panel. Needs no `downloads` or `clipboardWrite` permission.
 *
 * Where the browser has a save dialog for pages (Chrome, Edge), files go through
 * it, so the user picks the folder and the name. Elsewhere (Firefox) the file is
 * downloaded under the name the panel gives it.
 */

interface SaveHandle {
  name: string;
  createWritable(): Promise<{ write(data: Blob): Promise<void>; close(): Promise<void> }>;
}
type SavePicker = (opts: {
  suggestedName: string;
  types: { description: string; accept: Record<string, string[]> }[];
}) => Promise<SaveHandle>;

function savePicker(): SavePicker | null {
  const picker = (window as Window & { showSaveFilePicker?: SavePicker }).showSaveFilePicker;
  return typeof picker === 'function' ? picker.bind(window) : null;
}

/** True when a file can be saved through the browser's own save dialog. */
export function canChooseLocation(): boolean {
  return savePicker() !== null;
}

export function download(name: string, data: BlobPart, type: string): void {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

const DESCRIPTIONS: Record<string, string> = {
  csv: 'CSV file',
  xlsx: 'Excel workbook',
  json: 'Cynetrax recipe',
};

/**
 * Saves a file. MUST be called directly in a click handler, before any await,
 * because the browser opens its save dialog only then.
 * Resolves with the name the file got, or null when the user cancelled.
 */
export async function saveFile(
  name: string,
  make: () => BlobPart | Promise<BlobPart>,
  type: string,
  ext: string,
): Promise<string | null> {
  const picker = savePicker();
  if (picker) {
    let handle: SaveHandle | null = null;
    try {
      handle = await picker({
        suggestedName: name,
        types: [{ description: DESCRIPTIONS[ext] ?? `${ext.toUpperCase()} file`, accept: { [type.split(';')[0]!]: [`.${ext}`] } }],
      });
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return null;
      // Refused, for example in a frame: fall back to a plain download.
      console.warn('Cynetrax: the save dialog could not open.', e);
    }
    if (handle) {
      const writable = await handle.createWritable();
      await writable.write(new Blob([await make()], { type }));
      await writable.close();
      return handle.name;
    }
  }
  download(name, await make(), type);
  return name;
}

export async function copyTable(data: { text: string; html: string }): Promise<void> {
  try {
    await navigator.clipboard.write([
      new ClipboardItem({
        'text/html': new Blob([data.html], { type: 'text/html' }),
        'text/plain': new Blob([data.text], { type: 'text/plain' }),
      }),
    ]);
  } catch {
    if (!copyByCommand(data)) throw new Error('copy failed');
  }
}

function copyByCommand(data: { text: string; html: string }): boolean {
  let wrote = false;
  const onCopy = (e: ClipboardEvent) => {
    e.preventDefault();
    e.stopImmediatePropagation();
    e.clipboardData?.setData('text/html', data.html);
    e.clipboardData?.setData('text/plain', data.text);
    wrote = !!e.clipboardData;
  };
  document.addEventListener('copy', onCopy, true);
  try {
    return document.execCommand('copy') && wrote;
  } finally {
    document.removeEventListener('copy', onCopy, true);
  }
}
