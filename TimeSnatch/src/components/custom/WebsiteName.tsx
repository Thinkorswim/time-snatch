import { PausedBadge } from "@/components/custom/PausedBadge";
import { isPaused, isWildcardPath } from "@/lib/patterns";
import { t, useLocale } from "@/lib/i18n";

interface WebsiteNameProps {
    website: string;
    allowedPaths?: string[];
    waitSeconds?: number;
    hasPlus: boolean;
    onUpgrade: () => void;
}

// A website or pattern in a list. Patterns without Plus are marked as paused.
export const WebsiteName: React.FC<WebsiteNameProps> = ({ website, allowedPaths = [], waitSeconds, hasPlus, onUpgrade }) => {
    useLocale();

    const pausedBadge = <PausedBadge hint={t('form.wildcardPausedHint')} onUpgrade={onUpgrade} />;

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
            {!!waitSeconds && (
                <span className="block mt-1 text-xs font-normal">
                    {t('blockedWebsitesTable.waitsBeforeOpening', [waitSeconds])}
                    {!hasPlus && <PausedBadge hint={t('form.waitPausedHint')} onUpgrade={onUpgrade} />}
                </span>
            )}
        </span>
    );
};
