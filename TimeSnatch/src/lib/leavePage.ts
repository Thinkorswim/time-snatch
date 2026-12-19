// Chrome and Edge keep the blocked page in history right behind our own page;
// Firefox drops it (see lib/blockNavigation.ts).
const STEPS_TO_PREVIOUS_PAGE = import.meta.env.BROWSER === 'firefox' ? 1 : 2;

export const closeTab = async (tab: chrome.tabs.Tab | undefined) => {
  if (tab?.id === undefined) return;
  // Closing the last tab would close the whole window.
  const siblings = await browser.tabs.query({ windowId: tab.windowId });
  if (siblings.length <= 1) await browser.tabs.create({ windowId: tab.windowId });
  await browser.tabs.remove(tab.id);
};

// Leaves the block or waiting screen for the page before the blocked one.
export const goBack = () => {
  if (window.history.length > STEPS_TO_PREVIOUS_PAGE) {
    window.history.go(-STEPS_TO_PREVIOUS_PAGE);
  } else {
    // The blocked page was the first one in this tab.
    void browser.tabs.getCurrent().then(closeTab);
  }
};
