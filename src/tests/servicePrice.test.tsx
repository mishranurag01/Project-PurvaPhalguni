import React from 'react';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { ServicePrice } from '../components/public/ServicePrice';
import { ServicesSection } from '../components/public/ServicesSection';
import { ServicesPage } from '../components/public/ServicesPage';
import { BookingWizard } from '../components/public/BookingWizard';
import { DEMO_SERVICES, DEMO_SETTINGS } from '../services/demoData';
import { servicePriceDisplay, serviceDiscountPercent, serviceRoundPercent } from '../utils/servicePricing';
import { requestPrice } from '../domain/bookingValidation';
import { requestableService } from '../shared/bookingWizard';
import { PracticeStore } from '../services/store';
import { publicAdminProjection } from '../shared/publicProjection';
import type { ServicePlan } from '../types/practice';
const config = {original:799,discounted:499,festive:9,showOriginal:true,showDiscounted:true,buttonLabel:'Book'};
function service(tier: 'original'|'discounted'|'festive' = 'festive', patch = {}): ServicePlan {
  const pricing = {...config,activeTier:tier,...patch};
  return {...DEMO_SERVICES[1],price:pricing[tier],visionPricing:pricing};
}
const render = (s: ServicePlan) => renderToStaticMarkup(<ServicePrice service={s} />);
const strikes = (html: string) => [...html.matchAll(/<s\s[^>]*>(.*?)<\/s>/g)].map(m=>m[1].replace(/<[^>]+>/g,''));
test('original tier renders payable only, with semantic emphasis and no fabricated discount',()=>{
 const html=render(service('original')); assert.deepEqual(strikes(html),[]); assert.match(html,/<strong[^>]*>.*Payable price:.*₹799/); assert.doesNotMatch(html,/% OFF|₹499|₹9</);
});
test('discounted tier renders original strikethrough then payable and matching custom-rounded OFF',()=>{
 const html=render(service('discounted')); assert.deepEqual(strikes(html),['Original price: ₹799']); assert.match(html,/<strong[^>]*>.*₹499/); assert.match(html,/37% OFF/); assert.doesNotMatch(html,/₹9</);
});
test('festive tier renders both references descending and OFF from highest visible reference',()=>{
 const html=render(service()); assert.deepEqual(strikes(html),['Original price: ₹799','Discounted reference price: ₹499']); assert.match(html,/<strong[^>]*>.*₹9/); assert.match(html,/99% OFF/); assert.equal(servicePriceDisplay(service().visionPricing!).referencePrice,799);
});
for(const [original,discounted,expected,percent] of [[true,false,[799],99],[false,true,[499],98],[false,false,[],null]] as const) {
 test(`visibility flags ${original}/${discounted} control references and overall OFF`,()=>{
  const s=service('festive',{showOriginal:original,showDiscounted:discounted});const html=render(s);
  assert.deepEqual(servicePriceDisplay(s.visionPricing!).references.map(r=>r.amount),expected);
  assert.equal(strikes(html).length,expected.length); if(percent===null)assert.doesNotMatch(html,/% OFF/);else assert.match(html,new RegExp(`${percent}% OFF`));
 });
}
test('custom offer tier is persisted as the active payable price and validated for booking',()=>{
 const s={...service('discounted',{customOffers:[{id:'diwali2026',name:'Diwali',price:299}],activeTier:'custom:diwali2026'}),price:299};
 const display=servicePriceDisplay(s.visionPricing!);
 assert.equal(display.amount,299);
 assert.equal(requestPrice(s.id,[s]).amount,299);
 assert.equal(requestPrice(s.id,[s]).activeTier,'custom:diwali2026');
 assert.deepEqual(display.references.map(reference=>reference.amount),[799,499]);
 assert.equal(servicePriceDisplay({...s.visionPricing!,activeTier:'custom:missing'}).issues.includes('The selected custom offer is missing.'),true);
});

