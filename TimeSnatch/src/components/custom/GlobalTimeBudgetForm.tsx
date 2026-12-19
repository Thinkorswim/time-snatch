import { useState, useEffect, useRef, } from 'react';
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { Check, Info, Plus, X } from "lucide-react";
import { Button } from '@/components/ui/button';
import { validateURL, timeDisplayFormat, numberToDay } from '@/lib/utils';
import { WaitField } from '@/components/custom/WaitField';
import { DEFAULT_WAIT_SECONDS, clampWaitSeconds } from '@/lib/waits';
import { WebsiteSubmitButton } from '@/components/custom/WebsiteField';
import { t, useLocale, weekdaysShort } from "@/lib/i18n";
import { RoundSlider, ISettingsPointer } from 'mz-react-round-slider';
import { syncGroupBudgetsBg, type GroupBudgetRecord } from '@/lib/sync';
import { useIsMobile } from '@/hooks/use-mobile';

interface GlobalTimeBudgetFormProps {
    callback?: () => void;
    existingBudget: GroupBudgetRecord;
    hasPlus: boolean;
    onUpgrade: () => void;
}

export const GlobalTimeBudgetForm: React.FC<GlobalTimeBudgetFormProps> = ({ callback, existingBudget, hasPlus, onUpgrade }) => {
    useLocale();
    const isMobile = useIsMobile();
    const dayShort = weekdaysShort();
    // Local alias to avoid renaming every reference below.
    const globalTimeBudgetProp: GroupBudgetRecord = existingBudget;

    const [name, setName] = useState(globalTimeBudgetProp.name || '');
    const [isIncognitoEnabled, setIsIncognitoEnabled] = useState(globalTimeBudgetProp.blockIncognito);

    const [isRedirectEnabled, setIsRedirectEnabled] = useState(globalTimeBudgetProp.redirectUrl !== "");
    const [redirectValue, setRedirectValue] = useState(globalTimeBudgetProp.redirectUrl);
    const [isValidRedirect, setIsValidRedirect] = useState(true);

    const [isWaitEnabled, setIsWaitEnabled] = useState(!!globalTimeBudgetProp.waitSeconds);
    const [waitValue, setWaitValue] = useState(String(globalTimeBudgetProp.waitSeconds || DEFAULT_WAIT_SECONDS));
    const waitSeconds = isWaitEnabled ? clampWaitSeconds(waitValue) : 0;
    const needsPlus = !hasPlus && waitSeconds > 0 && waitSeconds !== globalTimeBudgetProp.waitSeconds;

    const [isScheduleEnabled, setIsScheduleEnabled] = useState(globalTimeBudgetProp.scheduledBlockRanges.length > 0);

    const [primaryColor, setPrimaryColor] = useState('');
    const [secondaryColor, setSecondaryColor] = useState('');

    const [pathRadius, setPathRadius] = useState<number>(0);
    const parentRef = useRef<HTMLDivElement | null>(null);

    const redirectInputRef = useRef<HTMLInputElement | null>(null);

    const [isVariableScheduleEnabled, setIsVariableScheduleEnabled] = useState(globalTimeBudgetProp.variableSchedule);
    const [selectedDay, setSelectedDay] = useState<number>(0);
    const [timeAllowed, setTimeAllowed] = useState<{ [key: string]: number; }>(globalTimeBudgetProp.timeAllowed);

    const [timeAllowedMinutes, setTimeAllowedMinutes] = useState<ISettingsPointer[]>([
        {
            value: Math.floor(globalTimeBudgetProp.timeAllowed[selectedDay] % 3600 / 60),
            radius: 12,
            bgColor: "#fff",
            bgColorSelected: '#eee',
        }
    ]);


    const [timeAllowedHours, setTimeAllowedHours] = useState<ISettingsPointer[]>([
        {
            value: Math.floor(globalTimeBudgetProp.timeAllowed[selectedDay] / 3600),
            radius: 12,
            bgColor: "#fff",
            bgColorSelected: '#eee',
        }
    ]);

    const [scheduleTimesArray, setScheduleTimesArray] = useState<ISettingsPointer[][]>(
        isScheduleEnabled && globalTimeBudgetProp.scheduledBlockRanges.length
            ? globalTimeBudgetProp.scheduledBlockRanges.map(range => ([
                { value: range.start - 360, radius: 12, bgColor: "#fff", bgColorSelected: '#eee' },
                { value: range.end - 360, radius: 12, bgColor: "#fff", bgColorSelected: '#eee' },
            ]))
            : [[
                { value: 180, radius: 12, bgColor: "#fff", bgColorSelected: '#eee' },
                { value: 660, radius: 12, bgColor: "#fff", bgColorSelected: '#eee' },
            ]]
    );

    const [scheduleDaysArray, setScheduleDaysArray] = useState<boolean[][]>(
        globalTimeBudgetProp.scheduledBlockRanges.length > 0
            ? globalTimeBudgetProp.scheduledBlockRanges.map(range => range.days)
            : [[true, true, true, true, true, true, true]]
    );

    const handleVariableScheduleEnabledChange = (checked: boolean) => {
        if (!checked) {
            setSelectedDay(0);

            setTimeAllowedMinutes([
                {
                    value: Math.floor(timeAllowed[0] % 3600 / 60),
                    radius: 12,
                    bgColor: "#fff",
                    bgColorSelected: '#eee',
                }
            ]);
            setTimeAllowedHours([
                {
                    value: Math.floor(timeAllowed[0] / 3600),
                    radius: 12,
                    bgColor: "#fff",
                    bgColorSelected: '#eee',
                }
            ]);
            setTimeAllowed(
                {
                    0: timeAllowed[0],
                    1: timeAllowed[0],
                    2: timeAllowed[0],
                    3: timeAllowed[0],
                    4: timeAllowed[0],
                    5: timeAllowed[0],
                    6: timeAllowed[0]
                }
            );
        }

        setIsVariableScheduleEnabled(checked);
    };


    const handleMinutesChange = (value: ISettingsPointer[]) => {
        if (isVariableScheduleEnabled) {
            const currentTimeAllowed = timeAllowed[selectedDay]
            const newTimeAllowed = { ...timeAllowed };
            newTimeAllowed[selectedDay] = value[0].value as number * 60 + (currentTimeAllowed - currentTimeAllowed % 3600);
            setTimeAllowed(newTimeAllowed);
        } else {
            const currentTimeAllowed = timeAllowed[selectedDay]
            const newTimeAllowed = { ...timeAllowed };
            for (let day = 0; day < 7; day++) {
                newTimeAllowed[day] = value[0].value as number * 60 + (currentTimeAllowed - currentTimeAllowed % 3600);
            }
            setTimeAllowed(newTimeAllowed);
        }

        setTimeAllowedMinutes(value);
    };

    const handleHoursChange = (value: ISettingsPointer[]) => {
        if (isVariableScheduleEnabled) {
            const currentTimeAllowed = timeAllowed[selectedDay]
            const newTimeAllowed = { ...timeAllowed };
            newTimeAllowed[selectedDay] = (value[0].value as number * 3600) + (currentTimeAllowed % 3600);
            setTimeAllowed(newTimeAllowed);
        }
        else {
            const currentTimeAllowed = timeAllowed[selectedDay]
            const newTimeAllowed = { ...timeAllowed };
            for (let day = 0; day < 7; day++) {
                newTimeAllowed[day] = (value[0].value as number * 3600) + (currentTimeAllowed % 3600);
            }
            setTimeAllowed(newTimeAllowed);
        }
        setTimeAllowedHours(value);
    }

    const handleVariableDayDisabled = (disable: boolean) => {
        if (disable) {
            const newTimeAllowed = { ...timeAllowed };
            newTimeAllowed[selectedDay] = -1;
            setTimeAllowed(newTimeAllowed);
        } else {
            const newTimeAllowed = { ...timeAllowed };
            newTimeAllowed[selectedDay] = 300;
            setTimeAllowed(newTimeAllowed);
            setTimeAllowedMinutes([
                {
                    value: Math.floor(300 % 3600 / 60),
                    radius: 12,
                    bgColor: "#fff",
                    bgColorSelected: '#eee',
                }
            ]);
            setTimeAllowedHours([
                {
                    value: Math.floor(300 / 3600),
                    radius: 12,
                    bgColor: "#fff",
                    bgColorSelected: '#eee',
                }
            ]);
        }
    };


    // Handle resizing of the circular sliders
    useEffect(() => {
        if (timeAllowed[selectedDay] === -1) return; // Skip if day is "Day Off"
        const updatePathRadius = () => {
            if (parentRef.current) {
                const parentWidth = parentRef.current.offsetWidth;
                setPathRadius((parentWidth - 20) / 2);
            }
        };
        updatePathRadius();
        window.addEventListener('resize', updatePathRadius);
        return () => {
            window.removeEventListener('resize', updatePathRadius);
        };
    }, [selectedDay, timeAllowed[selectedDay]]);

    // Get the colors from CSS variables
    useEffect(() => {
        const root = document.documentElement;
        const primary = getComputedStyle(root).getPropertyValue('--primary').trim().split(' ');
        setPrimaryColor("hsl(" + primary[0] + "," + primary[1] + "," + primary[2] + ")");

        const secondary = getComputedStyle(root).getPropertyValue('--background').trim().split(' ');
        setSecondaryColor("hsl(" + secondary[0] + "," + secondary[1] + "," + secondary[2] + ")");
    }, []);

    // Add the blocked website to storage
    const updateGlobalTimeBudget = async () => {
        if (isRedirectEnabled && !validateURL(redirectValue)) {
            setIsValidRedirect(false);
            redirectInputRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
            redirectInputRef.current?.focus();
            return;
        }

        const scheduledBlockRanges = isScheduleEnabled
            ? scheduleTimesArray.map((pair, idx) => ({
                start: ((pair[0].value as number) + 360) % 1440,
                end: ((pair[1].value as number) + 360) % 1440,
                days: scheduleDaysArray[idx],
            }))
            : [];

        const now = new Date().toISOString();
        const updatedRecord: GroupBudgetRecord = {
            ...globalTimeBudgetProp,
            name,
            timeAllowed,
            blockIncognito: isIncognitoEnabled,
            variableSchedule: isVariableScheduleEnabled,
            redirectUrl: isRedirectEnabled ? redirectValue : "",
            scheduledBlockRanges,
            waitSeconds,
            updatedAt: now,
            syncedAt: null,
        };

        const result = (await browser.storage.local.get('groupBudgets')) as { groupBudgets?: GroupBudgetRecord[] };
        const list = Array.isArray(result.groupBudgets) ? result.groupBudgets : [];
        const updated = list.map((g) => (g.id === globalTimeBudgetProp.id ? updatedRecord : g));

        await browser.storage.local.set({ groupBudgets: updated });
        syncGroupBudgetsBg();

        if (callback) callback();
    };

    const addScheduleRange = () => {
        setScheduleTimesArray(prev => [
            ...prev,
            [
                { value: 180, radius: 12, bgColor: "#fff", bgColorSelected: '#eee' },
                { value: 660, radius: 12, bgColor: "#fff", bgColorSelected: '#eee' }
            ]
        ]);
        setScheduleDaysArray(prev => [...prev, [true, true, true, true, true, true, true]]);
    };

    const removeScheduleRange = (index: number) => {
        setScheduleTimesArray(prev => prev.filter((_, i) => i !== index));
    };

    return (
        <div className="w-[99%] mx-auto">

            <div className="mt-2">
                <Label htmlFor="budget-name">{t('form.budgetName')}</Label>
                <Input
                    className="mt-2 max-w-[250px]"
                    id="budget-name"
                    value={name}
                    placeholder={t('form.budgetNamePlaceholder')}
                    onChange={(e) => setName(e.target.value)}
                    maxLength={30}
                />
            </div>

            <div className="mt-5 flex items-center justify-between max-w-[250px]">
                <div className="flex items-center">
                    <Label htmlFor="variable-schedule-enabled">{t('form.variableSchedule')}</Label>
                    <TooltipProvider>
                        <Tooltip delayDuration={0}>
                            <TooltipTrigger asChild >
                                <button tabIndex={-1} className="flex items-center justify-center ml-2 rounded-full" >
                                    <Info className="w-4 h-4 text-chart-5" />
                                </button>
                            </TooltipTrigger>
                            <TooltipContent className="bg-primary text-foreground p-2 rounded" >
                                {t('form.variableScheduleTooltip')}
                            </TooltipContent>
                        </Tooltip>
                    </TooltipProvider>
                </div>
                <Switch
                    className="ml-2"
                    id="variable-schedule-enabled"
                    checked={isVariableScheduleEnabled}
                    onCheckedChange={handleVariableScheduleEnabledChange}
                />
            </div>

            {isVariableScheduleEnabled && (
                <div className="flex flex-wrap justify-center my-5">
                    {Array.from({ length: 7 }, (_, i) => {
                        const dayIndex = i;
                        return (
                            <div key={dayIndex} className="flex flex-col items-center mx-1">
                                <div
                                    className={
                                        dayIndex === selectedDay
                                            ? "w-8 h-8 m-1 flex items-center justify-center rounded-full cursor-pointer bg-primary text-muted-foreground select-none"
                                            : "w-8 h-8 m-1 flex items-center justify-center rounded-full cursor-pointer bg-background text-muted-foreground select-none"
                                    }
                                    onClick={() => {
                                        setSelectedDay(dayIndex);
                                        setTimeAllowedMinutes([
                                            {
                                                value: Math.floor(timeAllowed[dayIndex] % 3600 / 60),
                                                radius: 12,
                                                bgColor: "#fff",
                                                bgColorSelected: '#eee',
                                            }
                                        ]);
                                        setTimeAllowedHours([
                                            {
                                                value: Math.floor(timeAllowed[dayIndex] / 3600),
                                                radius: 12,
                                                bgColor: "#fff",
                                                bgColorSelected: '#eee',
                                            }
                                        ]);
                                    }}
                                >
                                    {dayShort[i]}
                                </div>
                                <div className="mt-1 text-sm">
                                    {timeDisplayFormat(timeAllowed[dayIndex], true)}
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            {!isVariableScheduleEnabled && (
                <div className="mt-5 flex items-center" >
                    <Label htmlFor="name" tabIndex={0}> {t('form.timeAllowedPerDay')} </Label>
                    <TooltipProvider>
                        <Tooltip delayDuration={0}>
                            <TooltipTrigger asChild >
                                <button tabIndex={-1} className="flex items-center justify-center ml-2 rounded-full" >
                                    <Info className="w-4 h-4 text-chart-5" />
                                </button>
                            </TooltipTrigger>
                            <TooltipContent className="bg-primary text-foreground p-2 rounded " >
                                {t('form.timeAllowedTooltipGroup1')} <br /> {t('form.timeAllowedTooltipGroup2')}
                            </TooltipContent>
                        </Tooltip>
                    </TooltipProvider>
                </div>
            )}

            {timeAllowed[selectedDay] !== -1 && (
                <div className={isMobile ? "" : "mx-14"}>
                    <div ref={parentRef} className="w-full relative">
                        {!isMobile && (<>
                        <RoundSlider
                            pointers={timeAllowedMinutes}
                            onChange={handleMinutesChange}
                            hideText={true}
                            pathRadius={pathRadius}
                            pathStartAngle={270}
                            pathEndAngle={269.999}
                            pathThickness={12}
                            pathBgColor={secondaryColor}
                            connectionBgColor={primaryColor}
                            min={0}
                            max={59}
                        />
                        <div style={{
                            position: "absolute",
                            top: "20px",
                            left: "20px",
                            clipPath: `circle(${pathRadius - 8}px at 50% 50%)`,
                            display: "flex",
                            flexDirection: "column",
                            alignItems: "center",
                            justifyContent: "center",
                        }}>
                            <RoundSlider
                                pointers={timeAllowedHours}
                                onChange={handleHoursChange}
                                hideText={true}
                                pathRadius={pathRadius - 20}
                                pathStartAngle={270}
                                pathEndAngle={269.999}
                                pathThickness={12}
                                pathBgColor={secondaryColor}
                                connectionBgColor={primaryColor}
                                min={0}
                                max={10}
                            />
                        </div>
                        </>)}
                        <div className={isMobile ? "py-4" : ""} style={isMobile ? {
                            display: "flex",
                            flexDirection: "column",
                            alignItems: "center",
                            justifyContent: "center",
                        } : {
                            position: "absolute",
                            top: "45%",
                            left: "50%",
                            transform: "translateX(-50%)",
                            display: "flex",
                            flexDirection: "column",
                            alignItems: "center",
                            justifyContent: "center",
                        }}>
                            <div className="flex items-center">
                                <div>
                                    <label className="flex items-center">
                                        <Input
                                            className='w-12 no-arrows text-center'
                                            style={{ MozAppearance: 'textfield' }}
                                            type="number"
                                            value={String(timeAllowedHours[0].value).padStart(2, '0')}
                                            onChange={(e) => handleHoursChange([{ value: Math.min(Number(e.target.value), 10) }])}
                                            min={0}
                                            max={10}
                                            onFocus={(e) => e.target.select()}
                                        />
                                        <div className='ml-1'>
                                            {t('form.hours')}
                                        </div>
                                    </label>
                                </div>
                                <div className='ml-2'>
                                    <label className="flex items-center">
                                        <Input
                                            className='w-12 no-arrows text-center'
                                            style={{ MozAppearance: 'textfield' }}
                                            type="number"
                                            value={String(timeAllowedMinutes[0].value).padStart(2, '0')}
                                            onChange={(e) => handleMinutesChange([{ value: Math.min(Number(e.target.value), 59) }])}
                                            min={0}
                                            max={59}
                                            onFocus={(e) => e.target.select()}
                                        />
                                        <div className='ml-1'>
                                            {t('form.mins')}
                                        </div>
                                    </label>
                                </div>
                            </div>
                            {timeAllowedHours[0].value === 0 && timeAllowedMinutes[0].value === 0 && (
                                <div className='mt-3'>
                                    <Label>{t('form.blocked')}</Label>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {isVariableScheduleEnabled && (
                <div className='mt-5 flex items-center justify-center'>
                    {
                        timeAllowed[selectedDay] === -1 ? (
                            <>
                                <Button onClick={() => handleVariableDayDisabled(false)}>{t('form.enableOnDay', [numberToDay(selectedDay)])}</Button>
                            </>
                        ) : (
                            <>
                                <Button onClick={() => handleVariableDayDisabled(true)}>{t('form.disableOnDay', [numberToDay(selectedDay)])}</Button>
                            </>
                        )
                    }
                </div >
            )}

            <div className="mt-8">
                <div className="flex items-center justify-between max-w-[250px]" >
                    <div className="flex items-center" >
                        <Label htmlFor="redirect-enabled"> {t('form.customRedirect')} </Label>
                        <TooltipProvider>
                            <Tooltip delayDuration={0}>
                                <TooltipTrigger asChild >
                                    <button className="flex items-center justify-center ml-2 rounded-full" >
                                        <Info className="w-4 h-4 text-chart-5" />
                                    </button>
                                </TooltipTrigger>
                                <TooltipContent className="bg-primary text-foreground p-2 rounded " >
                                    {t('form.customRedirectTooltip')}
                                </TooltipContent>
                            </Tooltip>
                        </TooltipProvider>
                    </div>
                    <Switch
                        className="ml-2"
                        id="redirect-enabled"
                        checked={isRedirectEnabled}
                        onCheckedChange={(checked) => setIsRedirectEnabled(checked)}
                    />
                </div>
                {
                    isRedirectEnabled && (
                        <>
                            <Input
                                className="mt-2"
                                id="redirect"
                                value={redirectValue}
                                ref={redirectInputRef}
                                placeholder={t('form.websitePlaceholder')}
                                onChange={(e) => setRedirectValue(e.target.value)}
                            />
                            {!isValidRedirect && (
                                <p className="text-red-500 text-sm mt-2">{t('form.invalidUrl')}</p>
                            )}
                        </>
                    )
                }
            </div>


            <div className="mt-5 flex items-center justify-between max-w-[250px]">
                <div className="flex items-center" >
                    <Label htmlFor="incognito-enabled"> {t('form.blockInIncognito')} </Label>
                    <TooltipProvider>
                        <Tooltip delayDuration={0}>
                            <TooltipTrigger asChild >
                                <button className="flex items-center justify-center ml-2 rounded-full" >
                                    <Info className="w-4 h-4 text-chart-5" />
                                </button>
                            </TooltipTrigger>
                            <TooltipContent className="bg-primary text-foreground p-2 rounded " >
                                {t('form.blockInIncognitoTooltipPre')} <a className='text-blue-500' href="https://www.itsupportguides.com/knowledge-base/google-chrome/google-chrome-how-to-enable-extensions-in-incognito/">{t('form.blockInIncognitoTooltipLink')}</a>.
                            </TooltipContent>
                        </Tooltip>
                    </TooltipProvider>
                </div>
                <Switch
                    className="ml-2"
                    id="incognito-enabled"
                    checked={isIncognitoEnabled}
                    onCheckedChange={(checked) => setIsIncognitoEnabled(checked)}
                />
            </div>


            <div className="mt-5">
                <div className="flex items-center justify-between max-w-[250px]" >
                    <div className="flex items-center" >
                        <Label htmlFor="nuke-enabled"> {t('form.scheduledBlock')} </Label>
                        <TooltipProvider>
                            <Tooltip delayDuration={0}>
                                <TooltipTrigger asChild >
                                    <button className="flex items-center justify-center ml-2 rounded-full" >
                                        <Info className="w-4 h-4 text-chart-5" />
                                    </button>
                                </TooltipTrigger>
                                <TooltipContent className="bg-primary text-foreground p-2 rounded " >
                                    {t('form.scheduledBlockTooltipGroup')}
                                </TooltipContent>
                            </Tooltip>
                        </TooltipProvider>
                    </div>
                    < Switch
                        className="ml-2"
                        id="nuke-enabled"
                        checked={isScheduleEnabled}
                        onCheckedChange={(checked) => setIsScheduleEnabled(checked)}
                    />
                </div>
                {
                    isScheduleEnabled && (
                        <>
                            {scheduleTimesArray.map((pair, index) => (
                                <div key={index} className={isMobile ? "mt-5" : "mx-14 mt-5 relative"}>
                                    {!isMobile && (
                                    <div className='left-[17px] relative'>
                                        <RoundSlider
                                            pointers={pair}
                                            onChange={updated => {
                                                setScheduleTimesArray(prev => {
                                                    const copy = [...prev];
                                                    copy[index] = updated;
                                                    return copy;
                                                });
                                            }}
                                            hideText={true}
                                            pathRadius={pathRadius ? pathRadius - 20 : 142}
                                            pathThickness={12}
                                            pathBgColor={secondaryColor}
                                            connectionBgColor={primaryColor}
                                            min={0}
                                            max={1440}
                                        />
                                    </div>
                                    )}
                                    <div
                                        className={isMobile ? "py-2" : ""}
                                        style={isMobile ? {
                                            display: "flex",
                                            flexDirection: "column",
                                            alignItems: "center",
                                            justifyContent: "center",
                                        } : {
                                            position: "absolute",
                                            top: "22%",
                                            left: "50%",
                                            transform: "translateX(-50%)",
                                            display: "flex",
                                            flexDirection: "column",
                                            alignItems: "center",
                                            justifyContent: "center",
                                        }}
                                    >
                                        <div>
                                            <div className='mb-1'>{t('form.startTime')}</div>
                                            <div className="flex items-center">
                                                {/* Hours */}
                                                <Input
                                                    className='w-12 no-arrows text-center'
                                                    style={{ MozAppearance: 'textfield' }}
                                                    type="number"
                                                    value={String(Math.floor((pair[0].value as number + 360) % 1440 / 60)).padStart(2, '0')}
                                                    onChange={(e) => {
                                                        const h = Math.min(Number(e.target.value), 23);
                                                        const m = (pair[0].value as number + 360) % 60;
                                                        const newValue = ((h * 60) + m - 360) % 1440;
                                                        setScheduleTimesArray(prev => {
                                                            const copy = [...prev];
                                                            copy[index] = [{ ...pair[0], value: newValue }, pair[1]];
                                                            return copy;
                                                        });
                                                    }}
                                                    min={0} max={23}
                                                />
                                                {/* Minutes */}
                                                <Input
                                                    className='w-12 no-arrows text-center ml-2'
                                                    style={{ MozAppearance: 'textfield' }}
                                                    type="number"
                                                    value={String((pair[0].value as number + 360) % 60).padStart(2, '0')}
                                                    onChange={(e) => {
                                                        const m = Math.min(Number(e.target.value), 59);
                                                        const h = Math.floor(pair[0].value as number / 60);
                                                        const newValue = ((h * 60) + m) % 1440;
                                                        setScheduleTimesArray(prev => {
                                                            const copy = [...prev];
                                                            copy[index] = [{ ...pair[0], value: newValue }, pair[1]];
                                                            return copy;
                                                        });
                                                    }}
                                                    min={0} max={59}
                                                />
                                            </div>
                                            <div className='mt-4 mb-1'>{t('form.endTime')}</div>
                                            <div className="flex items-center">
                                                {/* Hours */}
                                                <Input
                                                    className='w-12 no-arrows text-center'
                                                    style={{ MozAppearance: 'textfield' }}
                                                    type="number"
                                                    value={String(Math.floor((pair[1].value as number + 360) % 1440 / 60)).padStart(2, '0')}
                                                    onChange={(e) => {
                                                        const h = Math.min(Number(e.target.value), 23);
                                                        const m = (pair[1].value as number + 360) % 60;
                                                        const newValue = ((h * 60) + m - 360) % 1440;
                                                        setScheduleTimesArray(prev => {
                                                            const copy = [...prev];
                                                            copy[index] = [pair[0], { ...pair[1], value: newValue }];
                                                            return copy;
                                                        });
                                                    }}
                                                    min={0} max={23}
                                                />
                                                {/* Minutes */}
                                                <Input
                                                    className='w-12 no-arrows text-center ml-2'
                                                    style={{ MozAppearance: 'textfield' }}
                                                    type="number"
                                                    value={String((pair[1].value as number + 360) % 60).padStart(2, '0')}
                                                    onChange={(e) => {
                                                        const m = Math.min(Number(e.target.value), 59);
                                                        const h = Math.floor(pair[1].value as number / 60);
                                                        const newValue = ((h * 60) + m) % 1440;
                                                        setScheduleTimesArray(prev => {
                                                            const copy = [...prev];
                                                            copy[index] = [pair[0], { ...pair[1], value: newValue }];
                                                            return copy;
                                                        });
                                                    }}
                                                    min={0} max={59}
                                                />
                                            </div>
                                        </div>
                                    </div>

                                    <div className={isMobile ? "flex flex-wrap justify-center mt-2" : "flex flex-wrap justify-center mt-2 ml-5"}>
                                        {dayShort.map((label, i) => {
                                            const isActive = scheduleDaysArray[index][i];
                                            return (
                                                <div key={i} className="relative flex flex-col items-center">
                                                    <div
                                                        className={
                                                            isActive
                                                                ? "w-8 h-8 m-1 flex items-center justify-center rounded-full cursor-pointer bg-primary text-muted-foreground select-none"
                                                                : "w-8 h-8 m-1 flex items-center justify-center rounded-full cursor-pointer bg-background text-muted-foreground select-none"
                                                        }
                                                        onClick={() => {
                                                            const newDays = [...scheduleDaysArray[index]];
                                                            newDays[i] = !newDays[i];
                                                            setScheduleDaysArray(prev => {
                                                                const copy = [...prev];
                                                                copy[index] = newDays;
                                                                return copy;
                                                            });
                                                        }}
                                                    >
                                                        {label}
                                                    </div>
                                                    {isActive ? (
                                                        <Check className="w-4 h-4 text-muted-foreground mt" />
                                                    ) : (
                                                        <X className="w-4 h-4 text-muted-foreground mt" />
                                                    )}
                                                </div>
                                            );
                                        })}
                                        <div className='mt-3'>
                                            <TooltipProvider>
                                                <Tooltip delayDuration={0}>
                                                    <TooltipTrigger asChild >
                                                        <button className="flex items-center justify-center ml-2 rounded-full" >
                                                            <Info className="w-4 h-4 text-chart-5" />
                                                        </button>
                                                    </TooltipTrigger>
                                                    <TooltipContent className="bg-primary text-foreground p-2 rounded border-1" >
                                                        {t('form.selectDaysTooltip')}
                                                    </TooltipContent>
                                                </Tooltip>
                                            </TooltipProvider>
                                        </div>
                                    </div>

                                    {index > 0 && (
                                        <div className='w-full text-center mt-5'>
                                            <Button onClick={() => removeScheduleRange(index)}> <X className='h-5 w-5 mr-1' /> {t('form.removeInterval')} </Button>
                                        </div>
                                    )}
                                </div>
                            ))}
                            <div className='w-full text-center mt-2'>
                                <Button onClick={addScheduleRange}> <Plus className='h-5 w-5 mr-1' />  {t('form.addInterval')}</Button>
                            </div>
                        </>
                    )}
            </div>

            <WaitField enabled={isWaitEnabled} onEnabledChange={setIsWaitEnabled} seconds={waitValue} onSecondsChange={setWaitValue} />

            <WebsiteSubmitButton needsPlus={needsPlus} onSubmit={updateGlobalTimeBudget} onUpgrade={onUpgrade}>
                {t('form.updateBudget')}
            </WebsiteSubmitButton>

        </div >

    );
};

