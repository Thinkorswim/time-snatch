import { useEffect, useRef, useState } from "react";
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { Info } from "lucide-react";
import { PlusBadge } from '@/components/custom/PlusBadge';
import { t, useLocale } from "@/lib/i18n";

interface ResetTimeFieldProps {
    minutes: number;
    hasPlus: boolean;
    onChange: (minutes: number) => void;
    onUpgrade: () => void;
}

const toTime = (minutes: number) =>
    `${Math.floor(minutes / 60)}`.padStart(2, '0') + ':' + `${minutes % 60}`.padStart(2, '0');

export const ResetTimeField: React.FC<ResetTimeFieldProps> = ({ minutes, hasPlus, onChange, onUpgrade }) => {
    useLocale();
    const [value, setValue] = useState(toTime(minutes));
    const saveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

    useEffect(() => setValue(toTime(minutes)), [minutes]);

    const save = (time: string) => {
        clearTimeout(saveTimer.current);
        // Shows the saved time again, until the new one really is saved.
        setValue(toTime(minutes));
        const [hours, mins] = time.split(':').map(Number);
        if (time === '' || time === toTime(minutes)) return;
        onChange(hours * 60 + mins);
    };

    const handleChange = (time: string) => {
        setValue(time);
        // Every digit counts as a change, so this waits until the time is complete.
        clearTimeout(saveTimer.current);
        if (time !== '') saveTimer.current = setTimeout(() => save(time), 1500);
    };

    return (
        <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3">
            <div className="flex items-center">
                <Label htmlFor="resetTime" className='text-base'>{t('options.settings.resetTime')}</Label>
                <PlusBadge />
                <TooltipProvider>
                    <Tooltip delayDuration={0}>
                        <TooltipTrigger asChild>
                            <button className="flex items-center justify-center ml-2 rounded-full">
                                <Info className="w-4 h-4 text-chart-5" />
                            </button>
                        </TooltipTrigger>
                        <TooltipContent className="bg-primary text-foreground p-2 rounded max-w-[min(20rem,90vw)]">
                            {t('options.settings.resetTimeTooltip')}
                        </TooltipContent>
                    </Tooltip>
                </TooltipProvider>
            </div>
            <Input
                id="resetTime"
                type="time"
                // Chrome and Edge draw the clock in black by default.
                className="w-auto h-[38px] bg-background [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:[filter:invert(0.5)_sepia(1)_saturate(1.8)]"
                value={hasPlus ? value : '00:00'}
                readOnly={!hasPlus}
                onClick={hasPlus ? undefined : onUpgrade}
                onChange={(e) => handleChange(e.target.value)}
                onBlur={(e) => { if (hasPlus) save(e.target.value); }}
                onKeyDown={(e) => { if (hasPlus && e.key === 'Enter') save(e.currentTarget.value); }}
            />
        </div>
    );
};
