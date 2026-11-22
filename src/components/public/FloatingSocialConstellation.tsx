import React, { useEffect, useMemo, useRef, useState } from 'react';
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

/** Draggable, viewport-bound contact constellation with space-aware orbit. */
const SIZE = 52;
const PAD = 16;
const STORAGE_KEY = 'pf-contact-position-v2'; // Reset legacy coordinates that could initialize the button in the center.
type Point = { x: number; y: number };
const clamp = (value:number,min:number,max:number) => Math.max(min,Math.min(max,value));
const viewport = () => ({ width:window.innerWidth,height:window.innerHeight });
const bounds = (point:Point):Point => {
 const {width,height}=viewport();
 return {x:clamp(point.x,PAD,Math.max(PAD,width-SIZE-PAD)),y:clamp(point.y,PAD,Math.max(PAD,height-SIZE-PAD))};
};
const defaultPoint=():Point=>bounds({x:window.innerWidth-SIZE-24,y:window.innerHeight-SIZE-24});
const readPosition=():Point=>{
 try {const saved=window.localStorage.getItem(STORAGE_KEY);if(saved){const p=JSON.parse(saved);if(typeof p.x==='number'&&typeof p.y==='number'&&Number.isFinite(p.x)&&Number.isFinite(p.y))return bounds(p);}}catch{/* storage may be blocked */}
 return defaultPoint();
};
const ICON_SIZE = 48;
const ICON_INSET = 4; // Tailwind's left-1/top-1 origin for each satellite.
const ICON_GAP = 8;
const MIN_SEPARATION = ICON_SIZE + ICON_GAP;
const degrees = (value:number) => value * Math.PI / 180;

/**
 * All satellites lie on ONE circle centered on the floating button.
 * Search inward-facing headings and arc spans; never clamp individual icons,
 * since that destroys the circular geometry and causes collisions.
 */
