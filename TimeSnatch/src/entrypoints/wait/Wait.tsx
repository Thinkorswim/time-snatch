import { useEffect, useState } from 'react';
import '~/assets/global.css';
import { ArrowLeft } from 'lucide-react';
import { siteOf } from '@/lib/patterns';
import { goBack } from '@/lib/leavePage';
import { WAIT_FINISHED, clampWaitSeconds, type WaitFinishedMessage } from '@/lib/waits';
import { t, useLocale, useEnsureLocaleLoaded } from '@/lib/i18n';

const params = new URLSearchParams(window.location.search);
const url = params.get('url') ?? '';
const totalMs = clampWaitSeconds(params.get('seconds')) * 1000;

const openPage = async () => {
  if (!/^https?:\/\//i.test(url)) return goBack();
  const message: WaitFinishedMessage = { type: WAIT_FINISHED, url };
  await browser.runtime.sendMessage(message).catch(() => {});

  // Chrome and Edge still have the page right behind this one. Firefox doesn't.
  if (import.meta.env.BROWSER !== 'firefox' && window.history.length > 1) {
    window.history.back();
    setTimeout(() => window.location.replace(url), 1500);
  } else {
    window.location.replace(url);
  }
};

function Wait() {
  useLocale();
  useEnsureLocaleLoaded();
  const [remainingMs, setRemainingMs] = useState(totalMs);

  useEffect(() => {
    let remaining = totalMs;
    let last = performance.now();
    const timer = setInterval(() => {
      const now = performance.now();
      // Only counts while the tab is being looked at.
      if (!document.hidden) remaining -= Math.min(now - last, 1000);
      last = now;
      setRemainingMs(Math.max(remaining, 0));
      if (remaining <= 0) {
        clearInterval(timer);
        void openPage();
      }
    }, 100);

    // Reached again with the browser's forward button: start over.
    const restart = (e: PageTransitionEvent) => { if (e.persisted) window.location.reload(); };
    window.addEventListener('pageshow', restart);
    return () => {
      clearInterval(timer);
      window.removeEventListener('pageshow', restart);
    };
  }, []);

  return (
    <div className="flex flex-col h-screen items-center justify-center px-6 text-center font-geistmono font-light text-muted-foreground">
      <div className="text-2xl sm:text-3xl">{t('wait.question')}</div>
      <div className="mt-10 text-base sm:text-lg break-all" id="waitMessage">{t('wait.opensIn', [siteOf(url)])}</div>
      <div className="mt-2 text-7xl sm:text-8xl font-extralight tabular-nums" role="timer" id="waitSeconds">
        {Math.ceil(remainingMs / 1000)}
      </div>
      <button
        type="button"
        className="group mt-14 flex items-center gap-3 rounded-full bg-primary/45 px-7 py-3 text-base sm:text-lg transition-colors hover:bg-primary/70 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        onClick={goBack}
      >
        <ArrowLeft strokeWidth={1.5} className="w-4 h-4 transition-transform group-hover:-translate-x-1" />
        {t('wait.neverMind')}
      </button>
    </div>
  );
}

export default Wait;
