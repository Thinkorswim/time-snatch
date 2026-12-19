// Covers a blocked page in place, for the Plus option that replaces the redirect.
// It looks like the block screen (see entrypoints/inspiration).
import { t, localeReady } from "@/lib/i18n";
import { pickQuote } from "@/lib/randomQuote";

export const OVERLAY_GO_BACK = "overlay-go-back";
export type OverlayGoBackMessage = { type: typeof OVERLAY_GO_BACK; hasHistory: boolean };

// "new" when the page wasn't covered yet, null when it can't be covered.
export type OverlayResult = "new" | "existing" | null;

interface OverlayContent {
  quote: string;
  author: string;
  reason: string;
  goBackLabel: string;
  font: string | null; // base64
  goBackMessage: string;
}

const ALL_WEBSITES = { origins: ["*://*/*"] };

export const hasOverlayPermission = async (): Promise<boolean> =>
  !!browser.scripting && (await browser.permissions.contains(ALL_WEBSITES).catch(() => false));

// Has to be called right from a click.
export const requestOverlayPermission = (): Promise<boolean> =>
  browser.permissions.request(ALL_WEBSITES).catch(() => false);

// Runs inside the page, so it can't use anything outside of this function.
const showOverlay = (content: OverlayContent): OverlayResult => {
  const page = globalThis as any;
  const current = page.__timeSnatchOverlay;
  if (current?.isShown()) {
    current.setReason(content.reason);
    return "existing";
  }
  current?.remove();
  // Left behind by a previous version of the extension.
  document.querySelectorAll("[data-time-snatch-overlay]").forEach((e) => e.remove());

  const cleanups: Array<() => void> = [];
  const on = (target: EventTarget, types: string[], listener: (e: any) => void) => {
    for (const type of types) {
      target.addEventListener(type, listener, true);
      cleanups.push(() => target.removeEventListener(type, listener, true));
    }
  };

  // The tab is muted as well, which covers players that aren't part of the page.
  const pause = (media: any) => { if (typeof media?.pause === "function") media.pause(); };
  document.querySelectorAll("video, audio").forEach(pause);
  on(document, ["play", "playing"], (e) => pause(e.target));

  const isTopFrame = window.top === window;
  let isShown = () => true;
  let setReason = (_reason: string) => {};

  const remove = () => {
    cleanups.forEach((cleanup) => cleanup());
    delete page.__timeSnatchOverlay;
  };

  if (isTopFrame) {
    const el = (tag: string, style: Record<string, string>, text = "") => {
      const element = document.createElementNS("http://www.w3.org/1999/xhtml", tag) as HTMLElement;
      for (const [name, value] of Object.entries(style)) element.style.setProperty(name, value);
      element.textContent = text;
      return element;
    };

    const host = el("div", {});
    host.setAttribute("data-time-snatch-overlay", "");
    host.style.setProperty("all", "initial", "important");
    host.style.setProperty("display", "block", "important");

    // A modal dialog sits above everything, and the page below can't be clicked,
    // focused or typed into.
    const dialog = el("dialog", {
      position: "fixed", inset: "0", width: "100%", height: "100%",
      "max-width": "none", "max-height": "none", margin: "0", padding: "0", border: "0",
      "box-sizing": "border-box", overflow: "auto", outline: "none",
      background: "hsl(36 39% 88%)", color: "hsl(36 45% 25%)",
      "font-family": "'Time Snatch Mono', ui-monospace, Menlo, Consolas, monospace",
      "font-weight": "300", "line-height": "1.2",
    }) as HTMLDialogElement;
    if (typeof dialog.showModal !== "function") return null;
    dialog.tabIndex = -1;
    dialog.setAttribute("aria-label", "Time Snatch");

    const center = el("div", {
      display: "flex", "align-items": "center", "min-height": "100%",
      "max-width": "1024px", margin: "0 auto", padding: "64px 24px", "box-sizing": "border-box",
    });
    const text = el("div", { width: "100%" });
    const quote = el("div", { "font-size": "clamp(24px, 4.7vw, 36px)" });
    const author = el("div", {
      "font-size": "clamp(20px, 3.9vw, 30px)", "font-weight": "200",
      "margin-top": "20px", "text-align": "right", "min-height": "1.2em",
    });
    text.append(quote, author);
    center.append(text);

    const goBack = el("button", {
      position: "fixed", top: "12px", left: "12px", padding: "4px", border: "0",
      background: "transparent", color: "inherit", font: "inherit", "font-size": "16px",
      opacity: "0.7", cursor: "pointer",
    }, `\u2190 ${content.goBackLabel}`);
    on(goBack, ["mouseenter", "focus"], () => goBack.style.setProperty("opacity", "1"));
    on(goBack, ["mouseleave", "blur"], () => goBack.style.setProperty("opacity", "0.7"));
    on(goBack, ["click"], () => {
      try {
        chrome.runtime.sendMessage({ type: content.goBackMessage, hasHistory: history.length > 1 });
      } catch {
        // The extension was updated in the meantime.
        history.back();
      }
    });

    const reason = el("div", {
      position: "fixed", bottom: "16px", right: "16px", "max-width": "60vw",
      "text-align": "right", "font-size": "clamp(12px, 2vw, 16px)",
    });
    setReason = (value) => { reason.textContent = value; };
    setReason(content.reason);

    dialog.append(center, goBack, reason);
    host.attachShadow({ mode: "closed" }).append(dialog);

    if (content.font) {
      try {
        const bytes = Uint8Array.from(atob(content.font), (c) => c.charCodeAt(0));
        document.fonts.add(new FontFace("Time Snatch Mono", bytes, { weight: "100 900" }));
      } catch {
        // The default monospace font is fine too.
      }
    }

    // Puts the overlay back on top of anything the page opened or removed.
    const raise = () => {
      if (!chrome.runtime?.id) return;
      if (!host.isConnected) document.documentElement.append(host);
      if (dialog.open) dialog.close();
      dialog.showModal();
      // Not the button: someone in the middle of typing would press it.
      dialog.focus();
    };

    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    if (document.pictureInPictureElement) document.exitPictureInPicture().catch(() => {});

    // The page stays where it is, but doesn't scroll along.
    const root = document.documentElement;
    const overflow = [root.style.getPropertyValue("overflow"), root.style.getPropertyPriority("overflow")];
    root.style.setProperty("overflow", "hidden", "important");
    cleanups.push(() => root.style.setProperty("overflow", overflow[0], overflow[1]));

    on(dialog, ["cancel"], (e) => e.preventDefault());
    on(dialog, ["close"], () => { if (!dialog.open) raise(); });
    on(document, ["toggle"], (e) => { if (e.newState === "open") raise(); });
    // Keeps the page's keyboard shortcuts quiet.
    on(window, ["keydown", "keypress", "keyup"], (e) => e.stopImmediatePropagation());
    // Otherwise a page restored from the back/forward cache would come back covered.
    on(window, ["pagehide"], () => remove());

    const isOnTop = () =>
      host.isConnected && dialog.open &&
      document.elementFromPoint(innerWidth / 2, innerHeight / 2) === host;
    const guard = setInterval(() => { if (!isOnTop()) raise(); }, 500);

    let typed = 0;
    const typing = setInterval(() => {
      quote.textContent = content.quote.slice(0, ++typed);
      if (typed < content.quote.length) return;
      clearInterval(typing);
      if (content.author) author.textContent = `- ${content.author}`;
    }, 30);

    cleanups.push(() => {
      clearInterval(guard);
      clearInterval(typing);
      dialog.close();
      host.remove();
    });

    raise();
    isShown = () => host.isConnected && dialog.open;
  }

  page.__timeSnatchOverlay = { isShown: () => isShown(), setReason: (r: string) => setReason(r), remove };
  return "new";
};

