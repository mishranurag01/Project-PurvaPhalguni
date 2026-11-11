import { appHref } from '../../shared/appNavigation';
import React from 'react';
import { WebsiteSettings, UserRole } from '../../types/practice';
import { Sparkles, Shield, HeartPulse, Lock, Mail, Phone, MapPin, X } from 'lucide-react';

interface PublicFooterProps {
  settings: WebsiteSettings;
  onOpenSignIn: () => void;
  onNavigate: (tab: 'home' | 'services' | 'about' | 'booking') => void;
}

export const PublicFooter: React.FC<PublicFooterProps> = ({
  settings,
  onOpenSignIn,
  onNavigate
}) => {
  const openPolicy = (type: string) => { window.history.pushState({}, '', appHref(`/policy?document=${encodeURIComponent(type)}`)); window.dispatchEvent(new PopStateEvent('popstate')); window.scrollTo(0, 0); };

  return (
    <footer className="bg-[#0F172A] text-[#FAF8F5] pt-16 pb-12 border-t border-[#1E293B]">
      <div className="w-full mx-auto px-5 sm:px-8 lg:px-12 2xl:px-20">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-10 xl:gap-16 pb-12 border-b border-[#1E293B]">
          {/* Brand & Purpose Column */}
          <div className="md:col-span-2 space-y-4">
            <div className="flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-[#C59B4B]" />
              <span className="font-serif text-2xl font-light tracking-[0.16em] text-white">
                PURVAPHALGUNI
              </span>
            </div>

            <p className="text-xs text-[#C59B4B] uppercase tracking-[0.2em] font-mono">
              Medical Astrology &amp; Cartomancy
            </p>

            <p className="text-xs text-[#94A3B8] max-w-xl leading-relaxed">
              Where celestial patterns meet the language of health and human experience. An intellectual observatory combining classical sidereal mechanics with hermetic symbolic cartomancy.
            </p>

            <div className="p-3.5 rounded-xl bg-[#1E293B]/70 border border-[#334155] text-xs text-[#CBD5E1] space-y-1.5 max-w-xl">
              <div className="flex items-center gap-2 text-[#C59B4B] font-semibold text-[11px] uppercase tracking-wider">
                <HeartPulse className="w-4 h-4" />
                <span>Mandatory Non-Medical Disclaimer</span>
              </div>
              <p className="text-[11px] leading-relaxed text-[#94A3B8]">
                {settings.requiredDisclaimer}
              </p>
            </div>
          </div>

          {/* Quick Navigation Links */}
          <div>
            <h5 className="text-xs font-semibold uppercase tracking-wider text-[#C59B4B] mb-3">
              Practice Navigation
            </h5>
            <ul className="space-y-2 text-xs text-[#94A3B8]">
              <li>
                <button
                  onClick={() => {
                    onNavigate('home');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="hover:text-white hover:translate-x-1 transition-all duration-200"
                >
                  Home Sanctuary
                </button>
              </li>
              <li>
                <button
                  onClick={() => {
                    onNavigate('services');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="hover:text-white hover:translate-x-1 transition-all duration-200"
                >
                  Services &amp; Plans
                </button>
              </li>
              <li>
                <a href={appHref('/ram-shalaka')} className="hover:text-white hover:translate-x-1 inline-block transition-all duration-200">राम शलाका प्रश्नावली · Free</a>
              </li>
              <li>
                <button
                  onClick={() => {
                    onNavigate('about');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="hover:text-white hover:translate-x-1 transition-all duration-200"
                >
                  About &amp; Ethical Code
                </button>
              </li>
              <li>
                <button
                  onClick={() => {
                    onNavigate('booking');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="hover:text-white hover:translate-x-1 transition-all duration-200"
                >
                  Book a Consultation
                </button>
              </li>
            </ul>
          </div>

          {/* Contact & Portals */}
          <div>
            <h5 className="text-xs font-semibold uppercase tracking-wider text-[#C59B4B] mb-3">
              Sanctuary Gates
            </h5>
            <div className="space-y-2 text-xs text-[#94A3B8] mb-4">
              <div className="flex items-center gap-2">
                <Mail className="w-3.5 h-3.5 text-[#C59B4B]" />
                <span>{settings.contactEmail && !/example\.com|demo@/i.test(settings.contactEmail) ? settings.contactEmail : "Email address to be announced"}</span>
              </div>
              <div className="flex items-center gap-2">
                <Phone className="w-3.5 h-3.5 text-[#C59B4B]" />
                <span>{settings.contactPhone && !/555|010-0000|example/i.test(settings.contactPhone) ? settings.contactPhone : "Indian contact number (+91) to be announced"}</span>
              </div>
              <div className="flex items-start gap-2">
                <MapPin className="w-3.5 h-3.5 text-[#C59B4B] shrink-0 mt-0.5" />
                <span>{settings.officeLocation && !/prototype|example|suite 100/i.test(settings.officeLocation) ? settings.officeLocation : "Location to be announced"}</span>
              </div>
            </div>

            <div className="pt-2 border-t border-[#1E293B] space-y-2 text-xs">
              <span className="text-[10px] uppercase tracking-wider text-[#94A3B8] block font-mono">
                Practice Access:
              </span>
              <div>
                <button
                  onClick={onOpenSignIn}
                  className="px-3 py-1.5 rounded-lg bg-[#1E293B] text-white hover:bg-[#334155] text-xs transition-colors inline-flex items-center gap-1.5 border border-white/10"
                >
                  <Lock className="w-3 h-3 text-[#C59B4B]" />
                  <span>Portal Sign In</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Legal Bar */}
        <div className="pt-8 flex flex-col sm:flex-row items-center justify-between text-xs text-[#94A3B8] gap-4">
          <p>© {new Date().getFullYear()} PURVAPHALGUNI. All rights reserved.</p>

          <div className="flex flex-wrap items-center gap-4 text-[11px]">
            <button onClick={() => openPolicy('privacy')} className="hover:text-[#CBD5E1] transition-colors">
              Privacy Policy
            </button>
            <span>·</span>
            <button onClick={() => openPolicy('terms')} className="hover:text-[#CBD5E1] transition-colors">
              Terms of Service
            </button>
            <span>·</span>
            <button onClick={() => openPolicy('consent')} className="hover:text-[#CBD5E1] transition-colors">
              Consent Policy
            </button>
            <span>·</span>
            <button onClick={() => openPolicy('disclaimer')} className="hover:text-[#CBD5E1] transition-colors">
              Legal Disclaimer
            </button>
          </div>
        </div>
      </div>

    </footer>
  );
};
