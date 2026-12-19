import { timeDisplayFormatBadge, extractHostnameAndDomain, scheduledBlockDisplay } from "@/lib/utils";
import {
    syncIfNeeded,
    syncCountersBg,
    type BlockedWebsiteRecord,
    type GroupBudgetRecord,
    type CounterRecord,
} from "@/lib/sync";
import { incrementCounter, totalForTarget, todayDateStr } from "@/lib/counters";
import { runLocalMigration, seedFreshInstall } from "@/lib/migrate";
import { createBlockNavigation } from "@/lib/blockNavigation";
import { isAllowedPage, isPattern, matchesWebsite, websiteApplies } from "@/lib/patterns";
import type { BadgeDisplayFormat } from "@/models/BadgeDisplayFormat";

const COUNTER_FLUSH_INTERVAL = 30 * 1000;

type BlockRule = BlockedWebsiteRecord | GroupBudgetRecord;

export default defineBackground(() => {
    // Run the one-shot migration / fresh-install seed before anything else touches storage. Idempotent.
    runLocalMigration()
        .then(seedFreshInstall)
        .catch((err) => console.error('[TimeSnatch] storage init failed:', err));

    browser.runtime.onInstalled.addListener(async (object) => {
        if (object.reason === 'install') {
            browser.runtime.openOptionsPage();
        }
        await runLocalMigration().catch(() => {});
        await seedFreshInstall().catch(() => {});
    });

    if (browser.windows) {
        setInterval(() => {
            browser.windows.getCurrent().then((window) => {
                if (!window.focused) {
                    pauseTimer();
                }
            });
        }, 1000);
    }

    let activeBlockTimer: NodeJS.Timeout | null = null;
    const blockNavigation = createBlockNavigation();

    browser.tabs.onUpdated.addListener((tabId, changedInfo, tab) => {
        const mayStepOver = changedInfo.url ? blockNavigation.onUrlChange(tabId, changedInfo.url) : false;
        if (tab.active && tab.url) {
            stopCurrentBlocking();
            // No delay when going back, so the blocked page barely flashes up.
            debounceCheckUrlBlockStatus(tab, mayStepOver ? 0 : 200);
        }
    });

    browser.tabs.onRemoved.addListener((tabId) => blockNavigation.onRemoved(tabId));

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
        if (blocked === false) blockNavigation.onAllowed(tab.id!, tab.url!);
    };

    // Resolves to true when the tab's page is blocked, null when the check is outdated.
    const blockIfNeeded = async (tab: chrome.tabs.Tab, generation: number): Promise<boolean | null> => {
        const data = (await browser.storage.local.get(['blockedWebsites', 'groupBudgets', 'counters', 'settings', 'user'])) as {
            blockedWebsites?: BlockedWebsiteRecord[];
            groupBudgets?: GroupBudgetRecord[];
            counters?: CounterRecord[];
            settings?: { badgeDisplayFormat?: BadgeDisplayFormat };
            user?: { extensionsPlus?: boolean };
        };
        if (generation !== trackingGeneration) return null;

        const counters = data.counters ?? [];
        const badgeFormat = data.settings?.badgeDisplayFormat;
        const hasPlus = data.user?.extensionsPlus === true;

        const currentTabUrl = extractHostnameAndDomain(tab.url!);
        if (!currentTabUrl) return false;

        const today = todayDateStr();
        // Day-of-week: Monday=0 ... Sunday=6 (matches existing `timeAllowed` keys).
        const dayOfTheWeek = (new Date().getDay() + 6) % 7;

        // A page can match its plain website and any number of patterns at once.
        const matchingWebsites = (data.blockedWebsites ?? []).filter((w) =>
            !w.deletedAt && websiteApplies(w.website, tab.url!, hasPlus)
        );
        const plainWebsite = matchingWebsites.find((w) => !isPattern(w.website));

        // An exception wins over every other rule.
        if (matchingWebsites.some((w) => isAllowedPage(w.allowedPaths, tab.url!, hasPlus))) return false;

        // Incognito guard.
        const websites = matchingWebsites.filter((w) => !(w.blockIncognito === false && tab.incognito));

        // A website that is off in incognito is also left out of its group budgets there.
        const skipGroupBudgets = plainWebsite?.blockIncognito === false && tab.incognito;
        const relevantGroupBudgets = skipGroupBudgets ? [] : (data.groupBudgets ?? []).filter((g) =>
            !g.deletedAt &&
            Array.isArray(g.websites) &&
            g.websites.some((w) => websiteApplies(w, tab.url!, hasPlus)) &&
            !(g.blockIncognito === false && tab.incognito)
        );

        if (websites.length === 0 && relevantGroupBudgets.length === 0) return false;

        for (const blockedWebsite of websites) {
            // Scheduled blocks override time limits.
            if (checkScheduledBlock(blockedWebsite, tab)) {
                return true;
            }

            // -1 means "unlimited today" for this website.
            const websiteAllowed = blockedWebsite.timeAllowed[String(dayOfTheWeek)];
            if (websiteAllowed === -1) continue;

            // True total = sum across all this user's devices for today.
            const websiteUsed = totalForTarget(counters, today, 'website_time', blockedWebsite.website);
            if (websiteUsed >= websiteAllowed) {
                redirectToUrl(blockedWebsite, tab, currentTabUrl, "Time limit reached on " + blockedWebsite.website);
                return true;
            }
        }

        for (const groupBudget of relevantGroupBudgets) {
            const groupAllowed = groupBudget.timeAllowed[String(dayOfTheWeek)];
            if (groupAllowed === -1) continue;
            if (checkScheduledBlock(groupBudget, tab)) {
                return true;
            }
            const groupUsed = totalForTarget(counters, today, 'group_time', groupBudget.id);
            if (groupUsed >= groupAllowed) {
                redirectToUrl(groupBudget, tab, "Group Budget", "Time limit reached on Group Budget (" + currentTabUrl + ")");
                return true;
            }
        }

        if (activeBlockTimer == null) {
            activeBlockTimer = setInterval(() => updateTime(websites, relevantGroupBudgets, tab), 1000);
        }

        const badgeTime = getMostRestrictiveBadgeTime(websites, relevantGroupBudgets, dayOfTheWeek, counters, today);
        setBadge(badgeTime === -1 ? "" : timeDisplayFormatBadge(badgeTime, badgeFormat));

        return false;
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

    const updateTime = async (
        blockedWebsites: BlockedWebsiteRecord[],
        groupBudgets: GroupBudgetRecord[],
        tab: chrome.tabs.Tab
    ) => {
        const generation = trackingGeneration;
        const dayOfTheWeek = (new Date().getDay() + 6) % 7;
        const today = todayDateStr();
        const currentUrl = extractHostnameAndDomain(tab.url!)!;

        // Statistics count real websites; limits count per website or pattern.
        const writes = [incrementCounter('restricted_time', currentUrl).catch(() => {})];
        for (const w of blockedWebsites) {
            writes.push(incrementCounter('website_time', w.website).catch(() => {}));
        }
        for (const g of groupBudgets) {
            writes.push(incrementCounter('group_time', g.id).catch(() => {}));
        }
        await Promise.all(writes);

        // Push to server periodically.
        maybeFlushCounters();

        // Re-read totals for the limit check and badge display.
        const { counters = [], settings } = (await browser.storage.local.get(['counters', 'settings'])) as {
            counters?: CounterRecord[];
            settings?: { badgeDisplayFormat?: BadgeDisplayFormat };
        };
        // The user has already moved on; the next check takes it from here.
        if (generation !== trackingGeneration) return;

        for (const w of blockedWebsites) {
            const allowed = w.timeAllowed[String(dayOfTheWeek)];
            if (allowed === -1) continue;
            const used = totalForTarget(counters, today, 'website_time', w.website);
            if (used >= allowed) {
                if (activeBlockTimer) { clearInterval(activeBlockTimer); activeBlockTimer = null; }
                redirectToUrl(w, tab, currentUrl, "Time limit reached on " + w.website);
                return;
            }
        }

        for (const g of groupBudgets) {
            const allowed = g.timeAllowed[String(dayOfTheWeek)];
            if (allowed === -1) continue;
            const used = totalForTarget(counters, today, 'group_time', g.id);
            if (used >= allowed) {
                if (activeBlockTimer) { clearInterval(activeBlockTimer); activeBlockTimer = null; }
                redirectToUrl(g, tab, "Group Budget", "Time limit reached on Group Budget (" + currentUrl + ")");
                return;
            }
        }

        const badgeTime = getMostRestrictiveBadgeTime(blockedWebsites, groupBudgets, dayOfTheWeek, counters, today);
        setBadge(badgeTime === -1 ? "" : timeDisplayFormatBadge(badgeTime, settings?.badgeDisplayFormat));
    };

    const checkScheduledBlock = (rule: BlockRule, tab: chrome.tabs.Tab): boolean => {
        const currentTime = new Date();
        const dayOfTheWeek = (currentTime.getDay() + 6) % 7;
        const currentTimestamp = currentTime.getHours() * 60 + currentTime.getMinutes();

        const filtered = rule.scheduledBlockRanges.filter((range) => range.days[dayOfTheWeek] === true);

        return filtered.some((range) => {
            if (isWithinScheduledBlock(range, currentTimestamp)) {
                const currentUrl = extractHostnameAndDomain(tab.url!)!;
                const blockedBy = 'websites' in rule ? "Group Budget (" + currentUrl + ")" : rule.website;
                redirectToUrl(rule, tab, currentUrl, "Scheduled block between " + scheduledBlockDisplay(range) + " on " + blockedBy);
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
    const redirectToUrl = async (rule: BlockRule, tab: chrome.tabs.Tab, countedAs: string, redirectReason: string) => {
        const url = rule.redirectUrl;
        let target = url;
        if (url !== "" && !url.includes("https://") && !url.includes("http://")) {
            target = 'https://' + url;
        }
        // A wide pattern can cover its own redirect, which would redirect forever.
        const ruleWebsites = 'websites' in rule ? rule.websites : [rule.website];
        const redirectsToItself = ruleWebsites.some((w) => isPattern(w) && matchesWebsite(w, target))
            && !('allowedPaths' in rule && isAllowedPage(rule.allowedPaths, target, true));
        if (url === "" || redirectsToItself) {
            target = browser.runtime.getURL(`/inspiration.html?reason=${encodeURIComponent(redirectReason)}`);
        }

        // Only count real attempts, not blocked pages passed over on the way back.
        const result = await blockNavigation.leave(tab.id!, tab.url!, target).catch(() => "ignored");
        if (result !== "redirected") return;

        incrementCounter('blocked_count', countedAs)
            .then(() => syncCountersBg().catch(() => {}))
            .catch(() => {});
    };

    const setBadge = (text: string) => {
        if (import.meta.env.BROWSER === 'firefox') {
            browser.browserAction.setBadgeBackgroundColor({ color: "#ae0f0f" });
            browser.browserAction.setBadgeText({ text });
        } else {
            browser.action.setBadgeBackgroundColor({ color: "#ae0f0f" });
            browser.action.setBadgeText({ text });
        }
    };
});
