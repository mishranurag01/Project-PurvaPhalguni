import { requireStagingRuntime } from "../deploy/staging/config";
const origins = requireStagingRuntime(process.env);
const port = Number(process.env.PORT || 8080);
if (!Number.isInteger(port) || port < 1024 || port > 65535)
  throw new Error("Invalid staging PORT");
// Validate before importing Admin SDK routes. No .env loading or live connection on import.
const { createStagingApp } = await import("../src/server/stagingApp");
const app = createStagingApp(process.env.STAGING_PROXY_TOKEN!, origins);
const server = app.listen(port, "127.0.0.1", () =>
  console.log(
    `Staging API ready on loopback :${port}; backend gate=${process.env.STUDIO_BACKEND_ENABLED}`,
  ),
);
server.requestTimeout = 20000;
server.headersTimeout = 10000;
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.on(signal, () => {
    server.close();
  });
