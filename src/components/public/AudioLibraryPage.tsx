import './audioLibrary.css';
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
 const routeFor=(title:string)=>{if(title.startsWith('About PurvaPhalguni'))return appHref('/about');const match=title.match(/^(Kapha|Pitta|Vata) /);return match?appHref('/ayurveda/'+match[1].toLowerCase()):null;};
 useEffect(()=>{const title=document.title;document.title='Audio Library — PurvaPhalguni';return()=>{document.title=title;player.current?.pause();};},[]);
 const toggle=async(file:string,folder:string)=>{
  const audio=player.current;if(!audio)return;
  if(active===file&&!audio.paused){audio.pause();return;}
  setError(false);
  if(active!==file){audio.pause();audio.src=appHref('/'+folder+'/'+encodeURIComponent(file));audio.load();setActive(file);}
  try{await audio.play();}catch{setError(true);setPlaying(false);}
 };
 return <main className="library min-h-screen px-5 py-16 sm:px-10">
  <div className="mx-auto w-full max-w-[1440px]">
   <div className="mb-12 border-b rule pb-9"><Headphones className="mb-5 accent" size={28}/><p className="text-xs uppercase tracking-[.25em] accent">The voices of PurvaPhalguni</p><h1 className="mt-3 font-serif text-4xl sm:text-6xl">Audio Library</h1><p className="mt-4 max-w-2xl text-sm leading-7 muted">Founder narrations and classical Ayurvedic shloka recitations, gathered in one place. Each recording retains its own meaning and source.</p></div>
   <audio ref={player} preload="none" onPlay={()=>setPlaying(true)} onPause={()=>setPlaying(false)} onEnded={()=>setPlaying(false)} onError={()=>{setPlaying(false);setError(true);}}/>
   {Array.from(new Set(recordings.map(r=>r.group))).map(group=><section key={group} className="mb-12"><h2 className="mb-5 font-serif text-2xl accent">{group}</h2><div className="grid gap-3 sm:grid-cols-2">{recordings.filter(r=>r.group===group).map(r=><article key={r.file} className="relative flex items-center gap-4 rounded-xl border rule card p-4 pr-12"><button type="button" onClick={()=>void toggle(r.file,r.group==='About Narrations'?'about/audio':'Ayurveda/audio')} aria-label={(active===r.file&&playing?'Pause ':'Play ')+r.title} className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border control accent  focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 ">{active===r.file&&playing?<Pause size={20}/>:<Play size={20}/>}</button><div className="min-w-0"><h3 className="font-medium text-sm">{r.title}</h3><p className="mt-1 text-xs leading-5 muted">{r.reference}</p>{active===r.file&&error&&<p role="alert" className="mt-1 text-xs text-rose-300">Recording unavailable.</p>}</div>{routeFor(r.title)&&<a href={routeFor(r.title)!} aria-label={r.title.startsWith("About")?"Visit the About page":"Read the "+r.title+" shloka on its dosha page"} title={r.title.startsWith("About")?"Visit About page":"Read "+r.title+" shloka"} className="absolute right-3 top-3 rounded-md p-2 accent transition-colors  focus-visible:outline focus-visible:outline-2 "><ArrowUpRight size={18} aria-hidden="true"/></a>}</article>)}</div></section>)}
   <div className="flex flex-wrap items-center justify-between gap-4 border-t rule pt-6 text-xs leading-6 muted"><p>Shloka recitations created with Vāgdhenu, a freely available, metre-aware Sanskrit chanting tool that selects a recitation pattern according to the verse metre.</p><a href="https://github.com/prathoshap/vagdhenu" target="_blank" rel="noopener noreferrer" aria-label="Vāgdhenu on GitHub (opens in new tab)" className="vagdhenu-link inline-flex items-center gap-2 rounded-lg border px-3 py-2 "><Github size={19} aria-hidden="true"/> Vāgdhenu <ArrowUpRight size={14} aria-hidden="true"/></a></div>
  </div></main>;
}
