import { Router } from 'express';

export const founderWishlistRouter = Router();

const LIST_ID = '1JRSYVO79M3BF';
const SOURCE = `https://www.amazon.in/hz/wishlist/ls/${LIST_ID}?ref_=wl_share`;
const TTL_MS = 5 * 60 * 1000;
type Item = { id: string; title: string; url: string; image?: string; price?: string };
type Snapshot = { items: Item[]; updatedAt: string; source: string };
let snapshot: Snapshot | null = null;
let lastAttempt = 0;
let pending: Promise<void> | null = null;
let refreshFailed = false;

function decode(value: string): string {
  return value.replace(/&(?:amp|quot|#39|lt|gt|#(\d+));/g, (match, decimal: string | undefined) => {
    if (decimal) return String.fromCodePoint(Number(decimal));
    return ({ '&amp;': '&', '&quot;': '"', '&#39;': "'", '&lt;': '<', '&gt;': '>' } as Record<string, string>)[match] ?? match;
  });
}
function attributes(tag: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const match of tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
    result[match[1].toLowerCase()] = decode(match[2] ?? match[3] ?? '');
  }
  return result;
}
function extract(html: string): Item[] {
  const starts = [...html.matchAll(/<[^>]+\bdata-itemid\s*=\s*(?:"(I[A-Z0-9]+)"|'(I[A-Z0-9]+)')[^>]*>/gi)];
  const found = new Map<string, Item>();
  for (let i = 0; i < starts.length; i++) {
    const match = starts[i];
    const id = match[1] || match[2];
    const segment = html.slice(match.index, Math.min(match.index + 45000, starts[i + 1]?.index ?? html.length));
    const itemAttributes = attributes(match[0]);
    const anchor = [...segment.matchAll(/<a\b[^>]*>/gi)].map(m => attributes(m[0]))
      .find(a => /\/(?:dp|gp\/product)\/[A-Z0-9]{10}/i.test(a.href ?? ''));
    if (!anchor?.href) continue;
    const asin = anchor.href.match(/\/(?:dp|gp\/product)\/([A-Z0-9]{10})/i)?.[1];
    if (!asin) continue;
    const img = [...segment.matchAll(/<img\b[^>]*>/gi)].map(m => attributes(m[0]))
      .find(a => a.alt?.trim() && (a.src || a['data-src']));
    if (!img?.alt) continue;
    const imageCandidate = img['data-src'] || img.src;
    let image: string | undefined;
    try {
      const url = new URL(imageCandidate);
      if (url.protocol === 'https:' && (url.hostname === 'images-na.ssl-images-amazon.com' || url.hostname === 'm.media-amazon.com' || url.hostname.endsWith('.media-amazon.com'))) image = url.href;
    } catch { /* Missing image is preferable to an unverified URL. */ }
    const title = img.alt.trim().slice(0, 500);
    if (!title) continue;
    // Price must come from this item's own markup, never a neighbouring item.
    // Amazon wishlist pages commonly use <span class="a-price a-text-price">
    // containing <span class="a-offscreen">₹1,234.00</span>.
    const numericPrice = itemAttributes['data-price'];
    let price: string | undefined;
    if (numericPrice && /^\d+(?:\.\d{1,2})?$/.test(numericPrice)) {
      const amount = Number(numericPrice);
      if (Number.isFinite(amount) && amount > 0) {
        price = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(amount);
      }
    }
    if (!price) {
      // The Amazon wishlist price is nested inside a-price and a-offscreen.
      // The outer span also contains a second visible price span, so matching
      // two consecutive closing spans loses the actual offscreen element.
      const priceElement = segment.match(/<span\b[^>]*class=["'][^"']*\ba-offscreen\b[^"']*["'][^>]*>\s*(₹\s*[\d,]+(?:\.\d{1,2})?)\s*<\/span>/i);
      if (priceElement) price = priceElement[1].replace(/\s+/g, '');
    }
    found.set(id, { id, title, url: `https://www.amazon.in/dp/${asin}/?coliid=${encodeURIComponent(id)}&colid=${LIST_ID}`, ...(image ? { image } : {}), ...(price ? { price } : {}) });
  }
  return [...found.values()];
}

async function refresh(): Promise<void> {
  lastAttempt = Date.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(SOURCE, {
      signal: controller.signal,
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; PurvaPhalguniWishlist/1.0)', Accept: 'text/html' },
      redirect: 'follow'
    });
    if (!response.ok) throw new Error(`Amazon returned ${response.status}`);
    const html = await response.text();
    if (html.length > 2_000_000) throw new Error('Wishlist response too large');
    if (/captcha|robot check|enter the characters you see/i.test(html)) throw new Error('Amazon verification page');
    const items = extract(html);
    // A zero-item result is ambiguous: do not erase a previously verified catalog.
    if (!items.length) throw new Error('No verified wishlist items extracted');
    snapshot = { items, updatedAt: new Date().toISOString(), source: 'amazon-wishlist' };
    refreshFailed = false;
  } finally {
    clearTimeout(timeout);
  }
}

founderWishlistRouter.get('/', async (_req, res) => {
  if (!snapshot || Date.now() - lastAttempt > TTL_MS) {
    if (!pending) pending = refresh().catch(error => {
      refreshFailed = true;
      console.warn('[founder-wishlist] Refresh failed:', error instanceof Error ? error.message : 'unknown error');
    }).finally(() => { pending = null; });
    await pending;
  }
  if (!snapshot) {
    res.status(503).json({ items: [], error: 'Wishlist catalog temporarily unavailable' });
    return;
  }
  // Retain verified product links when Amazon is unavailable, but never present
  // previously cached amounts as if the latest prices were confirmed.
  const stale = refreshFailed || Date.now() - new Date(snapshot.updatedAt).getTime() > TTL_MS;
  res.json({
    ...snapshot,
    items: stale ? snapshot.items.map(({ price: _price, ...item }) => item) : snapshot.items,
    stale,
    priceFetchFailed: refreshFailed
  });
});
