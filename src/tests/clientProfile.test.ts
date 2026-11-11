import { FieldValue } from 'firebase-admin/firestore';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { readFileSync } from 'node:fs';
import { ApiRequestBudget } from '../server/apiRateLimit';
import { stagingRoute } from '../../deploy/staging/policy';
import { createClientProfileRouter } from '../server/clientProfile';
import { normalizeClientProfile } from '../shared/clientProfile';

const fields = { name: 'Saved Client', phone: '+91 12345', birthDate: '2000-01-01', birthTime: '12:30', birthCity: 'Delhi', primaryIntention: 'Reflection' };
test('profile validation rejects privilege fields, malformed values and impossible dates', () => {
  for (const input of [{...fields, role:'admin'}, {...fields,id:'another'}, {...fields,name:''}, {...fields,phone:12}, {...fields,birthDate:'2000-02-31'}, {...fields,birthTime:'24:00'}, {...fields,primaryIntention:'x'.repeat(2001)}]) assert.throws(() => normalizeClientProfile(input));
  assert.deepEqual(normalizeClientProfile(fields),fields);
});
test('authenticated profile API commits only the token owner and fails closed', async () => {
  const previous = process.env.STUDIO_BACKEND_ENABLED;
  process.env.STUDIO_BACKEND_ENABLED = 'true';
  let stored: Record<string,unknown> = { ...fields, name:'Original', id:'owner', role:'client',activeStatus:'active' };
  let failWrite = false, writes = 0;
  const services: any = () => ({ auth: { verifyIdToken: async (token:string, revoked:boolean) => { assert.equal(revoked,true); if(token!=='valid')throw Error(); return {uid:'owner'}; } }, db: {
    collection: (collection:string) => ({doc:(uid:string)=>{assert.equal(collection,'users');assert.equal(uid,'owner');return uid;}}),
    runTransaction: async (fn:any) => {
      let pending: any;
      const result = await fn({get:async()=>({exists:true,get:(key:string)=>stored[key]}),update:(_ref:any,data:any)=>{pending=data;}});
      if(pending){if(failWrite)throw Error('write unavailable'); stored={...stored,...pending};for(const key of ['birthDate','birthTime'])if(stored[key] instanceof Object && (stored[key] as any).isEqual?.(FieldValue.delete()))delete stored[key];writes++;}
      return result;
    },
  }});
  const app=express();app.locals.apiRequestBudget=new ApiRequestBudget();app.use(express.json());app.use('/profile',createClientProfileRouter(services));
  const server=app.listen(0,'127.0.0.1');await new Promise<void>(resolve=>server.once('listening',resolve));
  const url=`http://127.0.0.1:${(server.address() as any).port}/profile`;
  const request=(method:string, token?:string, body?:any)=>fetch(url,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},...(body?{body:JSON.stringify(body)}:{})});
  try {
    assert.equal((await request('PATCH',undefined,fields)).status,401);
    assert.equal((await request('PATCH','invalid',fields)).status,401);
    assert.equal((await request('PATCH','valid',{...fields,role:'admin'})).status,400);
    stored.role='affiliate'; assert.equal((await request('PATCH','valid',fields)).status,403);
    stored.role='client';stored.activeStatus='suspended';assert.equal((await request('PATCH','valid',fields)).status,403);
    stored.activeStatus='active';failWrite=true;assert.equal((await request('PATCH','valid',fields)).status,503);assert.equal(stored.name,'Original');assert.equal(writes,0);
    failWrite=false;const saved=await request('PATCH','valid',fields);assert.equal(saved.status,200);assert.deepEqual((await saved.json()).profile,fields);assert.equal(writes,1);
    assert.deepEqual((await (await request('GET','valid')).json()).profile,fields);
    const cleared={...fields,birthDate:'',birthTime:''};assert.equal((await request('PATCH','valid',cleared)).status,200);assert.equal('birthDate' in stored,false);assert.equal('birthTime' in stored,false);assert.deepEqual((await (await request('GET','valid')).json()).profile,cleared);
    process.env.STUDIO_BACKEND_ENABLED='false';assert.equal((await request('PATCH','valid',fields)).status,503);
  } finally { await new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve()));if(previous===undefined)delete process.env.STUDIO_BACKEND_ENABLED;else process.env.STUDIO_BACKEND_ENABLED=previous; }
});
test('unsupported deletion cannot submit or promise a purge', () => {
  const source=readFileSync('src/components/client/ClientPortal.tsx','utf8');
  assert.match(source,/disabled aria-describedby="deletion-unavailable"/);
  assert.doesNotMatch(source,/24 hours|setDeletionConfirmed|setShowDeletionModal|automated security purge/);
});

test('hosting ingress admits only the exact profile endpoint and supported methods', () => {
  for (const method of ['GET','PATCH']) assert.equal(stagingRoute('/api/client-profile', method), true);
  for (const method of ['POST','DELETE','PUT']) assert.equal(stagingRoute('/api/client-profile', method), false);
  assert.equal(stagingRoute('/api/client-profile/another-user','PATCH'), false);
});
