/** Getting data out of the panel. Needs no `downloads` or `clipboardWrite` permission. */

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
