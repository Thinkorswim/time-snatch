import { Sparkles } from "lucide-react";
import { t } from "@/lib/i18n";

export const PlusBadge: React.FC = () => (
    <span className="ml-2 px-2 py-0.5 text-xs bg-gradient-to-r from-chart-1 to-chart-3 text-white rounded-full font-semibold flex items-center">
        <Sparkles className="w-3 h-3 mr-1" />
        {t('popup.plus')}
    </span>
);