// Also runs inside the page.
const hideOverlay = () => {
  (globalThis as any).__timeSnatchOverlay?.remove();
  document.querySelectorAll("[data-time-snatch-overlay]").forEach((e) => e.remove());
};

let font: Promise<string | null> | null = null;
const loadFont = (): Promise<string | null> =>
  (font ??= fetch(browser.runtime.getURL("/fonts/GeistMono.woff2"))
    .then((res) => res.arrayBuffer())
    .then((buffer) => {
      let binary = "";
      for (const byte of new Uint8Array(buffer)) binary += String.fromCharCode(byte);
      return btoa(binary);
    })
    .catch(() => null));

const isMutedByUs = (tab: chrome.tabs.Tab): boolean =>
  tab.mutedInfo?.muted === true && tab.mutedInfo.extensionId === browser.runtime.id;

const unmute = async (tabId: number): Promise<void> => {
  const tab = await browser.tabs.get(tabId).catch(() => null);
  if (tab && isMutedByUs(tab)) await browser.tabs.update(tabId, { muted: false }).catch(() => {});
};

export const createOverlays = () => {
  // Covered tabs and the address they were covered on. It is empty while the tab
  // loads something, as the overlay may be gone then.
  const covered = new Map<number, string>();

  const isCovered = (tab: chrome.tabs.Tab): boolean => covered.get(tab.id!) === tab.url;

  const onPageChanged = (tabId: number): void => {
    if (covered.has(tabId)) covered.set(tabId, "");
  };

  // A covered tab is recognised by its sound after the background restarted.
  const onStartup = (tab: chrome.tabs.Tab): void => {
    if (isMutedByUs(tab) && !covered.has(tab.id!)) covered.set(tab.id!, "");
  };

  const cover = async (tab: chrome.tabs.Tab, reason: string): Promise<OverlayResult> => {
    const tabId = tab.id!;
    const [{ quote, author }, fontData] = await Promise.all([pickQuote(), loadFont(), localeReady]);
    const content: OverlayContent = {
      quote, author, reason,
      goBackLabel: t("common.goBack"),
      font: fontData,
      goBackMessage: OVERLAY_GO_BACK,
    };

    let result: OverlayResult;
    try {
      const [top] = await browser.scripting.executeScript({
        target: { tabId },
        func: showOverlay,
        args: [content],
        injectImmediately: true,
      });
      result = (top?.result as OverlayResult) ?? null;
    } catch {
      // The browser protects some pages, such as its store and error pages.
      return null;
    }
    if (!result) return null;

    covered.set(tabId, tab.url!);
    if (result === "new") {
      // Players inside frames, such as embedded videos.
      browser.scripting.executeScript({
        target: { tabId, allFrames: true },
        func: showOverlay,
        args: [{ ...content, font: null }],
        injectImmediately: true,
      }).catch(() => {});
      const latest = await browser.tabs.get(tabId).catch(() => null);
      if (latest && !latest.mutedInfo?.muted) await browser.tabs.update(tabId, { muted: true }).catch(() => {});
      // The page may have been opened up while that was on its way.
      if (!covered.has(tabId)) await unmute(tabId);
    }
    return result;
  };

  const uncover = async (tab: chrome.tabs.Tab): Promise<void> => {
    const tabId = tab.id!;
    if (!covered.has(tabId) && !isMutedByUs(tab)) return;
    covered.delete(tabId);
    await browser.scripting?.executeScript({
      target: { tabId, allFrames: true },
      func: hideOverlay,
      injectImmediately: true,
    }).catch(() => {});
    await unmute(tabId);
  };

  const onRemoved = (tabId: number): void => {
    covered.delete(tabId);
  };

  return { isCovered, onPageChanged, onStartup, cover, uncover, onRemoved, tabIds: () => [...covered.keys()] };
};
