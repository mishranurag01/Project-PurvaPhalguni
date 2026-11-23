import React, { useEffect, useState } from 'react';
import { Gift, ShieldCheck, ArrowLeft, ExternalLink, RefreshCw, ShoppingBag, LockKeyhole, Info } from 'lucide-react';
import { appHref } from '../../shared/appNavigation';

const AMAZON_WISHLIST_URL = 'https://www.amazon.in/hz/wishlist/ls/1JRSYVO79M3BF?ref_=wl_share';
const CATALOG_ENDPOINT = '/api/public/founder-wishlist';
type WishlistProduct = { id: string; title: string; url: string; image?: string; price?: string; availability?: string };
type CatalogResponse = { items: WishlistProduct[]; updatedAt?: string; source?: string; stale?: boolean; priceFetchFailed?: boolean };

function safeAmazonProductUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && (url.hostname === 'amazon.in' || url.hostname.endsWith('.amazon.in')) ? url.toString() : null;
  } catch { return null; }
}

function parseCatalog(value: unknown): CatalogResponse {
  if (!value || typeof value !== 'object' || !('items' in value) || !Array.isArray(value.items)) throw new Error('Invalid catalog');
  const items = value.items.flatMap((entry: unknown): WishlistProduct[] => {
    if (!entry || typeof entry !== 'object') return [];
    const p = entry as Record<string, unknown>;
    const url = safeAmazonProductUrl(p.url);
    if (!url || typeof p.id !== 'string' || typeof p.title !== 'string' || !p.title.trim()) return [];
    return [{ id: p.id, title: p.title, url, image: typeof p.image === 'string' && /^https:\/\//.test(p.image) ? p.image : undefined, price: typeof p.price === 'string' ? p.price : undefined, availability: typeof p.availability === 'string' ? p.availability : undefined }];
  });
  const metadata = value as { updatedAt?: unknown; stale?: unknown; priceFetchFailed?: unknown };
  return {
    items,
    updatedAt: typeof metadata.updatedAt === 'string' ? metadata.updatedAt : undefined,
    stale: metadata.stale === true,
    priceFetchFailed: metadata.priceFetchFailed === true
  };
}

export default function WishlistPage() {
  const [catalog, setCatalog] = useState<CatalogResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [catalogError, setCatalogError] = useState(false);

  const refresh = async (signal?: AbortSignal) => {
    setRefreshing(true);
    try {
      const response = await fetch(CATALOG_ENDPOINT, { cache: 'no-store', signal, headers: { Accept: 'application/json' } });
      if (!response.ok) throw new Error('Catalog unavailable');
      const data = parseCatalog(await response.json());
      if (!signal?.aborted) { setCatalog(data); setCatalogError(false); }
    } catch {
      if (!signal?.aborted) {
        setCatalogError(true);
        setCatalog(previous => previous ? {
          ...previous,
          stale: true,
          items: previous.items.map(({ price: _price, ...item }) => item)
        } : null);
      }
    } finally {
      if (!signal?.aborted) { setLoading(false); setRefreshing(false); }
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    void refresh(controller.signal);
    return () => controller.abort();
  }, []);

  return <main className="w-full px-4 pb-24 pt-10 text-[#F4EDE3] sm:px-6 lg:px-8 xl:px-10">
    <a href={appHref('/')} className="inline-flex items-center gap-2 text-xs text-[#D9A87B] hover:text-[#F3D5AA]"><ArrowLeft size={15} aria-hidden="true" /> Return home</a>
    <header className="mx-auto mt-9 max-w-3xl text-center">
      <span className="inline-flex items-center gap-2 rounded-full border border-[#D9A87B]/40 bg-[#D9A87B]/10 px-4 py-2 text-[11px] uppercase tracking-[.2em] text-[#D9A87B]"><Gift size={14} aria-hidden="true" /> A personal corner</span>
      <h1 className="mt-6 font-serif text-4xl font-light leading-tight text-[#F4D7AE] sm:text-6xl">The Founder's Wishlist</h1>
      <p className="mx-auto mt-4 max-w-2xl text-sm leading-7 text-[#C9C0B6] sm:text-base">A few things I would love to have someday. Gifts are entirely voluntary, with no expectation or obligation.</p>
    </header>

    <section aria-labelledby="wishlist-heading" className="mt-10">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 id="wishlist-heading" className="font-serif text-2xl text-[#F3D5AA] sm:text-3xl">Gift collection</h2>
          <p className="mt-1 text-xs text-[#B6B0A9]">Amazon India · Product prices and availability are determined by Amazon</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => void refresh()} disabled={refreshing} className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[#D9A87B]/40 px-4 text-xs text-[#F3D5AA] hover:bg-[#D9A87B]/10 disabled:opacity-50"><RefreshCw size={15} className={refreshing ? 'animate-spin' : ''} aria-hidden="true" /> Refresh</button>
          <a href={AMAZON_WISHLIST_URL} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#D9A87B] px-4 text-xs font-semibold text-[#17110D] hover:bg-[#F3D5AA]">View Amazon list <ExternalLink size={15} aria-hidden="true" /></a>
        </div>
      </div>

      {loading ? <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" role="status" aria-label="Loading gift collection">
        {Array.from({ length: 8 }, (_, index) => <article key={index} data-wishlist-skeleton-card aria-hidden="true" className={`${index >= 6 ? 'hidden xl:flex' : index >= 4 ? 'hidden lg:flex' : index >= 2 ? 'hidden sm:flex' : 'flex'} min-w-0 flex-col overflow-hidden rounded-xl border border-[#D9A87B]/25 bg-[#15120F] motion-safe:animate-pulse`}>
          <div className="aspect-[4/3] bg-[#2A2621]" />
          <div className="flex flex-1 flex-col gap-3 p-5">
            <div className="h-4 w-5/6 rounded bg-[#39332C]" />
            <div className="h-4 w-2/3 rounded bg-[#39332C]" />
            <div className="mt-4 h-7 w-1/3 rounded bg-[#39332C]" />
            <div className="mt-3 h-11 w-full rounded-lg bg-[#39332C]" />
          </div>
        </article>)}
      </div> : catalog && catalog.items.length > 0 ? <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" aria-live="polite">
        {catalog.items.map(product => <article key={product.id} className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-[#D9A87B]/25 bg-[#15120F]">
          <div className="flex aspect-[4/3] items-center justify-center bg-[#F8F6F2] p-4">
            {product.image ? <img src={product.image} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-full w-full object-contain" /> : <ShoppingBag size={42} className="text-[#8A7966]" aria-hidden="true" />}
          </div>
          <div className="flex flex-1 flex-col p-5">
            <h3 className="line-clamp-3 text-base font-medium leading-6 text-[#F4EDE3]">{product.title}</h3>
            <div className="mt-auto pt-5">
              {product.price && !catalog.stale ? <p className="text-[27px] font-semibold leading-tight tabular-nums text-[#F3D5AA]">{product.price}</p> : <p className="text-sm leading-6 text-[#C9C0B6]">Unable to fetch current price. View gift on Amazon for the latest price.</p>}
              {product.availability && <p className="mt-1 text-xs text-[#B6B0A9]">{product.availability}</p>}
              <a href={product.url} target="_blank" rel="noopener noreferrer" className="mt-4 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#D9A87B] px-4 py-2 text-sm font-semibold text-[#17110D] transition-colors hover:bg-[#F3D5AA] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D9A87B]">View gift on Amazon <ExternalLink size={15} aria-hidden="true" /></a>
            </div>
          </div>
        </article>)}
      </div> : <div className="rounded-xl border border-[#D9A87B]/25 bg-[#15120F] px-6 py-12 text-center" role="status">
        <ShoppingBag size={36} className="mx-auto text-[#D9A87B]" aria-hidden="true" />
        <h3 className="mt-5 font-serif text-2xl text-[#F3D5AA]">{catalogError ? 'Product gallery is temporarily unavailable' : 'No products to display yet'}</h3>
        <p className="mx-auto mt-3 max-w-xl text-sm leading-7 text-[#C9C0B6]">{catalogError ? 'We could not load the gift collection. You can view the current wishlist directly on Amazon.' : 'The current wishlist is available directly on Amazon. You can browse and gift there while the on-site catalog is being connected.'}</p>
        <a href={AMAZON_WISHLIST_URL} target="_blank" rel="noopener noreferrer" className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#D9A87B] px-5 py-3 text-sm font-semibold text-[#17110D]">Browse current Amazon wishlist <ExternalLink size={16} aria-hidden="true" /></a>
      </div>}
      <p className="mt-3 flex items-center gap-2 text-xs text-[#AFA69B]"><Info size={14} aria-hidden="true" /> {catalogError || catalog?.priceFetchFailed ? 'Unable to refresh Amazon prices right now. Check current prices on Amazon.' : catalog?.stale ? 'The catalog is out of date. Check current prices on Amazon.' : catalog?.updatedAt ? 'Prices last checked: ' + catalog.updatedAt : 'Amazon is the authoritative source for the current wishlist.'}</p>
    </section>

    <section aria-labelledby="privacy-heading" className="mt-10 rounded-xl border border-[#D9A87B]/20 bg-[#100F0D] p-6 sm:p-8">
      <div className="flex items-center gap-3"><ShieldCheck size={21} className="text-[#D9A87B]" aria-hidden="true" /><h2 id="privacy-heading" className="font-serif text-2xl text-[#F3D5AA]">A gift, never an obligation</h2></div>
      <p className="mt-3 text-sm leading-7 text-[#C9C0B6]">Gifts do not affect appointment availability, priority, advice, or outcomes. Purchases and delivery are handled by Amazon, not PurvaPhalguni.</p>
      <p className="mt-3 flex items-start gap-2 text-sm leading-7 text-[#C9C0B6]"><LockKeyhole className="mt-1 h-4 w-4 shrink-0 text-[#D9A87B]" aria-hidden="true" /> No private delivery address is published on this page. Review the delivery information shown by Amazon before ordering.</p>
    </section>
  </main>;
}
