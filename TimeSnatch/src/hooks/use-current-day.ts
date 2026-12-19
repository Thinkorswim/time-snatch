import { useEffect, useState } from "react";
import { currentDay, type CurrentDay, type DaySettings } from "@/lib/day";

// The current day for limits and statistics. Moves on by itself at the reset time.
export const useCurrentDay = (): CurrentDay => {
  const [day, setDay] = useState(() => currentDay({}));

  useEffect(() => {
    const update = async () => {
      const next = currentDay((await browser.storage.local.get(["settings", "user"])) as DaySettings);
      setDay((previous) => (previous.key === next.key ? previous : next));
    };
    const onChange = (changes: Record<string, unknown>, area: string) => {
      if (area === "local" && (changes.settings || changes.user)) void update();
    };

    void update();
    const timer = setInterval(update, 10_000);
    browser.storage.onChanged.addListener(onChange);
    return () => {
      clearInterval(timer);
      browser.storage.onChanged.removeListener(onChange);
    };
  }, []);

  return day;
};