test('duplicates, equal and lower references never create misleading strikethroughs',()=>{
 assert.equal(strikes(render(service('festive',{original:499,discounted:499}))).length,1);
 assert.equal(strikes(render(service('festive',{original:9,discounted:9}))).length,0);
 assert.equal(strikes(render(service('festive',{original:0,discounted:5}))).length,0);
});
test('contradictory ordering is reported without rewriting values; visible references still descend',()=>{
 const s=service('festive',{original:399,discounted:799});const html=render(s);
 assert.deepEqual(servicePriceDisplay(s.visionPricing!).references.map(r=>r.amount),[799,399]);
 assert.match(html,/Pricing requires review/); assert.equal(s.visionPricing!.original,399);
});
test('zero is payable and a genuine offer can advertise 100 percent',()=>{
 const html=render(service('festive',{festive:0})); assert.match(html,/<strong[^>]*>.*₹0/); assert.match(html,/100% OFF/);
});
test('missing config displays only recorded amount but cannot enter checkout',()=>{
 const s={...service(),visionPricing:undefined};const html=render(s);assert.match(html,/data-price-state="unconfigured"/);assert.equal(strikes(html).length,0);assert.equal(requestableService(s),false);assert.throws(()=>requestPrice(s.id,[s]));
});
test('inconsistent recorded price never replaces active tier or bypasses checkout validation',()=>{
 const s={...service(),price:799};const html=render(s);assert.match(html,/<strong[^>]*>.*₹9/);assert.match(html,/Pricing requires review/);assert.equal(requestableService(s),false);assert.throws(()=>requestPrice(s.id,[s]));
});
test('invalid active price is unavailable, never silently replaced with recorded price',()=>{
 const html=render(service('festive',{festive:NaN})); assert.match(html,/Price unavailable/);assert.doesNotMatch(html,/₹|% OFF/);
});
test('all six configured services render complete applicable breakdowns',()=>{
 for(const s of DEMO_SERVICES){const pricing={...s.visionPricing!,showOriginal:true,showDiscounted:true};const model=servicePriceDisplay(pricing);const html=render({...s,price:model.amount,visionPricing:pricing});assert.match(html,/<strong/);assert.equal(strikes(html).length,model.references.length);assert.ok(model.references.length>=1);}
});
test('actual homepage carousel, service details and wizard selection use the same rendered prices',()=>{
 const s=service();const catalog=[s,...DEMO_SERVICES.filter(v=>v.id!==s.id)];
 const carousel=renderToStaticMarkup(<ServicesSection services={catalog} onBookService={()=>{}} reducedMotion />);
 const details=renderToStaticMarkup(<ServicesPage services={catalog} settings={DEMO_SETTINGS} onBookService={()=>{}} reducedMotion showJourney={false} />);
 const wizard=renderToStaticMarkup(<BookingWizard services={catalog} practitioners={[]} settings={DEMO_SETTINGS} onCancel={()=>{}} onBookingCompleted={()=>{}} reducedMotion />);
 for(const html of [carousel,details,wizard]){assert.match(html,/Original price:.*₹799/);assert.match(html,/Discounted reference price:.*₹499/);assert.match(html,/Payable price:.*₹9/);assert.match(html,/99% OFF/);}
 assert.match(carousel,/Services .*We Offer/);
});
test('six presentation cards remain visible without a catalog and cannot offer a booking or a bundled price',()=>{
 const html=renderToStaticMarkup(<ServicesSection services={[]} catalogStatus="error" onBookService={()=>{}} reducedMotion />);
 assert.equal((html.match(/<article\b/g)||[]).length,6);
 assert.equal((html.match(/Price temporarily unavailable/g)||[]).length,6);
 assert.doesNotMatch(html,/data-service-action="Open|Payable price:|Original price:|Discounted reference price:/);
});
test('a ready publication replaces placeholders with its active prices and booking eligibility',()=>{
 const published=DEMO_SERVICES.map(item=>item.id==='service-c'?{...item,price:17,visionPricing:{...item.visionPricing!,festive:17,activeTier:'festive' as const}}:item);
 const loading=renderToStaticMarkup(<ServicesSection services={published} catalogStatus="loading" onBookService={()=>{}} reducedMotion />);
 const ready=renderToStaticMarkup(<ServicesSection services={published} catalogStatus="ready" onBookService={()=>{}} reducedMotion />);
 assert.match(loading,/aria-label=\\"Loading live price\\"/);
 assert.doesNotMatch(loading,/Payable price:/);
 assert.match(ready,/Payable price: <\/span>₹17/);
 assert.match(ready,/data-service-action="Open Cartomancy"/);
 assert.equal((ready.match(/<article\b/g)||[]).length,6);
});
test('unavailable services remain bright, priced and clickable in both public presentations',()=>{
 const carousel=renderToStaticMarkup(<ServicesSection services={DEMO_SERVICES} onBookService={()=>{}} reducedMotion />);
 const details=renderToStaticMarkup(<ServicesPage services={DEMO_SERVICES} settings={DEMO_SETTINGS} onBookService={()=>{}} reducedMotion showJourney={false} />);
 assert.equal((carousel.match(/<article\b/g)||[]).length,6);
 assert.doesNotMatch(carousel,/Locked — coming soon|Coming Soon/);
 for(const name of ['Ayurveda','Medicine \\+ Astrology','Medicine \\+ Cartomancy','Complete Experience'])
   assert.match(carousel,new RegExp(`Open ${name}`));
 assert.doesNotMatch(details,/Coming Soon · Under Development/);
 assert.match(details,/Check availability/);
 assert.equal((details.match(/aria-label="Service coming soon"/g)||[]).length,0);
});
test('Studio publication hydration and active-tier changes update rendered price without changing saved tiers',()=>{
 try{for(const tier of ['original','discounted','festive'] as const){const s=service(tier);const projected=publicAdminProjection('services',[s,...DEMO_SERVICES.filter(item=>item.id!==s.id)]);PracticeStore.hydrateAdministration('services',projected);const current=PracticeStore.getServices()[0];assert.match(render(current),new RegExp(`Payable price: </span>₹${config[tier]}`));assert.equal(requestPrice(s.id,projected).amount,config[tier]);assert.deepEqual([current.visionPricing!.original,current.visionPricing!.discounted,current.visionPricing!.festive],[799,499,9]);}}finally{PracticeStore.resetStore();}
});
test('bundled Cartomancy zero and configured Astrology nine agree with backend pricing',()=>{
 const c=DEMO_SERVICES.find(s=>s.id==='service-c')!;assert.equal(servicePriceDisplay(c.visionPricing!).amount,0);assert.equal(requestPrice(c.id,DEMO_SERVICES).amount,0);assert.match(render(c),/Payable price: <\/span>₹0/);
 const a=service();assert.equal(requestPrice(a.id,[a]).amount,9);assert.equal(requestableService(c),true);
});
test('large prices retain Indian formatting; custom rounding remains unchanged',()=>{
 const html=render(service('festive',{original:7999,discounted:1499,festive:9}));assert.match(html,/₹7,999/);assert.match(html,/₹1,499/);assert.equal(serviceRoundPercent(22.8),23);assert.equal(serviceRoundPercent(22.7),22);assert.equal(serviceDiscountPercent(799,499),37);
});
