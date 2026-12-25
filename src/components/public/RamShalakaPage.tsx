import React, { useState } from 'react';
import { ArrowLeft, Flower2, RotateCcw } from 'lucide-react';

// Traditional 15×15 Shri Ram Shalaka, row-major order. Every ninth cell
// belongs to one of the nine interwoven Ramcharitmanas chaupais.
const CELLS = ["सु","प्र","उ","बि","हो","मु","ग","ब","सु","नु","बि","घ","धि","इ","द","र","रु","फ","सि","सि","रहिं","बस","हि","मं","ल","न","ल","य","न","अं","सुज","सो","ग","सु","कु","म","स","ग","त","न","इ","ल","धा","बे","नो","त्य","र","न","कु","जो","म","रि","र","र","अ","की","हो","सं","रा","य","पु","सु","थ","सी","जे","इ","ग","म","सं","क","रे","हो","स","स","नि","त","र","त","र","स","हुँ","ह","ब","ब","प","चि","स","हिं","स","तु","म","का","ा","र","र","म","मि","मी","म्हा","ा","जा","हू","हीं","ा","ा","ता","रा","रे","री","हृ","का","फ","खा","जू","ई","र","रा","पू","द","ल","नि","को","जो","गो","न","मु","जि","यँ","ने","मनि","क","ज","प","स","ल","हि","रा","मि","स","रि","ग","द","न्मु","ख","म","खि","जि","म","त","जं","सिं","ख","नु","न","को","मि","निज","र्क","ग","धु","ध","सु","का","स","र","गु","ब","म","अ","रि","नि","म","ल","ा","न","ढ़","ती","न","क","भ","ना","पु","व","अ","ा","र","ल","ा","ए","तु","र","न","नु","वै","थ","सि","हुँ","सु","म्ह","रा","र","स","स","र","त","न","ख","ा","ज","ा","र","ा","ा","ला","धी","ा","री","ा","हू","हीं","खा","जू","ई","रा","रे"];
const READINGS = [{"verse":"सुनु सिय सत्य असीस हमारी। पूजिहि मन कामना तुम्हारी॥","hindi":"शुभ संकेत — मनोकामना पूर्ण होने की आशा है।","english":"Favourable — the traditional reading indicates fulfilment of the wish.","source":"बालकाण्ड"},{"verse":"प्रबिसि नगर कीजे सब काजा। हृदयँ राखि कोसलपुर राजा॥","hindi":"शुभ संकेत — श्रीराम का स्मरण कर कार्य आरम्भ करें।","english":"Favourable — begin the undertaking with remembrance of Shri Ram.","source":"सुन्दरकाण्ड"},{"verse":"उघरहिं अंत न होइ निबाहू। कालनेमि जिमि रावन राहू॥","hindi":"अशुभ संकेत — कार्य की सफलता संदिग्ध मानी गई है।","english":"Unfavourable — the traditional reading cautions against this undertaking.","source":"बालकाण्ड"},{"verse":"बिधि बस सुजन कुसंगत परहीं। फनि मनि सम निज गुन अनुसरहीं॥","hindi":"सावधानी — कुसंगति से बचें; सफलता अनिश्चित है।","english":"Caution — avoid harmful company; the outcome remains uncertain.","source":"बालकाण्ड"},{"verse":"होइहि सोइ जो राम रचि राखा। को करि तर्क बढ़ावै साखा॥","hindi":"अनिश्चित संकेत — धैर्य रखें और परिणाम ईश्वर पर छोड़ें।","english":"Uncertain — practice patience and surrender the outcome to God.","source":"बालकाण्ड"},{"verse":"मुद मंगलमय संत समाजू। जो जग जंगम तीरथराजू॥","hindi":"शुभ संकेत — कार्य की सफलता का संकेत है।","english":"Favourable — the traditional reading supports the undertaking.","source":"बालकाण्ड"},{"verse":"गरल सुधा रिपु करहिं मिताई। गोपद सिंधु अनल सितलाई॥","hindi":"अत्यंत शुभ संकेत — बाधाओं के दूर होने की आशा है।","english":"Very favourable — even obstacles may become manageable.","source":"सुन्दरकाण्ड"},{"verse":"बरुन कुबेर सुरेस समीरा। रन सन्मुख धरि काहुँ न धीरा॥","hindi":"अनिश्चित संकेत — सफलता पर संशय है।","english":"Uncertain — the traditional reading does not promise success.","source":"लंकाकाण्ड"},{"verse":"सुफल मनोरथ होहुँ तुम्हारे। रामु लखनु सुनि भए सुखारे॥","hindi":"अत्यंत शुभ संकेत — मनोरथ सिद्धि का संकेत है।","english":"Very favourable — the traditional reading suggests fulfilment.","source":"बालकाण्ड"}];

