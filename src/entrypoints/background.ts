/**
 * Only opens the panel. The run itself lives in the panel, because browsers
 * shut an idle background script down.
 *
 * The toolbar click also gives `activeTab`, which is how the panel learns the
 * tab's address before the user has granted access to the site.
 */
import { browser } from 'wxt/browser';
import type { EventMessage } from '@/bridge/protocol';

export default defineBackground(() => {
  browser.action.onClicked.addListener((tab) => {
    // Must run before any await: opening needs the user's click.
    if (import.meta.env.FIREFOX) {
      void (browser as unknown as { sidebarAction: { open(): Promise<void> } }).sidebarAction.open();
    } else {
      void browser.sidePanel.open({ windowId: tab.windowId });
    }
    if (tab.id === undefined) return;
    const message: EventMessage = { cynetrax: 'event', name: 'toolbar', data: { tabId: tab.id } };
    void browser.runtime.sendMessage(message).catch(() => {}); // panel still opening
  });
});
