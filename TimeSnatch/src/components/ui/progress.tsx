import * as React from "react"
import * as ProgressPrimitive from "@radix-ui/react-progress"

import { cn, timeDisplayFormat } from "@/lib/utils"
import { t, useLocale } from "@/lib/i18n"
import type { BlockedWebsiteRecord } from "@/lib/sync"

const Progress = React.forwardRef<
  React.ElementRef<typeof ProgressPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof ProgressPrimitive.Root> & {
    blockedWebsite: BlockedWebsiteRecord | null;
    usedToday: number;
    paused?: boolean;
  }
>(({ className, blockedWebsite, usedToday, paused = false, ...props }, ref) => {
  useLocale();

  const dayOfTheWeek = (new Date().getDay() + 6) % 7;

  const progressPercentage = React.useMemo(() => {
    if (!blockedWebsite) return 0;
    const allowed = blockedWebsite.timeAllowed[String(dayOfTheWeek)];
    if (allowed === -1) return 0;
    if (usedToday >= allowed) return 100;
    return 100 - (Math.abs(allowed - usedToday) / allowed) * 100;
  }, [blockedWebsite, dayOfTheWeek, usedToday]);

  const allowed = blockedWebsite?.timeAllowed[String(dayOfTheWeek)];

  return (
    <ProgressPrimitive.Root
      ref={ref}
      className={cn(
        "relative h-10 w-full overflow-hidden rounded-full bg-primary/20",
        className
      )}
      {...props}
    >
      {blockedWebsite ? (
        <>
          <ProgressPrimitive.Indicator
            className="h-full w-full flex-1 bg-primary transition-all"
            style={{ transform: `translateX(-${100 - (paused ? 0 : progressPercentage)}%)` }}
          />
          <div className="absolute inset-0 flex items-center justify-between px-4 text-sm font-normal text-muted-foreground">
            <div className="truncate mr-2">{blockedWebsite.website}</div>
            {paused ? (
              <div>{t("common.paused")}</div>
            ) : allowed === -1 ? (
              <div>{t("common.dayOff")}</div>
            ) : (
              <div>{timeDisplayFormat((allowed ?? 0) - usedToday)}</div>
            )}
          </div>
        </>
      ) : (
        <div className="absolute inset-0 flex items-center justify-between ">
          <div>{t("progress.loading")}</div>
        </div>
      )}
    </ProgressPrimitive.Root>
  )
});

Progress.displayName = ProgressPrimitive.Root.displayName

export { Progress }
