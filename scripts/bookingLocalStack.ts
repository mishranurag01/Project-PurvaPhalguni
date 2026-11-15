/** Public booking UI against disposable local emulators; never a production bypass. */
import { configureStudioEmulators } from "./studioEmulatorGuard";
configureStudioEmulators();
process.env.VITE_STUDIO_LOCAL_EMULATORS = "true";
process.env.VITE_STUDIO_FIREBASE_CONFIG = JSON.stringify({
  apiKey: "demo-emulator-key",
  authDomain: "localhost",
  projectId: "demo-purvaphalguni",
  appId: "demo-booking-ui",
});
await import("./seedStudioEmulators");
await import("../server");
