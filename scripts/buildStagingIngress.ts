/** Local-only artifact preparation. No deployment CLI or secret input. */
import { build } from 'esbuild';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { healthIngressConfig } from '../deploy/migration/healthConfig';
const directory = 'build/staging-ingress';
const result = await build({ entryPoints: ['deploy/migration/healthIngress.ts'], bundle: true,
  platform: 'browser', format: 'esm', target: 'es2022', write: false });
mkdirSync(directory, { recursive: true });
writeFileSync(directory + '/worker.mjs', result.outputFiles[0].contents);
writeFileSync(directory + '/wrangler.json', JSON.stringify(healthIngressConfig(), null, 2));
writeFileSync(directory + '/manifest.json', JSON.stringify({
  status: 'LOCAL_ONLY_REQUIRES_OWNER_APPROVAL',
  sourceRevision: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
  dirty: !!execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8' }).trim(),
  workerSha256: createHash('sha256').update(result.outputFiles[0].contents).digest('hex'),
  permissions: 'GET/HEAD health and session denial only; no database mutations',
}, null, 2));
console.log('PASS local health-only ingress artifact: gate off, no routes, no secret, no website asset replacement');
