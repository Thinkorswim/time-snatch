import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { Info, Sparkles } from "lucide-react";
import { Button } from '@/components/ui/button';
import { validateURL, extractHostnameAndDomain, hasSubdomain, extractHighLevelDomain } from '@/lib/utils';
import { normalizePattern } from '@/lib/patterns';
import { t, useLocale } from "@/lib/i18n";

export type WebsiteMode = 'website' | 'wildcard';

// One idea per place the * can go, plus a single page without one.
const PATTERN_EXAMPLES = [
    { pattern: 'youtube.com/shorts/*', labelKey: 'form.exampleEnd' },
    { pattern: '*.reddit.com', labelKey: 'form.exampleStart' },
    { pattern: 'tiktok.com/*/live', labelKey: 'form.exampleMiddle' },
    { pattern: '*game*', labelKey: 'form.exampleBothSides' },
    { pattern: 'youtube.com/', labelKey: 'form.exampleSinglePage' },
] as const;

// What gets stored for the typed value, or null when it isn't valid.
export const resolveWebsite = (mode: WebsiteMode, value: string): string | null => {
    if (mode === 'wildcard') return normalizePattern(value);
    return validateURL(value) ? extractHostnameAndDomain(value) : null;
};

interface WebsiteFieldProps {
    mode: WebsiteMode;
    onModeChange: (mode: WebsiteMode) => void;
    value: string;
    onValueChange: (value: string) => void;
    showError: boolean;
    inputRef: React.RefObject<HTMLInputElement | null>;
    onEnter?: () => void;
}

export const WebsiteField: React.FC<WebsiteFieldProps> = ({
    mode, onModeChange, value, onValueChange, showError, inputRef, onEnter,
}) => {
    useLocale();
    const isWildcard = mode === 'wildcard';

    const handleModeChange = (newMode: string) => {
        // A plain website can't hold a pattern, so keep only its site.
        if (newMode === 'website' && normalizePattern(value)) {
            const site = value.trim().replace(/^[a-z*]+:\/\//i, '').split(/[/?#]/)[0];
            onValueChange(validateURL(site) ? site : '');
        }
        onModeChange(newMode as WebsiteMode);
    };

    const handleInput = (e: React.ChangeEvent<HTMLInputElement>) => {
        onValueChange(e.target.value);
        if (!isWildcard && e.target.value.includes('*')) onModeChange('wildcard');
    };

    return (
        <div className="mt-5">
            <Tabs value={mode} onValueChange={handleModeChange}>
                <TabsList>
                    <TabsTrigger className='data-[state=active]:shadow-none' value="website">{t('form.website')}</TabsTrigger>
                    <TabsTrigger className='data-[state=active]:shadow-none' value="wildcard">
                        {t('form.wildcard')}
                        <span className="ml-2 px-2 py-0.5 text-xs bg-gradient-to-r from-chart-1 to-chart-3 text-white rounded-full font-semibold flex items-center">
                            <Sparkles className="w-3 h-3 mr-1" />
                            {t('popup.plus')}
                        </span>
                    </TabsTrigger>
                </TabsList>
            </Tabs>

            <div className="mt-5 flex items-center" >
                <Label htmlFor="websiteName"> {isWildcard ? t('form.pattern') : t('form.website')} </Label>
                <TooltipProvider>
                    <Tooltip delayDuration={0}>
                        <TooltipTrigger asChild >
                            <button type="button" tabIndex={-1} className="flex items-center justify-center ml-2 rounded-full" >
                                <Info className="w-4 h-4 text-chart-5" />
                            </button>
                        </TooltipTrigger>
                        <TooltipContent className="bg-primary text-foreground p-2 rounded max-w-[min(20rem,90vw)]" >
                            {isWildcard ? t('form.patternTooltip') : t('form.websiteTooltip')}
                        </TooltipContent>
                    </Tooltip>
                </TooltipProvider>
            </div>
            <Input
                ref={inputRef}
                className='mt-2'
                id="websiteName"
                value={value}
                placeholder={isWildcard ? PATTERN_EXAMPLES[0].pattern : t('form.websitePlaceholder')}
                onChange={handleInput}
                onKeyDown={(e) => {
                    if (e.key === 'Enter') onEnter?.();
                }}
            />
            {showError && <p className="text-red-500 text-sm mt-2">{isWildcard ? t('form.invalidPattern') : t('form.invalidUrl')}</p>}

            {!isWildcard && value && hasSubdomain(value) && (
                <p className="text-sm mt-2">
                    {t('form.subdomainInfoPre')} <span className='font-bold'>{extractHostnameAndDomain(value)}</span> {t('form.subdomainInfoMid')} <span className='font-bold'>{extractHighLevelDomain(value)}</span> {t('form.subdomainInfoPost')}
                </p>
            )}

            {isWildcard && (
                <div className="text-sm mt-2">
                    {t('form.patternHelp')}{' '}
                    <TooltipProvider>
                        <Tooltip delayDuration={0}>
                            <TooltipTrigger asChild >
                                <button type="button" tabIndex={-1} className="inline-flex items-center align-bottom ml-1 rounded-full text-chart-5" >
                                    {t('form.patternExamples')}
                                    <Info className="w-4 h-4 ml-1" />
                                </button>
                            </TooltipTrigger>
                            <TooltipContent className="bg-primary text-foreground p-2 rounded max-w-[min(20rem,90vw)] space-y-2" >
                                {PATTERN_EXAMPLES.map(({ pattern, labelKey }) => (
                                    <div key={pattern}>
                                        <div className="font-bold">{pattern}</div>
                                        <div>{t(labelKey)}</div>
                                    </div>
                                ))}
                            </TooltipContent>
                        </Tooltip>
                    </TooltipProvider>
                </div>
            )}
        </div>
    );
};

interface WebsiteSubmitButtonProps {
    needsPlus: boolean;
    onSubmit: () => void;
    onUpgrade: () => void;
    children: React.ReactNode;
}

export const WebsiteSubmitButton: React.FC<WebsiteSubmitButtonProps> = ({ needsPlus, onSubmit, onUpgrade, children }) => (
    <div className='w-full text-right mb-2'>
        {needsPlus ? (
            <Button className="mt-8 bg-gradient-to-r from-chart-1 to-chart-3 text-white" onClick={onUpgrade}>
                <Sparkles className="w-4 h-4 mr-2" />
                {t('gmPlus.upgradeToPlus')}
            </Button>
        ) : (
            <Button className="mt-8" onClick={onSubmit}>{children}</Button>
        )}
    </div>
);
