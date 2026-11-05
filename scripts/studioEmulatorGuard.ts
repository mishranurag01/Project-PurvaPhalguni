export function requireStudioEmulators(env: NodeJS.ProcessEnv = process.env) {
  const loopback = /^(127\.0\.0\.1|localhost|\[::1\]):\d{1,5}$/;
  if (
    env.FIREBASE_PROJECT_ID !== "demo-purvaphalguni" ||
    !loopback.test(env.FIREBASE_AUTH_EMULATOR_HOST || "") ||
    !loopback.test(env.FIRESTORE_EMULATOR_HOST || "")
  )
    throw new Error(
      "Studio local tooling requires the demo project and both loopback emulators.",
    );
}
export function configureStudioEmulators() {
  if (
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON ||
    process.env.GOOGLE_APPLICATION_CREDENTIALS
  )
    throw new Error(
      "Remove service-account credential environment variables before running disposable local tools.",
    );
  // Local-only process defaults, never a production environment/configuration write.
  process.env.FIREBASE_PROJECT_ID = "demo-purvaphalguni";
  process.env.FIREBASE_AUTH_EMULATOR_HOST ||= "127.0.0.1:9099";
  process.env.FIRESTORE_EMULATOR_HOST ||= "127.0.0.1:8080";
  requireStudioEmulators();
  process.env.STUDIO_BACKEND_ENABLED = "true";
  process.env.STUDIO_UPI_ACCOUNT_IDS = "studio-demo-receiving";
}
