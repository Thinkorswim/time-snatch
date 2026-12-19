import { AlarmClock, AppWindow, Asterisk, BadgeCheck, Hourglass, Layers, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { PlusBadge } from "@/components/custom/PlusBadge";
import { t } from "@/lib/i18n";
import { WHATS_NEW_VERSION } from "@/lib/whatsNew";

// Titles are the names the options have in the settings, so they are easy to find.
const FEATURES = [
    { icon: Asterisk, title: "form.wildcard", text: "whatsNew.wildcard", plus: true },
    { icon: Hourglass, title: "form.waitBeforeOpening", text: "whatsNew.wait", plus: true },
    { icon: Layers, title: "options.settings.blockWithOverlay", text: "whatsNew.overlay", plus: true },
    { icon: AlarmClock, title: "options.settings.resetTime", text: "whatsNew.resetTime", plus: true },
    { icon: AppWindow, title: "options.settings.countUnfocusedWindows", text: "whatsNew.unfocusedWindows", plus: true },
    { icon: Undo2, title: "whatsNew.goBackTitle", text: "whatsNew.goBack", plus: false },
    { icon: BadgeCheck, title: "options.settings.badgeDisplayFormat", text: "whatsNew.badgeFormat", plus: false },
] as const;

export const WhatsNewDialog: React.FC<{ open: boolean; onOpenChange: (open: boolean) => void }> = ({ open, onOpenChange }) => (
    <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="bg-card" aria-describedby={undefined}>
            <div className="m-2 p-4">
                <DialogTitle>{t("whatsNew.title", [WHATS_NEW_VERSION])}</DialogTitle>
                <ul className="mt-5 space-y-4">
                    {FEATURES.map(({ icon: Icon, title, text, plus }) => (
                        <li key={title} className="flex items-start gap-3">
                            <div className="shrink-0 w-8 h-8 rounded-lg bg-primary/50 text-chart-1 flex items-center justify-center">
                                <Icon className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                                <div className="flex items-center text-sm font-semibold">
                                    {t(title)}
                                    {plus && <PlusBadge />}
                                </div>
                                <div className="text-sm text-muted-foreground">{t(text)}</div>
                            </div>
                        </li>
                    ))}
                </ul>
                <div className="mt-5 text-right">
                    <Button onClick={() => onOpenChange(false)}>{t("whatsNew.gotIt")}</Button>
                </div>
            </div>
        </DialogContent>
    </Dialog>
);
