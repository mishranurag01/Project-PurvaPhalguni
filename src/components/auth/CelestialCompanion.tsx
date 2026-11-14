import React from 'react';
type Props = { passwordFocused: boolean; passwordVisible: boolean; busy?: boolean };
/** Lightweight SVG celestial companion; no image downloads or animation dependencies. */
export function CelestialCompanion({ passwordFocused, passwordVisible, busy }: Props) {
  const shy = passwordFocused && !passwordVisible;
  return (
    <div className="flex flex-col items-center gap-2" aria-hidden="true">
      <svg viewBox="0 0 200 150" className="h-28 w-40 sm:h-36 sm:w-48" role="img">
        <defs><radialGradient id="companionGlow"><stop stopColor="#D9A87B" stopOpacity=".24"/><stop offset="1" stopColor="#D9A87B" stopOpacity="0"/></radialGradient></defs>
        <circle cx="100" cy="76" r="73" fill="url(#companionGlow)" />
        <circle cx="100" cy="78" r="49" fill="#171B1B" stroke="#D9A87B" strokeWidth="1.5"/>
        <path d="M99 29 A49 49 0 1 0 99 127 A36 36 0 1 1 99 29" fill="#D9A87B" opacity=".85"/>
        <g className="transition-transform duration-500 motion-reduce:transition-none" style={{ transform: shy ? 'translate(15px, -5px)' : 'translate(0px, 0px)' }}>
          <ellipse cx="89" cy="73" rx="3" ry="4" fill="#F6E9D5"/>
          <ellipse cx="113" cy="73" rx="3" ry="4" fill="#F6E9D5"/>
        </g>
        <path d={busy ? 'M91 97 Q101 91 111 97' : shy ? 'M94 97 Q101 94 108 97' : 'M91 94 Q101 105 112 94'} fill="none" stroke="#F6E9D5" strokeWidth="2" strokeLinecap="round"/>
        <g stroke="#D9A87B" strokeWidth="1.5"><path d="M34 29v12m-6-6h12M166 101v12m-6-6h12"/></g>
        <circle cx="151" cy="25" r="2.5" fill="#D9A87B"/>
      </svg>
      <p className="text-[11px] tracking-[.18em] uppercase text-[#BDA98D]">{shy ? 'Your secret is safe' : busy ? 'Aligning the stars' : 'Welcome beneath the stars'}</p>
    </div>
  );
}
