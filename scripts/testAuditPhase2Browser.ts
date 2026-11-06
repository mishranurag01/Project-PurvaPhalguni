/** Isolated audit regression checks. Requires demo Firebase emulators; never production credentials. */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import react from '@vitejs/plugin-react';
import { getFirebaseAdminServices } from '../src/server/firebaseAdmin';
import { createMessagesRouter } from '../src/server/messages';
import { createClientProfileRouter } from '../src/server/clientProfile';
import { ApiRequestBudget } from '../src/server/apiRateLimit';

assert.ok(process.env.FIRESTORE_EMULATOR_HOST && process.env.FIREBASE_AUTH_EMULATOR_HOST && /^demo-/.test(process.env.GCLOUD_PROJECT || ''), 'Local demo emulators required');
process.env.FIREBASE_PROJECT_ID = 'demo-purvaphalguni';
process.env.STUDIO_BACKEND_ENABLED = 'true';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE_PATH || 'playwright');
const root = process.cwd(), checks: string[] = [], pageErrors: string[] = [];
function check(message: string) { checks.push(message); console.log('PASS ' + message); }
const evidence = process.env.AUDIT_PHASE2_ARTIFACTS || '/tmp/audit-phase2-browser';
mkdirSync(evidence, { recursive: true });
const app = express();app.locals.apiRequestBudget = new ApiRequestBudget();app.use(express.json());
app.use('/api/messages', createMessagesRouter());app.use('/api/client-profile', createClientProfileRouter());
app.use('/api', (_req,res)=>res.status(503).json({error:'Isolated provider unavailable'}));
const outputs = [
  { base: '/', directory: process.env.AUDIT_ROOT_OUTPUT || '/tmp/audit-phase2-root-final', cloudflare: true },
  { base: '/Project-PurvaPhalguni/', directory: process.env.AUDIT_SUBPATH_OUTPUT || '/tmp/audit-phase2-subpath-final', cloudflare: false },
];
// Separate origins keep caches and browser history independent across base configurations.
const servers: any[] = [];
let vite: any, browser: any;
try {
  browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--enable-webgl', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  for (const output of (process.env.AUDIT_BROWSER_ONLY === 'messages' ? [] : outputs)) {
    const host = express();host.use('/api',(_req,res)=>res.status(503).json({error:'Isolated provider unavailable'}));
    host.use(output.base,express.static(output.directory));
    const redirects = output.cloudflare ? readFileSync(path.join(output.directory,'_redirects'),'utf8').split('\n').map(line=>line.split(' ')[0]) : [];
    host.get('*',(req,res)=> {
      if (redirects.includes(req.path)) res.sendFile(path.join(output.directory,'index.html'));
      else res.status(404).sendFile(path.join(output.directory,'404.html'));
    });
    const server=host.listen(0,'127.0.0.1');servers.push(server);await new Promise<void>(resolve=>server.once('listening',resolve));
    const origin=`http://127.0.0.1:${(server.address() as any).port}`;
    const context=await browser.newContext({reducedMotion:'reduce'});
    await context.route('https://**/*',(route:any)=>route.abort());
    const page=await context.newPage();page.on('pageerror',(error:Error)=>pageErrors.push(error.message));
    const routes: [string,string][]=[['/','PURVAPHALGUNI'],['/about','Where Ancient Wisdom'],['/feedback','Feedback'],['/client','Sign In'],['/ram-shalaka','श्री राम शलाका प्रश्नावली'],['/ayurveda/kapha','Kapha Constitution'],['/ayurveda/pitta','Pitta Constitution'],['/ayurveda/vata','Vata Constitution'],['/abracadabra','404']];
    for (const [route,text] of routes) {
      const url=origin+output.base+(route==='/'?'':route.slice(1));
      const response=await page.goto(url,{waitUntil:'domcontentloaded'});assert.equal(response.status(),route==='/abracadabra'?404:200);
      await page.getByText(text,{exact:false}).first().waitFor({timeout:30000});
      if(route==='/') await page.getByRole('button',{name:'Necessary Only',exact:true}).click();
      const refreshed=await page.reload({waitUntil:'domcontentloaded'});assert.equal(refreshed.status(),route==='/abracadabra'?404:200);
      await page.getByText(text,{exact:false}).first().waitFor({timeout:30000});
      if(route==='/abracadabra') {const href=await page.getByRole('link',{name:/Return (Home|to the sanctuary)/i}).first().getAttribute('href');assert.equal(href,output.base);}
      check(`${output.base} ${route}: direct load and refresh, HTTP ${response.status()}`);
    }
    await page.goto(origin+output.base+'ram-shalaka');await page.getByRole('button',{name:/Select cell 1:/}).waitFor();
    await page.getByRole('button',{name:'About',exact:true}).first().click();await page.getByText('Where Ancient Wisdom',{exact:false}).waitFor();assert.equal(new URL(page.url()).pathname,output.base+'about');
    await page.goBack();await page.getByRole('button',{name:/Select cell 1:/}).waitFor();await page.goForward();await page.getByText('Where Ancient Wisdom',{exact:false}).waitFor();
    await page.locator('a[href="'+output.base+'feedback"]').click();await page.getByText('Feedback',{exact:false}).first().waitFor();assert.equal(new URL(page.url()).pathname.replace(/\/+$/,''),output.base+'feedback');
    check(`${output.base}: internal navigation, anchors, back and forward`);
    // Exercise real Torch initialization, forced failures, restoration and cleanup on the root build.
    if (output.cloudflare) {
      for (const mode of ['unavailable','throws','shader-failure','normal']) {
        const scene=await context.newPage();scene.on('pageerror',(error:Error)=>pageErrors.push(error.message));
        await scene.addInitScript((failure:string)=>{
          const original=HTMLCanvasElement.prototype.getContext;
          (HTMLCanvasElement.prototype as any).getContext=function(type:string,...args:any[]){if(failure==='throws'&&type==='webgl')throw Error('Synthetic WebGL initialization failure');if(failure==='unavailable'&&type==='webgl')return null;const gl=(original as any).call(this,type,...args);if(failure==='shader-failure'&&type==='webgl'&&gl)gl.getShaderParameter=()=>false;if(type==='webgl'&&gl&&!gl.auditWrapped){gl.auditWrapped=true;const draw=gl.drawArrays.bind(gl);gl.drawArrays=(...parameters:any[])=>{(window as any).torchDraws=((window as any).torchDraws||0)+1;return draw(...parameters);};}return gl;};
          // Track only the Torch's context listeners and frame callbacks, independent of other animations.
          const add=HTMLCanvasElement.prototype.addEventListener, remove=HTMLCanvasElement.prototype.removeEventListener;
          (window as any).torchListeners=0;
          const pending=new Set<number>();(window as any).torchPending=pending;
          const schedule=window.requestAnimationFrame.bind(window),cancel=window.cancelAnimationFrame.bind(window);
          window.requestAnimationFrame=callback=>{const tracked=Function.prototype.toString.call(callback).includes('drawArrays');const id=schedule(time=>{if(tracked)pending.delete(id);callback(time);});if(tracked)pending.add(id);return id;};
          window.cancelAnimationFrame=id=>{pending.delete(id);cancel(id);};
          (HTMLCanvasElement.prototype as any).addEventListener=function(type:string,listener:any,...args:any[]){if(type==='webglcontextlost'||type==='webglcontextrestored')(window as any).torchListeners++;return (add as any).call(this,type,listener,...args);};
          (HTMLCanvasElement.prototype as any).removeEventListener=function(type:string,listener:any,...args:any[]){if(type==='webglcontextlost'||type==='webglcontextrestored')(window as any).torchListeners--;return (remove as any).call(this,type,listener,...args);};
        },mode);
        await scene.goto(origin+'/about');
        await scene.locator('#belief').scrollIntoViewIfNeeded();
        const story=scene.getByRole('region',{name:/torch experiment/i});await story.scrollIntoViewIfNeeded();
        const canvas=story.locator('canvas').first();await canvas.waitFor({state:'attached'});
        await scene.waitForFunction(()=>!!document.querySelector('canvas[data-renderer]'));
        assert.equal(await canvas.getAttribute('data-renderer'),mode==='normal'?'webgl':'fallback');
        if(mode!=='normal') assert.equal(await story.locator('canvas').nth(1).isVisible(),true);
        if(mode==='normal') {
          await scene.waitForFunction(()=>((window as any).torchDraws||0)>0);
          assert.equal(await canvas.evaluate((element:HTMLCanvasElement)=>{const gl=element.getContext('webgl')!;return gl.getUniform(gl.getParameter(gl.CURRENT_PROGRAM),gl.getUniformLocation(gl.getParameter(gl.CURRENT_PROGRAM),'uM')!);}),0);
          const supported=await canvas.evaluate((element:HTMLCanvasElement)=>{const gl=element.getContext('webgl')!;const extension=gl.getExtension('WEBGL_lose_context');if(!extension)return false;(window as any).torchExtension=extension;extension.loseContext();return true;});
          assert.equal(supported,true,'Headless WebGL context-loss extension is required for this check');
          await scene.waitForFunction(()=>document.querySelector('canvas[data-renderer]')?.getAttribute('data-renderer')==='fallback');
          await scene.evaluate(()=>{(window as any).torchExtension.restoreContext();});
          await scene.waitForFunction(()=>document.querySelector('canvas[data-renderer]')?.getAttribute('data-renderer')==='webgl');
          await canvas.evaluate((element:HTMLCanvasElement)=>element.dispatchEvent(new Event('webglcontextrestored')));
          assert.equal(await scene.evaluate(()=>(window as any).torchListeners),2);
          assert.equal(await scene.evaluate(()=>(window as any).torchPending.size),1);
          check('Torch: actual WEBGL_lose_context loss, fallback, restoration and repeated restoration');
        }
        await scene.screenshot({path:path.join(evidence,`torch-${mode}.png`)});
        // SPA navigation unmounts the About tree and must remove both context listeners.
        await scene.evaluate(()=>{const link=document.querySelector('a[href="/feedback"]') as HTMLAnchorElement;history.pushState(null,'',link.pathname);window.dispatchEvent(new PopStateEvent('popstate'));});
        await scene.getByText('Feedback',{exact:false}).first().waitFor();
        assert.equal(await scene.evaluate(()=>(window as any).torchListeners),0);
        assert.equal(await scene.evaluate(()=>(window as any).torchPending.size),0);
        check(`Torch ${mode}: renderer, separate fallback, and listener cleanup`);
        await scene.close();
      }
    }
    await context.close();
  }
  const {auth,db}=getFirebaseAdminServices();const password='BrowserSynthetic2026!';
  const users=['audit2-browser-client','audit2-browser-practitioner','audit2-browser-unassigned'];
  for(const uid of users){try{await auth.deleteUser(uid);}catch{}await auth.createUser({uid,email:`${uid}@example.test`,password});await db.doc('users/'+uid).set({id:uid,name:uid,email:`${uid}@example.test`,role:uid.includes('practitioner')?'affiliate':'client',activeStatus:'active',consentGiven:true,consentWithdrawn:false,...(uid.endsWith('unassigned')?{}:{assignedAffiliateId:users[1]})});}
  const api=app.listen(0,'127.0.0.1');servers.push(api);await new Promise<void>(resolve=>api.once('listening',resolve));
  const directory=mkdtempSync(path.join(tmpdir(),'audit2-fixture-'));
  symlinkSync(path.join(root,'node_modules'),path.join(directory,'node_modules'),'dir');
  writeFileSync(path.join(directory,'index.html'),'<div id="root"></div><script type="module" src="/fixture.tsx"></script>');
  writeFileSync(path.join(directory,'fixture.tsx'),`import React from 'react';import {createRoot} from 'react-dom/client';import {signInWithEmailAndPassword} from 'firebase/auth';import {auth} from '/@fs/${root}/src/services/firebase.ts';import {PersistentMessages} from '/@fs/${root}/src/components/common/PersistentMessages.tsx';import {ClientPortal} from '/@fs/${root}/src/components/client/ClientPortal.tsx';import {DEMO_SETTINGS} from '/@fs/${root}/src/services/demoData.ts';const uid=new URLSearchParams(location.search).get('user')||'${users[0]}';await signInWithEmailAndPassword(auth,uid+'@example.test','${password}');createRoot(document.getElementById('root')).render(new URLSearchParams(location.search).has('portal')?<ClientPortal client={{id:uid,name:uid,email:uid+'@example.test',role:'client',consentGiven:true}} settings={DEMO_SETTINGS} onExitPortal={()=>{}}/>:<PersistentMessages actorId={uid} practitioner={uid.includes('practitioner')}/>);`);
  vite=await createViteServer({configFile:false,root:directory,plugins:[react()],resolve:{dedupe:['react','react-dom'],alias:{react:path.join(root,'node_modules/react')}},server:{host:'127.0.0.1',port:0,fs:{allow:[root,directory]},proxy:{'/api':`http://127.0.0.1:${(api.address() as any).port}`}},define:{'import.meta.env.VITE_STUDIO_LOCAL_EMULATORS':JSON.stringify('true'),'import.meta.env.VITE_STUDIO_FIREBASE_CONFIG':JSON.stringify(JSON.stringify({apiKey:'demo-key',authDomain:'localhost',projectId:'demo-purvaphalguni'})),'import.meta.env.VITE_STUDIO_AUTH_EMULATOR_HOST':JSON.stringify(process.env.FIREBASE_AUTH_EMULATOR_HOST),'import.meta.env.VITE_STUDIO_FIRESTORE_EMULATOR_HOST':JSON.stringify(process.env.FIRESTORE_EMULATOR_HOST)}});await vite.listen();
  const fixtureOrigin=`http://127.0.0.1:${vite.httpServer.address().port}`;
  const context=await browser.newContext();await context.route('https://**/*',(route:any)=>route.abort());const page=await context.newPage();page.on('pageerror',(error:Error)=>pageErrors.push(error.message));
  await page.goto(fixtureOrigin);await page.getByText('No messages yet.',{exact:false}).waitFor();
  const content='Browser-persisted '+crypto.randomUUID();
  await page.getByRole('textbox',{name:'Message',exact:true}).fill(content);
  let release!:()=>void, reached!:()=>void;let requests=0;
  const intercepted=new Promise<void>(resolve=>{reached=resolve;});
  await page.route('**/api/messages/'+users[1],async(route:any)=>{if(route.request().method()==='POST'){requests++;await new Promise<void>(resolve=>{release=resolve;reached();});}await route.continue();});
  await page.getByRole('button',{name:'Send',exact:true}).click();await intercepted;await page.getByRole('button',{name:'Sending…',exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'Sending…',exact:true}).isDisabled(),true);assert.equal(await page.getByText('Message saved and sent.',{exact:true}).count(),0);release();
  await page.getByText('Message saved and sent.',{exact:true}).waitFor();assert.equal(requests,1);await page.unroute('**/api/messages/'+users[1]);
  await page.reload();await page.getByText(content,{exact:true}).waitFor();check('Messaging UI: pending lock, confirmed send, and persisted message after browser refresh (Firebase emulators)');
  await page.route('**/api/messages/'+users[1],async(route:any)=>{if(route.request().method()==='POST')await route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'Synthetic write failure'})});else await route.continue();});
  await page.getByRole('textbox',{name:'Message',exact:true}).fill('Retained unsent draft');await page.getByRole('button',{name:'Send',exact:true}).click();await page.getByRole('alert').filter({hasText:'Synthetic write failure'}).waitFor();assert.equal(await page.getByRole('textbox',{name:'Message',exact:true}).inputValue(),'Retained unsent draft');assert.equal(await page.getByText('Message saved and sent.',{exact:true}).count(),0);check('Messaging UI: failed write retains draft and does not report success');
  await page.unroute('**/api/messages/'+users[1]);await page.goto(fixtureOrigin+'?user='+users[2]);await page.getByText('No authorized conversation is available.',{exact:false}).waitFor();assert.equal(await page.getByRole('button',{name:'Send',exact:true}).isDisabled(),true);check('Messaging UI: unassigned client cannot send');
  await page.goto(fixtureOrigin+'?user='+users[1]);await page.getByRole('combobox',{name:'Conversation'}).selectOption(users[0]);await page.getByText(content,{exact:true}).waitFor();check('Practitioner UI: assigned conversation loads persisted client message');
  await page.goto(fixtureOrigin+'?portal=1');await page.getByRole('button',{name:'My Profile',exact:false}).click();await page.getByRole('button',{name:'Save Changes',exact:true}).waitFor();await page.waitForFunction(()=>!(Array.from(document.querySelectorAll('button')).find(button=>button.textContent?.includes('Save Changes')) as HTMLButtonElement)?.disabled);
  const name=page.locator('form input').first();await name.fill('Browser Persisted Profile');await page.getByRole('button',{name:'Save Changes',exact:true}).click();await page.getByText('Profile and birth coordinates saved to your account.').waitFor();await page.reload();await page.getByRole('button',{name:'My Profile',exact:false}).click();await page.waitForFunction(()=>(document.querySelector('form input') as HTMLInputElement)?.value==='Browser Persisted Profile');check('Previous fix #3: client profile save and refresh against Firebase emulators');
  await context.close();for(const uid of users){await auth.deleteUser(uid);await db.doc('users/'+uid).delete();}
  assert.deepEqual(pageErrors,[]);writeFileSync(path.join(evidence,'results.json'),JSON.stringify({checks,pageErrors,limitations:['Local demo emulators only; production not exercised','Browser uses software WebGL','Only latest 100 conversation messages are loaded']},null,2));console.log(JSON.stringify({passed:checks.length,evidence},null,2));
} finally {await browser?.close();await vite?.close();await Promise.all(servers.map(server=>new Promise<void>(resolve=>server.close(()=>resolve()))));}
