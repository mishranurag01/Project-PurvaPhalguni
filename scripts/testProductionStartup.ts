/** Disposable production-mode startup test; no Firebase/provider calls. */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
const probe = createServer();
await new Promise<void>(resolve => probe.listen(0, "127.0.0.1", resolve));
const port = (probe.address() as { port: number }).port;
await new Promise<void>(resolve => probe.close(() => resolve()));
const child = spawn(process.execPath, ["--import", "tsx", "scripts/startServer.ts"], {
  env: { PATH: process.env.PATH, NODE_ENV: "production", PORT: String(port), FIREBASE_PROJECT_ID: "purvaphalguni092" },
  stdio: ["ignore", "pipe", "pipe"],
});
let output = "";
child.stdout.on("data", chunk => { output += chunk.toString(); });
child.stderr.resume();
const closed = new Promise<void>(resolve => child.once("close", () => resolve()));
try {
  const deadline = Date.now() + 30000; let healthy = false;
  while (Date.now() < deadline && child.exitCode === null) {
    try {
      const response = await fetch("http://127.0.0.1:" + port + "/healthz", { signal: AbortSignal.timeout(1000) });
      const data = await response.json() as Record<string, unknown>;
      healthy = response.status === 200 && data.status === "process-ready";
      assert.equal(data.releaseId, undefined);
      if (healthy) break;
    } catch { /* Wait for this disposable process only. */ }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.ok(healthy, "production Node server did not expose /healthz");
  assert.ok(output.includes("0.0.0.0:" + port), "server must bind Render's public interface");
  const wake = await fetch("http://127.0.0.1:" + port + "/api/wake");
  assert.equal(wake.status, 200);
  assert.equal((await wake.json() as any).status, "process-ready");
  const missing = await fetch("http://127.0.0.1:" + port + "/api/definitely-not-a-route");
  assert.equal(missing.status, 404);
  assert.equal((await missing.json() as any).error.code, "ENDPOINT_NOT_FOUND");
  console.log("PASS production launcher, Render PORT binding, safe /healthz and API fallback");
} finally {
  child.kill("SIGTERM");
  const timer = setTimeout(() => child.kill("SIGKILL"), 5000);
  await closed; clearTimeout(timer);
}
