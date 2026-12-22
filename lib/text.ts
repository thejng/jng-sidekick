/** Offline summary: picks the most representative sentences. Used when Chrome's AI isn't available. */
const COMMON = new Set('the a an and or but of to in on for with at by from as is are was were be been it its this that these those he she they we you i his her their our your not have has had will would can could do does did so if than then there which who what when where how about into over after also more most other some such no only own same too very just'.split(' '));

export function quickSummary(text: string, count = 5): string[] {
  const sentences = text.split('\n').filter((l) => l.trim().split(/\s+/).length > 7)
    .flatMap((l) => l.match(/[^.!?]+(?:[.!?]+(?=\s|$)|$|[.!?](?=\S))+/g) ?? [l])
    .map((s) => s.trim()).filter((s) => { const n = s.split(/\s+/).length; return n > 6 && n < 60; }).slice(0, 600);
  const tokens = (s: string) => (s.toLowerCase().match(/\p{L}{3,}/gu) ?? []).filter((w) => !COMMON.has(w));
  const freq = new Map<string, number>();
  for (const s of sentences) for (const w of new Set(tokens(s))) freq.set(w, (freq.get(w) ?? 0) + 1);
  return sentences.map((s, i) => {
    const t = tokens(s);
    const score = t.reduce((n, w) => n + Math.log(1 + freq.get(w)!), 0) / (t.length + 5) * (i < 3 ? 1.3 : 1);
    return { s, i, score };
  }).sort((a, b) => b.score - a.score).slice(0, count).sort((a, b) => a.i - b.i).map((x) => x.s);
}

/** Splits long text on line breaks so each part fits the on-device model. */
export function chunk(text: string, size = 9000, max = 5): { parts: string[]; cut: boolean } {
  const parts: string[] = [];
  let rest = text;
  while (rest && parts.length < max) {
    let at = rest.length <= size ? rest.length : rest.lastIndexOf('\n', size);
    if (at < size / 2 && rest.length > size) at = size;
    parts.push(rest.slice(0, at));
    rest = rest.slice(at).trimStart();
  }
  return { parts, cut: !!rest };
}

const PRIVATE_SITE = /(?:^|[.-])(?:net)?bank(?:ing)?(?:[.-]|$)|bank\.|(?:^|\.)(?:paypal|paytm|phonepe|razorpay|billdesk|ccavenue|payu|stripe|wise|chase|hdfc\w*|icici\w*|onlinesbi|axisbank|kotak|zerodha|groww|upstox|coinbase|binance)\.|^(?:pay|payments?|checkout|wallet)\./i;
/** Banks and payment pages: Sidekick stays off there unless you turn it on. */
export const isPrivateSite = (host: string) => PRIVATE_SITE.test(host);
