import React, { useState } from 'react';
import { ArrowLeft, Flower2, RotateCcw } from 'lucide-react';

// Traditional 15×15 Shri Ram Shalaka, row-major order. Every ninth cell
// belongs to one of the nine interwoven Ramcharitmanas chaupais.
const CELLS = ["सु","प्र","उ","बि","हो","मु","ग","ब","सु","नु","बि","घ","धि","इ","द","र","रु","फ","सि","सि","रहिं","बस","हि","मं","ल","न","ल","य","न","अं","सुज","सो","ग","सु","कु","म","स","ग","त","न","इ","ल","धा","बे","नो","त्य","र","न","कु","जो","म","रि","र","र","अ","की","हो","सं","रा","य","पु","सु","थ","सी","जे","इ","ग","म","सं","क","रे","हो","स","स","नि","त","र","त","र","स","हुँ","ह","ब","ब","प","चि","स","हिं","स","तु","म","का","ा","र","र","म","मि","मी","म्हा","ा","जा","हू","हीं","ा","ा","ता","रा","रे","री","हृ","का","फ","खा","जू","ई","र","रा","पू","द","ल","नि","को","जो","गो","न","मु","जि","यँ","ने","मनि","क","ज","प","स","ल","हि","रा","मि","स","रि","ग","द","न्मु","ख","म","खि","जि","म","त","जं","सिं","ख","नु","न","को","मि","निज","र्क","ग","धु","ध","सु","का","स","र","गु","ब","म","अ","रि","नि","म","ल","ा","न","ढ़","ती","न","क","भ","ना","पु","व","अ","ा","र","ल","ा","ए","तु","र","न","नु","वै","थ","सि","हुँ","सु","म्ह","रा","र","स","स","र","त","न","ख","ा","ज","ा","र","ा","ा","ला","धी","ा","री","ा","हू","हीं","खा","जू","ई","रा","रे"];
const READINGS = [{"verse":"सुनु सिय सत्य असीस हमारी। पूजिहि मन कामना तुम्हारी॥","hindi":"शुभ संकेत — मनोकामना पूर्ण होने की आशा है।","english":"Favourable — the traditional reading indicates fulfilment of the wish.","source":"बालकाण्ड"},{"verse":"प्रबिसि नगर कीजे सब काजा। हृदयँ राखि कोसलपुर राजा॥","hindi":"शुभ संकेत — श्रीराम का स्मरण कर कार्य आरम्भ करें।","english":"Favourable — begin the undertaking with remembrance of Shri Ram.","source":"सुन्दरकाण्ड"},{"verse":"उघरहिं अंत न होइ निबाहू। कालनेमि जिमि रावन राहू॥","hindi":"अशुभ संकेत — कार्य की सफलता संदिग्ध मानी गई है।","english":"Unfavourable — the traditional reading cautions against this undertaking.","source":"बालकाण्ड"},{"verse":"बिधि बस सुजन कुसंगत परहीं। फनि मनि सम निज गुन अनुसरहीं॥","hindi":"सावधानी — कुसंगति से बचें; सफलता अनिश्चित है।","english":"Caution — avoid harmful company; the outcome remains uncertain.","source":"बालकाण्ड"},{"verse":"होइहि सोइ जो राम रचि राखा। को करि तर्क बढ़ावै साखा॥","hindi":"अनिश्चित संकेत — धैर्य रखें और परिणाम ईश्वर पर छोड़ें।","english":"Uncertain — practice patience and surrender the outcome to God.","source":"बालकाण्ड"},{"verse":"मुद मंगलमय संत समाजू। जो जग जंगम तीरथराजू॥","hindi":"शुभ संकेत — कार्य की सफलता का संकेत है।","english":"Favourable — the traditional reading supports the undertaking.","source":"बालकाण्ड"},{"verse":"गरल सुधा रिपु करहिं मिताई। गोपद सिंधु अनल सितलाई॥","hindi":"अत्यंत शुभ संकेत — बाधाओं के दूर होने की आशा है।","english":"Very favourable — even obstacles may become manageable.","source":"सुन्दरकाण्ड"},{"verse":"बरुन कुबेर सुरेस समीरा। रन सन्मुख धरि काहुँ न धीरा॥","hindi":"अनिश्चित संकेत — सफलता पर संशय है।","english":"Uncertain — the traditional reading does not promise success.","source":"लंकाकाण्ड"},{"verse":"सुफल मनोरथ होहुँ तुम्हारे। रामु लखनु सुनि भए सुखारे॥","hindi":"अत्यंत शुभ संकेत — मनोरथ सिद्धि का संकेत है।","english":"Very favourable — the traditional reading suggests fulfilment.","source":"बालकाण्ड"}];

