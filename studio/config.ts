/** Release input is public Firebase Web config, never a service-account object. */
export function publicFirebaseConfig(input: unknown): Record<string, string> {
  const allowed = [
    "apiKey",
    "authDomain",
    "projectId",
    "storageBucket",
    "messagingSenderId",
    "appId",
    "measurementId",
  ];
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new Error("Public Firebase Web configuration is required.");
  const entries = Object.entries(input);
  if (
    entries.some(
      ([key, value]) =>
        !allowed.includes(key) ||
        typeof value !== "string" ||
        value.length > 500 ||
        /BEGIN .*PRIVATE KEY|service_account/i.test(value),
    )
  )
    throw new Error("Only public Firebase Web config fields are allowed.");
  const config = Object.fromEntries(entries) as Record<string, string>;
  if (
    !config.apiKey ||
    !config.appId ||
    !config.projectId ||
    !/^[a-z][a-z0-9-]{4,62}$/.test(config.projectId)
  )
    throw new Error("A valid projectId, appId and public apiKey are required.");
  return config;
}

export function requireSharedProject(
  config: Record<string, string>,
  websiteProjectId: string,
) {
  if (config.projectId !== websiteProjectId)
    throw new Error("Studio releases must use the website Firebase project.");
}

/** Preview must select an explicitly approved, separate Firebase project. */
export function previewFirebaseConfig(environment: string | undefined, raw: string | undefined, productionProject: string) {
  if (environment !== 'preview') {
    if (raw) throw new Error('Preview Firebase config may only be used in preview builds.');
    return null;
  }
  const config = publicFirebaseConfig(JSON.parse(raw || 'null'));
  if (config.projectId === productionProject || config.projectId.startsWith('demo-'))
    throw new Error('Preview requires a separate, non-demo Firebase project.');
  return config;
}
