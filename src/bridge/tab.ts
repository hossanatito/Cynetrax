/** Talking to the page script in one tab, and explaining why it cannot be reached. */
import { browser } from 'wxt/browser';
import { DriverError } from '@/shared/contracts';
import type { CommandMessage, CommandName, CommandReply, PageCommands } from './protocol';

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Inject the page script (a no-op where it is already present). Returns the reachable frames. */
export async function inject(tabId: number): Promise<number[]> {
  const results = await browser.scripting.executeScript({
    target: { tabId, allFrames: true },
    files: ['/page.js'],
  });
  return results.map((r) => r.frameId);
}

/** Thrown when no page script answered: the page went away or was never there. */
export class PageGone extends Error {}

export async function send<K extends CommandName>(
  tabId: number,
  frameId: number,
  name: K,
  args: PageCommands[K][0],
): Promise<PageCommands[K][1]> {
  const message: CommandMessage<K> = { cynetrax: 'command', name, args };
  let reply: CommandReply<K> | undefined;
  try {
    reply = await browser.tabs.sendMessage(tabId, message, { frameId });
  } catch (e) {
    throw new PageGone(e instanceof Error ? e.message : String(e));
  }
  if (!reply) throw new PageGone('no reply');
  if (!reply.ok) throw new Error(reply.error);
  return reply.value;
}

export function originPatternOf(url: string): string | undefined {
  try {
    const u = new URL(url);
    // Match patterns have no port: the host alone covers every port.
    return u.protocol === 'http:' || u.protocol === 'https:' ? `${u.protocol}//${u.hostname}/*` : undefined;
  } catch {
    return undefined;
  }
}

export async function hasAccess(url: string): Promise<boolean> {
  const pattern = originPatternOf(url);
  return pattern ? browser.permissions.contains({ origins: [pattern] }) : false;
}

/** Why the tab cannot be read right now. Never returns normally. */
export async function explainUnreachable(tabId: number, startHost: string | null, cause?: unknown): Promise<never> {
  const tab = await browser.tabs.get(tabId).catch(() => null);
  if (!tab) throw new DriverError('tab-closed');
  if (!navigator.onLine) throw new DriverError('offline');
  const url = tab.url;
  if (!url) throw new DriverError('needs-access');
  const host = new URL(url).hostname;
  if (!(await hasAccess(url))) {
    throw new DriverError(startHost && host !== startHost ? 'left-site' : 'needs-access');
  }
  const text = cause instanceof Error ? cause.message : String(cause ?? '');
  // Browsers show their own page when a site cannot be reached at all.
  if (/error page|chrome-error|about:neterror|cannot access/i.test(text)) throw new DriverError('error-page');
  throw new DriverError('unexpected', text || 'The page did not respond.');
}
