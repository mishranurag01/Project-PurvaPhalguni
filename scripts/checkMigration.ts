/** Offline import-graph/bundle check, NOT a workerd/runtime or CPU certification. */
import { build } from 'esbuild';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
const entries = ['deploy/migration/worker.ts', 'deploy/migration/portable.ts', 'deploy/migration/healthIngress.ts'];
const results = [];
for (const entry of entries) {
  const bundle = await build({ entryPoints: [entry], bundle: true, platform: 'browser',
    format: 'esm', target: 'es2022', write: false, metafile: true });
  const inputs = Object.keys(bundle.metafile!.inputs);
  assert.ok(inputs.every(file => !/node_modules|src\/server\//.test(file)), 'Portable graph must contain no Node/server/provider implementation');
  assert.ok(inputs.every(file => !/firebaseAdmin|firebaseIdentity/.test(file)));
  const bytes = bundle.outputFiles[0].contents.byteLength;
  assert.ok(bytes < 256 * 1024, 'Preparation bundles must remain small; not a CPU limit check');
  results.push({ entry, bytes, inputs, runtimeValidated: false });
}
mkdirSync('build/migration', { recursive: true });
writeFileSync('build/migration/compatibility.json', JSON.stringify(results, null, 2));
console.log('PASS browser-only edge/domain dependency graphs; workerd, CPU and deployed bindings remain unverified');
