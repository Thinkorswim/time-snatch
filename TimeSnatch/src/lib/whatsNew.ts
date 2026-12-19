// The version the "What's new" list describes. Raise it, together with the list in
// WhatsNewDialog, only for updates worth announcing.
export const WHATS_NEW_VERSION = "4.1";

// Holds the version to announce until the user has opened or closed the news.
const UNSEEN_KEY = "whatsNewUnseen";

export const isOlderVersion = (version: string, than: string): boolean => {
  const a = version.split(".").map(Number);
  const b = than.split(".").map(Number);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const difference = (a[i] ?? 0) - (b[i] ?? 0);
    if (difference !== 0) return difference < 0;
  }
  return false;
};

export const announceUpdate = async (previousVersion: string | undefined): Promise<void> => {
  if (!previousVersion || !isOlderVersion(previousVersion, WHATS_NEW_VERSION)) return;
  await browser.storage.local.set({ [UNSEEN_KEY]: WHATS_NEW_VERSION });
};

export const hasUnseenNews = async (): Promise<boolean> => {
  const stored = await browser.storage.local.get(UNSEEN_KEY);
  return stored[UNSEEN_KEY] === WHATS_NEW_VERSION;
};

export const markNewsSeen = (): Promise<void> => browser.storage.local.remove(UNSEEN_KEY);
