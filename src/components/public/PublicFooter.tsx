import { appHref } from '../../shared/appNavigation';
import React from 'react';
import { WebsiteSettings } from '../../types/practice';
import { Sparkles, HeartPulse, Lock, Mail, Phone, MapPin, Gift } from 'lucide-react';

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
          <div className="lg:col-span-2 space-y-5">
            <div className="flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-[#D9A87B]" />
              <span className="font-serif text-2xl font-light tracking-[0.16em] text-white">
                PURVAPHALGUNI
              </span>
            </div>

            <p className="text-sm text-[#D9A87B] uppercase tracking-[0.2em] font-mono">
              Medical Astrology &amp; Cartomancy
            </p>

            <p className="text-sm text-[#B6B0A9] max-w-xl leading-relaxed">
              Explore celestial rhythms, traditional knowledge and symbolic reflection with curiosity and care. The sky is a map, not a verdict.
            </p>

            <div className="w-full rounded-2xl border border-[#D9A87B]/30 bg-[#15120F] px-4 py-4 sm:px-5 sm:py-5 space-y-2">
              <div className="flex items-center gap-3 text-[#F3D5AA] font-serif text-lg font-medium">
                <HeartPulse className="w-5 h-5 shrink-0" />
                <span>Medical &amp; Ethical Notice</span>
              </div>
              <p className="text-sm leading-6 text-[#B6B0A9]">
                Astrology and cartomancy are offered for reflective and educational guidance, not medical diagnosis or treatment. Professional medical consultations are planned for the future and will begin only after the necessary qualifications, registration and legal requirements are met. Any diagnosis requires appropriate clinical assessment and investigations.
              </p>
            </div>
              {/* Personal gifting is optional and separate from consultations. */}
            <div className="rounded-2xl border border-[#D9A87B]/30 bg-[#15120F] px-4 py-4 sm:px-5 sm:py-5">
              <div className="flex items-start gap-3"><Gift className="mt-1 h-5 w-5 shrink-0 text-[#D9A87B]" aria-hidden="true" /><div><h5 className="font-serif text-lg text-[#F3D5AA]">A little something for the founder</h5><p className="mt-2 text-sm leading-6 text-[#B6B0A9]">Explore a personal wishlist, if you'd like. Gifts are never expected and never affect consultations or services.</p></div></div>
              <a href={appHref('/wishlist')} className="mt-4 inline-flex items-center gap-2 rounded-lg border border-[#D9A87B]/60 px-4 py-2 text-sm font-semibold text-[#F3D5AA] transition-colors hover:bg-[#D9A87B]/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D9A87B] ">Explore wishlist <Gift className="h-4 w-4" aria-hidden="true" /></a>
            </div>

          </div>

          <nav aria-label="Footer navigation" className="lg:col-span-2 grid grid-cols-2 gap-x-5 gap-y-9 sm:gap-x-10">
            {[
              { title:'Explore', items:[
                ['Home','home'],['Consultations & Plans','services'],['Shri Ram Shalaka Prashnavali','/ram-shalaka'],['Daily Horoscope & Panchang','/#daily-horoscope'],['Celestial Observatory','/#observatory'],['Daily Affirmation','/#daily-affirmation']] },
              { title:'Our Disciplines', items:[
                ['Astrology','/#observatory'],['Ayurveda & Humoral Rhythm','/#medical-astrology'],['Cartomancy','/#cartomancy'],['About','about']] },
              { title:'Services & Resources', items:[
                ['Book a Consultation','booking'],['Audio Library','/audio-library'],['Gallery','/gallery'],["Founder's Wishlist",'/wishlist'],['Cookie Settings','cookies']] },
              { title:'Legal & Policies', items:[
                ['Terms and Conditions','/terms-and-conditions'],['Refund Policy','/refund-policy'],['Privacy Policy','/privacy-policy'],['Consent Policy','/policy?document=consent'],['Legal Disclaimer','/policy?document=disclaimer']] }
            ].map(group=><div key={group.title} className="min-w-0 self-start">
              <h5 className="mb-4 font-serif text-base text-[#D9A87B]">{group.title}</h5>
              <ul className="space-y-3">{group.items.map(([label,target])=><li key={label}>
                {target.startsWith('/') ? (
                  <a href={appHref(target)} className="inline-flex text-left text-sm leading-6 text-[#C9C0B6] transition-colors hover:text-[#F5D9B0] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#D9A87B]">
                    {label}
                  </a>
                ) : (
                  <button type="button" className="text-left text-sm leading-6 text-[#C9C0B6] transition-colors hover:text-[#F5D9B0] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#D9A87B]"
                    onClick={()=>{
                      if(target==='cookies'){window.dispatchEvent(new Event('open-cookie-settings'));return;}
                      if(target==='home'||target==='services'||target==='about'||target==='booking'){onNavigate(target);return;}
                    }}>{label}</button>
                )}
              </li>)}</ul>
            </div>)}
          </nav>

          {/* Contact & Portals */}
          <div>
            <h5 className="text-sm font-semibold uppercase tracking-wider text-[#D9A87B] mb-3">
              Contact &amp; Access
            </h5>
            <div className="space-y-2 text-sm text-[#B6B0A9] mb-4">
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

            <div className="pt-2 border-t border-[#D9A87B]/20 space-y-2 text-sm">
              <span className="text-xs uppercase tracking-wider text-[#B6B0A9] block font-mono">
                Account Access:
              </span>
              <div>
                <button
                  onClick={onOpenSignIn}
                  className="px-3 py-1.5 rounded-lg bg-[#191510] text-white hover:bg-[#33271C] text-sm transition-colors inline-flex items-center gap-1.5 border border-white/10"
                >
                  <Lock className="w-3 h-3 text-[#D9A87B]" />
                  <span>Sign In</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Legal Bar */}
        <div className="pt-8 flex flex-col sm:flex-row items-center justify-between text-sm text-[#B6B0A9] gap-4">
          <p>© {new Date().getFullYear()} PURVAPHALGUNI. All rights reserved.</p>


        </div>
      </div>

    </footer>
  );
};
