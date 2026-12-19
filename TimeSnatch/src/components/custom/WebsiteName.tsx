import { Sparkles } from "lucide-react";
import { isPaused, isWildcardPath } from "@/lib/patterns";
import { t, useLocale } from "@/lib/i18n";

interface WebsiteNameProps {
    website: string;
    allowedPaths?: string[];
    hasPlus: boolean;
    onUpgrade: () => void;
}

// A website or pattern in a list. Patterns without Plus are marked as paused.
export const WebsiteName: React.FC<WebsiteNameProps> = ({ website, allowedPaths = [], hasPlus, onUpgrade }) => {
    useLocale();

    const pausedBadge = (
        <button
            type="button"
            title={t('form.wildcardPausedHint')}
            className="ml-2 px-2 py-0.5 text-xs bg-gradient-to-r from-chart-1 to-chart-3 text-white rounded-full font-semibold inline-flex items-center whitespace-nowrap align-middle"
            onClick={(e) => { e.stopPropagation(); onUpgrade(); }}
        >
            <Sparkles className="w-3 h-3 mr-1" />
            {t('common.paused')}
        </button>
    );

    return (
        <span className="break-all">
            {website}
            {isPaused(website, hasPlus) && pausedBadge}
            {allowedPaths.length > 0 && (
                <span className="block mt-1 text-xs font-normal">
                    {t('blockedWebsitesTable.alwaysAllowed')} {allowedPaths.join(', ')}
                    {!hasPlus && allowedPaths.some(isWildcardPath) && !isPaused(website, hasPlus) && pausedBadge}
                </span>
            )}
        </span>
    );
};
