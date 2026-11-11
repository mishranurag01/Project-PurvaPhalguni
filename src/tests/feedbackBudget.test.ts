import {test} from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {FeedbackBudget} from '../server/feedbackBudget';
import {feedbackRouter} from '../server/feedback';

test('feedback budgets cap cardinality without evicting active IP limits',()=>{
  let now=0;const budget=new FeedbackBudget(2,()=>now);
  for(let i=0;i<5;i++)assert.equal(budget.consume('a'),0);
  assert.equal(budget.consume('a'),3600);
  assert.equal(budget.consume('b'),0);
  for(let i=0;i<10002;i++)assert.equal(budget.consume('synthetic-'+i),60);
  assert.equal(budget.consume('a'),3600);
  assert.equal(budget.consume('b'),0);
  now=3600000;assert.equal(budget.consume('new'),0);
  assert.equal(budget.consume('a'),0);
});
test('concurrent feedback ignores spoofed proxy IPs and bounds delivery attempts',{timeout:10000},async()=>{
  const previous=process.env.RESEND_API_KEY;delete process.env.RESEND_API_KEY;
  const app=express();app.use(express.json());app.use('/feedback',feedbackRouter);
  assert.equal(app.get('trust proxy'),false);
  const server=app.listen(0,'127.0.0.1');await new Promise<void>(resolve=>server.once('listening',resolve));
  const url=`http://127.0.0.1:${(server.address() as any).port}/feedback`;
  try {
    const results=await Promise.all(Array.from({length:8},(_,i)=>fetch(url,{method:'POST',headers:{'Content-Type':'application/json','X-Forwarded-For':`192.0.2.${i}`},body:JSON.stringify({rating:'good',category:'Other',comment:'Synthetic feedback only'})})));
    assert.equal(results.filter(r=>r.status===503).length,5);
    assert.equal(results.filter(r=>r.status===429).length,3);
    assert.ok(results.filter(r=>r.status===429).every(r=>Number(r.headers.get('Retry-After'))>0));
  } finally {
    await new Promise<void>(resolve=>server.close(()=>resolve()));
    if(previous===undefined)delete process.env.RESEND_API_KEY;else process.env.RESEND_API_KEY=previous;
  }
});

test('default feedback capacity admits at most 10000 active identities',()=>{
  const budget=new FeedbackBudget();let admitted=0,denied=0;
  for(let i=0;i<10002;i++){if(budget.consume('synthetic-'+i)===0)admitted++;else denied++;}
  assert.equal(admitted,10000);assert.equal(denied,2);
  assert.equal(budget.consume('synthetic-0'),0);
});

test('full budgets sweep at most once per retry interval without evicting active entries',()=>{
  let now=0;const budget=new FeedbackBudget(1,()=>now);budget.consume('active');
  const hits=(budget as any).hits as Map<string,unknown>;
  const iterator=hits[Symbol.iterator].bind(hits);let sweeps=0;
  hits[Symbol.iterator]=()=>{sweeps++;return iterator();};
  for(let i=0;i<100;i++)assert.equal(budget.consume('new-'+i),60);
  assert.equal(sweeps,1);
  now=60000;assert.equal(budget.consume('new'),60);assert.equal(sweeps,2);
  now=3600000;assert.equal(budget.consume('new'),0);assert.equal(sweeps,3);
});
