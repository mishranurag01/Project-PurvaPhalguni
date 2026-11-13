import React, { useRef, useState } from 'react';
import { ArrowLeft, BookOpen, Volume2, Pause } from 'lucide-react';
type Dosha = 'kapha' | 'pitta' | 'vata';
const content = {"kapha":{"name":"Kapha","ref":"चरक संहिता, विमानस्थान ८/९६","prakriti":"श्लेष्मा हि स्निग्धश्लक्ष्णमृदुमधुरसारसान्द्रमन्दस्तिमितगुरुशीतविज्जलाच्छः।\nतस्य स्नेहाच्छ्लेष्मलाः स्निग्धाङ्गाः, श्लक्ष्णत्वाच्छ्लक्ष्णाङ्गाः, मृदुत्वाद्दृष्टिसुखसुकुमारावदातगात्राः, माधुर्यात्प्रभूतशुक्रव्यवायापत्याः, सारत्वात्सारसंहतस्थिरशरीराः, सान्द्रत्वादुपचितपरिपूर्णसर्वाङ्गाः, मन्दत्वान्मन्दचेष्टाहारव्याहाराः, स्तैमित्यादशीघ्रारम्भक्षोभविकाराः, गुरुत्वात्साराधिष्ठितावस्थितगतयः, शैत्यादल्पक्षुत्तृष्णासन्तापस्वेददोषाः, विज्जलत्वात्सुश्लिष्टसारसन्धिबन्धनाः, तथाऽच्छत्वात्प्रसन्नदर्शनाननाः प्रसन्नस्निग्धवर्णस्वराश्च भवन्ति। त एवङ्गुणयोगाच्छ्लेष्मला बलवन्तो वसुमन्तो विद्यावन्त ओजस्विनः शान्ता आयुष्मन्तश्च भवन्ति ॥९६॥","prasar":"अरोचकाविपाकाङ्गसादाश्छर्दिश्चेति श्लेष्मणो लिङ्गानि भवन्ति।","treatment":"श्लेष्मणो विधिना युक्तं तीक्ष्णं वमनरेचनम्।\nअन्नं रूक्षाल्पतीक्ष्णोष्णं कटुतिक्तकषायकम्॥","terms":"तृप्ति|तन्द्रा (Drowsiness)|निद्राधिक्य (Hypersomnia)|स्तैमित्य|गुरुगात्रता|आलस्य (Lethargy)|मुखमाधुर्य|मुखस्राव (Sialorrhea)|श्लेष्मोद्गिरण|मलस्याधिक्य|बलासक|अपक्ति (Dyspepsia)|हृदयोपलेप|कण्ठोपलेप|धमनीप्रतिचय|गलगण्ड (Goitre)|अतिस्थौल्य (Obesity)|शीताग्निता|उदर्द (Urticarial eruptions)|श्वेतावभासता तथा श्वेतमूत्रनेत्रवर्चस्त्व"},"pitta":{"name":"Pitta","ref":"चरक संहिता, विमानस्थान ८/९७","prakriti":"पित्तमुष्णं तीक्ष्णं द्रवं विस्रमम्लं कटुकं च।\nतस्यौष्ण्यात्पित्तला भवन्त्युष्णासहाः, उष्णमुखाः, सुकुमारावदातगात्राः, प्रभूतविप्लुव्यङ्गतिलपिडकाः, क्षुत्पिपासावन्तः, क्षिप्रवलीपलितखालित्यदोषाः, प्रायो मृद्वल्पकपिलश्मश्रुलोमकेशाश्च; तैक्ष्ण्यात्तीक्ष्णपराक्रमाः, तीक्ष्णाग्नयः, प्रभूताशनपानाः, क्लेशासहिष्णवो, दन्दशूकाः; द्रवत्वाच्छिथिलमृदुसन्धिमांसाः, प्रभूतसृष्टस्वेदमूत्रपुरीषाश्च; विस्रत्वात्प्रभूतपूतिकक्षास्यशिरःशरीरगन्धाः; कट्वम्लत्वादल्पशुक्रव्यवायापत्याः; त एवं गुणयोगात्पित्तला मध्यबला मध्यायुषो मध्यज्ञानविज्ञानवित्तोपकरणवन्तश्च भवन्ति ॥९७॥","prasar":"ओषचोषपरिदाहधूमायनानि पित्तस्य।","treatment":"पित्तस्य सर्पिषः पानं स्वादुशीतैर्विरेचनम्।\nस्वादुतिक्तकषायाणि भोजनान्यौषधानि च॥\nसुगन्धिशीतहृद्यानां गन्धानामुपसेवनम्।\nकण्ठे गुणानां हाराणां मणीनामुरसा धृतिः॥","terms":"ओष|प्लोष|दाह|दवथु|धूमक|अम्लक|विदाह|अन्तर्दाह|अंसदाह|ऊष्माधिक्य|अतिस्वेद (Hyperhidrosis)|अङ्गगन्ध (Bromhidrosis)|अङ्गावदरण|शोणितक्लेद|मांसक्लेद|त्वग्दाह|त्वगवदरण|चर्मदलन (Desquamation)|रक्तकोठ|रक्तविस्फोट|रक्तपित्त|रक्तमण्डल|हरितत्व|हारिद्रत्व|नीलिका|कक्षा|कामला (Jaundice)|तिक्तास्यता|लोहितगन्धास्यता|पूतिमुखता (Halitosis)|तृष्णाधिक्य (Polydipsia)|अतृप्ति|आस्यविपाक|गलपाक|अक्षिपाक|गुदपाक|मेढ्रपाक|जीवादान|तमःप्रवेश|हरितहारिद्रनेत्रमूत्रवर्चस्त्व"},"vata":{"name":"Vata","ref":"चरक संहिता, विमानस्थान ८/९८","prakriti":"वातस्तु रूक्षलघुचलबहुशीघ्रशीतपरुषविशदः।\nतस्य रौक्ष्याद्वातला रूक्षापचिताल्पशरीराः प्रततरूक्षक्षामसन्नसक्तजर्जरस्वरा जागरूकश्च भवन्ति, लघुत्वाल्लघुचपलगतिचेष्टाहारव्याहाराः, चलत्वादनवस्थितसन्ध्यक्षिभ्रूहन्वोष्ठजिह्वाशिरःस्कन्धपाणिपादाः, बहुत्वाद्बहुप्रलापकण्डरासिराप्रतानाः, शीघ्रत्वाच्छीघ्रसमारम्भक्षोभविकाराः शीघ्रत्रासरागविरागाः श्रुतग्राहिणोऽल्पस्मृतयश्च, शैत्याच्छीतासहिष्णवः प्रततशीतकोद्वेपकस्तम्भाः, पारुष्यात्परुषकेशश्मश्रुरोमनखदशनवदनपाणिपादाः, वैशद्यात्स्फुटिताङ्गावयवाः सततसन्धिशब्दगामिनश्च भवन्ति; त एवं गुणयोगाद्वातलाः प्रायेणाल्पबलाश्चाल्पायुषश्चाल्पापत्याश्चाल्पसाधनाश्चाल्पधनाश्च भवन्ति ॥९८॥","prasar":"एवं प्रकुपितानां प्रसरतां वायोर्विमार्गगमनाटोपौ।","treatment":"वातस्योपक्रमः स्नेहः स्वेदः संशोधनं मृदु।\nस्वाद्वम्ललवणोष्णानि भोज्यान्यभ्यङ्गमर्दनम्॥\nवेष्टनं त्रासनं सेको मद्यं पैष्टिकगौडिकम्।\nस्निग्धोष्णा बस्तयो बस्तिनियमः सुखशीलता॥\nदीपनैः पाचनैः सिद्धाः स्नेहाश्चानेकयोनयः।\nविशेषान्मेद्यपिशितरसतैलानुवासनम्॥","terms":"नखभेद|विपादिका (Fissured soles)|पादशूल|पादभ्रंश|पादसुप्तता (Foot numbness)|वातखुड्डता|गुल्फग्रह|पिण्डिकोद्वेष्टन (Calf cramps)|गृध्रसी (Sciatica)|जानुभेद|जानुविश्लेष|ऊरुस्तम्भ|ऊरुसाद|पाङ्गुल्य|गुदभ्रंश (Rectal prolapse)|गुदार्ति|वृषणाक्षेप|शेफस्तम्भ|वङ्क्षणानाह|श्रोणिभेद|विड्भेद|उदावर्त|खञ्जता|कुब्जता (Kyphosis)|वामनत्व|त्रिकग्रह|पृष्ठग्रह|पार्श्वावमर्द|उदरावेष्ट|हृन्मोह|हृद्द्रव (Palpitations)|वक्षोद्धर्ष|वक्षोपरोध|वक्षस्तोद|बाहुशोष|ग्रीवास्तम्भ|मन्यास्तम्भ|कण्ठोद्ध्वंस|हनुभेद|ओष्ठभेद|अक्षिभेद|दन्तभेद|दन्तशैथिल्य|मूकत्व|वाक्सङ्ग|कषायास्यता|मुखशोष (Xerostomia)|अरसज्ञता (Ageusia)|घ्राणनाश (Anosmia)|कर्णशूल (Otalgia)|अशब्दश्रवण (Tinnitus)|उच्चैःश्रुति|बाधिर्य (Deafness)|वर्त्मस्तम्भ|वर्त्मसङ्कोच|तिमिर|अक्षिशूल|अक्षिव्युदास|भ्रूव्युदास|शङ्खभेद|ललाटभेद|शिरोरुक् (Headache)|केशभूमिस्फुटन|अर्दित (Facial palsy)|एकाङ्गरोग (Monoplegia)|सर्वाङ्गरोग|पक्षवध (Hemiplegia)|आक्षेपक (Convulsions)|दण्डक|तमः|भ्रम (Vertigo)|वेपथु (Tremor)|जृम्भा|हिक्का (Singultus)|विषाद|अतिप्रलाप|रौक्ष्य|पारुष्य|श्यावारुणावभासता|अस्वप्न (Insomnia)"}};
const audioFiles: Record<Dosha, { prasar: string; treatment: string }> = {
 kapha: { prasar: 'Arochaka vipak.opus', treatment: 'Shleshmano vidhina yukta.opus' },
 pitta: { prasar: 'Aushchosha Paridhah.opus', treatment: 'pitasya sarpi.opus' },
 vata: { prasar: 'Evam Parkupitanam.opus', treatment: 'vatasyaupkarama.opus' },
};
const audioUrl = (filename: string) => `${import.meta.env.BASE_URL}${encodeURIComponent(filename)}`;
const ShlokaAudio: React.FC<{ filename: string; disabled?: boolean }> = ({ filename, disabled = false }) => {
 const audioRef = useRef<HTMLAudioElement>(null);
 const [playing, setPlaying] = useState(false);
 const [error, setError] = useState(false);
 const toggle = async () => {
  const audio = audioRef.current;
  if (!audio || disabled) return;
  if (!audio.paused) { audio.pause(); return; }
  document.querySelectorAll<HTMLAudioElement>('audio[data-shloka-audio]').forEach(other => {
   if (other !== audio) other.pause();
  });
  setError(false);
  try { await audio.play(); } catch { setError(true); setPlaying(false); }
 };
 return <span className="inline-flex shrink-0 items-center gap-2 align-middle">
  <button type="button" onClick={toggle} disabled={disabled} aria-label={disabled ? "Recitation coming soon" : playing ? 'Pause shloka recitation' : 'Play shloka recitation'} aria-pressed={playing}
   title={disabled ? 'Recitation coming soon' : playing ? 'Pause recitation' : 'Listen to recitation'}
   className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#C59B4B] bg-[#FAF3E3] text-[#7A5B20] transition-colors hover:bg-[#F0E2C5] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7A5B20] disabled:cursor-not-allowed disabled:opacity-50">
   {playing ? <Pause size={16} aria-hidden="true" /> : <Volume2 size={17} aria-hidden="true" />}
  </button>
  {error && <span role="status" className="text-xs text-red-700">Audio unavailable</span>}
  <audio ref={audioRef} data-shloka-audio preload="none" src={disabled ? undefined : audioUrl(filename)}
   onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
   onEnded={() => setPlaying(false)} onError={() => { setError(true); setPlaying(false); }} />
 </span>;
};
const karmaPassages: Record<Dosha, string> = {
 vata: '… तं चलः।\\nउत्साहोच्छ्वासनिःश्वासचेष्टावेगप्रवर्तनैः॥१॥\\nसम्यग्गत्या च धातूनामक्षाणां पाटवेन च।\\nअनुगृह्णात्यविकृतः …',
 pitta: '… पित्तं पक्त्यूष्मदर्शनैः॥२॥\\nक्षुत्तृड्रुचिप्रभामेधाधीशौर्यतनुमार्दवैः।',
 kapha: 'श्लेष्मा स्थिरत्वस्निग्धत्वसन्धिबन्धक्षमादिभिः॥३॥',
};
const karmaAudioFiles: Record<Dosha, string> = {
 vata: 'Vata Karma.opus',
 pitta: 'Pitta Karma.opus',
 kapha: 'Kapha Karma.opus',
};
const sharedKarmaIntro = 'दोषधातुमला मूलं सदा देहस्य …';
const general = 'चयो वृद्धिः स्वधाम्न्येव प्रद्वेषो वृद्धिहेतुषु।\nविपरीतगुणेच्छा च कोपस्तून्मार्गगामिता॥';
export const DoshaKnowledgePage: React.FC<{ dosha: Dosha; onBack: () => void; onSelect: (dosha: Dosha) => void }> = ({dosha,onBack,onSelect}) => {
 const d = content[dosha];
 return <div className="mx-auto max-w-5xl px-4 py-12 sm:px-8">
 <button onClick={onBack} className="mb-8 inline-flex items-center gap-2 text-sm text-[#7A5B20] hover:underline"><ArrowLeft size={16}/> Back to Medical Astrology</button>
 <div className="mb-8 flex items-center gap-3 text-[#7A5B20]"><BookOpen size={20}/><span className="text-xs font-mono tracking-widest">CLASSICAL AYURVEDA · STUDY REFERENCE</span></div>
 <h1 className="font-serif text-4xl text-[#0F172A]">{d.name} Constitution</h1>
 <p className="mt-3 text-sm text-[#526071]">Classical Sanskrit passages, dosha stages, Nanatmaja Vikara and traditional management.</p>
 <nav aria-label="Other constitutions" className="my-8 flex flex-wrap gap-3">{(['kapha','pitta','vata'] as const).map(key=><button key={key} onClick={()=>onSelect(key)} aria-current={key===dosha?'page':undefined} className={`rounded-full border px-5 py-2 text-sm ${key===dosha?'bg-[#FAF3E3] border-[#C59B4B]':'bg-white border-[#E8E2D8]'}`}>{content[key].name}</button>)}</nav>
 <div className="space-y-7">
 <section className="rounded-3xl border border-[#E8E2D8] bg-white p-6 sm:p-9"><h2 className="mb-3 font-serif text-2xl">Dosha · Dhatu · Mala — दोषधातुमल</h2><p className="mb-4 text-xs text-[#7A5B20]">अष्टाङ्गहृदय, सूत्रस्थान ११/१ — दोषादिविज्ञानीय</p><p lang="sa" className="mb-4 whitespace-pre-line leading-9 text-[#334155]">{sharedKarmaIntro}</p><p className="text-sm leading-7 text-[#526071]">The Doshas, Dhatus, and Malas are described as the fundamental constituents of the body. Their balanced functioning supports normal physiology; disturbance of that balance is associated with disease in classical Ayurveda.</p></section>
 <section className="rounded-3xl border border-[#E8E2D8] bg-white p-6 sm:p-9"><h2 className="mb-3 font-serif text-2xl">{d.name} Karma · {dosha === 'vata' ? 'वात कर्म' : dosha === 'pitta' ? 'पित्त कर्म' : 'कफ कर्म'}</h2><div className="mb-4 flex items-start justify-between gap-3"><p className="min-w-0 flex-1 text-xs text-[#7A5B20]">अष्टाङ्गहृदय, सूत्रस्थान ११/१–३ — दोषादिविज्ञानीय</p><ShlokaAudio filename={karmaAudioFiles[dosha]} disabled /></div><p lang="sa" className="whitespace-pre-line leading-9 text-[#334155]">{karmaPassages[dosha]}</p></section>
 <section className="rounded-3xl border border-[#E8E2D8] bg-white p-6 sm:p-9"><h2 className="mb-3 font-serif text-2xl">Prakriti · प्रकृति</h2><div className="mb-4 flex items-start justify-between gap-3"><p className="min-w-0 flex-1 text-xs text-[#7A5B20]">{d.ref}</p><ShlokaAudio filename={`${d.name} Prakriti.opus`} /></div><p lang="sa" className="whitespace-pre-line leading-9 text-[#334155]">{d.prakriti}</p></section>
 <section className="rounded-3xl border border-[#E8E2D8] bg-white p-6 sm:p-9"><h2 className="mb-3 font-serif text-2xl">Sanchaya · Prakopa · Prasara</h2><div className="flex items-start justify-between gap-3"><p className="min-w-0 flex-1 text-xs text-[#7A5B20]">अष्टाङ्गहृदय, सूत्रस्थान १२ — सामान्य संचय/प्रकोप परिभाषा</p><ShlokaAudio filename="Chyo Vridhi swadhamnyev.opus" /></div><p lang="sa" className="my-4 whitespace-pre-line leading-9">{general}</p><div className="flex items-start justify-between gap-3"><p className="min-w-0 flex-1 text-xs text-[#7A5B20]">सुश्रुत संहिता, सूत्रस्थान २१/३२ — प्रसार लक्षण</p><ShlokaAudio filename={audioFiles[dosha].prasar} /></div><p lang="sa" className="mt-3 leading-9">{d.prasar}</p><p className="mt-4 text-xs text-[#526071]">These are general classical definitions and dosha-specific spreading signs, not nine separate full verses.</p></section>
 <section className="rounded-3xl border border-[#E8E2D8] bg-white p-6 sm:p-9"><h2 className="mb-3 font-serif text-2xl">Nanatmaja Vikara · नानात्मज विकार ({d.terms.split('|').length})</h2><p className="mb-5 text-xs text-[#7A5B20]">चरक संहिता, सूत्रस्थान २० — महारोगाध्याय</p><ol className="grid gap-x-8 gap-y-2 sm:grid-cols-2 list-decimal pl-5 text-sm leading-7 text-[#334155]">{d.terms.split('|').map((term,i)=><li key={i}>{term}</li>)}</ol><p className="mt-6 text-xs text-[#526071]">English terms indicate approximate symptoms or clinical correlations, not equivalent diagnoses. Sanskrit wording and enumerations require editorial verification against a critical edition before clinical or academic publication.</p></section>
 <section className="rounded-3xl border border-[#E8E2D8] bg-white p-6 sm:p-9"><h2 className="mb-3 font-serif text-2xl">Samanya Chikitsa · सामान्य चिकित्सा</h2><div className="mb-4 flex items-start justify-between gap-3"><p className="min-w-0 flex-1 text-xs text-[#7A5B20]">अष्टाङ्गहृदय, सूत्रस्थान १३ — दोषोपक्रमणीय</p><ShlokaAudio filename={audioFiles[dosha].treatment} /></div><p lang="sa" className="whitespace-pre-line leading-9">{d.treatment}</p></section>
 </div><p className="mt-8 text-xs text-[#526071]">Educational study material only. These traditional descriptions do not diagnose illness or replace medical evaluation. Panchakarma procedures require qualified clinical supervision.</p></div>;
};