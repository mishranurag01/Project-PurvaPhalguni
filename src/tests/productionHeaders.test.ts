import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { productionBrowserHeaders } from '../server/productionHeaders';
import { browserSecurityHeaders, renderBrowserHeaders } from '../shared/browserSecurity';

test('missing production headers select the restrictive reviewed fallback',()=>{
  const directory=mkdtempSync(path.join(tmpdir(),'production-headers-'));
  try{assert.deepEqual(productionBrowserHeaders(directory),browserSecurityHeaders());}
  finally{rmSync(directory,{recursive:true,force:true});}
});
test('existing configured production headers retain selected auth/API sources',()=>{
  const directory=mkdtempSync(path.join(tmpdir(),'production-headers-'));
  const options={studio:true,authDomain:'preview.example.test',apiBaseUrl:'https://api.example.test'};
  try{
    writeFileSync(path.join(directory,'_headers'),renderBrowserHeaders(options));
    assert.deepEqual(productionBrowserHeaders(directory),browserSecurityHeaders(options));
    writeFileSync(path.join(directory,'_headers'),'/api/*\n  Cache-Control: no-store\n');
    assert.deepEqual(productionBrowserHeaders(directory),browserSecurityHeaders());
  }finally{rmSync(directory,{recursive:true,force:true});}
});
test('production header loader does not hide permission, path or I/O failures',()=>{
  for(const code of ['EACCES','ENOTDIR','EIO']){
    const error=Object.assign(new Error('synthetic filesystem failure'),{code});
    assert.throws(()=>productionBrowserHeaders('/unused',()=>{throw error;}),value=>value===error);
  }
});
