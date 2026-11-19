import React, { useEffect, useRef, useState } from 'react';
import { appHref } from '../../shared/appNavigation';
import { Pause, Play, Headphones, ArrowUpRight, Github } from 'lucide-react';
const recordings = [
  {group:'About Narrations',title:'About PurvaPhalguni — English',reference:'Founder narrative · English',file:'purvaphalguni-en.opus'},
  {group:'About Narrations',title:'About PurvaPhalguni — Hindi',reference:'Founder narrative · Hindi',file:'purvaphalguni-hi.opus'},
  ...(['Kapha','Pitta','Vata'] as const).flatMap((dosha) => [
    {group:'Dosha Karma',title:dosha+' Karma',reference:'Ashtanga Hridaya · Sutrasthana 11/1–3',file:dosha==='Kapha'?'Kpha Karma.opus':dosha+' Karma.opus'},
    {group:'Prakriti Shlokas',title:dosha+' Prakriti',reference:'Charaka Samhita · Vimanasthana 8/'+({Kapha:96,Pitta:97,Vata:98}[dosha]),file:dosha+' Prakriti.opus'}
  ]),
  {group:'Dosha Stages & Prasara',title:'Sanchaya · Prakopa · Prasara',reference:'Ashtanga Hridaya · Sutrasthana 12',file:'Chyo Vridhi swadhamnyev.opus'},
  {group:'Dosha Stages & Prasara',title:'Kapha Prasara',reference:'Sushruta Samhita · Sutrasthana 21/32',file:'Arochaka vipak.opus'},
  {group:'Dosha Stages & Prasara',title:'Pitta Prasara',reference:'Sushruta Samhita · Sutrasthana 21/32',file:'Aushchosha Paridhah.opus'},
  {group:'Dosha Stages & Prasara',title:'Vata Prasara',reference:'Sushruta Samhita · Sutrasthana 21/32',file:'Evam Parkupitanam.opus'},
  {group:'Samanya Chikitsa',title:'Kapha Samanya Chikitsa',reference:'Ashtanga Hridaya · Sutrasthana 13',file:'Shleshmano vidhina yukta.opus'},
  {group:'Samanya Chikitsa',title:'Pitta Samanya Chikitsa',reference:'Ashtanga Hridaya · Sutrasthana 13',file:'pitasya sarpi.opus'},
  {group:'Samanya Chikitsa',title:'Vata Samanya Chikitsa',reference:'Ashtanga Hridaya · Sutrasthana 13',file:'vatasyaupkarama.opus'},
];
export default function AudioLibraryPage() {
 const player=useRef<HTMLAudioElement>(null);
 const [active,setActive]=useState<string|null>(null);
 const [playing,setPlaying]=useState(false);
 const [error,setError]=useState(false);
 const routeFor=(title:string)=>{const match=title.match(/^(Kapha|Pitta|Vata) /);return match?appHref('/ayurveda/'+match[1].toLowerCase()):null;};
 useEffect(()=>{const title=document.title;document.title='Audio Library — PurvaPhalguni';return()=>{document.title=title;player.current?.pause();};},[]);
 const toggle=async(file:string)=>{
  const audio=player.current;if(!audio)return;
  if(active===file&&!audio.paused){audio.pause();return;}
  setError(false);
  if(active!==file){audio.pause();audio.src=appHref('/'+encodeURIComponent(file));audio.load();setActive(file);}
  try{await audio.play();}catch{setError(true);setPlaying(false);}
 };
 return <main className="min-h-screen bg-[#090909] px-5 py-16 text-[#FAF8F5] sm:px-10">
  <div className="mx-auto max-w-5xl">
   <div className="mb-12 border-b border-[#D9A87B]/25 pb-9"><Headphones className="mb-5 text-[#D9A87B]" size={28}/><p className="text-xs uppercase tracking-[.25em] text-[#D9A87B]">The voices of PurvaPhalguni</p><h1 className="mt-3 font-serif text-4xl sm:text-6xl">Audio Library</h1><p className="mt-4 max-w-2xl text-sm leading-7 text-[#B6B0A9]">Founder narrations and classical Ayurvedic shloka recitations, gathered in one place. Each recording retains its own meaning and source.</p></div>
   <audio ref={player} preload="none" onPlay={()=>setPlaying(true)} onPause={()=>setPlaying(false)} onEnded={()=>setPlaying(false)} onError={()=>{setPlaying(false);setError(true);}}/>
   {Array.from(new Set(recordings.map(r=>r.group))).map(group=><section key={group} className="mb-12"><h2 className="mb-5 font-serif text-2xl text-[#D9A87B]">{group}</h2><div className="grid gap-3 sm:grid-cols-2">{recordings.filter(r=>r.group===group).map(r=><article key={r.file} className="relative flex items-center gap-4 rounded-xl border border-[#D9A87B]/20 bg-[#15120F] p-4 pr-12"><button type="button" onClick={()=>void toggle(r.file)} aria-label={(active===r.file&&playing?'Pause ':'Play ')+r.title} className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-[#D9A87B]/60 text-[#D9A87B] hover:bg-[#D9A87B]/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D9A87B]">{active===r.file&&playing?<Pause size={20}/>:<Play size={20}/>}</button><div className="min-w-0"><h3 className="font-medium text-sm">{r.title}</h3><p className="mt-1 text-xs leading-5 text-[#B6B0A9]">{r.reference}</p>{active===r.file&&error&&<p role="alert" className="mt-1 text-xs text-rose-300">Recording unavailable.</p>}</div>{routeFor(r.title)&&<a href={routeFor(r.title)!} aria-label={"Read the "+r.title+" shloka on its dosha page"} title={"Read "+r.title+" shloka"} className="absolute right-3 top-3 rounded-md p-2 text-[#D9A87B] transition-colors hover:bg-[#D9A87B]/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#D9A87B]"><ArrowUpRight size={18} aria-hidden="true"/></a>}</article>)}</div></section>)}
   <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#D9A87B]/20 pt-6 text-xs leading-6 text-[#B6B0A9]"><p>With thanks to Vāgdhenu, the freely available Sanskrit chant synthesis project used to create our shloka recitations.</p><a href="https://github.com/prathoshap/vagdhenu" target="_blank" rel="noopener noreferrer" aria-label="Vāgdhenu on GitHub (opens in new tab)" className="inline-flex items-center gap-2 rounded-lg border border-[#D9A87B]/30 px-3 py-2 text-[#D9A87B] hover:bg-[#D9A87B]/10"><Github size={19} aria-hidden="true"/> Vāgdhenu <ArrowUpRight size={14} aria-hidden="true"/></a></div>
  </div></main>;
}
