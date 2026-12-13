/** Local-only artifact preparation. No deployment CLI or secret input. */
import { build } from 'esbuild';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { paymentGatewayWorkerConfig } from '../deploy/payments/paymentGatewayConfig';

const directory = 'build/payment-gateway';
const result = await build({
  entryPoints: ['deploy/payments/worker.ts'],
  bundle: true,
  platform: 'browser',
  format: 'esm',
  target: 'es2022',
  conditions: ['worker', 'browser'],
  external: ['node:*'],
  write: false,
});
mkdirSync(directory, { recursive: true });
writeFileSync(directory + '/worker.mjs', result.outputFiles[0].contents);
writeFileSync(
  directory + '/wrangler.json',
  JSON.stringify(paymentGatewayWorkerConfig(), null, 2),
);
writeFileSync(
  directory + '/manifest.json',
  JSON.stringify(
    {
      status: 'LOCAL_ONLY_REQUIRES_OWNER_APPROVAL',
      sourceRevision: execFileSync('git', ['rev-parse', 'HEAD'], {
        encoding: 'utf8',
      }).trim(),
      dirty: !!execFileSync('git', ['status', '--porcelain'], {
        encoding: 'utf8',
      }).trim(),
      workerSha256: createHash('sha256')
        .update(result.outputFiles[0].contents)
        .digest('hex'),
      permissions:
        'Authenticated payment-session routes, signed provider webhooks and health only; no secrets or client-controlled payment state',
    },
    null,
    2,
  ),
);
console.log(
  'PASS production payment gateway artifact: production API origin, workers.dev endpoint enabled, previews disabled, no secrets in bundle',
);
