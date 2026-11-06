import { appHref } from '../../shared/appNavigation';
import { ArrowLeft, Orbit } from 'lucide-react';
import Starfield from '../../features/about/scene/Starfield';

export default function NotFoundPage() {
  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#03050c] px-6 py-20 text-center text-[#f1e9d8]">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0" style={{background:'radial-gradient(ellipse at 50% 45%, #19233c 0%, #070b16 45%, #03050c 85%)'}}/>
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-90"><Starfield/></div>
      <div className="relative z-10 mx-auto max-w-2xl">
        <Orbit size={54} strokeWidth={1} className="mx-auto mb-7 text-[#c6a66b]" aria-hidden="true"/>
        <p className="text-xs uppercase tracking-[.35em] text-[#c6a66b]">PurvaPhalguni / Lost in the cosmos</p>
        <h1 className="mt-5 font-serif text-[clamp(90px,20vw,180px)] leading-none text-[#e6d1a3]">404</h1>
        <h2 className="mt-5 font-serif text-3xl leading-tight sm:text-4xl">Looks like you are lost among the stars and galaxies…</h2>
        <p className="mx-auto mt-5 max-w-lg text-base leading-relaxed text-[#aab3c5]">The destination you're looking for doesn't exist in this part of the universe.</p>
        <a href={appHref('/')} className="mt-10 inline-flex min-h-12 items-center justify-center gap-3 rounded-full border border-[#c6a66b] px-7 py-3 text-sm font-medium tracking-wide text-[#e9d8b3] transition hover:bg-[#c6a66b] hover:text-[#03050c]"><ArrowLeft size={17} aria-hidden="true"/> Return Home</a>
      </div>
    </main>
  );
}
