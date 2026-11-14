import React, { useEffect, useRef, useState } from 'react';
import { MessageCircle, Instagram, Facebook, Mail, MessageSquareText, X, MessagesSquare } from 'lucide-react';

const GOLD = '#D9A87B';
const contacts = [
  { label: 'WhatsApp', href: '', Icon: MessageCircle, angle: 180 },
  { label: 'Instagram', href: '', Icon: Instagram, angle: 157.5 },
  { label: 'Facebook', href: '', Icon: Facebook, angle: 135 },
  { label: 'Email', href: 'mailto:support@purvaphalguni.com', Icon: Mail, angle: 112.5 },
  { label: 'Feedback', href: '/feedback', Icon: MessageSquareText, angle: 90 },
] as const;

/** Fixed bottom-right contact launcher. Supply verified social URLs via Vite env vars. */
export function FloatingSocialConstellation() {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const links = [
    import.meta.env.VITE_CONTACT_WHATSAPP_URL || '',
    import.meta.env.VITE_CONTACT_INSTAGRAM_URL || '',
    import.meta.env.VITE_CONTACT_FACEBOOK_URL || '',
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
              aria-label={links[index] ? label : label + ' (link coming soon)'}
              aria-disabled={!links[index]} tabIndex={open && links[index] ? 0 : -1}
              onClick={event => { if (!links[index]) event.preventDefault(); else setOpen(false); }}
              className={`absolute bottom-1 right-1 flex h-12 w-12 items-center justify-center rounded-full border border-[#D9A87B]/65 bg-[#111512] text-[#D9A87B] shadow-lg transition-[transform,opacity] duration-500 ease-out focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D9A87B] motion-reduce:transition-none ${open ? 'pointer-events-auto opacity-100' : 'opacity-0'} ${!links[index] ? 'opacity-50 cursor-not-allowed' : 'hover:bg-[#D9A87B] hover:text-[#111512]'}`}
              style={{ transform: open ? `translate(calc(${dx} * ${radius}), calc(${dy} * ${radius}))` : 'translate(0, 0) scale(.6)', transitionDelay: open ? `${index * 40}ms` : '0ms' }}>
              <Icon aria-hidden="true" size={21} strokeWidth={1.7} />
              <span className="sr-only">{label}</span>
            </a>
          );
        })}
      </div>
      {!open && <span className="absolute bottom-3 right-[68px] whitespace-nowrap rounded-full border border-[#D9A87B]/40 bg-[#101412] px-3 py-2 text-xs font-medium text-[#E8D0A8] shadow-lg motion-safe:animate-pulse pointer-events-none">Don't be shy, let's connect</span>}
      <button type="button" aria-label={open ? 'Close contact options' : 'Open contact options'} aria-expanded={open}
        onClick={() => setOpen(value => !value)}
        className="relative flex h-14 w-14 items-center justify-center rounded-full border border-[#F0D5B2] bg-[#D9A87B] text-[#15110E] shadow-[0_5px_30px_#D9A87B44] transition-transform hover:scale-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#D9A87B] motion-reduce:transition-none">
        {open ? <X aria-hidden="true" size={25} /> : <MessagesSquare aria-hidden="true" size={24} />}
      </button>
    </div>
  );
}
