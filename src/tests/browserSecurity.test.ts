import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {browserSecurityHeaders,renderBrowserHeaders,globalBrowserHeaders,API_SECURITY_HEADERS} from '../shared/browserSecurity';
import {createApp} from '../server/app';
import {stagingProxy} from '../../deploy/staging/proxy';
import {migrationFetch} from '../../deploy/migration/worker';
import {healthIngress} from '../../deploy/migration/healthIngress';

test('browser CSP is explicit and preserves known auth/media/font/API requirements',()=>{
 const h=browserSecurityHeaders(),csp=h['Content-Security-Policy'];
 assert.ok(csp.includes("frame-ancestors 'none'"));assert.ok(!csp.includes('unsafe-eval'));assert.ok(!/script-src[^;]*unsafe-inline/.test(csp));assert.ok(!csp.includes('*'));
 assert.doesNotMatch(csp,/fonts\.(googleapis|gstatic)\.com/);
 assert.ok(csp.includes("font-src 'self'"));
 assert.ok(csp.includes("https://static.cloudflareinsights.com"));
 assert.ok(csp.includes("https://cloudflareinsights.com"));
 assert.ok(csp.includes("base-uri 'self' https://purvaphalguni.com"));
 for(const host of ['https://purvaphalguni.com','https://www.purvaphalguni.com','https://test.purvaphalguni.com']) assert.ok(csp.includes(host));
 for(const host of ['identitytoolkit.googleapis.com','firestore.googleapis.com','framerusercontent.com','purvaphalguni.com'])assert.ok(csp.includes(host));
 assert.ok(csp.includes('https://purvaphalguni-payment-gateway.purvaphalguni01.workers.dev'));
 assert.ok(csp.includes('https://purvaphalguni.com'));\n assert.ok(!csp.includes('purvaphalguni-production.firebaseapp.com'));
 assert.ok(!browserSecurityHeaders({studio:true})['Content-Security-Policy'].includes('purvaphalguni-payment-gateway'));
 assert.ok(csp.includes("media-src 'self'"));assert.ok(csp.includes("worker-src 'self'"));
 assert.ok(!csp.includes('127.0.0.1'));assert.ok(browserSecurityHeaders({studio:true,localEmulators:true})['Content-Security-Policy'].includes('http://127.0.0.1:9099'));
 assert.ok(browserSecurityHeaders({authDomain:'demo-preview.firebaseapp.com',apiBaseUrl:'https://api-stage.example.test'})['Content-Security-Policy'].includes('https://api-stage.example.test'));
 assert.throws(()=>browserSecurityHeaders({authDomain:'*.firebaseapp.com'}));assert.throws(()=>browserSecurityHeaders({apiBaseUrl:'http://untrusted.example.test'}));
});
test('checked-in policies and error paths use the same reviewed defaults',()=>{
 assert.deepEqual(globalBrowserHeaders(renderBrowserHeaders()),browserSecurityHeaders());
 assert.ok(readFileSync('studio/public/sw.js','utf8').includes(API_SECURITY_HEADERS['Content-Security-Policy']));
 assert.equal(readFileSync('public/_headers','utf8'),renderBrowserHeaders());assert.equal(readFileSync('studio/public/_headers','utf8'),renderBrowserHeaders({studio:true}));
 assert.ok(renderBrowserHeaders().includes('/offline.html\n  Cache-Control: no-cache'));
 for(const path of ['/404.html','/api/*','/release.json'])assert.ok(renderBrowserHeaders().includes(path+'\n  Cache-Control: no-store'));
});
test('API denials, case variants and parse errors receive restrictive headers before body parsing',{timeout:10000},async()=>{
 const server=createApp().listen(0,'127.0.0.1');await new Promise<void>(resolve=>server.once('listening',resolve));const base=`http://127.0.0.1:${(server.address() as any).port}`;
 try{
  const responses=[await fetch(base+'/api/auth/me'),await fetch(base+'/API/auth/me'),await fetch(base+'/api/not-an-endpoint'),await fetch(base+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:'{'})];
  for(const r of responses){assert.equal(r.headers.get('content-security-policy'),API_SECURITY_HEADERS['Content-Security-Policy']);assert.equal(r.headers.get('cache-control'),'no-store');assert.equal(r.headers.get('x-content-type-options'),'nosniff');await r.body?.cancel();}
 }finally{await new Promise<void>(resolve=>server.close(()=>resolve()));}
});
test('Worker-generated errors carry headers rather than relying on Pages _headers',async()=>{
 const request=new Request('https://stage.example.test/api/nope');
 const responses=[await stagingProxy(request,{ASSETS:{fetch:async()=>new Response('asset')}} as any),await migrationFetch(request,{} as any),await healthIngress(request,{} as any)];
 for(const response of responses){assert.equal(response.status,503);assert.equal(response.headers.get('content-security-policy'),API_SECURITY_HEADERS['Content-Security-Policy']);assert.equal(response.headers.get('cache-control'),'no-store');}
});
