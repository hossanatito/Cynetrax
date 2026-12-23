import type { PauseReason, RunRecord, StopReason } from '@/shared/types';

export function count(n: number, noun: string): string {
  return `${n.toLocaleString('en-US')} ${noun}${n === 1 ? '' : 's'}`;
}

/** One sentence for the user: why the run ended. */
export function stopText(reason: StopReason, run: RunRecord): string {
  const page = run.progress.lastPage;
  switch (reason) {
    case 'no-next':
      if (run.next.type === 'loadmore') {
        return `Stopped at the end of the list: there is nothing more to load after page ${page}.`;
      }
      if (run.next.type === 'numbered') {
        return `Stopped at the last page: there is no page number after page ${page}.`;
      }
      return `Stopped at the last page: there is no Next control after page ${page}.`;
    case 'same-items':
      return `Stopped after page ${page}: going further showed the same items again.`;
    case 'already-visited':
      return `Stopped after page ${page}: the next link leads back to a page that was already read.`;
    case 'nothing-added':
      return `Stopped at the end of the list: two tries after page ${page} added no new items.`;
    case 'page-limit':
      return `Stopped at your limit of ${count(run.limits.maxPages ?? run.progress.savedPages, 'page')}.`;
    case 'row-limit':
      return `Stopped at your limit of ${count(run.limits.maxRows ?? run.uniqueRowCount, 'row')}.`;
    case 'range-end':
      return `Stopped at page ${run.limits.toPage ?? page}, the last page of your range.`;
    case 'single-page':
      return 'Finished: this run was set to read one page only.';
    case 'user':
      return `Stopped because you pressed Stop, and the ${count(run.rowCount, 'row')} collected so far ${run.rowCount === 1 ? 'is' : 'are'} kept.`;
  }
}

/** One sentence for the user: why the run paused and what to do. */
export function pauseText(reason: PauseReason): string {
  switch (reason) {
    case 'user':
      return 'Paused: press Resume to carry on from here.';
    case 'panel-closed':
      return 'Paused because the side panel was closed: press Resume to carry on.';
    case 'tab-closed':
      return 'Paused because the tab was closed: open the site in a tab again, then press Resume.';
    case 'captcha':
      return 'Paused because the site wants to check that you are human: complete the check in the page, then press Resume.';
    case 'login':
      return 'Paused because the site asks you to log in: log in on the page, then press Resume.';
    case 'error-page':
      return 'Paused because the site showed an error page: wait a little, then press Resume.';
    case 'offline':
      return 'Paused because the connection was lost: check your internet connection, then press Resume.';
    case 'needs-access':
      return 'Paused because Cynetrax needs your permission to read this site: allow access, then press Resume.';
    case 'left-site':
      return 'Paused because the tab went to a different site: press Resume to go back and carry on.';
    case 'low-match':
      return 'Paused because far fewer items were found than last time: continue anyway, or pick the items again.';
    case 'unexpected':
      return 'Paused because something unexpected went wrong: your rows are safe, so press Resume to try again.';
  }
}
