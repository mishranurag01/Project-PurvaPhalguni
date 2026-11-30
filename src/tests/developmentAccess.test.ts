import http from 'node:http';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createServer, preview } from 'vite';
import { developmentAccess } from '../../scripts/developmentAccess';
import { connectStudioAndroid } from '../../scripts/studioAndroidConnect';

test('development policy requires explicit bounded remote access', () => {
  const local=developmentAccess({});assert.equal(local.host,'127.0.0.1');
  for(const env of [{DEV_BIND_HOST:'0.0.0.0'},{DEV_BIND_HOST:'192.0.2.10'},{DEV_ALLOWED_HOSTS:'example.test'},{DEV_REMOTE:'true',DEV_ALLOWED_HOSTS:'*'},{DEV_REMOTE:'true',DEV_ALLOWED_HOSTS:'.example.test'},{DEV_REMOTE:'true',DEV_ALLOWED_ORIGINS:'*'},{DEV_REMOTE:'true',DEV_ALLOWED_ORIGINS:'https://example.test/path'},{DEV_REMOTE:'true',DEV_BIND_HOST:'192.0.2.10'}]) assert.throws(()=>developmentAccess(env));
  assert.equal(developmentAccess({DEV_REMOTE:'true',DEV_BIND_HOST:'192.0.2.10',DEV_ALLOWED_HOSTS:'192.0.2.10,dev.example.test',DEV_ALLOWED_ORIGINS:'http://192.0.2.10:3000'}).host,'192.0.2.10');
});
test('IP classification rejects unspecified aliases and accepts equivalent loopbacks', () => {
  for (const host of ['0.0.0.0','::','::0','0::','0:0:0:0:0:0:0:0','::ffff:0.0.0.0']) {
    for (const remote of ['false','true']) assert.throws(()=>developmentAccess({DEV_BIND_HOST:host,DEV_REMOTE:remote,DEV_ALLOWED_HOSTS:host.includes(':')?`[${host}]`:host}));
  }
  for (const host of ['127.0.0.2','::1','0:0:0:0:0:0:0:1','::ffff:127.0.0.1']) assert.doesNotThrow(()=>developmentAccess({DEV_BIND_HOST:host}));
  const access=developmentAccess({DEV_REMOTE:'true',DEV_BIND_HOST:'2001:0db8::1',DEV_ALLOWED_HOSTS:'[2001:db8::1]'});
  assert.equal(access.host,'2001:db8::1');assert.ok(access.allowedHosts.includes('[2001:db8::1]'));
  assert.throws(()=>developmentAccess({DEV_BIND_HOST:'2001:db8::1'}));
});
test('development origins include only default and valid configured ports on existing loopback hosts',()=>{
  const defaults=developmentAccess({}).cors.origin;
  const allowed=(env:NodeJS.ProcessEnv,origin:string)=>{
    let advanced=false;
    developmentAccess(env).guard({headers:{host:'localhost',origin}} as any,{end(){}} as any,()=>{advanced=true;});
    return advanced;
  };
  for(const port of [3000,3100,3101,4173,5173])for(const host of ['localhost','127.0.0.1','[::1]']) {
    assert.ok(defaults.includes(`http://${host}:${port}`));
    assert.equal(allowed({},`http://${host}:${port}`),true);
  }
  for(const port of [1,80,4000,65535])for(const host of ['localhost','127.0.0.1','[::1]']) {
    const origin=new URL(`http://${host}:${port}`).origin;
    assert.equal(allowed({PORT:String(port)},origin),true,origin);
  }
  for(const port of [undefined,'',' ','0','-1','65536','4000.5','NaN','Infinity','4000/path','localhost:4000']) {
    assert.deepEqual(developmentAccess({PORT:port}).cors.origin,defaults,String(port));
  }
  assert.equal(developmentAccess({PORT:'3000'}).cors.origin.length,defaults.length);
  for(const origin of ['http://localhost:4001','https://localhost:4000','http://attacker.invalid:4000','http://localhost.attacker.invalid:4000','null']) {
    assert.equal(allowed({PORT:'4000'},origin),false,origin);
  }
  assert.equal(allowed({},'http://localhost:4000'),false);
});

