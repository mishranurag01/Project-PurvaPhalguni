import React, { useEffect, useMemo, useState } from 'react';
import { appHref } from '../../shared/appNavigation';
import { Images, X, ChevronLeft, ChevronRight } from 'lucide-react';
import { tarotDeck, type TarotCardGroup } from '../../utils/tarotDeck';

type GalleryItem = {
  title: string;
  src: string;
  type: string;
  group: 'Artwork' | TarotCardGroup;
};

const artwork: GalleryItem[] = [
  { title: 'PurvaPhalguni — Founder Artwork', src: appHref('/og-cover.png'), type: 'Brand & Story', group: 'Artwork' },
  { title: 'Celestial Observatory — Starfield', src: appHref('/astrology-stars.webp'), type: 'Celestial Art', group: 'Artwork' },
  { title: 'Ayurvedic Heritage — Nirgundi', src: appHref('/ayurveda-nirgundi.webp'), type: 'Ayurvedic Heritage', group: 'Artwork' },
];

const items: GalleryItem[] = [
  ...artwork,
  ...tarotDeck.map(card => ({
    title: card.name,
    src: appHref(card.imagePath),
    type: card.group,
    group: card.group,
  })),
];

const filters = ['All', 'Artwork', 'Tarot', 'Major Arcana', 'Wands', 'Cups', 'Swords', 'Pentacles'] as const;
type Filter = typeof filters[number];

export default function GalleryPage() {
  const [selected, setSelected] = useState<number | null>(null);
  const [filter, setFilter] = useState<Filter>('All');

  const visibleItems = useMemo(() => items.filter(item => {
    if (filter === 'All') return true;
    if (filter === 'Tarot') return item.group !== 'Artwork';
    return item.group === filter;
  }), [filter]);

  useEffect(() => {
    const old = document.title;
    document.title = 'Gallery — PurvaPhalguni';
    return () => { document.title = old; };
  }, []);

  useEffect(() => {
    if (selected === null) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSelected(null);
      if (event.key === 'ArrowRight') setSelected(index => index === null ? null : (index + 1) % visibleItems.length);
      if (event.key === 'ArrowLeft') setSelected(index => index === null ? null : (index + visibleItems.length - 1) % visibleItems.length);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selected, visibleItems.length]);

  const selectedItem = selected === null ? null : visibleItems[selected];

  return (
    <main className="min-h-screen bg-[#090909] px-5 py-16 text-[#FAF8F5] sm:px-10">
      <div className="mx-auto w-full max-w-[1440px]">
        <Images size={28} className="mb-5 text-[#D9A87B]" />
        <p className="text-xs uppercase tracking-[.25em] text-[#D9A87B]">An illustrated archive</p>
        <h1 className="mt-3 font-serif text-4xl sm:text-6xl">Celestial Gallery</h1>
        <p className="mt-4 mb-8 max-w-xl text-sm leading-7 text-[#B6B0A9]">
          Explore the complete local 78-card Rider–Waite–Smith collection alongside PurvaPhalguni artwork.
        </p>

        <div className="mb-7 flex flex-wrap gap-2" aria-label="Gallery filters">
          {filters.map(option => (
            <button
              key={option}
              type="button"
              aria-pressed={filter === option}
              onClick={() => { setFilter(option); setSelected(null); }}
              className={`rounded-full border px-4 py-2 text-xs transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D9A87B] ${filter === option ? 'border-[#D9A87B] bg-[#D9A87B] text-[#17120E]' : 'border-[#D9A87B]/30 text-[#E8D9CB] hover:border-[#D9A87B]/70'}`}
            >
              {option}
            </button>
          ))}
          <span className="self-center text-xs text-[#B6B0A9]" aria-live="polite">
            {visibleItems.length} {filter === 'All' ? 'images' : 'cards'}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
          {visibleItems.map((item, index) => (
            <button
              key={item.src}
              type="button"
              onClick={() => setSelected(index)}
              className="overflow-hidden rounded-xl border border-[#D9A87B]/20 bg-[#15120F] text-left transition-colors hover:border-[#D9A87B]/70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#D9A87B]"
            >
              <div className="aspect-[5/8] bg-[#0E0D0C]">
                <img src={item.src} alt={item.title} loading={index < 6 ? 'eager' : 'lazy'} decoding="async" className="h-full w-full object-contain" />
              </div>
              <div className="p-3">
                <p className="text-[10px] uppercase tracking-wider text-[#D9A87B]">{item.type}</p>
                <h2 className="mt-1 text-xs leading-snug">{item.title}</h2>
              </div>
            </button>
          ))}
        </div>
      </div>

      {selectedItem && (
        <div role="dialog" aria-modal="true" aria-label={selectedItem.title} className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-black/95 p-4">
          <button type="button" aria-label="Close gallery viewer" onClick={() => setSelected(null)} className="absolute right-5 top-5 p-3 text-white"><X /></button>
          <img src={selectedItem.src} alt={selectedItem.title} className="max-h-[75vh] max-w-full object-contain" />
          <p className="mt-4 text-center text-sm text-[#D9A87B]">{selectedItem.title}</p>
          <p className="mt-1 text-xs text-[#B6B0A9]">{selectedItem.type}</p>
          <div className="mt-4 flex gap-10">
            <button type="button" aria-label="Previous image" onClick={() => setSelected(index => index === null ? null : (index + visibleItems.length - 1) % visibleItems.length)}><ChevronLeft /></button>
            <button type="button" aria-label="Next image" onClick={() => setSelected(index => index === null ? null : (index + 1) % visibleItems.length)}><ChevronRight /></button>
          </div>
        </div>
      )}
    </main>
  );
}
