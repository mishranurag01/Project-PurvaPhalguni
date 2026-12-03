/** Actual built App: public entry points/history, no live providers or transactions. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync,mkdirSync} from 'node:fs';
import path from 'node:path';
import express from 'express';
import {DEMO_SETTINGS,DEMO_SERVICES} from '../src/services/demoData';
import {publicAdminProjection} from '../src/server/adminPublicProjection';
const require=createRequire(import.meta.url);
const {chromium}=require('../tools/browser/node_modules/playwright');
const root=path.resolve('dist');
const html=readFileSync(path.join(root,'index.html'),'utf8');
const base=/(?:src|href)="([^" ]*\/)assets\//.exec(html)?.[1] || '/';
const app=express();
app.get('/api/administration-public',(_req,res)=>res.json({settings:publicAdminProjection('settings',DEMO_SETTINGS),services:publicAdminProjection('services',DEMO_SERVICES),reviews:[]}));
app.use('/api',(_req,res)=>res.status(503).json({error:'QA: unavailable backend'}));
app.use(base,express.static(root)); app.use(express.static(root));
app.get('*',(_req,res)=>res.sendFile(path.join(root,'index.html')));
const server=app.listen(4198,'127.0.0.1');
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
mkdirSync('/tmp/booking-wizard-browser',{recursive:true});
let groups=0;
try {
  for (const width of [320,360,375,430,768,1024,1440]) {
    const page=await browser.newPage({viewport:{width,height:900},hasTouch:true,reducedMotion:width===375 || width===1440 ? 'no-preference' : 'reduce'});
    page.setDefaultTimeout(60000);
    page.on("pageerror", (error:Error)=>console.error("App browser error:",error.message));
    await page.addInitScript(()=>sessionStorage.setItem('purvaphalguni:intro-seen','1'));
    await page.route('**/*',(route:any)=> new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.fulfill({status:503,contentType:'application/json',body:'{}'}));
    await page.goto('http://127.0.0.1:4198'+base);
    const cookies=page.getByRole('button',{name:'No ×',exact:true});
    await cookies.waitFor(); await cookies.click();
    await page.locator("#sixfold-journey").hover();
    const card=page.locator('button[data-service-action$="Cartomancy"]').first();
    if ((await card.getAttribute("data-service-action"))?.startsWith("Focus")) await card.click();
    const book=page.locator('button[data-service-action^="Book "]').first();
    await book.waitFor(); await book.scrollIntoViewIfNeeded(); await book.click();
    const visible=async()=> {
      await page.getByRole('heading',{name:'Choose Your Consultation',exact:true}).waitFor();
      await page.waitForFunction(()=>{const r=document.querySelector('.booking-stage-heading')!.getBoundingClientRect();return r.top>=80 && r.top<innerHeight-100;});
      await page.waitForTimeout(1000); // detect a late smooth-scroll/restoration overwrite
      const rect=await page.locator('.booking-stage-heading').boundingBox(); assert.ok(rect.y>=80 && rect.y<800);
    };
    await visible();
    assert.equal(await page.locator("footer").evaluate((e:Element)=>getComputedStyle(e).backgroundColor), "rgb(9, 9, 9)");
    assert.equal(await page.locator("footer h5").first().evaluate((e:Element)=>getComputedStyle(e).color), "rgb(217, 168, 123)");
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth), true);
    await page.screenshot({path:`/tmp/booking-wizard-browser/${width}-app-home-entry.png`});
    await page.evaluate(()=>window.scrollTo({top:0,behavior:"instant"}));
    await page.screenshot({path:`/tmp/booking-wizard-browser/${width}-app-full-page.png`,fullPage:true});
    await page.goBack(); await page.locator('#sixfold-journey').waitFor();
    await page.goForward(); await visible();
    await page.reload(); await visible();
    await page.getByRole('button',{name:'Back to home',exact:true}).click();
    await page.getByRole('button',{name:'Consultations & Plans',exact:true}).click();
    await page.getByRole('heading',{name:/Consultation Modalities/}).waitFor();
    await page.getByRole('button',{name:'Explore service',exact:true}).first().click();
    await visible();
    await page.screenshot({path:`/tmp/booking-wizard-browser/${width}-app-services-entry.png`});
    await page.goto('http://127.0.0.1:4198'+base+'?booking=qa-owner-reference');
    await page.getByRole('heading',{name:'Welcome Back',exact:true}).waitFor();
    assert.equal(new URL(page.url()).searchParams.get('booking'),'qa-owner-reference');
    await page.close(); groups++;
    console.log(`PASS actual App ${width}px: home/services entry, heading visible after late-scroll window, Back/Forward, refresh and recovery query retained`);
  }
  console.log(`Browser groups: ${groups} passed, 0 failed, 0 skipped`);
} catch(error) {
  for (const context of browser.contexts()) for (const page of context.pages()) {
    console.error("App body:", (await page.locator("body").innerText()).slice(0,1500));
    await page.screenshot({path:"/tmp/booking-wizard-browser/navigation-failure.png",fullPage:true});
  }
  throw error;
} finally {await browser.close();await new Promise<void>(resolve=>server.close(()=>resolve()));}
