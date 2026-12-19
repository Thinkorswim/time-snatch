// Keeps track of which rules a tab has already waited for, so the wait comes once
// per visit and not on every page of the site.

export const DEFAULT_WAIT_SECONDS = 10;
export const MAX_WAIT_SECONDS = 600;

// Signing in often leads through another site and back. Coming back within this
// time still belongs to the same visit.
const SAME_VISIT = 5 * 60 * 1000;

export const WAIT_FINISHED = "wait-finished";
export type WaitFinishedMessage = { type: typeof WAIT_FINISHED; url: string };

export const clampWaitSeconds = (value: unknown): number => {
  const seconds = Math.round(Number(value));
  return seconds >= 1 ? Math.min(seconds, MAX_WAIT_SECONDS) : DEFAULT_WAIT_SECONDS;
};

export const createVisits = () => {
  // Per tab: the rule, and when the tab left its pages (null while it is there).
  const visits = new Map<number, Map<string, number | null>>();
  // Tabs that opened a page since the last check. A page that was already open is
  // never replaced by the waiting screen, as that could lose something typed there.
  const opened = new Set<number>();

  const onPageOpened = (tabId: number): void => {
    opened.add(tabId);
  };

  // Called with the rules of the page a tab is on now.
  const onPageSeen = (tabId: number, rules: string[]): void => {
    const now = Date.now();
    const visit = visits.get(tabId);
    visit?.forEach((leftAt, rule) => {
      if (leftAt !== null && now - leftAt > SAME_VISIT) visit.delete(rule);
      else if (rules.includes(rule)) visit.set(rule, null);
      else if (leftAt === null) visit.set(rule, now);
    });
  };

  const needsWait = (tabId: number, rule: string): boolean =>
    opened.has(tabId) && !visits.get(tabId)?.has(rule);

  const onPageAllowed = (tabId: number): void => {
    opened.delete(tabId);
  };

  const start = (tabId: number, rules: string[]): void => {
    const visit = visits.get(tabId) ?? new Map<string, number | null>();
    rules.forEach((rule) => visit.set(rule, null));
    visits.set(tabId, visit);
  };

  // A link opened in a new tab continues the visit of the tab it came from.
  const onTabCreated = (tab: chrome.tabs.Tab): void => {
    const from = tab.openerTabId === undefined ? undefined : visits.get(tab.openerTabId);
    const isEmptyTab = /newtab|about:home|privatebrowsing/.test(tab.pendingUrl || tab.url || "");
    if (from && tab.id !== undefined && !isEmptyTab) visits.set(tab.id, new Map(from));
  };

  // Tabs that were open before the background started are in the middle of a visit.
  const onStartup = (tabId: number, rules: string[]): void => {
    if (!opened.has(tabId)) start(tabId, rules);
  };

  const onRemoved = (tabId: number): void => {
    visits.delete(tabId);
    opened.delete(tabId);
  };

  return { onPageOpened, onPageSeen, needsWait, onPageAllowed, start, onTabCreated, onStartup, onRemoved };
};
