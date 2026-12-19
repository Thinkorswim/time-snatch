export const DEFAULT_QUOTE = {
  quote: 'You cannot escape the responsibility of tomorrow by evading it today.',
  author: "Abraham Lincoln"
};

// One of the user's quotes, for the block screen and the overlay.
export const pickQuote = async (): Promise<{ quote: string; author: string }> => {
  const data = await browser.storage.local.get(['quotes']);
  const all = Array.isArray(data.quotes) ? data.quotes : [];
  const visible = all.filter((q: any) => q && !q.deletedAt && typeof q.quote === 'string');
  if (visible.length === 0) return DEFAULT_QUOTE;
  const pick = visible[Math.floor(Math.random() * visible.length)];
  return { quote: pick.quote, author: pick.author ?? '' };
};
