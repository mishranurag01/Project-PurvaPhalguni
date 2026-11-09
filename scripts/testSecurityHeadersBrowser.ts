/** Built assets only; all non-fixture traffic is intercepted. No live Firebase/OAuth/media calls. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import express from 'express';
import {globalBrowserHeaders} from '../src/shared/browserSecurity';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE_PATH || '../tools/browser/node_modules/playwright');
const roots=['dist','dist-studio'];const servers:any[]=[];const origins:string[]=[];
for(const root of roots){
 const app=express();const headerText=readFileSync(path.join(root,'_headers'),'utf8');const headers=globalBrowserHeaders(headerText);
 app.use((req,res,next)=>{res.set(headers);let active=false;for(const line of headerText.split('\n')){if(line.trim()&&!/^\s/.test(line)){const pattern=line.trim();active=pattern.endsWith('*')?req.path.startsWith(pattern.slice(0,-1)):req.path===pattern;continue;}if(active&&line.trim()){const i=line.indexOf(':');if(i>0)res.setHeader(line.slice(0,i).trim(),line.slice(i+1).trim());}}next();});
 app.get('/eta-probe.js',(_req,res)=>res.type('application/javascript').send(`
  window.__etaEvalBlocked=false;try{new Function('return 1')();}catch{window.__etaEvalBlocked=true;}
  const inline=document.createElement('script');inline.textContent='window.__etaInlineRan=true';document.head.append(inline);
  fetch('https://attacker.invalid/eta').catch(()=>{});
 `));
 app.use(express.static(path.resolve(root)));
 app.get('*',(req,res)=>{
  const error=req.path==='/eta-missing';res.status(error?404:200).sendFile(path.resolve(root,error?(root==='dist'?'404.html':'offline.html'):'index.html'));
 });
 const server=app.listen(0,'127.0.0.1');await new Promise<void>(resolve=>server.once('listening',resolve));servers.push(server);origins.push(`http://127.0.0.1:${(server.address() as import('node:net').AddressInfo).port}`);
}
const browser=await chromium.launch({headless:true,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
let checks=0;const contacts=new Set<string>();
try{
 const context=await browser.newContext({serviceWorkers:'allow'});
 await context.route('**/*',async(route:any)=>{
  const url=new URL(route.request().url());if(origins.includes(url.origin)){await route.continue();return;}
  contacts.add(url.hostname);
  if(url.hostname==='fonts.googleapis.com'){await route.fulfill({contentType:'text/css',body:"@font-face{font-family:Inter;src:url('https://fonts.gstatic.com/eta-font.ttf')}"});return;}
  if(url.hostname==='fonts.gstatic.com'){await route.fulfill({contentType:'font/ttf',headers:{'Access-Control-Allow-Origin':origins[0]},body:readFileSync(new URL('../src/tests/fixtures/security-font.ttf',import.meta.url))});return;}
  if(url.hostname==='www.google.com'&&url.pathname==='/images/cleardot.gif'){await route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>'});return;}
  if(url.hostname==='apis.google.com'){await route.fulfill({contentType:'application/javascript',body:'window.__etaExternalScript=true;'});return;}
  if(url.hostname.endsWith('.firebaseapp.com')){await route.fulfill({contentType:'text/html',body:'<p>Auth helper fixture</p>'});return;}
  if(['commons.wikimedia.org','upload.wikimedia.org'].includes(url.hostname)){await route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"/>'});return;}
  await route.fulfill({status:503,contentType:'application/json',body:'{"error":{"message":"Local unavailable-provider fixture"}}'});
 });
 await context.addInitScript(()=>{
  (window as any).__etaViolations=[];
  document.addEventListener('securitypolicyviolation',event=>(window as any).__etaViolations.push({directive:event.effectiveDirective,blocked:event.blockedURI}));
 });
 const page=await context.newPage();const errors:string[]=[];page.on('pageerror',(error:Error)=>errors.push(error.message));
 for(const route of ['/','/about','/ram-shalaka','/client']){
  const response=await page.goto(origins[0]+route);assert.equal(response?.status(),200);assert.equal(response?.headers()['referrer-policy'],'strict-origin-when-cross-origin');
  await page.waitForFunction(()=>!!document.querySelector('#root')?.children.length);
  await page.waitForTimeout(250);
  assert.deepEqual(await page.evaluate(()=>(window as any).__etaViolations),[],`Unexpected CSP violation on ${route}`);checks++;
 }
 await page.goto(origins[0]+'/about');
 await page.getByRole('button',{name:'Play English narration',exact:true}).click();
 await page.waitForFunction(()=>{const audio=document.querySelector('audio');return !!audio&&audio.readyState>=2&&!audio.error;});checks++;
 await page.getByRole('button',{name:'Play Hindi narration',exact:true}).click();
 await page.waitForFunction(()=>{const audio=document.querySelector('audio');return !!audio&&audio.src.includes('hi.opus')&&audio.readyState>=2&&!audio.error;});checks++;
 const smoke=await page.evaluate(async()=>{
  await document.fonts.load('16px Inter');await document.fonts.ready;
  let fontReady=false;document.fonts.forEach(face=>{if(face.family==='Inter'&&face.status==='loaded')fontReady=true;});
  const results=[];
  for(const url of ['https://identitytoolkit.googleapis.com/eta','https://securetoken.googleapis.com/eta','https://firestore.googleapis.com/eta',location.origin+'/api/eta-fixture']){
   results.push((await fetch(url)).status);
  }
  await new Promise<void>((resolve,reject)=>{const script=document.createElement('script');script.src='https://apis.google.com/eta-fixture.js';script.onload=()=>resolve();script.onerror=()=>reject(new Error('Auth helper script blocked'));document.head.append(script);});
  await new Promise<void>((resolve,reject)=>{const frame=document.createElement('iframe');frame.src='https://purvaphalguni092.firebaseapp.com/eta-helper';frame.onload=()=>resolve();frame.onerror=()=>reject(new Error('Auth helper frame blocked'));document.body.append(frame);});
  return {results,fontReady,script:(window as any).__etaExternalScript,violations:(window as any).__etaViolations};
 });
 assert.deepEqual(smoke.violations,[]);assert.equal(smoke.script,true);assert.equal(smoke.fontReady,true);assert.equal(smoke.results.length,4);checks++;
 const missing=await page.goto(origins[0]+'/eta-missing');assert.equal(missing?.status(),404);await page.waitForTimeout(100);assert.deepEqual(await page.evaluate(()=>(window as any).__etaViolations),[]);checks++;
 await page.goto(origins[1]+'/');await page.waitForFunction(()=>!!document.querySelector('#studio-root')?.children.length);
 await page.evaluate(async()=>{await navigator.serviceWorker.register('/sw.js',{type:'module'});await navigator.serviceWorker.ready;if(!navigator.serviceWorker.controller)await new Promise<void>((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error('Worker did not control page')),5000);navigator.serviceWorker.addEventListener('controllerchange',()=>{clearTimeout(timer);resolve();},{once:true});});});
 assert.deepEqual(await page.evaluate(()=>(window as any).__etaViolations),[]);checks++;
 await context.setOffline(true);
 const offline=await page.goto(origins[1]+'/eta-offline-check');assert.equal(offline?.status(),200);assert.equal(offline?.headers()['cache-control'],'no-cache');assert.ok(offline?.headers()['content-security-policy']);assert.ok((await page.locator('body').innerText()).toLowerCase().includes('offline'));checks++;
 await context.setOffline(false);await page.goto(origins[1]+'/');await page.waitForFunction(()=>!!document.querySelector('#studio-root')?.children.length);
 await page.evaluate(async()=>{
  await new Promise<void>((resolve,reject)=>{const script=document.createElement('script');script.src='/eta-probe.js';script.onload=()=>resolve();script.onerror=()=>reject(new Error('Self script blocked'));document.head.append(script);});
 });
 await page.waitForTimeout(150);
 const blocked=await page.evaluate(()=>({evalBlocked:(window as any).__etaEvalBlocked,inlineRan:!!(window as any).__etaInlineRan,violations:(window as any).__etaViolations}));
 assert.equal(blocked.evalBlocked,true);assert.equal(blocked.inlineRan,false);assert.ok(blocked.violations.some((v:any)=>v.directive==='connect-src'));checks++;
 const deniedFrame=page.waitForEvent('console',{predicate:(message:any)=>/frame-ancestors|X-Frame-Options/i.test(message.text()),timeout:5000});
 await page.evaluate(()=>{const frame=document.createElement('iframe');frame.src='/offline.html';document.body.append(frame);});
 await deniedFrame;checks++;
 assert.deepEqual(errors,[]);
 await context.close();console.log(JSON.stringify({checks,unexpectedPageErrors:errors.length,externalRequestsSent:0,mockedHosts:[...contacts].sort()}));
}finally{await browser.close();for(const server of servers)await new Promise<void>(resolve=>server.close(()=>resolve()));}
