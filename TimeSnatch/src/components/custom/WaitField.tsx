import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { Info } from "lucide-react";
import { PlusBadge } from '@/components/custom/PlusBadge';
import { MAX_WAIT_SECONDS } from '@/lib/waits';
import { t, useLocale } from "@/lib/i18n";

interface WaitFieldProps {
    enabled: boolean;
    onEnabledChange: (enabled: boolean) => void;
    seconds: string;
    onSecondsChange: (seconds: string) => void;
}

export const WaitField: React.FC<WaitFieldProps> = ({ enabled, onEnabledChange, seconds, onSecondsChange }) => {
    useLocale();

    return (
        <div className="mt-5">
            <div className="flex items-center">
                <div className="flex items-center justify-between w-full max-w-[250px]" >
                    <div className="flex items-center" >
                        <Label htmlFor="wait-enabled"> {t('form.waitBeforeOpening')} </Label>
                        <TooltipProvider>
                            <Tooltip delayDuration={0}>
                                <TooltipTrigger asChild >
                                    <button type="button" className="flex items-center justify-center ml-2 rounded-full" >
                                        <Info className="w-4 h-4 text-chart-5" />
                                    </button>
                                </TooltipTrigger>
                                <TooltipContent className="bg-primary text-foreground p-2 rounded max-w-[min(20rem,90vw)]" >
                                    {t('form.waitTooltip')}
                                </TooltipContent>
                            </Tooltip>
                        </TooltipProvider>
                    </div>
                    <Switch
                        className="ml-2"
                        id="wait-enabled"
                        checked={enabled}
                        onCheckedChange={onEnabledChange}
                    />
                </div>
                <PlusBadge />
            </div>
            {enabled && (
                <div className="mt-2 flex items-center text-sm">
                    <Input
                        className="w-20 mr-2"
                        id="wait-seconds"
                        type="number"
                        min={1}
                        max={MAX_WAIT_SECONDS}
                        value={seconds}
                        onChange={(e) => onSecondsChange(e.target.value)}
                    />
                    <Label htmlFor="wait-seconds" className="font-normal">{t('form.waitSeconds')}</Label>
                </div>
            )}
        </div>
    );
};
