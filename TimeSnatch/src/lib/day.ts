// Which day it is for time limits and statistics. Days start at midnight, or with
// Plus at any other time.

export interface ResetTime {
  // Minutes after midnight.
  minutes: number;
  // A change only counts from the next day, so moving the reset time never hands out
  // fresh time early. Until `from` (a timestamp) the day still follows `previous`.
  previous: number;
  from: number;
}

export interface DaySettings {
  settings?: { resetTime?: ResetTime | null };
  user?: { extensionsPlus?: boolean };
}

export interface CurrentDay {
  date: Date;
  // The day counters are stored under, like 2026-12-19.
  key: string;
  // Monday = 0 ... Sunday = 6, like the keys of `timeAllowed`.
  weekday: number;
}

const MINUTES_PER_DAY = 24 * 60;

const toMinutes = (value: unknown): number =>
  Number.isInteger(value) && (value as number) >= 0 && (value as number) < MINUTES_PER_DAY
    ? (value as number)
    : 0;

const activeResetMinutes = ({ settings, user }: DaySettings, now: Date): number => {
  const resetTime = settings?.resetTime;
  if (!resetTime || user?.extensionsPlus !== true) return 0;
  return toMinutes(now.getTime() < resetTime.from ? resetTime.previous : resetTime.minutes);
};

// A real moment, not a clock reading, which can repeat or be skipped when the clocks change.
const resetOn = (now: Date, minutes: number, daysLater = 0): Date =>
  new Date(now.getFullYear(), now.getMonth(), now.getDate() + daysLater, 0, minutes);

export const currentDay = (data: DaySettings, now = new Date()): CurrentDay => {
  const reset = activeResetMinutes(data, now);
  const hasReset = now >= resetOn(now, reset);

  // Noon, so that clock changes can't move it to another day.
  const date = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
  if (reset <= MINUTES_PER_DAY / 2) {
    // Still the night of the day before.
    if (!hasReset) date.setDate(date.getDate() - 1);
  } else if (hasReset) {
    // With a reset in the evening, most of the new day is tomorrow.
    date.setDate(date.getDate() + 1);
  }

  return {
    date,
    key: date.toLocaleDateString("en-CA").slice(0, 10),
    weekday: (date.getDay() + 6) % 7,
  };
};

export const changeResetTime = (data: DaySettings, minutes: number, now = new Date()): ResetTime => {
  const previous = activeResetMinutes(data, now);
  const resetToday = resetOn(now, previous);
  const endOfDay = now < resetToday ? resetToday : resetOn(now, previous, 1);
  return { minutes: toMinutes(minutes), previous, from: endOfDay.getTime() };
};