export const RamShalakaPage: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const [selected, setSelected] = useState<number | null>(null);
  const path = selected === null ? [] : Array.from({ length: 25 }, (_, step) => (selected + step * 9) % 225);
  const reading = selected === null ? null : READINGS[selected % 9];

  return (
    <main className="max-w-5xl mx-auto px-3 sm:px-6 py-8 sm:py-16">
      <button type="button" onClick={onBack} className="inline-flex items-center gap-2 text-xs text-[#64748B] hover:text-[#A87F32] mb-9">
        <ArrowLeft className="w-4 h-4" /> Back to Observatory
      </button>
      <header className="text-center mb-8 sm:mb-11">
        <Flower2 className="w-9 h-9 mx-auto mb-4 text-[#C59B4B]" strokeWidth={1.3} />
        <p className="text-[11px] uppercase tracking-[0.22em] text-[#A87F32] mb-3">Shri Ramcharitmanas · Traditional Devotional Reflection</p>
        <h1 className="font-serif text-[clamp(1.65rem,5vw,3rem)] leading-tight text-[#0F172A]">श्री राम शलाका प्रश्नावली</h1>
        <p className="mt-3 text-sm text-[#64748B]">Shri Ram Shalaka Prashnavali</p>
        <p className="max-w-xl mx-auto mt-5 text-sm leading-relaxed text-[#526071]">मन में श्रीराम का स्मरण करें, अपना प्रश्न सोचें और किसी एक अक्षर को स्पर्श करें। प्रश्न लिखने की आवश्यकता नहीं है।</p>
      </header>
      <section className="rounded-2xl border border-[#E8E2D8] bg-white p-2.5 sm:p-6 shadow-sm overflow-hidden">
        <div className="grid gap-[2px] sm:gap-1" style={{ gridTemplateColumns: 'repeat(15, minmax(0, 1fr))' }} aria-label="Traditional 15 by 15 Shalaka letter grid">
          {CELLS.map((letter, index) => (
            <button type="button" key={index} onClick={() => setSelected(index)}
              aria-label={`Select cell ${index + 1}: ${letter}`}
              aria-pressed={selected === index}
              className={`aspect-square min-w-0 flex items-center justify-center rounded-[3px] sm:rounded-md border text-[clamp(7px,1.75vw,12px)] sm:text-sm md:text-base font-medium leading-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#C59B4B] transition-colors ${selected === index ? 'bg-[#C59B4B] border-[#A87F32] text-white' : selected !== null && path.includes(index) ? 'bg-[#FAF3E3] border-[#EBDAB5] text-[#7A5B20]' : 'bg-[#FCFBF9] border-[#E8E2D8] text-[#334155] hover:bg-[#FAF3E3]'}`}
            >{letter}</button>
          ))}
        </div>
        <p className="mt-4 text-center text-[11px] text-[#78716C]">15 × 15 · 225 अक्षर · प्रत्येक नौवाँ अक्षर स्वतः चुना जाता है।</p>
      </section>
      {reading && (
        <section aria-live="polite" className="mt-8 rounded-2xl border border-[#EBDAB5] bg-[#FAF8F5] p-5 sm:p-10 text-center shadow-sm">
          <p className="text-[11px] uppercase tracking-[0.2em] text-[#A87F32] mb-4">श्रीरामचरितमानस · {reading.source}</p>
          <div className="mx-auto mb-5 h-px w-16 bg-[#C59B4B]/60" /><h2 className="font-serif text-xl sm:text-3xl leading-[1.9] text-[#0F172A] whitespace-pre-line">{reading.verse}</h2>
          <p className="mt-6 text-sm sm:text-base font-medium leading-relaxed text-[#7A5B20]">{reading.hindi}</p>
          <p className="mt-2 text-sm text-[#526071]">{reading.english}</p>
          <p className="mt-6 text-[11px] leading-relaxed text-[#64748B]">Selected square: {selected! + 1} · Every ninth square is highlighted. The traditional result is based on the selected cell, not on a stored question.</p>
          <button type="button" onClick={() => setSelected(null)} className="mt-6 inline-flex items-center gap-2 rounded-xl border border-[#C59B4B]/50 bg-white px-5 py-2.5 text-sm text-[#7A5B20] hover:bg-[#FAF3E3]"><RotateCcw className="w-4 h-4" /> पुनः प्रश्न करें</button>
        </section>
      )}
      <p className="max-w-2xl mx-auto mt-8 text-center text-xs leading-relaxed text-[#78716C]">This is a traditional devotional interpretation, not a verified prediction. No question is entered or stored. For medical, legal or financial decisions, seek qualified advice.</p>
    </main>
  );
};
