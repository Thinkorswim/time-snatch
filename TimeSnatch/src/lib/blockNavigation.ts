// Leaving a blocked page keeps it in the tab's history, right behind the block
// screen. Pressing back would land on it again and bounce straight back to the
// block screen, so a blocked page reached that way is stepped over instead.

// Safety net for navigations that never complete (offline, cancelled).
const LEAVING_TIMEOUT = 2000;

interface TabState {
  url?: string;
  // Where the last block sent the tab: the block screen or a custom redirect.
  landing?: string;
  awaitingLanding: boolean;
  // The current page was reached by going back, so step over it if blocked.
  stepOverIfBlocked: boolean;
  steppingBack: boolean;
  leavingSince: number | null;
}

export type LeaveResult = "redirected" | "stepped-back" | "ignored";

export const createBlockNavigation = () => {
  const tabs = new Map<number, TabState>();

  const getState = (tabId: number): TabState => {
    let state = tabs.get(tabId);
    if (!state) {
      state = {
        awaitingLanding: false,
        stepOverIfBlocked: false,
        steppingBack: false,
        leavingSince: null,
      };
      tabs.set(tabId, state);
    }
    return state;
  };

  const isLeaving = (state: TabState): boolean =>
    state.leavingSince !== null && Date.now() - state.leavingSince < LEAVING_TIMEOUT;

  // Returns true when the new page would be stepped over if it is blocked.
  const onUrlChange = (tabId: number, url: string): boolean => {
    const state = getState(tabId);
    const cameFromLanding = state.landing !== undefined && state.url === state.landing;

    state.stepOverIfBlocked = !state.awaitingLanding && (cameFromLanding || state.steppingBack);
    if (state.awaitingLanding) state.landing = url;

    state.url = url;
    state.awaitingLanding = false;
    state.steppingBack = false;
    state.leavingSince = null;
    return state.stepOverIfBlocked;
  };

  // The page turned out to be allowed. If its time runs out later, that is a
  // fresh block and should show the block screen.
  const onAllowed = (tabId: number, url: string): void => {
    const state = tabs.get(tabId);
    if (!state || state.url !== url || isLeaving(state)) return;
    state.stepOverIfBlocked = false;
    if (url !== state.landing) state.landing = undefined;
  };

  // The waiting screen is done and sends the tab back on purpose, which isn't the
  // user going back to a blocked page.
  const onWaitFinished = (tabId: number): void => {
    getState(tabId).landing = undefined;
  };

  const onRemoved = (tabId: number): void => {
    tabs.delete(tabId);
  };

  const leave = async (
    tabId: number,
    blockedUrl: string,
    redirectUrl: string
  ): Promise<LeaveResult> => {
    const state = getState(tabId);
    if (isLeaving(state)) return "ignored";
    state.leavingSince = Date.now();

    // The check that led here may be stale; never act on a page the user has
    // already left. Even on the same site, the new page may be allowed.
    const current = await browser.tabs.get(tabId).catch(() => null);
    if (current?.url !== blockedUrl) {
      state.leavingSince = null;
      return "ignored";
    }

    if (state.stepOverIfBlocked) {
      state.stepOverIfBlocked = false;
      state.steppingBack = true;
      try {
        await browser.tabs.goBack(tabId);
        return "stepped-back";
      } catch {
        // Nothing further back: show the block screen instead.
        state.steppingBack = false;
      }
    }

    state.awaitingLanding = true;
    if (import.meta.env.BROWSER === "firefox") {
      // Firefox can drop the blocked page from history altogether.
      await browser.tabs.update(tabId, { url: redirectUrl, loadReplace: true } as chrome.tabs.UpdateProperties);
    } else {
      await browser.tabs.update(tabId, { url: redirectUrl });
    }
    return "redirected";
  };

  return { onUrlChange, onAllowed, onWaitFinished, onRemoved, leave };
};
