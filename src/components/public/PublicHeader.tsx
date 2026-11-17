import React, { useState, useEffect, useRef, useLayoutEffect } from 'react';
import { WebsiteSettings } from '../../types/practice';
import { MagneticButton } from '../MagneticButton';
import { Sparkles, Calendar, Lock, Menu, X, ArrowRight, Compass } from 'lucide-react';

interface PublicHeaderProps {
  settings: WebsiteSettings;
  activeTab: 'home' | 'services' | 'about' | 'booking';
  onNavigate: (tab: 'home' | 'services' | 'about' | 'booking') => void;
  onOpenSignIn: () => void;
  onReplayIntro?: () => void;
  reducedMotion?: boolean;
}

export const PublicHeader: React.FC<PublicHeaderProps> = ({
  settings,
  activeTab,
  onNavigate,
  onOpenSignIn,
  onReplayIntro,
  reducedMotion = false
}) => {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [activeNav, setActiveNav] = useState<string>('');
  const [observatoryLink, setObservatoryLink] = useState<'observatory' | 'astrology'>('observatory');

  const navRef = useRef<HTMLElement>(null);
  const [pill, setPill] = useState<{ left: number; width: number } | null>(null);
  const selectedNav = activeTab === 'about' ? 'about' : activeTab === 'home'
    ? activeNav === 'observatory' ? observatoryLink : activeNav === 'medical-astrology' ? 'ayurveda' : activeNav === 'cartomancy' ? 'cartomancy' : ''
    : '';

  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const measure = () => {
      const button = Array.from(nav.querySelectorAll<HTMLButtonElement>('button[data-nav]'))
        .find(el => el.dataset.nav === selectedNav);
      setPill(button ? { left: button.offsetLeft, width: button.offsetWidth } : null);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(nav);
    nav.querySelectorAll('button[data-nav]').forEach(button => observer.observe(button));
    return () => observer.disconnect();
  }, [selectedNav]);

  useEffect(() => {
    const handleScroll = () => {
      // These IDs occur in document order: Ayurveda, Observatory, Cartomancy.
      const sections = ['medical-astrology', 'observatory', 'cartomancy'];
      const scrollPos = window.scrollY + 140;
      let current = '';
      for (const id of sections) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top + window.scrollY <= scrollPos) current = id;
      }
      setActiveNav(current);
    };
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('resize', handleScroll);
    return () => {
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('resize', handleScroll);
    };
  }, [activeTab]);

  useEffect(() => {
    const handleFooterNavigation = (event: Event) => {
      const detail = (event as CustomEvent<{ sectionId: string; link: 'observatory' | 'astrology' }>).detail;
      if (!detail) return;
      setObservatoryLink(detail.link);
      setActiveNav(detail.sectionId);
    };
    window.addEventListener('pf-section-navigation', handleFooterNavigation);
    return () => window.removeEventListener('pf-section-navigation', handleFooterNavigation);
  }, []);

  const handleNavClick = (sectionId?: string, tabFallback: 'home' | 'services' | 'about' | 'booking' = 'home') => {
    if (sectionId) {
      if (sectionId === 'observatory') setObservatoryLink('observatory');
      setActiveNav(sectionId);
      if (activeTab !== 'home') {
        onNavigate('home');
        setTimeout(() => {
          const el = document.getElementById(sectionId);
          if (el) {
            el.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
        }, 120);
      } else {
        const el = document.getElementById(sectionId);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }
    } else {
      setActiveNav('');
      onNavigate(tabFallback);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    setMobileOpen(false);
  };

  return (
    <header className="sticky top-0 z-40 bg-[#FAF8F5]/90 backdrop-blur-md border-b border-[#E8E2D8]">   
      <div className="w-full mx-auto px-5 sm:px-8 lg:px-8 2xl:px-12 h-20 flex items-center justify-between gap-3 xl:gap-5">
        {/* Left: EXACT BRAND NAME — PURVAPHALGUNI */}
        <button
          type="button"
          onClick={() => {
            onNavigate('home');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className="cursor-pointer select-none group flex shrink-0 items-center gap-3 transition-transform duration-300 active:scale-95"
        >
          <span className="sr-only">Home: </span>
          {/* Subtle Astronomical Lens Emblem */}
          <div className="w-9 h-9 rounded-xl bg-white border border-[#E8E2D8] group-hover:border-[#C59B4B] flex items-center justify-center transition-all duration-300 shadow-2xs group-hover:scale-105">
            <svg
              className="w-4.5 h-4.5 text-[#7A5B20] transition-transform duration-500 group-hover:rotate-45"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
            >
              <circle cx="12" cy="12" r="9" stroke="#E8E2D8" />
              <polygon points="12,3 21,12 12,21 3,12" stroke="#C59B4B" fill="rgba(197, 155, 75, 0.15)" />
              <circle cx="12" cy="12" r="2" fill="#0F172A" />
            </svg>
          </div>

          <div>
            <span
              className="font-serif text-xl max-[360px]:text-base sm:text-2xl font-light max-[360px]:tracking-[0.1em] tracking-[0.16em] sm:tracking-[0.2em] text-[#0F172A] block leading-none group-hover:text-[#7A5B20] transition-colors duration-200"
              style={{ fontFamily: '"Cormorant Garamond", Georgia, serif' }}
            >
              PURVAPHALGUNI
            </span>
            <span className="text-[9px] max-[360px]:text-[7px] uppercase tracking-[0.24em] max-[360px]:tracking-[0.18em] text-[#78716C] mt-1 block font-mono">
              Medical Astrology &amp; Cartomancy
            </span>
          </div>
        </button>

        {/* 
          Center: Minimalist Premium Navigation
          - Observatory
          - Ayurveda
          - Astrology
          - Cartomancy
          - About
        */}
        <nav ref={navRef} aria-label="Primary navigation" className="relative hidden 2xl:flex flex-1 min-w-0 items-center justify-center gap-1 xl:gap-2 2xl:gap-3 rounded-2xl bg-[#EEE7DC]/75 p-1 text-[13px] xl:text-sm tracking-normal font-medium text-[#526071]">
          <span aria-hidden="true" className={`pointer-events-none absolute top-1 bottom-1 rounded-xl border border-[#C59B4B]/70 bg-[#FAF3E3] shadow-sm ${reducedMotion ? '' : 'transition-[left,width,opacity] duration-350 ease-[cubic-bezier(0.22,1,0.36,1)]'}`} style={{ left: pill?.left ?? 0, width: pill?.width ?? 0, opacity: pill ? 1 : 0 }} />
          <button
            data-nav="observatory"
            onClick={() => handleNavClick('observatory')}
            className={`relative z-10 whitespace-nowrap px-2.5 xl:px-3.5 py-2 rounded-xl transition-colors duration-200 cursor-pointer ${
              activeNav === 'observatory' && observatoryLink === 'observatory'
                ? 'text-[#0F172A] font-bold'
                : 'hover:text-[#0F172A]'
            }`}
          >
            Observatory
          </button>

          <button
            data-nav="ayurveda"
            onClick={() => handleNavClick('medical-astrology')}
            className={`relative z-10 whitespace-nowrap px-2.5 xl:px-3.5 py-2 rounded-xl transition-colors duration-200 cursor-pointer ${
              activeNav === 'medical-astrology'
                ? 'text-[#0F172A] font-bold'
                : 'hover:text-[#0F172A]'
            }`}
          >
            Ayurveda
          </button>

          <button
            data-nav="astrology"
            onClick={() => { handleNavClick('observatory'); setObservatoryLink('astrology'); }}
            className={`relative z-10 whitespace-nowrap px-2.5 xl:px-3.5 py-2 rounded-xl transition-colors duration-200 cursor-pointer ${
              activeNav === 'observatory' && observatoryLink === 'astrology'
                ? 'text-[#0F172A] font-bold'
                : 'hover:text-[#0F172A]'
            }`}
          >
            Astrology
          </button>

          <button
            data-nav="cartomancy"
            onClick={() => handleNavClick('cartomancy')}
            className={`relative z-10 whitespace-nowrap px-2.5 xl:px-3.5 py-2 rounded-xl transition-colors duration-200 cursor-pointer ${
              activeNav === 'cartomancy'
                ? 'text-[#0F172A] font-bold'
                : 'hover:text-[#0F172A]'
            }`}
          >
            Cartomancy
          </button>

          <button
            data-nav="about"
            onClick={() => onNavigate('about')}
            className={`relative z-10 whitespace-nowrap px-2.5 xl:px-3.5 py-2 rounded-xl transition-colors duration-200 cursor-pointer ${
              activeNav === 'about-section'
                ? 'text-[#0F172A] font-bold'
                : 'hover:text-[#0F172A]'
            }`}
          >
            About
          </button>
        </nav>

        {/* Right: Actions */}
        <div className="hidden sm:flex shrink-0 items-center gap-2 xl:gap-3">
          {/* Replay Cinematic Ignition Button */}
          {onReplayIntro && (
            <button
              onClick={onReplayIntro}
              className="text-[11px] uppercase tracking-wider text-[#78716C] hover:text-[#7A5B20] px-2.5 py-1.5 rounded-lg hover:bg-white transition-all flex items-center gap-1.5 cursor-pointer"
              title="Experience Celestial Ignition again"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#7A5B20]" />
              <span className="hidden xl:inline">Ignition</span>
            </button>
          )}

          {/* Discreet Sign In Action */}
          <button
            onClick={onOpenSignIn}
            className="px-3 py-2 rounded-xl border border-[#E8E2D8] bg-white text-xs font-medium text-[#526071] hover:text-[#0F172A] hover:border-[#C59B4B] hover:scale-105 active:scale-95 flex items-center gap-1.5 transition-all duration-200 shadow-2xs cursor-pointer"
          >
            <Lock className="w-3.5 h-3.5 text-[#7A5B20]" />
            <span>Sign In</span>
          </button>

          {/* Primary CTA: Enter Observatory */}
          <MagneticButton
            variant="primary"
            onClick={() => {
              onNavigate('booking');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            reducedMotion={reducedMotion}
            className="text-xs py-2.5 px-4.5 shadow-xs hover:scale-105 active:scale-95 transition-transform"
          >
            <Compass className="w-3.5 h-3.5 text-[#7A5B20]" />
            <span>Enter Observatory</span>
          </MagneticButton>
        </div>

        {/* Mobile menu trigger */}
        <button
          onClick={() => setMobileOpen(!mobileOpen)}
          className="2xl:hidden p-2 rounded-xl border border-[#E8E2D8] bg-white text-[#0F172A] cursor-pointer"
          aria-label="Toggle navigation menu"
        >
          {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {/* Mobile Menu Dropdown */}
      {mobileOpen && (
        <div className="2xl:hidden bg-white border-b border-[#E8E2D8] p-5 space-y-3 animate-fade-in-up">
          <button
            onClick={() => handleNavClick('observatory')}
            className="block w-full text-left py-2 text-sm text-[#0F172A] font-medium"
          >
            Observatory
          </button>
          <button
            onClick={() => handleNavClick('medical-astrology')}
            className="block w-full text-left py-2 text-sm text-[#0F172A] font-medium"
          >
            Ayurveda
          </button>
          <button
            onClick={() => { handleNavClick('observatory'); setObservatoryLink('astrology'); }}
            className="block w-full text-left py-2 text-sm text-[#0F172A] font-medium"
          >
            Astrology
          </button>
          <button
            onClick={() => handleNavClick('cartomancy')}
            className="block w-full text-left py-2 text-sm text-[#0F172A] font-medium"
          >
            Cartomancy
          </button>
          <button
            onClick={() => onNavigate('about')}
            className="block w-full text-left py-2 text-sm text-[#0F172A] font-medium"
          >
            About &amp; Ethics
          </button>

          <div className="pt-3 border-t border-[#E8E2D8] space-y-2">
            <MagneticButton
              variant="primary"
              onClick={() => {
                onNavigate('booking');
                setMobileOpen(false);
              }}
              className="w-full text-xs py-3"
            >
              Enter Observatory
            </MagneticButton>

            <button
              onClick={() => {
                onOpenSignIn();
                setMobileOpen(false);
              }}
              className="w-full py-2.5 text-center text-xs font-medium bg-[#FAF8F5] border border-[#E8E2D8] rounded-xl text-[#0F172A] flex items-center justify-center gap-2 hover:border-[#C59B4B]"
            >
              <Lock className="w-3.5 h-3.5 text-[#7A5B20]" />
              <span>Portal Sign In</span>
            </button>

            {onReplayIntro && (
              <button
                onClick={() => {
                  onReplayIntro();
                  setMobileOpen(false);
                }}
                className="w-full py-2 text-center text-[11px] uppercase tracking-wider text-[#78716C] hover:text-[#7A5B20] flex items-center justify-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#7A5B20]" />
                <span>Replay Celestial Ignition</span>
              </button>
            )}
          </div>
        </div>
      )}
    </header>
  );
};
