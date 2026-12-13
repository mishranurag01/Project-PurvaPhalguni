import { publicFirebaseConfig } from "../../studio/config";
import production from "../../firebase-applet-config.json";
import { httpsOrigin, stagingOrigins, productionOrigin } from "./policy";

export function stagingConfig(input: unknown) {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new Error("Staging config required");
  const value = input as Record<string, unknown>;
  if (
    Object.keys(value).some(
      (key) =>
        !["websiteOrigin", "studioOrigin", "apiOrigin", "firebase"].includes(
          key,
        ),
    )
  )
    throw new Error("Only public staging configuration is accepted");
  const firebase = publicFirebaseConfig(value.firebase);
  if (
    firebase.projectId === production.projectId ||
    firebase.projectId.startsWith("demo-") ||
    firebase.authDomain !== `${firebase.projectId}.firebaseapp.com`
  )
    throw new Error(
      "Use a separate non-demo staging project and its default Auth domain",
    );
  const websiteOrigin = httpsOrigin(String(value.websiteOrigin));
  const studioOrigin = httpsOrigin(String(value.studioOrigin));
  const apiOrigin = httpsOrigin(String(value.apiOrigin));
  stagingOrigins(`${websiteOrigin},${studioOrigin}`);
  if (
    [websiteOrigin, studioOrigin].includes(apiOrigin) ||
    [websiteOrigin, studioOrigin, apiOrigin].some(productionOrigin)
  )
    throw new Error(
      "Staging must not target production domains or proxy itself",
    );
  return { websiteOrigin, studioOrigin, apiOrigin, firebase };
}

export function requireStagingRuntime(env: NodeJS.ProcessEnv) {
  const project = env.STAGING_FIREBASE_PROJECT_ID;
  // Explicit owner-confirmed development reuse is confined to Render. The
  // default remains rejection of the website's project; no implicit reclassification.
  const approvedDevelopment = env.RENDER === 'true' &&
    env.STAGING_FIREBASE_CLASSIFICATION === 'development-only' && project === 'purvaphalguni092';
  if (
    env.NODE_ENV !== "production" ||
    !project ||
    (project === production.projectId && !approvedDevelopment) ||
    (project === 'purvaphalguni092' && !approvedDevelopment) ||
    project.startsWith("demo-") ||
    !/^[a-z][a-z0-9-]{4,62}$/.test(project) ||
    env.FIREBASE_PROJECT_ID !== project
  )
    throw new Error("Explicit isolated staging Firebase project required");
  const renderSecretFile = env.RENDER === 'true' && env.STAGING_CREDENTIAL_MODE === 'render-secret-file' &&
    env.GOOGLE_APPLICATION_CREDENTIALS === '/etc/secrets/firebase-staging.json';
  if ((env.STAGING_CREDENTIAL_MODE && !renderSecretFile) ||
    Object.keys(env).some((key) => /EMULATOR/.test(key) && env[key]) ||
    env.FIREBASE_SERVICE_ACCOUNT_JSON ||
    (env.GOOGLE_APPLICATION_CREDENTIALS && !renderSecretFile)
  )
    throw new Error(
      "Staging requires runtime ADC or the validated Render secret-file mode; emulator and arbitrary key overrides are forbidden",
    );
  if (
    [env.GOOGLE_CLOUD_PROJECT, env.GCLOUD_PROJECT, env.GOOGLE_CLOUD_QUOTA_PROJECT].some(
      (value) => value && value !== project,
    )
  )
    throw new Error("Runtime project differs from staging project");
  if (!/^[a-zA-Z0-9_-]{32,256}$/.test(env.STAGING_PROXY_TOKEN || ""))
    throw new Error("Server-only proxy token required");
  // One verified origin is sufficient only for a disabled Render health-only
  // service. Enabling the backend still requires two distinct approved origins.
  const origins = stagingOrigins(env.STAGING_FRONTEND_ORIGINS || "",
    env.RENDER === 'true' && env.STUDIO_BACKEND_ENABLED === 'false');
  if (
    env.STUDIO_BACKEND_ENABLED !== "false" &&
    env.STUDIO_BACKEND_ENABLED !== "true"
  )
    throw new Error("Explicit backend gate required");
  if (
    env.NOTIFICATION_DELIVERY_ENABLED !== "false" ||
    env.NOTIFICATION_RECOVERY_ENABLED !== "false" ||
    env.STUDIO_UPI_ACCOUNT_IDS
  )
    throw new Error(
      "Staging notification delivery/recovery and receiving accounts must remain disabled",
    );
  return origins;
}
