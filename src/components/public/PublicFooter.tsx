import { appHref } from '../../shared/appNavigation';
import React from 'react';
import { WebsiteSettings } from '../../types/practice';
import { Sparkles, HeartPulse, Lock, Mail, Phone, MapPin } from 'lucide-react';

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
  const goToSection = (sectionId: 'medical-astrology' | 'observatory' | 'cartomancy', link: 'observatory' | 'astrology' = 'observatory') => {
    if (window.location.pathname !== appHref('/')) {
      window.location.assign(appHref('/#' + sectionId));
      return;
    }
    onNavigate('home');
    window.dispatchEvent(new CustomEvent('pf-section-navigation', { detail: { sectionId, link } }));
    // Home content may need to mount when returning from another public tab.
    let attempts = 0;
    const scrollWhenReady = () => {
      const target = document.getElementById(sectionId);
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else if (++attempts < 90) {
        window.requestAnimationFrame(scrollWhenReady);
      }
    };
    window.requestAnimationFrame(scrollWhenReady);
  };

  const openPolicy = (type: string) => { window.history.pushState({}, '', appHref(`/policy?document=${encodeURIComponent(type)}`)); window.dispatchEvent(new PopStateEvent('popstate')); window.scrollTo(0, 0); };

  return (
    <footer className="bg-[#090909] text-[#FAF8F5] pt-14 pb-9 border-t border-[#D9A87B]/30">
      <div className="w-full mx-auto px-5 sm:px-8 lg:px-12 2xl:px-20">
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-10 xl:gap-16 pb-12 border-b border-[#D9A87B]/20">
          {/* Brand & Purpose Column */}
          <div className="lg:col-span-2 space-y-4">
            <div className="flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-[#D9A87B]" />
              <span className="font-serif text-2xl font-light tracking-[0.16em] text-white">
                PURVAPHALGUNI
              </span>
            </div>

            <p className="text-xs text-[#D9A87B] uppercase tracking-[0.2em] font-mono">
              Medical Astrology &amp; Cartomancy
            </p>

            <p className="text-sm text-[#B6B0A9] max-w-xl leading-relaxed">
              Explore celestial rhythms, traditional knowledge and symbolic reflection with curiosity and care. The sky is a map, not a verdict.
            </p>

            <div className="p-3.5 rounded-xl bg-[#15120F] border border-[#D9A87B]/25 text-xs text-[#CBD5E1] space-y-1.5 max-w-xl">
              <div className="flex items-center gap-2 text-[#D9A87B] font-semibold text-[11px] uppercase tracking-wider">
                <HeartPulse className="w-4 h-4" />
                <span>Medical &amp; Ethical Notice</span>
              </div>
              <p className="text-[11px] leading-relaxed text-[#B6B0A9]">
                Astrology and cartomancy are offered for reflective and educational guidance, not medical diagnosis or treatment. Professional medical consultations are planned for the future and will begin only after the necessary qualifications, registration and legal requirements are met. Any diagnosis requires appropriate clinical assessment and investigations.
              </p>
            </div>
          </div>

          <nav aria-label="Footer navigation" className="lg:col-span-2 grid grid-cols-2 gap-x-5 gap-y-9 sm:gap-x-10">
            {[
              { title:'Explore', items:[
                ['Home','home'],['Consultations & Plans','services'],['Shri Ram Shalaka Prashnavali','/ram-shalaka'],['Daily Horoscope & Panchang','/#daily-horoscope'],['Celestial Observatory','/#observatory'],['Daily Affirmation','/#daily-affirmation']] },
              { title:'Our Disciplines', items:[
                ['Astrology','/#observatory'],['Ayurveda & Humoral Rhythm','/#medical-astrology'],['Cartomancy','/#cartomancy'],['About','about']] },
              { title:'Services & Resources', items:[
                ['Book a Consultation','booking'],['Audio Library','/audio-library'],['Gallery','/gallery'],['Cookie Settings','cookies']] },
              { title:'Legal & Policies', items:[
                ['Terms and Conditions','/terms-and-conditions'],['Refund Policy','/refund-policy'],['Privacy Policy','/privacy-policy'],['Consent Policy','/policy?document=consent'],['Legal Disclaimer','/policy?document=disclaimer']] }
            ].map(group=><div key={group.title} className="min-w-0 self-start">
              <h5 className="mb-4 font-serif text-base text-[#D9A87B]">{group.title}</h5>
              <ul className="space-y-3">{group.items.map(([label,target])=><li key={label}>
                <button type="button" className="text-left text-xs leading-6 text-[#C9C0B6] transition-colors hover:text-[#F5D9B0] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#D9A87B]"
                  onClick={()=>{
                    if(target==='cookies'){window.dispatchEvent(new Event('pf-open-cookie-settings'));return;}
                    if(target==='home'||target==='services'||target==='about'||target==='booking'){onNavigate(target);return;}
                    if(target.startsWith('/#')){window.location.assign(appHref(target));return;}
                    window.location.assign(appHref(target));
                  }}>{label}</button>
              </li>)}</ul>
            </div>)}
          </nav>

          {/* Contact & Portals */}
          <div>
            <h5 className="text-xs font-semibold uppercase tracking-wider text-[#D9A87B] mb-3">
              Contact &amp; Access
            </h5>
            <div className="space-y-2 text-xs text-[#B6B0A9] mb-4">
              <div className="flex items-center gap-2">
                <Mail className="w-3.5 h-3.5 text-[#D9A87B]" />
                <span>{settings.contactEmail && !/example\.com|demo@/i.test(settings.contactEmail) ? settings.contactEmail : "Email address to be announced"}</span>
              </div>
              <div className="flex items-center gap-2">
                <Phone className="w-3.5 h-3.5 text-[#D9A87B]" />
                <span>{settings.contactPhone && !/555|010-0000|example/i.test(settings.contactPhone) ? settings.contactPhone : "Indian contact number (+91) to be announced"}</span>
              </div>
              <div className="flex items-start gap-2">
                <MapPin className="w-3.5 h-3.5 text-[#D9A87B] shrink-0 mt-0.5" />
                <span>{settings.officeLocation && !/prototype|example|suite 100/i.test(settings.officeLocation) ? settings.officeLocation : "Location to be announced"}</span>
              </div>
            </div>

            <div className="pt-2 border-t border-[#D9A87B]/20 space-y-2 text-xs">
              <span className="text-[10px] uppercase tracking-wider text-[#B6B0A9] block font-mono">
                Account Access:
              </span>
              <div>
                <button
                  onClick={onOpenSignIn}
                  className="px-3 py-1.5 rounded-lg bg-[#191510] text-white hover:bg-[#33271C] text-xs transition-colors inline-flex items-center gap-1.5 border border-white/10"
                >
                  <Lock className="w-3 h-3 text-[#D9A87B]" />
                  <span>Portal Sign In</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Legal Bar */}
        <div className="pt-8 flex flex-col sm:flex-row items-center justify-between text-xs text-[#B6B0A9] gap-4">
          <p>© {new Date().getFullYear()} PURVAPHALGUNI. All rights reserved.</p>

          <div className="flex flex-wrap items-center gap-4 text-[11px]">
            <a href={appHref('/privacy-policy')} className="hover:text-[#D9A87B] transition-colors">
              Privacy Policy
            </a>
            <span>·</span>
            <a href={appHref('/refund-policy')} className="hover:text-[#D9A87B] transition-colors">
              Refund Policy
            </a>
            <span>·</span>
            <a href={appHref('/terms-and-conditions')} className="hover:text-[#D9A87B] transition-colors">
              Terms and Conditions
            </a>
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
