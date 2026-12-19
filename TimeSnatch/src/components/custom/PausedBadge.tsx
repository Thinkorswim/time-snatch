import { Sparkles } from "lucide-react";
import { t } from "@/lib/i18n";

// Marks something that needs Plus and is switched off until the user upgrades.
export const PausedBadge: React.FC<{ hint: string; onUpgrade: () => void }> = ({ hint, onUpgrade }) => (
    <button
        type="button"
        title={hint}
        className="ml-2 px-2 py-0.5 text-xs bg-gradient-to-r from-chart-1 to-chart-3 text-white rounded-full font-semibold inline-flex items-center whitespace-nowrap align-middle"
        onClick={(e) => { e.stopPropagation(); onUpgrade(); }}
    >
        <Sparkles className="w-3 h-3 mr-1" />
        {t('common.paused')}
    </button>
);
