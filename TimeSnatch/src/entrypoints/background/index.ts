import { timeDisplayFormatBadge, extractHostnameAndDomain, scheduledBlockDisplay } from "@/lib/utils";
import {
    syncIfNeeded,
    syncCountersBg,
    type BlockedWebsiteRecord,
    type GroupBudgetRecord,
    type CounterRecord,
} from "@/lib/sync";
import { addSecond, incrementCounter, totalForTarget } from "@/lib/counters";
import { currentDay, type ResetTime } from "@/lib/day";
import { runLocalMigration, seedFreshInstall } from "@/lib/migrate";
import { createBlockNavigation } from "@/lib/blockNavigation";
import { OVERLAY_GO_BACK, createOverlays, hasOverlayPermission, type OverlayGoBackMessage, type OverlayResult } from "@/lib/overlay";
import { closeTab } from "@/lib/leavePage";
import { isAllowedPage, isPattern, matchesWebsite, websiteApplies } from "@/lib/patterns";
import { announceUpdate } from "@/lib/whatsNew";
import { WAIT_FINISHED, clampWaitSeconds, createVisits, type WaitFinishedMessage } from "@/lib/waits";
import type { BadgeDisplayFormat } from "@/models/BadgeDisplayFormat";

const COUNTER_FLUSH_INTERVAL = 30 * 1000;

type BlockRule = BlockedWebsiteRecord | GroupBudgetRecord;

interface StoredData {
    blockedWebsites?: BlockedWebsiteRecord[];
    groupBudgets?: GroupBudgetRecord[];
    counters?: CounterRecord[];
    settings?: { badgeDisplayFormat?: BadgeDisplayFormat; countUnfocusedWindows?: boolean; blockWithOverlay?: boolean; resetTime?: ResetTime };
    user?: { extensionsPlus?: boolean };
}

// An open page together with the rules that limit it.
interface LimitedPage {
    tab: chrome.tabs.Tab;
    websites: BlockedWebsiteRecord[];
    groupBudgets: GroupBudgetRecord[];
}

