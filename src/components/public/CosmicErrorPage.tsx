import { appHref } from '../../shared/appNavigation';
import { ArrowLeft, RotateCcw, Orbit, WifiOff, AlertTriangle, CloudOff } from 'lucide-react';
import Starfield from '../../features/about/scene/Starfield';

type Kind = '500' | '503' | 'offline';
interface Props { kind: Kind; onRetry?: () => void; }
const content: Record<Kind, { title: string; subtitle: string; description: string }> = {
  '500': { title: '500', subtitle: 'A Disturbance in the Cosmos', description: 'Something unexpected interrupted your journey. Please try again in a moment.' },
  '503': { title: '503', subtitle: 'The Observatory Is Resting', description: 'This service is temporarily unavailable. The rest of the sanctuary may still be accessible.' },
  offline: { title: 'OFFLINE', subtitle: 'Connection to the Cosmos Lost', description: 'Your device appears to be offline. Reconnect to the internet and try again.' },
};
export default function CosmicErrorPage({ kind, onRetry }: Props) {
  const item = content[kind];
  const Symbol = kind === 'offline' ? WifiOff : kind === '503' ? CloudOff : AlertTriangle;
  return <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#03050c] px-6 py-20 text-center text-[#f1e9d8]">
    <div aria-hidden="true" className="pointer-events-none absolute inset-0" style={{background:'radial-gradient(ellipse at 50% 45%, #19233c 0%, #070b16 45%, #03050c 85%)'}}/>
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-90"><Starfield/></div>
    <div className="relative z-10 mx-auto max-w-2xl">
      <Orbit size={54} strokeWidth={1} className="mx-auto mb-7 text-[#c6a66b]" aria-hidden="true"/>
      <p className="text-xs uppercase tracking-[.35em] text-[#c6a66b]">PurvaPhalguni / Celestial interruption</p>
      <h1 className="mt-5 font-serif text-[clamp(64px,16vw,160px)] leading-none text-[#e6d1a3]">{item.title}</h1>
      <h2 className="mt-5 font-serif text-3xl leading-tight sm:text-4xl">{item.subtitle}</h2>
      <p className="mx-auto mt-5 max-w-lg text-base leading-relaxed text-[#aab3c5]">{item.description}</p>
      <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
        <button type="button" onClick={onRetry ?? (() => window.location.reload())} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-[#c6a66b] bg-[#c6a66b] px-7 py-3 text-sm font-medium text-[#03050c] transition hover:bg-[#e5cc97]"><RotateCcw size={17} aria-hidden="true"/> Try Again</button>
        <a href={appHref('/')} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-[#c6a66b] px-7 py-3 text-sm font-medium text-[#e9d8b3] transition hover:bg-[#c6a66b] hover:text-[#03050c]"><ArrowLeft size={17} aria-hidden="true"/> Return Home</a>
      </div>
      <Symbol size={18} className="mx-auto mt-10 text-[#c6a66b]/70" aria-hidden="true"/>
    </div>
  </main>;
}
