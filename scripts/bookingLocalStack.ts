/** Public booking UI against disposable local emulators; never a production bypass. */
import { configureStudioEmulators } from "./studioEmulatorGuard";
configureStudioEmulators();
// Local-only customer checkout using the previously approved ₹9 UPI QR.
// Never inject merchant details into the frontend or production configuration.
process.env.BOOKING_UPI_ID ||= "mishranurag01@okicici";
process.env.BOOKING_UPI_MERCHANT_NAME ||= "Anurag Mishra";
process.env.VITE_STUDIO_LOCAL_EMULATORS = "true";
process.env.VITE_STUDIO_FIREBASE_CONFIG = JSON.stringify({
  apiKey: "demo-emulator-key",
  authDomain: "localhost",
  projectId: "demo-purvaphalguni",
  appId: "demo-booking-ui",
});
// Watch restarts must never reset existing emulator records. The npm launcher
// seeds once before starting the watcher; restored sessions pass --no-seed too.
if (!process.argv.includes("--no-seed")) await import("./seedStudioEmulators");
await import("../server");