export default defineBackground(() => {
    // Run the one-shot migration / fresh-install seed before anything else touches storage. Idempotent.
    runLocalMigration()
        .then(seedFreshInstall)
        .catch((err) => console.error('[TimeSnatch] storage init failed:', err));

    // The overlay runs inside websites. It needs nothing from storage, which also holds
    // the sign-in. Firefox doesn't have this setting.
    browser.storage.local.setAccessLevel?.({ accessLevel: 'TRUSTED_CONTEXTS' })?.catch(() => {});

    browser.runtime.onInstalled.addListener(async (object) => {
        if (object.reason === 'install') {
            browser.runtime.openOptionsPage();
        }
        if (object.reason === 'update') {
            announceUpdate(object.previousVersion).catch(() => {});
        }
        await runLocalMigration().catch(() => {});
        await seedFreshInstall().catch(() => {});
    });

    if (browser.windows) {
        // In Chrome and Edge private windows have their own background. Keeping the two
        // half a second apart stops them from overwriting each other's counters.
        const tickOffset = browser.extension.inIncognitoContext ? 500 : 0;
        const scheduleTick = () => {
            setTimeout(onTick, 1000 - ((Date.now() - tickOffset) % 1000));
        };
        const onTick = () => {
            scheduleTick();
            recheckCoveredEveryMinute();
            if (countsUnfocusedWindows) {
                countOpenWindows().catch(() => {});
                return;
            }
            browser.windows.getCurrent().then((window) => {
                if (!window.focused) {
                    pauseTimer();
                }
            }).catch(() => {});
        };
        scheduleTick();
    }

    let activeBlockTimer: NodeJS.Timeout | null = null;

    // Plus setting: time counts in every window that isn't minimized and in every tab
    // that plays sound, instead of only in the focused window.
    let countsUnfocusedWindows = false;

    const loadCountsUnfocusedWindows = async () => {
        if (!browser.windows) return;
        const { settings, user } = (await browser.storage.local.get(['settings', 'user'])) as StoredData;
        const enabled = settings?.countUnfocusedWindows === true && user?.extensionsPlus === true;
        if (enabled === countsUnfocusedWindows) return;

        countsUnfocusedWindows = enabled;
        stopCurrentBlocking();
        const tabs = await browser.tabs.query({ active: true });
        for (const tab of tabs) setBadge(null, tab.id);
        const [focusedTab] = await browser.tabs.query({ active: true, lastFocusedWindow: true });
        if (focusedTab?.url) debounceCheckUrlBlockStatus(focusedTab);
    };

    loadCountsUnfocusedWindows().catch(() => {});
    browser.storage.onChanged.addListener((changes, area) => {
        if (area !== 'local') return;
        if (changes.settings || changes.user) {
            loadCountsUnfocusedWindows().catch(() => {});
        }
        if (changes.settings || changes.user || changes.blockedWebsites || changes.groupBudgets) {
            recheckCovered();
        }
    });

    const blockNavigation = createBlockNavigation();
    const visits = createVisits();
    const overlays = createOverlays();

    browser.tabs.onCreated.addListener((tab) => visits.onTabCreated(tab));

    // The waiting screen reports here before it opens the page.
    browser.runtime.onMessage.addListener((message: WaitFinishedMessage, sender, sendResponse) => {
        const tab = sender.tab;
        if (message?.type !== WAIT_FINISHED || tab?.id === undefined) return;
        if (!sender.url?.startsWith(browser.runtime.getURL('/wait.html'))) return;
        readStoredData().then((data) => {
            const page = findRules({ ...tab, url: message.url }, data);
            visits.start(tab.id!, page ? ruleIds(page) : []);
            blockNavigation.onWaitFinished(tab.id!);
        }).catch(() => {}).finally(() => sendResponse(true));
        return true;
    });

    browser.runtime.onMessage.addListener((message: OverlayGoBackMessage, sender) => {
        const tab = sender.tab;
        if (message?.type !== OVERLAY_GO_BACK || tab?.id === undefined) return;
        goBackFromOverlay(tab, message.hasHistory).catch(() => {});
    });

    const goBackFromOverlay = async (tab: chrome.tabs.Tab, hasHistory: boolean) => {
        if (!hasHistory) return closeTab(tab);
        const url = (await browser.tabs.get(tab.id!)).url;
        blockNavigation.onGoBack(tab.id!);
        try {
            await browser.tabs.goBack(tab.id!);
        } catch {
            // The blocked page was the first one in this tab.
            return closeTab(tab);
        }
        // Firefox doesn't say when there is nothing to go back to.
        setTimeout(async () => {
            const latest = await browser.tabs.get(tab.id!).catch(() => null);
            if (latest?.url === url && latest?.status === 'complete' && overlays.isCovered(latest)) closeTab(latest);
        }, 1500);
    };

    browser.tabs.onUpdated.addListener((tabId, changedInfo, tab) => {
        if (changedInfo.url || changedInfo.status) overlays.onPageChanged(tabId);
        const mayStepOver = changedInfo.url ? blockNavigation.onUrlChange(tabId, changedInfo.url) : false;
        if (changedInfo.url) visits.onPageOpened(tabId);
        if (tab.active && tab.url) {
            stopCurrentBlocking();
            // No delay when going back, so the blocked page barely flashes up.
            debounceCheckUrlBlockStatus(tab, mayStepOver ? 0 : 200);
        }
    });

    browser.tabs.onRemoved.addListener((tabId) => {
        blockNavigation.onRemoved(tabId);
        visits.onRemoved(tabId);
        overlays.onRemoved(tabId);
    });

    browser.tabs.onActivated.addListener((activeInfo) => {
        stopCurrentBlocking();
        browser.tabs.get(activeInfo.tabId).then((tab) => {
            if (tab.active && tab.url) {
                debounceCheckUrlBlockStatus(tab);
            }
        });
    });

    if (browser.windows) {
        browser.windows.onFocusChanged.addListener((windowId) => {
            if (countsUnfocusedWindows) return;
            if (windowId === browser.windows.WINDOW_ID_NONE) {
                pauseTimer();
            } else {
                stopCurrentBlocking();
                browser.tabs.query({ currentWindow: true, active: true }).then((tabs) => {
                    if (tabs[0].active && tabs[0].url) {
                        debounceCheckUrlBlockStatus(tabs[0]);
                    }
                });
            }
        });
    }

    browser.runtime.onConnect.addListener((port) => {
        stopCurrentBlocking();
        port.onDisconnect.addListener(() => {
            browser.tabs.query({ currentWindow: true, active: true }).then((tabs) => {
                if (tabs.length > 0 && tabs[0].url) {
                    debounceCheckUrlBlockStatus(tabs[0]);
                }
            });
        });
    });

    // Periodic counter flush: every 30s while a block timer is running, push
    // this device's unsynced counter rows to the server.
    let lastCounterFlush = 0;
    const maybeFlushCounters = () => {
        const now = Date.now();
        if (now - lastCounterFlush >= COUNTER_FLUSH_INTERVAL) {
            lastCounterFlush = now;
            syncCountersBg().catch(() => {});
        }
    };

    // Bumped whenever the current page stops being tracked. Checks still in flight
    // compare against it, so they can't start a timer for a page the user has left.
    let trackingGeneration = 0;

    const stopCurrentBlocking = () => {
        trackingGeneration++;
        pauseTimer();
    };

    // Losing focus only stops the clock. A check in flight still has to finish, or
    // a blocked page opened in an unfocused window would stay open.
    const pauseTimer = () => {
        if (activeBlockTimer != null) {
            clearInterval(activeBlockTimer);
            activeBlockTimer = null;
            // Push counters one last time so partial seconds don't sit unsynced.
            syncCountersBg().catch(() => {});
        }
        setBadge("");
    };

    let debounceTimer: NodeJS.Timeout | null = null;

    const debounceCheckUrlBlockStatus = (tab: chrome.tabs.Tab, delay = 200) => {
        if (debounceTimer) clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => { checkUrlBlockStatus(tab); }, delay);
    };

    const checkUrlBlockStatus = (tab: chrome.tabs.Tab) => {
        const generation = trackingGeneration;

        // Evaluate immediately using local data for zero latency
        evaluateUrlBlockStatus(tab, generation);

        // Sync asynchronously. If there is new data, re-evaluate.
        syncIfNeeded().then((didSync) => {
            if (didSync) {
                evaluateUrlBlockStatus(tab, generation);
            }
        }).catch(() => {});
    };

    const evaluateUrlBlockStatus = async (tab: chrome.tabs.Tab, generation: number) => {
        const blocked = await blockIfNeeded(tab, generation);
        if (blocked === false) onAllowed(tab);
    };

    const onAllowed = (tab: chrome.tabs.Tab) => {
        blockNavigation.onAllowed(tab.id!, tab.url!);
        overlays.uncover(tab).catch(() => {});
    };

    // Covered pages open up again when a scheduled block or the day ends, or when the
    // user changes something. Other tabs are checked once they are opened.
    const recheckCovered = async () => {
        const data = await readStoredData();
        for (const tabId of overlays.tabIds()) {
            const tab = await browser.tabs.get(tabId).catch(() => null);
            if (!tab?.active || !tab.url) continue;

            overlays.onPageChanged(tabId);
            const page = findRules(tab, data);
            if (page && blockIfOverLimit(page, data)) continue;
            onAllowed(tab);

            const window = await browser.windows?.get(tab.windowId).catch(() => null);
            if (window && !window.focused) continue;
            stopCurrentBlocking();
            debounceCheckUrlBlockStatus(tab, 0);
        }
    };

    let lastRecheck = new Date().getMinutes();
    const recheckCoveredEveryMinute = () => {
        const minute = new Date().getMinutes();
        if (minute === lastRecheck) return;
        lastRecheck = minute;
        recheckCovered();
    };

    const readStoredData = async () =>
        (await browser.storage.local.get(['blockedWebsites', 'groupBudgets', 'counters', 'settings', 'user'])) as StoredData;

    // Returns null when nothing limits the page.
    const findRules = (tab: chrome.tabs.Tab, data: StoredData): LimitedPage | null => {
        const hasPlus = data.user?.extensionsPlus === true;
        if (!extractHostnameAndDomain(tab.url!)) return null;

        // A page can match its plain website and any number of patterns at once.
        const matchingWebsites = (data.blockedWebsites ?? []).filter((w) =>
            !w.deletedAt && websiteApplies(w.website, tab.url!, hasPlus)
        );
        const plainWebsite = matchingWebsites.find((w) => !isPattern(w.website));

        // An exception wins over every other rule.
        if (matchingWebsites.some((w) => isAllowedPage(w.allowedPaths, tab.url!, hasPlus))) return null;

        // Incognito guard.
        const websites = matchingWebsites.filter((w) => !(w.blockIncognito === false && tab.incognito));

        // A website that is off in incognito is also left out of its group budgets there.
        const skipGroupBudgets = plainWebsite?.blockIncognito === false && tab.incognito;
        const groupBudgets = skipGroupBudgets ? [] : (data.groupBudgets ?? []).filter((g) =>
            !g.deletedAt &&
            Array.isArray(g.websites) &&
            g.websites.some((w) => websiteApplies(w, tab.url!, hasPlus)) &&
            !(g.blockIncognito === false && tab.incognito)
        );

        return websites.length === 0 && groupBudgets.length === 0 ? null : { tab, websites, groupBudgets };
    };

    // Blocks the page when it is in a scheduled block or out of time.
    const blockIfOverLimit = ({ tab, websites, groupBudgets }: LimitedPage, data: StoredData): boolean => {
        const counters = data.counters ?? [];
        const currentTabUrl = extractHostnameAndDomain(tab.url!)!;
        const { key: today, weekday: dayOfTheWeek } = currentDay(data);

        for (const blockedWebsite of websites) {
            // Scheduled blocks override time limits.
            if (checkScheduledBlock(blockedWebsite, tab, data)) {
                return true;
            }

            // -1 means "unlimited today" for this website.
            const websiteAllowed = blockedWebsite.timeAllowed[String(dayOfTheWeek)];
            if (websiteAllowed === -1) continue;

            // True total = sum across all this user's devices for today.
            const websiteUsed = totalForTarget(counters, today, 'website_time', blockedWebsite.website);
            if (websiteUsed >= websiteAllowed) {
                redirectToUrl(blockedWebsite, tab, currentTabUrl, "Time limit reached on " + blockedWebsite.website, data);
                return true;
            }
        }

        for (const groupBudget of groupBudgets) {
            const groupAllowed = groupBudget.timeAllowed[String(dayOfTheWeek)];
            if (groupAllowed === -1) continue;
            if (checkScheduledBlock(groupBudget, tab, data)) {
                return true;
            }
            const groupUsed = totalForTarget(counters, today, 'group_time', groupBudget.id);
            if (groupUsed >= groupAllowed) {
                redirectToUrl(groupBudget, tab, "Group Budget", "Time limit reached on Group Budget (" + currentTabUrl + ")", data);
                return true;
            }
        }

        return false;
    };

    const ruleIds = (page: LimitedPage): string[] => [
        ...page.websites.map((w) => w.website),
        ...page.groupBudgets.map((g) => g.id),
    ];

    // Pages that were already open when the background started. A page that is only
    // just opening may have started the background itself (as in a new private
    // window), so this waits until the browser has reported those.
    setTimeout(() => {
        Promise.all([browser.tabs.query({}), readStoredData()]).then(([tabs, data]) => {
            for (const tab of tabs) {
                overlays.onStartup(tab);
                const page = tab.url ? findRules(tab, data) : null;
                if (page) visits.onStartup(tab.id!, ruleIds(page));
            }
        }).catch(() => {});
    }, 1000);

    // Plus option: shows the waiting screen before a page of a website or group opens.
    const waitIfNeeded = (tab: chrome.tabs.Tab, page: LimitedPage | null, data: StoredData): boolean => {
        const tabId = tab.id!;
        visits.onPageSeen(tabId, page ? ruleIds(page) : []);

        const dayOfTheWeek = currentDay(data).weekday;
        const waits = !page || data.user?.extensionsPlus !== true ? [] : [
            ...page.websites.map((w) => ({ rule: w as BlockRule, id: w.website })),
            ...page.groupBudgets.map((g) => ({ rule: g as BlockRule, id: g.id })),
        ].filter(({ rule, id }) =>
            !!rule.waitSeconds &&
            // -1 means the day is off.
            rule.timeAllowed[String(dayOfTheWeek)] !== -1 &&
            visits.needsWait(tabId, id)
        ).map(({ rule }) => clampWaitSeconds(rule.waitSeconds));

        if (waits.length === 0) {
            visits.onPageAllowed(tabId);
            return false;
        }

        const params = new URLSearchParams({ url: tab.url!, seconds: String(Math.max(...waits)) });
        blockNavigation.leave(tabId, tab.url!, browser.runtime.getURL(`/wait.html?${params}`)).catch(() => {});
        return true;
    };

    // Resolves to true when the tab's page is blocked, null when the check is outdated.
    const blockIfNeeded = async (tab: chrome.tabs.Tab, generation: number): Promise<boolean | null> => {
        const data = await readStoredData();
        if (generation !== trackingGeneration) return null;

        const page = findRules(tab, data);
        if (page && blockIfOverLimit(page, data)) return true;
        if (waitIfNeeded(tab, page, data)) return true;
        if (!page) return false;

        if (activeBlockTimer == null && !countsUnfocusedWindows) {
            activeBlockTimer = setInterval(() => countSecond([page]), 1000);
        }
        showTimeLeft(page, data);
        return false;
    };

    // One second of the "unfocused windows" setting. It looks at the open windows
    // afresh each time, so moving, closing or minimizing one needs no bookkeeping.
    let isCountingOpenWindows = false;

    const countOpenWindows = async () => {
        if (isCountingOpenWindows) return;
        isCountingOpenWindows = true;
        try {
            // Nobody is watching a locked screen. Firefox can't tell, so it keeps counting.
            if (await browser.idle?.queryState(15) === 'locked') return;

            const [tabs, windows, data] = await Promise.all([
                browser.tabs.query({}),
                browser.windows.getAll(),
                readStoredData(),
            ]);
            const minimized = new Set(windows.filter((w) => w.state === 'minimized').map((w) => w.id));

            const pages: LimitedPage[] = [];
            for (const tab of tabs) {
                // A popped-out video keeps playing while its own tab is out of sight.
                const isInUse = tab.audible || (tab.active && !minimized.has(tab.windowId));
                if (!tab.url || !isInUse) continue;
                const page = findRules(tab, data);
                if (page && blockIfOverLimit(page, data)) continue;
                if (waitIfNeeded(tab, page, data)) continue;
                onAllowed(tab);
                if (page) pages.push(page);
                else setBadge(null, tab.id);
            }
            await countSecond(pages);
        } finally {
            isCountingOpenWindows = false;
        }
    };

    const showTimeLeft = (page: LimitedPage, data: StoredData) => {
        const { key: today, weekday: dayOfTheWeek } = currentDay(data);
        const badgeTime = getMostRestrictiveBadgeTime(page.websites, page.groupBudgets, dayOfTheWeek, data.counters ?? [], today);
        // With several windows counting, each one shows its own time.
        setBadge(
            badgeTime === -1 ? "" : timeDisplayFormatBadge(badgeTime, data.settings?.badgeDisplayFormat),
            countsUnfocusedWindows ? page.tab.id : undefined
        );
    };

    // Lowest time-remaining across the websites + all group budgets. -1 = no limit.
    const getMostRestrictiveBadgeTime = (
        blockedWebsites: BlockedWebsiteRecord[],
        groupBudgets: GroupBudgetRecord[],
        dayOfTheWeek: number,
        counters: CounterRecord[],
        today: string
    ): number => {
        let lowestRemaining = Infinity;

        for (const w of blockedWebsites) {
            const allowed = w.timeAllowed[String(dayOfTheWeek)];
            if (allowed === -1) continue;
            const used = totalForTarget(counters, today, 'website_time', w.website);
            lowestRemaining = Math.min(lowestRemaining, allowed - used);
        }

        for (const g of groupBudgets) {
            const allowed = g.timeAllowed[String(dayOfTheWeek)];
            if (allowed === -1) continue;
            const used = totalForTarget(counters, today, 'group_time', g.id);
            lowestRemaining = Math.min(lowestRemaining, allowed - used);
        }

        return lowestRemaining === Infinity ? -1 : lowestRemaining;
    };

    // Adds one second to everything the pages count towards. A website open in two
    // windows still only uses one second per second.
    const countSecond = async (pages: LimitedPage[]) => {
        if (pages.length === 0) return;
        const generation = trackingGeneration;

        // Statistics count real websites; limits count per website or pattern.
        const hostnames = new Set(pages.map((p) => extractHostnameAndDomain(p.tab.url!)!));
        const websites = new Set(pages.flatMap((p) => p.websites.map((w) => w.website)));
        const groupIds = new Set(pages.flatMap((p) => p.groupBudgets.map((g) => g.id)));
        await addSecond([
            ...[...hostnames].map((target) => ({ kind: 'restricted_time' as const, target })),
            ...[...websites].map((target) => ({ kind: 'website_time' as const, target })),
            ...[...groupIds].map((target) => ({ kind: 'group_time' as const, target })),
        ]).catch(() => {});

        // Push to server periodically.
        maybeFlushCounters();

        // Re-read totals for the limit check and badge display.
        const data = await readStoredData();
        // The user has already moved on; the next check takes it from here.
        if (!countsUnfocusedWindows && generation !== trackingGeneration) return;

        for (const page of pages) {
            if (blockIfOverLimit(page, data)) {
                if (activeBlockTimer) { clearInterval(activeBlockTimer); activeBlockTimer = null; }
            } else {
                showTimeLeft(page, data);
            }
        }
    };

    const checkScheduledBlock = (rule: BlockRule, tab: chrome.tabs.Tab, data: StoredData): boolean => {
        // Schedules follow the clock and the calendar, whenever the limits reset.
        const currentTime = new Date();
        const dayOfTheWeek = (currentTime.getDay() + 6) % 7;
        const currentTimestamp = currentTime.getHours() * 60 + currentTime.getMinutes();

        const filtered = rule.scheduledBlockRanges.filter((range) => range.days[dayOfTheWeek] === true);

        return filtered.some((range) => {
            if (isWithinScheduledBlock(range, currentTimestamp)) {
                const currentUrl = extractHostnameAndDomain(tab.url!)!;
                const blockedBy = 'websites' in rule ? "Group Budget (" + currentUrl + ")" : rule.website;
                redirectToUrl(rule, tab, currentUrl, "Scheduled block between " + scheduledBlockDisplay(range) + " on " + blockedBy, data);
                return true;
            }
            return false;
        });
    };

    function isWithinScheduledBlock(range: { start: number; end: number }, currentTimestamp: number) {
        if (range.end < range.start) {
            return currentTimestamp >= range.start || currentTimestamp < range.end;
        }
        return currentTimestamp >= range.start && currentTimestamp < range.end;
    }

    // Sends the tab to the redirect of the rule that blocked it. `countedAs` is the
    // name the attempt gets in the statistics.
    const redirectToUrl = async (rule: BlockRule, tab: chrome.tabs.Tab, countedAs: string, redirectReason: string, { settings, user }: StoredData) => {
        const url = rule.redirectUrl;
        let target = url;
        if (url !== "" && !/^https?:\/\//i.test(url)) {
            target = 'https://' + url;
        }
        // A wide pattern can cover its own redirect, which would redirect forever.
        const ruleWebsites = 'websites' in rule ? rule.websites : [rule.website];
        const redirectsToItself = ruleWebsites.some((w) => isPattern(w) && matchesWebsite(w, target))
            && !('allowedPaths' in rule && isAllowedPage(rule.allowedPaths, target, true));
        let cover: (() => Promise<OverlayResult>) | undefined;
        if (url === "" || redirectsToItself) {
            target = browser.runtime.getURL(`/inspiration.html?reason=${encodeURIComponent(redirectReason)}`);

            // Plus option: the block screen goes on top of the page instead.
            if (settings?.blockWithOverlay === true && user?.extensionsPlus === true && await hasOverlayPermission()) {
                if (overlays.isCovered(tab)) return;
                cover = () => overlays.cover(tab, redirectReason);
            }
        }

        // Only count real attempts, not blocked pages passed over on the way back.
        const result = await blockNavigation.leave(tab.id!, tab.url!, target, cover).catch(() => "ignored");
        if (result === "covered") setBadge("", countsUnfocusedWindows ? tab.id : undefined);
        if (result !== "redirected" && result !== "covered") return;

        incrementCounter('blocked_count', countedAs)
            .then(() => syncCountersBg().catch(() => {}))
            .catch(() => {});
    };

    // With a tab id the text only shows on that tab, and null clears it again.
    const setBadge = (text: string | null, tabId?: number) => {
        const action = import.meta.env.BROWSER === 'firefox' ? browser.browserAction : browser.action;
        action.setBadgeBackgroundColor({ color: "#ae0f0f" });
        // The tab may have closed in the meantime.
        Promise.resolve(action.setBadgeText({ text: text as string, tabId })).catch(() => {});
    };
});
