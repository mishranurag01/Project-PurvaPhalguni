import { configureStudioEmulators } from "./studioEmulatorGuard";
import { spawn, spawnSync } from "node:child_process";
configureStudioEmulators();
const android = process.argv.includes("--android");
// Browser regressions use separate frontend ports without interrupting desktop Vite.
const desktopPort = Number(process.env.STUDIO_LOCAL_DEV_PORT || 3100);
const androidPort = Number(process.env.STUDIO_LOCAL_PREVIEW_PORT || 3101);
for (const port of [desktopPort, androidPort]) {
  if (!Number.isInteger(port) || port < 1024 || port > 65535)
    throw new Error("Invalid local Studio port.");
}
// Build before starting either frontend. Never replace the desktop dev server.
if (android) {
  const build = spawnSync(
    process.execPath,
    [
      "node_modules/vite/bin/vite.js",
      "build",
      "--config",
      "studio/vite.config.ts",
    ],
    { stdio: "inherit" },
  );
  if (build.status !== 0)
    throw new Error("Android Studio preview build failed.");
}
await import("./seedStudioEmulators");
const { createApp } = await import("../src/server/app");
const server = createApp().listen(3001, "127.0.0.1");
const vite = spawn(
  process.execPath,
  [
    "node_modules/vite/bin/vite.js",
    "--config",
    "studio/vite.config.ts",
    "--port",
    String(desktopPort),
  ],
  { stdio: "inherit", env: process.env },
);
console.log(
  `Studio local app: http://127.0.0.1:${desktopPort} (demo emulators only)`,
);
const preview = android
  ? spawn(
      process.execPath,
      [
        "node_modules/vite/bin/vite.js",
        "preview",
        "--config",
        "studio/vite.config.ts",
        "--port",
        String(androidPort),
      ],
      { stdio: "inherit", env: process.env },
    )
  : undefined;
if (android)
  console.log(
    `Android built PWA: http://127.0.0.1:${androidPort} — run npm run studio:android:connect with an authorized USB device.`,
  );
function stop() {
  vite.kill("SIGTERM");
  preview?.kill("SIGTERM");
  server.close();
}
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, stop);
vite.on("exit", (code) => {
  preview?.kill("SIGTERM");
  server.close();
  if (code) process.exitCode = code;
});
preview?.on("exit", (code) => {
  vite.kill("SIGTERM");
  server.close();
  if (code) process.exitCode = code;
});
