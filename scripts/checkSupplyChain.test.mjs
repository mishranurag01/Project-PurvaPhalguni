import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {checkSupplyChain} from './checkSupplyChain.mjs';
function fixture(change){
 const root=mkdtempSync(path.join(tmpdir(),'zeta-policy-'));mkdirSync(path.join(root,'.github/workflows'),{recursive:true});
 const lock={lockfileVersion:3,packages:{'':{},'node_modules/example':{version:'1.0.0',resolved:'https://registry.npmjs.org/example/-/example-1.0.0.tgz',integrity:'sha512-'+Buffer.alloc(64).toString('base64')}}};
 let workflow='permissions:\n  contents: read\njobs:\n  check:\n    steps:\n      - uses: actions/checkout@'+'a'.repeat(40)+'\n        with:\n          persist-credentials: false\n';
 const data={lock,workflow};change?.(data);workflow=data.workflow;
 writeFileSync(path.join(root,'package-lock.json'),JSON.stringify(lock));writeFileSync(path.join(root,'.github/workflows/test.yml'),workflow);
 try{return checkSupplyChain(root);}finally{rmSync(root,{recursive:true,force:true});}
}
test('reviewed immutable registry/action provenance passes',()=>assert.equal(fixture().failures.length,0));
test('missing or non-registry lock provenance is rejected',()=>{
 for(const change of [p=>delete p.integrity,p=>{p.integrity='sha512-short';},p=>{p.resolved='https://example.test/package.tgz';},p=>{p.link=true;}])assert.ok(fixture(({lock})=>change(lock.packages['node_modules/example'])).failures.length);
});
test('mutable actions and elevated workflow permissions are rejected',()=>{
 assert.ok(fixture(data=>{data.workflow=data.workflow.replace('a'.repeat(40),'v4');}).failures.length);
 assert.ok(fixture(data=>{data.workflow=data.workflow.replace('contents: read','contents: write');}).failures.length);
});

test('each checkout must disable credential persistence',()=>{
 assert.ok(fixture(data=>{data.workflow+='      - uses: actions/checkout@'+'b'.repeat(40)+'\n';}).failures.length);
});