export const RamShalakaPage: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const [enlarged, setEnlarged] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const path = selected === null ? [] : Array.from({ length: 25 }, (_, step) => (selected + step * 9) % 225);
  const reading = selected === null ? null : READINGS[selected % 9];

  return (
    <main className="mx-auto w-full max-w-[1440px] px-3 py-5 sm:px-6 sm:py-7 lg:px-10 2xl:px-12">
      <button type="button" onClick={onBack} className="inline-flex items-center gap-2 text-xs text-[#526071] hover:text-[#7A5B20] mb-4 sm:mb-5">
        <ArrowLeft className="w-4 h-4" /> Back to Observatory
      </button>
      <header className="text-center mb-5 sm:mb-6">
        <Flower2 className="w-7 h-7 mx-auto mb-2 text-[#C59B4B]" strokeWidth={1.3} />
        <p className="text-[11px] uppercase tracking-[0.22em] text-[#7A5B20] mb-2">Shri Ramcharitmanas · Traditional Devotional Reflection</p>
        <h1 className="font-serif text-[clamp(1.65rem,5vw,3rem)] leading-tight text-[#0F172A]">श्री राम शलाका प्रश्नावली</h1>
        <p className="mt-1 text-sm text-[#526071]">Shri Ram Shalaka Prashnavali</p>
        <p className="max-w-xl mx-auto mt-2 text-sm leading-relaxed text-[#526071]">मन में श्रीराम का स्मरण करें, अपना प्रश्न सोचें और किसी एक अक्षर को स्पर्श करें। प्रश्न लिखने की आवश्यकता नहीं है।</p>
      </header>
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12 lg:gap-7 xl:gap-9">
        <div className="min-w-0 lg:col-span-7">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <p id="shalaka-grid-help" className="text-xs text-[#526071]">Scroll the grid sideways to reach every cell. Use Tab and Enter to select a letter.</p>
            <button type="button" aria-pressed={enlarged} onClick={() => setEnlarged(!enlarged)} className="min-h-11 rounded-lg border border-[#7A5B20] px-4 text-sm text-[#7A5B20]">{enlarged ? 'Use standard cells' : 'Enlarge cells'}</button>
          </div>
          <section className="w-full rounded-2xl border border-[#E8E2D8] bg-white p-2 shadow-sm sm:p-3">
            <div role="region" aria-label="Scrollable Shalaka grid" aria-describedby="shalaka-grid-help" tabIndex={0} className="overflow-x-auto p-1">
              <div className="grid gap-[2px] sm:gap-[3px]" style={{ gridTemplateColumns: `repeat(15, minmax(${enlarged ? 44 : 24}px, 1fr))`, minWidth: enlarged ? 720 : 410 }} aria-label="Traditional 15 by 15 Shalaka letter grid">
                {CELLS.map((letter, index) => (
                  <button type="button" key={index} onClick={() => setSelected(index)}
                    aria-label={`Select cell ${index + 1}: ${letter}`}
                    aria-pressed={selected === index}
                    style={{ minWidth: enlarged ? 44 : 24, minHeight: enlarged ? 44 : 24 }}
                    className={`aspect-square min-h-6 min-w-6 flex items-center justify-center rounded-[3px] sm:rounded-md border text-xs sm:text-sm md:text-base font-medium leading-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#7A5B20] transition-colors ${selected === index ? 'bg-[#7A5B20] border-[#7A5B20] text-white ring-2 ring-offset-1 ring-[#7A5B20]' : selected !== null && path.includes(index) ? 'bg-[#FAF3E3] border-[#EBDAB5] text-[#7A5B20]' : 'bg-[#FCFBF9] border-[#E8E2D8] text-[#334155] hover:bg-[#FAF3E3]'}`}
                  >{letter}</button>
                ))}
              </div>
            </div>
            <p className="mt-2 text-center text-[11px] text-[#78716C]">15 × 15 · 225 अक्षर · प्रत्येक नौवाँ अक्षर स्वतः चुना जाता है।</p>
          </section>
        </div>
        <aside className="min-w-0 lg:col-span-5" aria-label="Shalaka reading and interpretation">
          {reading ? (
            <section aria-live="polite" className="h-full rounded-2xl border border-[#EBDAB5] bg-[#FAF8F5] p-5 shadow-sm sm:p-7 lg:sticky lg:top-24">
              <p className="text-[11px] uppercase tracking-[0.2em] text-[#7A5B20] mb-4">श्रीरामचरितमानस · {reading.source}</p>
              <div className="mb-5 h-px w-16 bg-[#C59B4B]/60" />
              <h2 className="font-serif text-xl sm:text-2xl xl:text-3xl leading-[1.8] text-[#0F172A] whitespace-pre-line">{reading.verse}</h2>
              <p className="mt-5 text-sm sm:text-base font-medium leading-relaxed text-[#7A5B20]">{reading.hindi}</p>
              <p className="mt-2 text-sm leading-relaxed text-[#526071]">{reading.english}</p>
              <p className="mt-5 text-[11px] leading-relaxed text-[#526071]">Selected square: {selected! + 1} · Every ninth square is highlighted. The traditional result is based on the selected cell, not on a stored question.</p>
              <button type="button" onClick={() => setSelected(null)} className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#C59B4B]/50 bg-white px-5 py-2.5 text-sm text-[#7A5B20] hover:bg-[#FAF3E3]"><RotateCcw className="w-4 h-4" /> पुनः प्रश्न करें</button>
            </section>
          ) : (
            <section className="h-full rounded-2xl border border-[#E8E2D8] bg-white/80 p-5 shadow-sm sm:p-7 lg:sticky lg:top-24">
              <p className="text-[11px] uppercase tracking-[0.2em] text-[#7A5B20]">Your reflection</p>
              <h2 className="mt-3 font-serif text-xl sm:text-2xl text-[#0F172A]">Choose a letter from the Shalaka</h2>
              <p className="mt-3 text-sm leading-7 text-[#526071]">Your selected chaupai, its Hindi meaning and English interpretation will appear here. Take a quiet moment, remember Shri Ram, and choose any one of the 225 squares.</p>
              <p className="mt-5 border-t border-[#E8E2D8] pt-4 text-xs leading-6 text-[#78716C]">The traditional reading is offered as a devotional reflection, not as a certain prediction or a substitute for personal judgement.</p>
            </section>
          )}
        </aside>
      </div>
      <section aria-labelledby="shalaka-guide-title" className="mx-auto mt-12 max-w-3xl border-t border-[#E8E2D8] pt-9 pb-10">
        <p className="text-center text-[11px] uppercase tracking-[0.2em] text-[#7A5B20]">A tradition of contemplation</p>
        <h2 id="shalaka-guide-title" className="mt-3 text-center font-serif text-2xl sm:text-3xl text-[#0F172A]">The spirit of Shri Ram Shalaka</h2>
        <div className="mt-6 space-y-4 text-sm sm:text-base leading-7 text-[#526071]">
          <p>Rooted in the revered <em>Shri Ramcharitmanas</em> of Goswami Tulsidas, Shri Ram Shalaka Prashnavali offers a devotional way to reflect upon a question held quietly in the heart. With Shri Ram in mind, you select a single syllable from the sacred grid and receive a chaupai to contemplate.</p>
          <p>Its meaning reaches beyond a simple favourable or unfavourable answer. Each verse belongs to a larger story, inviting you to consider its wisdom, context, and the direction it offers. The grid follows a traditional sequence in which every ninth square contributes to one of nine readings.</p>
        </div>
        <h3 className="mt-9 font-serif text-xl text-[#0F172A]">How to approach the Prashnavali</h3>
        <ol className="mt-5 space-y-4">
          {[
            'Begin by remembering Lord Shri Ram, allowing your thoughts to settle into a calm and sincere state.',
            'Hold one clear, thoughtful question in your mind. Let it be simple rather than layered with several uncertainties.',
            'Turn your attention to the 15 × 15 Shalaka grid above when you feel ready to begin.',
            'With a moment of quiet remembrance, choose any one square intuitively, without searching for a particular syllable.',
            'Read the chaupai that appears, together with its interpretation. Reflect on the verse and the wider teaching it carries.',
          ].map((instruction, index) => (
            <li key={index} className="flex items-start gap-4 text-sm sm:text-base leading-7 text-[#526071]">
              <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#EBDAB5] bg-[#FAF3E3] font-serif text-[#8B6A2D]">{index + 1}</span>
              <span className="pt-0.5">{instruction}</span>
            </li>
          ))}
        </ol>
      </section>
    </main>
  );
};
