import { useState, useEffect } from 'react'
import './style.css';
import '~/assets/global.css';
import { useTypewriter } from 'react-simple-typewriter'
import { ArrowLeft } from 'lucide-react';
import { t, useLocale, useEnsureLocaleLoaded } from '@/lib/i18n';

// Chrome and Edge keep the blocked page in history right behind this one;
// Firefox drops it (see lib/blockNavigation.ts).
const STEPS_TO_PREVIOUS_PAGE = import.meta.env.BROWSER === 'firefox' ? 1 : 2;

const closeTab = async () => {
  const tab = await browser.tabs.getCurrent();
  if (tab?.id === undefined) return;
  // Closing the last tab would close the whole window.
  const siblings = await browser.tabs.query({ currentWindow: true });
  if (siblings.length <= 1) await browser.tabs.create({});
  await browser.tabs.remove(tab.id);
};

const goBack = () => {
  if (window.history.length > STEPS_TO_PREVIOUS_PAGE) {
    window.history.go(-STEPS_TO_PREVIOUS_PAGE);
  } else {
    // The blocked page was the first one in this tab.
    void closeTab();
  }
};

function Inspiration() {
  useLocale();
  useEnsureLocaleLoaded();

  const [selectedQuote, setSelectedQuote] = useState({
    quote: 'You cannot escape the responsibility of tomorrow by evading it today.',
    author: "Abraham Lincoln"
  });
  const [showAuthor, setShowAuthor] = useState(false);
  const [reason, setReason] = useState('');

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setReason(params.get('reason') || '');

    browser.storage.local.get(['quotes']).then((data) => {
      const all = Array.isArray(data.quotes) ? data.quotes : [];
      const visible = all.filter((q: any) => q && !q.deletedAt && typeof q.quote === 'string');
      if (visible.length > 0) {
        const randomIndex = Math.floor(Math.random() * visible.length);
        const pick = visible[randomIndex];
        setSelectedQuote({ quote: pick.quote, author: pick.author ?? '' });
      }
    });
  }, []);


  // Typewriter effects
  const [quote] = useTypewriter({
    words: [selectedQuote.quote],
    typeSpeed: 30,
    loop: 1,
    onLoopDone: () => setShowAuthor(true)
  });

  const [author] = useTypewriter({
    words: [selectedQuote.author],
    typeSpeed: 60,
    loop: 1
  });


  return (
    <>
      <div className="flex h-screen items-center justify-start max-w-screen-lg mx-auto px-6 md:px-0 font-geistmono text-2xl sm:text-3xl md:text-4xl text-muted-foreground font-light">
        <div className="flex flex-col items-center">
          {quote}
          {showAuthor && (
            <div className="flex items-center justify-end mt-5 w-full text-xl sm:text-2xl md:text-3xl font-extralight">
              - {author}
            </div>
          )}
        </div>
      </div>
      <button
        type="button"
        className="group absolute top-2 left-2 sm:top-4 sm:left-4 flex items-center gap-2 font-geistmono font-light text-sm sm:text-base text-muted-foreground opacity-70 transition-opacity hover:opacity-100 focus-visible:opacity-100 focus-visible:underline underline-offset-4 outline-none"
        onClick={goBack}
      >
        <ArrowLeft strokeWidth={1.5} className="w-4 h-4 transition-transform group-hover:-translate-x-1" />
        {t('common.goBack')}
      </button>
      {reason && (
        <div className="absolute bottom-2 right-2 sm:bottom-4 sm:right-4 max-w-[60vw] text-right text-xs sm:text-base font-geistmono text-muted-foreground">
          {reason}
        </div>
      )}
    </>
  );
}

export default Inspiration;