async function request(url: string, headers: Record<string,string | undefined>, timeout=3000) {
  return new Promise<number>((resolve,reject)=>{
    const req=http.get(url,{headers},res=>{res.resume();resolve(res.statusCode!);});
    req.setTimeout(timeout,()=>req.destroy(new Error('Local request timed out')));
    req.on('error',reject);
  });
}
for(const mode of ['development','preview']) test(`${mode}: real listener rejects hostile Host/Origin and preserves localhost/adb access`,{timeout:15000},async()=>{
  const root=await mkdtemp(path.join(tmpdir(),'delta-vite-'));
  await writeFile(path.join(root,'index.html'),'<p>local fixture</p>');
  const access=developmentAccess({});
  const options={host:access.host,allowedHosts:access.allowedHosts,cors:access.cors,port:0};
  let server:any;
  try {
    if(mode==='development'){server=await createServer({configFile:false,root,logLevel:'silent',plugins:[access.plugin],server:{...options,watch:null}});await server.listen();}
    else server=await preview({configFile:false,root,logLevel:'silent',plugins:[access.plugin],preview:options,build:{outDir:root}});
    const listener=server.httpServer;assert.equal(listener.address().address,'127.0.0.1');
    const url=`http://127.0.0.1:${listener.address().port}/`;
    for(const headers of [{Host:'localhost'},{Host:'127.0.0.1',Origin:'http://localhost:3000'}]) assert.equal(await request(url,headers),200);
    for(const headers of [{Host:'attacker.invalid'},{Host:'192.0.2.10'},{Host:'localhost.attacker.invalid'},{Host:'localhost',Origin:'https://attacker.invalid'},{Host:'localhost',Origin:'null'}]) assert.equal(await request(url,headers),403,JSON.stringify(headers));
  }finally{
    if(server){if(mode==='development')await server.close();else await new Promise<void>(resolve=>server.httpServer.close(()=>resolve()));}
    await rm(root,{recursive:true,force:true});
  }
});
test('CLI host override cannot silently broaden network binding',{timeout:15000},async()=>{
  const access=developmentAccess({});
  await assert.rejects(createServer({configFile:false,logLevel:'silent',plugins:[access.plugin],server:{host:'0.0.0.0',watch:null}}),/DEV_REMOTE/);
});
test('Android USB reverse continues to use loopback ports',()=>{
  const calls:string[][]=[];connectStudioAndroid('synthetic-device',args=>calls.push(args));
  assert.deepEqual(calls[0],['-s','synthetic-device','get-state']);
  for(const port of [3100,3101,9099,8080]) assert.ok(calls.some(args=>args.join(' ')===`-s synthetic-device reverse tcp:${port} tcp:${port}`));
});

// Vite server creation dominates this runtime and competes with the Firebase
// emulators, so the budget is generous; the assertions themselves stay exact.
test('explicit remote host/origin opt-in is exact and still binds the chosen interface',{timeout:60000},async()=>{
  const access=developmentAccess({DEV_REMOTE:'true',DEV_BIND_HOST:'127.0.0.2',DEV_ALLOWED_HOSTS:'127.0.0.2,tablet.example.test',DEV_ALLOWED_ORIGINS:'https://tablet.example.test'});
  const server=await createServer({configFile:false,logLevel:'silent',plugins:[access.plugin],server:{host:access.host,port:0,watch:null,allowedHosts:access.allowedHosts,cors:access.cors}});
  try {
    await server.listen();const address=server.httpServer!.address() as {address:string,port:number};
    assert.equal(address.address,'127.0.0.2');
    const url=`http://127.0.0.2:${address.port}/@vite/client`;
    // The first request compiles the client entry, which is slow when the machine is
    // busy; the status codes asserted below are unchanged.
    const requestTimeout=20000;
    assert.equal(await request(url,{Host:'tablet.example.test',Origin:'https://tablet.example.test'},requestTimeout),200);
    assert.equal(await request(url,{Host:'evil.tablet.example.test',Origin:'https://tablet.example.test'},requestTimeout),403);
    assert.equal(await request(url,{Host:'tablet.example.test',Origin:'https://evil.tablet.example.test'},requestTimeout),403);
  } finally {await server.close();}
});

// Boot time is dominated by tsx + Vite startup, not by the policy under test, so the
// wait is bounded by the test timeout rather than by a fixed budget that fails when
// the machine is busy (for example while the Firebase emulators are running).
test('Express development launcher binds loopback and guards API before Vite', {timeout:120000}, async()=>{
  const {spawn}=await import('node:child_process');
  const reserve=http.createServer();await new Promise<void>(resolve=>reserve.listen(0,'127.0.0.1',resolve));
  const port=(reserve.address() as any).port;await new Promise<void>(resolve=>reserve.close(()=>resolve()));
  const child=spawn(process.execPath,['--import','tsx','server.ts'],{cwd:process.cwd(),env:{...process.env,NODE_ENV:'development',PORT:String(port),DEV_REMOTE:'',DEV_BIND_HOST:'',DEV_ALLOWED_HOSTS:'',DEV_ALLOWED_ORIGINS:''},stdio:['ignore','pipe','pipe']});
  let output='';child.stdout.on('data',chunk=>{output+=chunk;});child.stderr.on('data',chunk=>{output+=chunk;});
  try {
    const deadline=Date.now()+100000;
    while(!output.includes('full-stack server running') && Date.now()<deadline && child.exitCode===null) await new Promise(resolve=>setTimeout(resolve,50));
    assert.equal(child.exitCode,null,`development server exited before listening:\n${output}`);
    assert.ok(output.includes(`http://127.0.0.1:${port}`),output);
    const url=`http://127.0.0.1:${port}/api/auth/me`;
    assert.equal(await request(url,{Host:'localhost'}),401);
    assert.equal(await request(url,{Host:'localhost',Origin:`http://localhost:${port}`}),401);
    assert.equal(await request(url,{Host:'localhost',Origin:`http://127.0.0.1:${port}`}),401);
    const mutation=await fetch(url,{method:'PATCH',headers:{Host:'localhost',Origin:`http://localhost:${port}`}});
    assert.notEqual(mutation.status,403);
    assert.equal(await request(url,{Host:'localhost',Origin:`http://attacker.invalid:${port}`}),403);
    assert.equal(await request(url,{Host:'attacker.invalid'}),403);
    assert.equal(await request(url,{Host:'localhost',Origin:'https://attacker.invalid'}),403);
  } finally {
    const stopped=new Promise<void>(resolve=>child.once('exit',()=>resolve()));
    child.kill('SIGTERM');
    await Promise.race([stopped,new Promise<void>(resolve=>setTimeout(()=>{child.kill('SIGKILL');resolve();},2000).unref())]);
  }
});
