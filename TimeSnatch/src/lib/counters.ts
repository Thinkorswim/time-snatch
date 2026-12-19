import type { CounterRecord, CounterKind } from "@/lib/sync";
import { getDeviceId, syncCountersBg } from "@/lib/sync";

export const todayDateStr = (): string =>
  new Date().toLocaleDateString("en-CA").slice(0, 10);

const counterKey = (deviceId: string, day: string, kind: string, target: string): string =>
  `${deviceId}::${day}::${kind}::${target}`;


let writeLock: Promise<void> = Promise.resolve();

export const incrementCounter = (
  kind: CounterKind,
  target: string,
  delta: number = 1
): Promise<void> => {
  const next = writeLock.then(async () => {
    const deviceId = await getDeviceId();
    const day = todayDateStr();

    const { counters = [] } = (await browser.storage.local.get("counters")) as {
      counters?: CounterRecord[];
    };

    const key = counterKey(deviceId, day, kind, target);
    const idx = counters.findIndex(
      (c) => counterKey(c.deviceId, c.day, c.kind, c.target) === key
    );

    let updated: CounterRecord[];
    if (idx === -1) {
      updated = [
        ...counters,
        { deviceId, day, kind, target, value: delta, syncedAt: null },
      ];
    } else {
      const incremented = { ...counters[idx], value: counters[idx].value + delta, syncedAt: null };
      updated = counters.slice();
      updated[idx] = incremented;
    }

    await browser.storage.local.set({ counters: updated });
  });

  // Swallow errors in the chain so a single failure doesn't poison subsequent calls.
  writeLock = next.catch(() => {});
  return next;
};

// A target can be open in several places at once. In Chrome and Edge private
// windows even run their own copy of the background, which shares nothing but
// storage. So each target remembers up to when its time has been counted, and
// time before that is never counted again.
//
// Returns the new mark, or null when this second has already been counted.
export const claimSecond = (countedUntil: number | undefined, now: number): number | null => {
  // A mark far ahead means the clock was set back.
  if (countedUntil === undefined || countedUntil > now + 1000) return now;
  // Ticks from different places don't line up, so half a second decides.
  if (now - countedUntil < 500) return null;
  return Math.max(countedUntil + 1000, now);
};

// Counts one second towards each target, at most once per second of real time.
export const addSecond = (
  targets: Array<{ kind: CounterKind; target: string }>
): Promise<void> => {
  const next = writeLock.then(async () => {
    const deviceId = await getDeviceId();
    const day = todayDateStr();
    const now = Date.now();

    const { counters = [], countedUntil = {} } = (await browser.storage.local.get([
      "counters",
      "countedUntil",
    ])) as { counters?: CounterRecord[]; countedUntil?: Record<string, number> };

    const marks = Object.fromEntries(
      Object.entries(countedUntil).filter(([, until]) => Math.abs(now - until) < 5000)
    );
    const updated = counters.slice();
    let changed = false;

    for (const { kind, target } of targets) {
      const mark = `${kind}::${target}`;
      const claimed = claimSecond(marks[mark], now);
      if (claimed === null) continue;
      marks[mark] = claimed;
      changed = true;

      const key = counterKey(deviceId, day, kind, target);
      const idx = updated.findIndex((c) => counterKey(c.deviceId, c.day, c.kind, c.target) === key);
      if (idx === -1) updated.push({ deviceId, day, kind, target, value: 1, syncedAt: null });
      else updated[idx] = { ...updated[idx], value: updated[idx].value + 1, syncedAt: null };
    }

    // Saved together, so two writers that overlap still add only one second.
    if (changed) await browser.storage.local.set({ counters: updated, countedUntil: marks });
  });

  writeLock = next.catch(() => {});
  return next;
};

// Sum across all deviceIds for (day, kind, target). The "true total".
export const totalForTarget = (
  counters: CounterRecord[],
  day: string,
  kind: CounterKind,
  target: string
): number => {
  let total = 0;
  for (const c of counters) {
    if (c.day === day && c.kind === kind && c.target === target) {
      total += c.value;
    }
  }
  return total;
};

// Sum across all deviceIds for (day, kind), grouped by target. Used by charts
// and the Options stats view.
export const totalsForKind = (
  counters: CounterRecord[],
  day: string,
  kind: CounterKind
): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const c of counters) {
    if (c.day === day && c.kind === kind) {
      out[c.target] = (out[c.target] || 0) + c.value;
    }
  }
  return out;
};

// Sum across all deviceIds for a kind, grouped by day. Each day -> { target -> value }.
export const totalsByDayForKind = (
  counters: CounterRecord[],
  kind: CounterKind
): Record<string, Record<string, number>> => {
  const out: Record<string, Record<string, number>> = {};
  for (const c of counters) {
    if (c.kind !== kind) continue;
    if (!out[c.day]) out[c.day] = {};
    out[c.day][c.target] = (out[c.day][c.target] || 0) + c.value;
  }
  return out;
};

// Read-and-aggregate convenience for the background tick: returns the current
// total for (today, kind, target) including this device's freshest local value.
export const totalForTargetToday = async (
  kind: CounterKind,
  target: string
): Promise<number> => {
  const { counters = [] } = (await browser.storage.local.get("counters")) as {
    counters?: CounterRecord[];
  };
  return totalForTarget(counters, todayDateStr(), kind, target);
};

// Trigger a background sync soon. Cheap to call repeatedly (the bg wrapper
// dedupes via the in-flight promise).
export const flushCounters = (): void => {
  syncCountersBg();
};
