import { useState, useRef } from 'react';
import { t, useLocale } from "@/lib/i18n";
import { WebsiteField, WebsiteSubmitButton, resolveWebsite, type WebsiteMode } from '@/components/custom/WebsiteField';
import { syncGroupBudgetsBg, type GroupBudgetRecord } from '@/lib/sync';

interface GlobalTimeBudgetWebsiteFormProps {
    callback?: () => void;
    budgetId: string;
    hasPlus: boolean;
    onUpgrade: () => void;
}

export const GlobalTimeBudgetWebsiteForm: React.FC<GlobalTimeBudgetWebsiteFormProps> = ({ callback, budgetId, hasPlus, onUpgrade }) => {
    useLocale();
    const [websiteValue, setWebsiteValue] = useState("");
    const [websiteMode, setWebsiteMode] = useState<WebsiteMode>('website');
    const [isValidWebsite, setIsValidWebsite] = useState(true);

    const websiteInputRef = useRef<HTMLInputElement | null>(null);

    const needsPlus = websiteMode === 'wildcard' && !hasPlus;

    const addGlobalTimeBudgetWebsite = async () => {
        const realUrl = resolveWebsite(websiteMode, websiteValue);
        if (!realUrl) {
            setIsValidWebsite(false);
            websiteInputRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
            websiteInputRef.current?.focus();
            return;
        }

        const result = (await browser.storage.local.get('groupBudgets')) as { groupBudgets?: GroupBudgetRecord[] };
        const budgets = Array.isArray(result.groupBudgets) ? result.groupBudgets : [];

        const now = new Date().toISOString();
        const updated = budgets.map((g) => {
            if (g.id !== budgetId) return g;
            // Dedupe — adding an existing website is a no-op.
            const websites = g.websites.includes(realUrl) ? g.websites : [...g.websites, realUrl];
            return { ...g, websites, updatedAt: now, syncedAt: null };
        });

        await browser.storage.local.set({ groupBudgets: updated });
        syncGroupBudgetsBg();

        if (callback) callback();
    };

    return (
        <div className="w-[99%] mx-auto">
            <WebsiteField
                mode={websiteMode}
                onModeChange={(mode) => { setWebsiteMode(mode); setIsValidWebsite(true); }}
                value={websiteValue}
                onValueChange={(value) => { setWebsiteValue(value); setIsValidWebsite(true); }}
                showError={!isValidWebsite}
                inputRef={websiteInputRef}
                onEnter={needsPlus ? onUpgrade : addGlobalTimeBudgetWebsite}
            />

            <WebsiteSubmitButton needsPlus={needsPlus} onSubmit={addGlobalTimeBudgetWebsite} onUpgrade={onUpgrade}>
                {t('form.addWebsiteButton')}
            </WebsiteSubmitButton>
        </div >
    );
};
