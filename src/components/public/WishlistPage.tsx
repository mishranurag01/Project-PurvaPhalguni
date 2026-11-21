import React from 'react';
import { Gift, ShieldCheck, ArrowLeft, ExternalLink, RefreshCw, ShoppingBag, LockKeyhole, Info } from 'lucide-react';
import { appHref } from '../../shared/appNavigation';

const AMAZON_WISHLIST_URL = 'https://www.amazon.in/hz/wishlist/ls/1JRSYVO79M3BF?ref_=wl_share';

/**
 * Amazon remains the source of truth for the Founder's Wishlist.
 * Do not render invented products or scrape Amazon in the visitor's browser.
 * A verified server-side catalog adapter can be connected here later.
 */
export default function WishlistPage() {
  return <main className="mx-auto w-full max-w-6xl px-5 pb-24 pt-14 text-[#F4EDE3] sm:px-8 sm:pt-20">
    <a href={appHref('/')} className="inline-flex items-center gap-2 text-xs text-[#D9A87B] hover:text-[#F3D5AA]"><ArrowLeft size={15} aria-hidden="true" /> Return home</a>

    <div className="mx-auto mt-12 max-w-3xl text-center">
      <span className="inline-flex items-center gap-2 rounded-full border border-[#D9A87B]/40 bg-[#D9A87B]/10 px-4 py-2 text-[11px] uppercase tracking-[.2em] text-[#D9A87B]"><Gift size={14} aria-hidden="true" /> A personal corner</span>
      <h1 className="mt-7 font-serif text-5xl font-light leading-tight text-[#F4D7AE] sm:text-7xl">The Founder's Wishlist</h1>
      <p className="mx-auto mt-6 max-w-2xl text-base leading-8 text-[#C9C0B6]">A few things I would love to have someday. If you ever feel like sending a gift, you're welcome to explore. There is absolutely no expectation or obligation.</p>
    </div>

    <section aria-labelledby="wishlist-heading" className="mx-auto mt-14 max-w-4xl rounded-2xl border border-[#D9A87B]/30 bg-[#15120F] p-6 sm:p-10">
      <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <span className="inline-flex items-center gap-2 text-xs uppercase tracking-[.16em] text-[#D9A87B]"><ShoppingBag size={16} aria-hidden="true" /> Amazon India</span>
          <h2 id="wishlist-heading" className="mt-4 font-serif text-3xl text-[#F3D5AA] sm:text-4xl">Explore the gift collection</h2>
          <p className="mt-4 max-w-xl text-sm leading-7 text-[#C9C0B6]">The official Amazon wishlist contains the current items. You can browse them, see Amazon's latest availability and prices, and arrange a gift through Amazon.</p>
        </div>
        <div className="shrink-0 rounded-xl border border-[#D9A87B]/20 bg-[#100F0D] px-4 py-3 text-xs text-[#C9C0B6]">
          <span className="block text-[#D9A87B]">Wishlist source</span>
          <span className="mt-1 block font-mono">Amazon · 1JRSYVO79M3BF</span>
        </div>
      </div>
      <a href={AMAZON_WISHLIST_URL} target="_blank" rel="noopener noreferrer" className="mt-8 inline-flex min-h-12 w-full items-center justify-center gap-3 rounded-xl bg-[#D9A87B] px-6 py-3 text-sm font-semibold text-[#17110D] transition-colors hover:bg-[#F3D5AA] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#D9A87B] sm:w-auto">
        View &amp; gift on Amazon <ExternalLink size={17} aria-hidden="true" />
      </a>
      <p className="mt-4 text-xs leading-6 text-[#AFA69B]">Opens Amazon India in a new tab. Products, prices, checkout, and delivery are handled by Amazon, not PurvaPhalguni.</p>
    </section>

    <section aria-labelledby="sync-heading" className="mx-auto mt-6 max-w-4xl rounded-2xl border border-[#D9A87B]/20 bg-[#100F0D] p-6 sm:p-8">
      <div className="flex items-start gap-4">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#D9A87B]/30 bg-[#D9A87B]/10"><RefreshCw className="h-5 w-5 text-[#D9A87B]" aria-hidden="true" /></div>
        <div>
          <h2 id="sync-heading" className="font-serif text-2xl text-[#F3D5AA]">On-site product gallery is coming</h2>
          <p className="mt-3 text-sm leading-7 text-[#C9C0B6]">We're preparing a reliable way to display Amazon wishlist products directly here. Automatic add/remove synchronization is not active yet. Until it is ready, the Amazon link above always takes you to the current wishlist.</p>
          <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-[#D9A87B]/25 px-3 py-2 text-xs text-[#D9A87B]"><Info size={14} aria-hidden="true" /> Product sync pending verification</div>
        </div>
      </div>
    </section>

    <section aria-labelledby="privacy-heading" className="mx-auto mt-6 max-w-4xl rounded-2xl border border-[#D9A87B]/20 bg-[#100F0D] p-6 sm:p-8">
      <div className="flex items-center gap-3 text-[#D9A87B]"><ShieldCheck size={21} aria-hidden="true" /><h2 id="privacy-heading" className="font-serif text-2xl text-[#F3D5AA]">A gift, never an obligation</h2></div>
      <p className="mt-4 text-sm leading-7 text-[#C9C0B6]">Personal gifts are entirely voluntary and do not affect appointment availability, priority, advice, or outcomes.</p>
      <p className="mt-3 flex items-start gap-2 text-sm leading-7 text-[#C9C0B6]"><LockKeyhole className="mt-1 h-4 w-4 shrink-0 text-[#D9A87B]" aria-hidden="true" /> No private delivery address is published on this page. Please review the delivery details and any information Amazon shows before placing an order.</p>
    </section>
  </main>;
}
