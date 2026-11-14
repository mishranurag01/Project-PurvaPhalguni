import React, { useEffect, useRef, useState } from 'react';
import { Instagram, Facebook, Mail, MessageSquareText, X } from 'lucide-react';

const WHATSAPP_URL = "https://wa.me/918857887874?text=Namaste!%F0%9F%99%8F%20I've%20been%20exploring%20PurvaPhalguni%20and%20would%20like%20to%20know%20more%20about%20your%20services.%20Could%20you%20please%20guide%20me%3F%F0%9F%AA%B7";
const INSTAGRAM_URL = 'https://www.instagram.com/guy_with_polymorphic_cognition?rpxt=cjQ2MGFiNjA0OXRv';

function WhatsAppIcon({ size = 24 }: { size?: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="currentColor"><path d="M20.52 3.48A11.85 11.85 0 0 0 12.06 0C5.47 0 .1 5.36.1 11.95c0 2.1.55 4.15 1.6 5.96L0 24l6.26-1.64a11.95 11.95 0 0 0 5.8 1.48h.01c6.58 0 11.94-5.36 11.94-11.95a11.88 11.88 0 0 0-3.49-8.41ZM12.07 21.8a9.9 9.9 0 0 1-5.05-1.38l-.36-.22-3.71.98.99-3.62-.23-.37a9.89 9.89 0 0 1-1.52-5.24c0-5.45 4.43-9.88 9.89-9.88a9.8 9.8 0 0 1 6.99 2.9 9.82 9.82 0 0 1 2.9 6.99c0 5.45-4.44 9.88-9.9 9.88Zm5.42-7.41c-.3-.15-1.75-.86-2.02-.96-.27-.1-.47-.15-.67.15-.2.3-.77.96-.95 1.16-.17.2-.35.22-.64.07-.3-.15-1.25-.46-2.38-1.47-.88-.78-1.48-1.75-1.65-2.04-.17-.3-.02-.46.13-.61.14-.13.3-.35.45-.52.15-.18.2-.3.3-.5.1-.2.05-.37-.03-.52-.07-.15-.67-1.61-.92-2.21-.24-.58-.48-.5-.67-.51h-.57c-.2 0-.52.07-.8.37-.27.3-1.04 1.02-1.04 2.48 0 1.46 1.07 2.87 1.22 3.07.15.2 2.1 3.21 5.08 4.5.71.31 1.26.49 1.69.63.71.23 1.36.2 1.87.12.57-.09 1.75-.72 2-1.41.25-.7.25-1.3.17-1.42-.07-.12-.27-.2-.57-.35Z"/></svg>;
}
const contacts = [
  { label: 'WhatsApp', href: WHATSAPP_URL, Icon: WhatsAppIcon, angle: 180 },
  { label: 'Instagram', href: INSTAGRAM_URL, Icon: Instagram, angle: 157.5 },
  { label: 'Facebook', href: '', Icon: Facebook, angle: 135 },
  { label: 'Email', href: 'mailto:support@purvaphalguni.com', Icon: Mail, angle: 112.5 },
  { label: 'Feedback', href: '/feedback', Icon: MessageSquareText, angle: 90 },
] as const;

/** Fixed bottom-right contact launcher. Supply verified social URLs via Vite env vars. */
export function FloatingSocialConstellation() {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const links = [
    WHATSAPP_URL,
    INSTAGRAM_URL,
    '',
    contacts[3].href,
    contacts[4].href,
  ];
  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (root.current && !root.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('pointerdown', onPointer); document.removeEventListener('keydown', onKey); };
  }, [open]);

  return (
    <div ref={root} className="fixed bottom-[max(1.25rem,env(safe-area-inset-bottom))] right-[max(1.25rem,env(safe-area-inset-right))] z-[90] isolate" aria-label="Connect with PurvaPhalguni">
      <div className="absolute bottom-0 right-0 pointer-events-none" style={{ width: 'min(260px, calc(100vw - 28px))', height: 'min(260px, calc(100vw - 28px))' }}>
        {contacts.map(({ label, Icon, angle }, index) => {
          const radius = 'min(188px, calc((100vw - 90px) * .72))';
          const rad = angle * Math.PI / 180;
          const dx = Math.cos(rad);
          const dy = -Math.sin(rad);
          return (
            <a key={label} href={links[index] || undefined} target={index < 3 ? '_blank' : undefined} rel={index < 3 ? 'noopener noreferrer' : undefined}
              aria-label={links[index] ? label : label + ' (unavailable)'}
              aria-disabled={!links[index]} tabIndex={open && links[index] ? 0 : -1}
              onClick={event => { if (!links[index]) event.preventDefault(); else setOpen(false); }}
              className={`absolute bottom-1 right-1 flex h-12 w-12 items-center justify-center rounded-full border border-[#D9A87B]/65 bg-[#111512] text-[#D9A87B] shadow-lg transition-[transform,opacity] duration-500 ease-out focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D9A87B] motion-reduce:transition-none ${open ? 'pointer-events-auto opacity-100' : 'opacity-0'} ${!links[index] ? 'opacity-50 cursor-not-allowed' : 'hover:bg-[#D9A87B] hover:text-[#111512]'}`}
              style={{ transform: open ? `translate(calc(${dx} * ${radius}), calc(${dy} * ${radius}))` : 'translate(0, 0) scale(.6)', transitionDelay: open ? `${index * 40}ms` : '0ms' }}>
              <Icon size={21} />
              <span className="sr-only">{label}</span>
            </a>
          );
        })}
      </div>
      {!open && <span className="absolute bottom-[calc(100%+12px)] right-0 whitespace-nowrap rounded-full border border-[#D9A87B]/40 bg-[#101412] px-3 py-2 text-xs font-medium text-[#E8D0A8] shadow-lg motion-safe:animate-pulse pointer-events-none">Don't be shy, let's connect</span>}
      <button type="button" aria-label={open ? 'Close contact options' : 'Open contact options'} aria-expanded={open}
        onClick={() => setOpen(value => !value)}
        className="relative flex h-14 w-14 items-center justify-center rounded-full border border-[#F0D5B2] bg-[#D9A87B] text-[#15110E] shadow-[0_5px_30px_#D9A87B44] transition-transform hover:scale-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#D9A87B] motion-reduce:transition-none">
        {open ? <X aria-hidden="true" size={25} /> : <WhatsAppIcon size={26} />}
      </button>
    </div>
  );
}
