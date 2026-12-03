import { configureStudioEmulators } from "./studioEmulatorGuard";
configureStudioEmulators();
// Import only after loopback/project safeguards have been applied.
const { createApp } = await import("../src/server/app");
const server = createApp().listen(3001, "127.0.0.1", () =>
  console.log("Demo-only shared Studio API: http://127.0.0.1:3001"),
);
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.on(signal, () => server.close(() => process.exit(0)));
