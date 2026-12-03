/** Disposable Render-mode health-only startup; no Firebase/provider calls. */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { randomBytes } from 'node:crypto';
const probe = createServer();
await new Promise<void>(resolve => probe.listen(0, '127.0.0.1', resolve));
const port = (probe.address() as { port: number }).port;
await new Promise<void>(resolve => probe.close(() => resolve()));
const token = randomBytes(32).toString('base64url');
const origin = 'https://test.purvaphalguni.com';
const child = spawn(process.execPath, ['--import', 'tsx', 'scripts/startStagingApi.ts'], {
  env: { PATH: process.env.PATH, NODE_ENV: 'production', RENDER: 'true', PORT: String(port),
    STAGING_FIREBASE_PROJECT_ID: 'purvaphalguni092', FIREBASE_PROJECT_ID: 'purvaphalguni092',
    STAGING_FIREBASE_CLASSIFICATION: 'development-only', STAGING_FRONTEND_ORIGINS: origin,
    STAGING_PROXY_TOKEN: token, STUDIO_BACKEND_ENABLED: 'false',
    NOTIFICATION_DELIVERY_ENABLED: 'false', NOTIFICATION_RECOVERY_ENABLED: 'false',
    RENDER_GIT_COMMIT: 'a'.repeat(40),
    METADATA_SERVER_DETECTION: 'none' }, stdio: ['ignore', 'pipe', 'pipe'],
});
let output = '';
child.stdout.on('data', chunk => { output += chunk.toString(); });
// Do not echo child stderr, environment or request credentials.
child.stderr.resume();
const closed = new Promise<void>(resolve => child.once('close', () => resolve()));
try {
  const end = Date.now() + 30000;
  let healthy = false;
  let releaseId = '';
  while (Date.now() < end && child.exitCode === null) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/healthz`, { signal: AbortSignal.timeout(1000) });
      const data = await response.json() as any;
      healthy = response.status === 200 && data.status === 'process-ready';
      if (healthy) releaseId = data.releaseId;
      if (healthy) break;
    } catch { /* Wait only for this disposable child. */ }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.ok(healthy, 'Render-mode staging child did not become healthy');
  assert.equal(releaseId, 'a'.repeat(40));
  assert.ok(output.includes(`0.0.0.0:${port}`), 'Render PORT must bind all interfaces');
  assert.equal((await fetch(`http://127.0.0.1:${port}/api/studio/session`)).status, 403);
  assert.equal((await fetch(`http://127.0.0.1:${port}/api/studio/session`, {
    headers: { origin, 'x-staging-proxy-token': token },
  })).status, 503);
  console.log('PASS actual Render-mode PORT/0.0.0.0 startup, /healthz, ingress denial and disabled API; no Firebase lookup');
} finally {
  child.kill('SIGTERM');
  const timer = setTimeout(() => child.kill('SIGKILL'), 5000);
  await closed;
  clearTimeout(timer);
}
