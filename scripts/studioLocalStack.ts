import { configureStudioEmulators } from "./studioEmulatorGuard";
import { spawn } from "node:child_process";
configureStudioEmulators();
await import("./seedStudioEmulators");
const { createApp } = await import("../src/server/app");
const server = createApp().listen(3001, "127.0.0.1");
const vite = spawn(
  process.execPath,
  ["node_modules/vite/bin/vite.js", "--config", "studio/vite.config.ts"],
  { stdio: "inherit", env: process.env },
);
console.log("Studio local app: http://127.0.0.1:3100 (demo emulators only)");
function stop() {
  vite.kill("SIGTERM");
  server.close();
}
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, stop);
vite.on("exit", (code) => {
  server.close();
  process.exitCode = code || 0;
});
