import React from 'react';
import { Gift, BookOpen, Sparkles, PackageCheck, ShieldCheck, ArrowLeft } from 'lucide-react';
import { appHref } from '../../shared/appNavigation';

const ideas = [
  { title: 'Books & curiosities', description: 'Stories, star maps, and ideas worth keeping.', icon: BookOpen },
  { title: 'Tools for creating', description: 'Little things that make learning and building easier.', icon: Sparkles },
  { title: 'Everyday comforts', description: 'Thoughtful, practical little luxuries.', icon: PackageCheck },
];

/** Preview only. Never put a private delivery address or an unverified checkout URL here. */
export default function WishlistPage() {
  return <main className="mx-auto w-full max-w-6xl px-5 pb-24 pt-14 text-[#F4EDE3] sm:px-8 sm:pt-20">
    <a href={appHref('/')} className="inline-flex items-center gap-2 text-xs text-[#D9A87B] hover:text-[#F3D5AA]"><ArrowLeft size={15} aria-hidden="true" /> Return home</a>
    <div className="mx-auto mt-12 max-w-3xl text-center">
      <span className="inline-flex items-center gap-2 rounded-full border border-[#D9A87B]/40 bg-[#D9A87B]/10 px-4 py-2 text-[11px] uppercase tracking-[.2em] text-[#D9A87B]"><Gift size={14} aria-hidden="true" /> A personal corner</span>
      <h1 className="mt-7 font-serif text-5xl font-light leading-tight text-[#F4D7AE] sm:text-7xl">The Founder's Wishlist</h1>
      <p className="mx-auto mt-6 max-w-2xl text-base leading-8 text-[#C9C0B6]">A few things I would love to have someday. If you ever feel like sending a gift, you're welcome to explore. There is absolutely no expectation or obligation.</p>
    </div>
    <div className="mt-14 grid gap-5 md:grid-cols-3">
      {ideas.map(({title,description,icon:Icon}) => <article key={title} className="rounded-2xl border border-[#D9A87B]/25 bg-[#15120F] p-7 transition-colors hover:border-[#D9A87B]/60">
        <div className="mb-8 inline-flex h-14 w-14 items-center justify-center rounded-xl border border-[#D9A87B]/30 bg-[#D9A87B]/10"><Icon className="h-6 w-6 text-[#D9A87B]" aria-hidden="true" /></div>
        <h2 className="font-serif text-2xl text-[#F3D5AA]">{title}</h2><p className="mt-3 text-sm leading-7 text-[#B6B0A9]">{description}</p>
        <span className="mt-7 inline-block text-xs uppercase tracking-wider text-[#D9A87B]/80">Preview collection</span>
      </article>)}
    </div>
    <div className="mx-auto mt-14 max-w-3xl rounded-2xl border border-[#D9A87B]/30 bg-[#100F0D] p-6 text-center sm:p-9">
      <ShieldCheck className="mx-auto h-6 w-6 text-[#D9A87B]" aria-hidden="true" />
      <h2 className="mt-4 font-serif text-2xl text-[#F3D5AA]">Gifting will open soon</h2>
      <p className="mt-3 text-sm leading-7 text-[#C9C0B6]">This is a design preview. Purchasing is disabled until a gifting provider and its recipient-address privacy protections are verified for India. No residential address is published here.</p>
      <p className="mt-3 text-xs leading-6 text-[#AFA69B]">Personal gifts are entirely voluntary and do not affect appointment availability, priority, advice, or outcomes.</p>
    </div>
  </main>;
}
