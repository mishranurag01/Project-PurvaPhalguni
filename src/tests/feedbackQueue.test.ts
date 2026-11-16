import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FeedbackQueue, feedbackBackoff, type FeedbackRecord, type FeedbackStorage } from '../services/feedbackQueue';
const payload = { rating: 'good', category: 'Other', comment: 'Synthetic feedback only', name: '', email: '', website: '' };
function memory() {
  const records = new Map<string, FeedbackRecord>();
  const storage: FeedbackStorage = { all: async () => structuredClone([...records.values()]), put: async r => { records.set(r.id, structuredClone(r)); } };
  return { storage, records };
}
test('immediate acceptance clears payload; concurrent drains and later resumes do not resend', async () => {
  const { storage, records } = memory(); let calls=0;
  const queue = new FeedbackQueue(storage,()=>{},async (_url,options)=>{calls++;assert.ok(JSON.parse(options!.body as string).submissionId);return Response.json({success:true},{status:201});},Date.now,()=>true,async()=> 'online');
  await queue.enqueue(payload); await Promise.all([queue.drain(),queue.drain()]); await queue.drain();
  assert.equal(calls,1); assert.equal([...records.values()][0].status,'delivered'); assert.equal([...records.values()][0].payload,undefined);
});
test('offline data survives worker replacement; 503 and 429 back off before accepted retry with same ID',async()=>{
  const {storage,records}=memory();let now=1000;let online=false;let calls=0;const ids:string[]=[];
  const fetcher: typeof fetch=async(_url,options)=>{ids.push(JSON.parse(options!.body as string).submissionId);calls++;return calls===1?Response.json({success:false},{status:503}):calls===2?Response.json({success:false},{status:429,headers:{'Retry-After':'120'}}):Response.json({success:true});};
  let queue=new FeedbackQueue(storage,()=>{},fetcher,()=>now,()=>online,async()=> 'online');const record=await queue.enqueue(payload);await queue.drain();assert.equal(calls,0);
  queue=new FeedbackQueue(storage,()=>{},fetcher,()=>now,()=>online,async()=> 'online');online=true;await queue.drain();assert.equal(records.get(record.id)!.next,6000);await queue.drain();assert.equal(calls,1);
  now=6000;await queue.drain();assert.equal(records.get(record.id)!.next,126000);now=126000;await queue.drain();assert.equal(records.get(record.id)!.status,'delivered');assert.deepEqual(ids,[record.id,record.id,record.id]);
  assert.equal(feedbackBackoff(1000),3600000);
});
test('permanent rejection is retained, storage failure never sends, multiple records are independent',async()=>{
  const {storage,records}=memory();let calls=0;
  const queue=new FeedbackQueue(storage,()=>{},async()=>{calls++;return Response.json({success:false},{status:400});},Date.now,()=>true,async()=> 'online');
  await queue.enqueue(payload);await queue.enqueue(payload);await queue.drain();await queue.drain();assert.equal(calls,2);assert.ok([...records.values()].every(r=>r.status==='failed'&&r.payload));
  const failed=new FeedbackQueue({all:storage.all,put:async()=>{throw Error('quota');}},()=>{},async()=>{assert.fail('must not send');},Date.now,()=>true);
  await assert.rejects(failed.enqueue(payload),/quota/);
});
test('HTTP success without explicit backend confirmation never marks delivered',async()=>{
  const {storage,records}=memory();const queue=new FeedbackQueue(storage,()=>{},async()=>Response.json({}),Date.now,()=>true,async()=> 'online');await queue.enqueue(payload);await queue.drain();assert.equal([...records.values()][0].status,'pending');
});

test('feedback stays mounted offline and wakes on entry without blocking submission',()=>{
 const app=readFileSync('src/App.tsx','utf8');
 assert.match(app,/if \(isOffline && currentRoute !== '\/feedback'\)/);
 const page=readFileSync('src/features/feedback/FeedbackPage.tsx','utf8');
 assert.match(page,/void wakeRender\(\)/);
 assert.doesNotMatch(page,/await wakeRender/);
});