function chooseOrbit(point:Point):Point[] {
 const {width,height}=viewport();
 const center={x:point.x+SIZE/2,y:point.y+SIZE/2};
 const count=contacts.length;
 const preferred=Math.atan2(height/2-center.y,width/2-center.x);
 const best:{current:{score:number,positions:Point[]}|null}={current:null};
 const headings=Array.from({length:48},(_,i)=>preferred+degrees(i*7.5));
 for(const radius of [112,128,144,160,180,200,224,248,280,320]){
  for(const span of [90,105,120,135,150,165,180]){
   const chord=2*radius*Math.sin(degrees(span/(count-1))/2);
   if(chord<MIN_SEPARATION)continue;
   for(const heading of headings){
    const positions=Array.from({length:count},(_,i)=>{
     const angle=heading+degrees(-span/2+i*span/(count-1));
     return {x:center.x+radius*Math.cos(angle)-ICON_SIZE/2,
             y:center.y+radius*Math.sin(angle)-ICON_SIZE/2};
    });
    if(positions.some((a,index)=>positions.slice(index+1).some(b=>
      Math.abs(a.x-b.x)<ICON_SIZE&&Math.abs(a.y-b.y)<ICON_SIZE)))continue;
    const overflow=positions.reduce((sum,p)=>{
     const left=Math.max(0,PAD-p.x),right=Math.max(0,p.x+ICON_SIZE-(width-PAD));
     const top=Math.max(0,PAD-p.y),bottom=Math.max(0,p.y+ICON_SIZE-(height-PAD));
     return sum+left*left+right*right+top*top+bottom*bottom;
    },0);
    // Fitting the screen comes first; then prefer a compact inward-facing arc.
    const score=overflow*10000+radius*2+Math.abs(span-120)*0.2;
    if(!best.current||score<best.current.score)best.current={score,positions};
   }
  }
  if(best.current&&best.current.score<1000)break;
 }
 // Tiny viewports cannot physically fit five 48px targets on a single arc.
 // Preserve a true circular arc rather than collapsing icons onto each other.
 const selected:Point[]=best.current?.positions??[];
 return selected.map(p=>({x:p.x-point.x-ICON_INSET,y:p.y-point.y-ICON_INSET}));
}
export function FloatingSocialConstellation() {
 const [open,setOpen]=useState(false);
 const [position,setPosition]=useState<Point|null>(null);
 const [windowSize,setWindowSize]=useState({width:0,height:0});
 const root=useRef<HTMLDivElement>(null);
 const drag=useRef<{id:number,startX:number,startY:number,origin:Point,moved:boolean}|null>(null);
 const suppressClick=useRef(false);
 const [dragging,setDragging]=useState(false);
 useEffect(()=>{
  setWindowSize(viewport());
  setPosition(readPosition());
  const resize=()=>{setWindowSize(viewport());setPosition(previous=>previous?bounds(previous):defaultPoint());};
  window.addEventListener('resize',resize);
  return ()=>window.removeEventListener('resize',resize);
 },[]);
 useEffect(()=>{
  if(!position)return;
  try{window.localStorage.setItem(STORAGE_KEY,JSON.stringify(position));}catch{/* nonessential preference */}
 },[position]);
 useEffect(()=>{
  if(!open)return;
  const outside=(event:PointerEvent)=>{if(root.current&&!root.current.contains(event.target as Node))setOpen(false);};
  const escape=(event:KeyboardEvent)=>{if(event.key==='Escape')setOpen(false);};
  document.addEventListener('pointerdown',outside);
  document.addEventListener('keydown',escape);
  return ()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape);};
 },[open]);
 const begin=(event:React.PointerEvent<HTMLButtonElement>)=>{
  if(event.button!==0||!position)return;
  suppressClick.current=false;
  drag.current={id:event.pointerId,startX:event.clientX,startY:event.clientY,origin:position,moved:false};
  event.currentTarget.setPointerCapture(event.pointerId);
 };
 const move=(event:React.PointerEvent<HTMLButtonElement>)=>{
  const d=drag.current;if(!d||d.id!==event.pointerId)return;
  const dx=event.clientX-d.startX,dy=event.clientY-d.startY;
  if(!d.moved&&Math.hypot(dx,dy)>7){d.moved=true;suppressClick.current=true;setDragging(true);setOpen(false);}
  if(d.moved)setPosition(bounds({x:d.origin.x+dx,y:d.origin.y+dy}));
 };
 const finish=(event:React.PointerEvent<HTMLButtonElement>)=>{
  const d=drag.current;if(!d||d.id!==event.pointerId)return;
  if(d.moved){suppressClick.current=true;setDragging(false);}
  drag.current=null;
  if(event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId);
 };
 const point=position??{x:0,y:0};
 const offsets=useMemo(()=>open&&position?chooseOrbit(position):[],[open,position,windowSize]);
 const {width}=windowSize;
 const bubbleRight=position ? point.x+SIZE/2>width/2 : true;
 return <div ref={root} className="fixed z-[90] isolate" style={{left:point.x,top:point.y,width:SIZE,height:SIZE,visibility:position?'visible':'hidden'}} aria-label="Connect with PurvaPhalguni">
  {contacts.map(({label,Icon},index)=>{
   const offset=offsets[index]??{x:0,y:0};
   const href=label==='Facebook'?'':contacts[index].href;
   return <a key={label} href={href||undefined} target={index<3?'_blank':undefined} rel={index<3?'noopener noreferrer':undefined}
    aria-label={href?label:label+' (unavailable)'} aria-disabled={!href} tabIndex={open&&href?0:-1}
    onClick={event=>{if(!href)event.preventDefault();else setOpen(false);}}
    className={`absolute left-1 top-1 flex h-12 w-12 items-center justify-center rounded-full border border-[#D9A87B]/65 bg-[#111512] text-[#D9A87B] shadow-lg transition-[transform,opacity] duration-300 ease-out focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D9A87B] motion-reduce:transition-none ${open?'pointer-events-auto opacity-100':'pointer-events-none opacity-0'} ${!href?'cursor-not-allowed':'hover:bg-[#D9A87B] hover:text-[#111512]'}`}
    style={{transform:open?`translate(${offset.x}px,${offset.y}px)`:'translate(0,0) scale(.6)',transitionDelay:open?`${index*35}ms`:'0ms'}}>
    <Icon size={21}/><span className="sr-only">{label}</span>
   </a>;
  })}
  {!open&&!dragging&&<span className={`absolute bottom-[calc(100%+12px)] whitespace-nowrap rounded-full border border-[#D9A87B]/40 bg-[#101412] px-3 py-2 text-xs font-medium text-[#E8D0A8] shadow-lg motion-safe:animate-pulse pointer-events-none ${bubbleRight?'right-0':'left-0'}`}>Don't be shy, let's connect</span>}
  <button type="button" aria-label={open?'Close contact options':'Open contact options'} aria-expanded={open}
   onPointerDown={begin} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish}
   onClick={()=>{if(suppressClick.current){suppressClick.current=false;return;}setOpen(value=>!value);}}
   style={{touchAction:'none',cursor:dragging?'grabbing':'grab'}}
   className="relative flex h-[52px] w-[52px] items-center justify-center rounded-full border border-[#F0D5B2] bg-[#D9A87B] text-[#15110E] shadow-[0_5px_30px_#D9A87B44] transition-transform hover:scale-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#D9A87B] motion-reduce:transition-none">
   {open?<X aria-hidden="true" size={24}/>:<WhatsAppIcon size={25}/>}
  </button>
 </div>;
}
