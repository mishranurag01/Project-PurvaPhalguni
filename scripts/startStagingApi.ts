import { requireStagingRuntime } from "../deploy/staging/config";
import { validateStagingCredentialFile } from '../src/server/stagingCredentials';
const origins = requireStagingRuntime(process.env);
validateStagingCredentialFile(process.env);
if (process.env.RENDER === 'true' && !process.env.STAGING_RELEASE_ID &&
  /^[a-f0-9]{40}$/.test(process.env.RENDER_GIT_COMMIT || ''))
  process.env.STAGING_RELEASE_ID = process.env.RENDER_GIT_COMMIT;
const port = Number(process.env.PORT || 8080);
if (!Number.isInteger(port) || port < 1024 || port > 65535)
  throw new Error("Invalid staging PORT");
// Validate before importing Admin SDK routes. No .env loading or live connection on import.
const { createStagingApp } = await import("../src/server/stagingApp");
const app = createStagingApp(process.env.STAGING_PROXY_TOKEN!, origins);
// Render routes HTTPS to its supplied PORT on all interfaces. Other staging
// hosts retain the loopback-only default behind their approved TLS proxy.
const host = process.env.RENDER === "true" ? "0.0.0.0" : "127.0.0.1";
const server = app.listen(port, host, () =>
  console.log(
    `Staging API ready on ${host}:${port}; backend gate=${process.env.STUDIO_BACKEND_ENABLED}`,
  ),
);
server.requestTimeout = 20000;
server.headersTimeout = 10000;
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.on(signal, () => {
    server.close();
  });
