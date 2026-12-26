/** Actual production App regression, with synthetic public catalog and blocked external providers. */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import express from 'express';
import { DEMO_SERVICES, DEMO_SETTINGS } from '../src/services/demoData';
import { publicAdminProjection } from '../src/shared/publicProjection';
import { servicePriceDisplay, formatServiceINR, type PriceTier } from '../src/utils/servicePricing';
const require=createRequire(import.meta.url);
const { chromium } = require('../tools/browser/node_modules/playwright');
const { expect } = require('../tools/browser/node_modules/playwright/test');
const output='/tmp/purva-reconciliation-audit/browser';mkdirSync(output,{recursive:true});
const widths=process.env.PRICING_BROWSER_WIDTHS ? process.env.PRICING_BROWSER_WIDTHS.split(',').map(Number) : [320,360,375,430,768,1024,1440];
assert.ok(widths.every(width=>[320,360,375,430,768,1024,1440].includes(width)));
let tier:PriceTier='festive';
const catalog=()=>DEMO_SERVICES.map(s=>{
 const pricing={...s.visionPricing!,showOriginal:true,showDiscounted:true,activeTier:tier,...(s.code==='A'?{festive:9}:{})};
 return {...s,price:servicePriceDisplay(pricing).amount,visionPricing:pricing};
});
function serve(root:string,port:number){
 const app=express();const html=readFileSync(path.join(root,'index.html'),'utf8');
 const base=/(?:src|href)="([^" ]*\/)assets\//.exec(html)?.[1] || '/';
 app.get('/api/administration-public',(_req,res)=>res.json({settings:publicAdminProjection('settings',DEMO_SETTINGS),services:publicAdminProjection('services',catalog()),reviews:[]}));
 app.use('/api',(_req,res)=>res.status(503).json({error:'Synthetic offline backend'}));
 app.use(base,express.static(root));app.use(express.static(root));app.get('*',(_req,res)=>res.sendFile(path.join(root,'index.html')));
 return {server:app.listen(port,'127.0.0.1'),url:`http://127.0.0.1:${port}${base}`};
}
const combined=serve(path.resolve('dist'),4201);
const baseline=serve(process.env.VISION_BASELINE_DIST || '/tmp/purva-reconciliation-audit/vision-worktree/dist',4200);
const browser=await chromium.launch({headless:true,args:['--no-sandbox','--disable-gpu','--disable-webgl']});
const errors:string[]=[];const results:any[]=[];
async function open(url:string,width:number){
 const page=await browser.newPage({viewport:{width,height:950},reducedMotion:'reduce'});page.setDefaultTimeout(60000);
 page.on('pageerror',(error:Error)=>errors.push(error.message));
 await page.addInitScript(()=>sessionStorage.setItem('purvaphalguni:intro-seen','1'));
 await page.route('**/*',(route:any)=>['127.0.0.1','localhost'].includes(new URL(route.request().url()).hostname)?route.continue():route.abort());
 await page.goto(url);const cookies=page.getByRole('button',{name:'No ×',exact:true});await cookies.waitFor();await cookies.press("Enter");await cookies.waitFor({state:"hidden"});await page.locator('#pp-hero-heading').waitFor();
 return page;
}
async function chromeStyles(page:any){
 return page.evaluate(()=>{
  const keys=['fontFamily','fontSize','lineHeight','letterSpacing'];const selectors=['#pp-hero-heading','header button','footer h5','footer'];
  return selectors.map(selector=>{const e=document.querySelector(selector)!;const style=getComputedStyle(e);return {selector,...Object.fromEntries(keys.map(key=>[key,style[key as keyof CSSStyleDeclaration]]))};});
 });
}
async function checkPrice(price:any,service:any){
 const d=servicePriceDisplay(service.visionPricing);await price.waitFor();
 await expect(price.locator('s')).toHaveCount(d.references.length,{timeout:60000});
 assert.equal((await price.locator('.service-price-payable').innerText()).replace(/\s+/g,' '),`Payable price: ${formatServiceINR(d.amount)}`);
 for(let i=0;i<d.references.length;i++){
  const strike=price.locator('s').nth(i);assert.ok((await strike.innerText()).includes(formatServiceINR(d.references[i].amount)));
  assert.equal(await strike.evaluate((e:Element)=>getComputedStyle(e).textDecorationLine),'line-through');
 }
 assert.equal(await price.locator('.service-price-discount').count(),d.percentOff===null?0:1);
 if(d.percentOff!==null)assert.equal(await price.locator('.service-price-discount').innerText(),`${d.percentOff}% OFF`);
 const visibility=await price.evaluate((e:Element)=>{
  const root=e.closest('article') || e.closest('button') || e.parentElement!;const r=root.getBoundingClientRect();
  return [...e.children].filter(c=>c.tagName==='S'||c.classList.contains('service-price-payable')||c.classList.contains('service-price-discount')).map(c=>{const b=c.getBoundingClientRect();const css=getComputedStyle(c);return {text:c.textContent,width:b.width,height:b.height,left:b.left,right:b.right,rootLeft:r.left,rootRight:r.right,display:css.display,visibility:css.visibility};});
 });
 for(const v of visibility){assert.ok(v.width>0 && v.height>0 && v.display!=='none' && v.visibility!=='hidden',JSON.stringify(v));assert.ok(v.left>=v.rootLeft-1 && v.right<=v.rootRight+1,JSON.stringify(v));}
}
try{
 for(const width of widths){
  console.log(`START ${width}`);tier='festive';const page=await open(combined.url,width);const before=await open(baseline.url,width);
  assert.deepEqual(await chromeStyles(page),await chromeStyles(before),`VISION typography ${width}`);
  await before.screenshot({path:`${output}/${width}-vision-hero.png`});await page.screenshot({path:`${output}/${width}-combined-hero.png`});
  const invitation=page.getByText(/^(Read me|Read About)$/).first();
  assert.equal(await invitation.count()>0,await before.getByText(/^(Read me|Read About)$/).first().count()>0,`arrow eligibility ${width}`);
  await before.close();
  // Exercise VISION's existing draggable launcher, keeping its bubble away from prices.
  const launcher=page.getByRole('button',{name:'Open contact options',exact:true});
  const bounds=await launcher.boundingBox();
  await page.mouse.move(bounds.x+bounds.width/2,bounds.y+bounds.height/2);await page.mouse.down();
  await page.mouse.move(width-42,140,{steps:12});await page.mouse.up();
  await page.locator('#sixfold-journey').hover();
  await page.getByRole('heading',{name:'Services We Offer',exact:true}).waitFor();
  await page.waitForFunction(()=>document.querySelector('#sixfold-journey .service-price-discount')?.textContent==='100% OFF');
  console.log(`CHECK carousel ${width}`);
  for(const service of catalog()){
   const card=page.locator(`#sixfold-journey button[data-service-action="Book ${service.name}"], #sixfold-journey button[data-service-action="Focus ${service.name}"]`);
   await card.evaluate((e:HTMLButtonElement)=>{if(e.dataset.serviceAction?.startsWith('Focus'))e.click();});
   await page.waitForTimeout(80);
   await checkPrice(card.locator('.service-price'),service);
   await page.screenshot({path:`${output}/${width}-carousel-${service.code}.png`});
  }
  console.log(`CHECK booking ${width}`);
  const cart=page.locator('#sixfold-journey button[data-service-action$="Cartomancy"]').first();
  await cart.evaluate((e:HTMLButtonElement)=>{if(e.dataset.serviceAction?.startsWith('Focus'))e.click();});await cart.click();
  await page.getByRole('heading',{name:'Choose Your Consultation',exact:true}).waitFor();
  for(const s of catalog())await checkPrice(page.locator('.booking-service').filter({has:page.locator('.booking-service-name',{hasText:s.name})}).first().locator('.service-price'),s);
  await page.getByRole('button',{name:/Astrology/}).filter({has:page.locator('.service-price')}).first().click();
  const details=page.locator('.booking-summary details');if(await details.count())await details.evaluate((e:HTMLDetailsElement)=>{e.open=true;});
  await checkPrice(page.locator('.booking-summary-price .service-price'),catalog().find(s=>s.code==='A'));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`booking overflow ${width}`);
  await page.screenshot({path:`${output}/${width}-booking.png`,fullPage:true});
  await page.getByRole('button',{name:'Back to home',exact:true}).click();
  await page.getByRole('button',{name:'Consultations & Plans',exact:true}).click();
  await page.getByRole('heading',{name:/Consultation Modalities/}).waitFor();
  for(const s of catalog())await checkPrice(page.locator('.service-price').nth(catalog().findIndex(v=>v.id===s.id)),s);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`details overflow ${width}`);
  await page.screenshot({path:`${output}/${width}-service-details.png`,fullPage:true});
  console.log(`CHECK tier switching ${width}`);
  for(const activeTier of ['original','discounted','festive'] as const){tier=activeTier;await page.reload();await page.locator('.service-price').first().waitFor();await page.waitForFunction((amount:string)=>document.querySelector('.service-price-payable')?.textContent?.includes(amount),formatServiceINR(catalog()[0].price));await checkPrice(page.locator('.service-price').nth(1),catalog()[1]);}
  tier='festive';
  console.log(`CHECK standalone routes ${width}`);
  for(const route of ['audio-library','gallery','refund-policy','privacy-policy','terms-and-conditions','about']){
   await page.goto(combined.url+route);await page.locator('main, [role="main"]').first().waitFor();
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`${route} overflow ${width}`);
  }
  await page.close();results.push({width,pricing:true,typographyMatchesVision:true,standaloneRoutes:true});console.log(`PASS ${width}px: all six carousel/details/selection prices, summary, tier switching, VISION typography and standalone routes`);
 }
 assert.deepEqual(errors,[]);writeFileSync(`${output}/results.json`,JSON.stringify({results,errors},null,2));
}catch(error){console.error(error);for(const context of browser.contexts())for(const page of context.pages()){console.error((await page.locator("body").innerText()).slice(0,1500));await page.screenshot({path:`${output}/failure.png`,fullPage:true});}throw error;}finally{await browser.close();await Promise.all([combined.server,baseline.server].map(server=>new Promise<void>(resolve=>server.close(()=>resolve()))));}
