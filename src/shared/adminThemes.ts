/** Future template contract. Activation must use a revision-checked trusted resource.
 * Global branding and per-application theme choices have independent ownership.
 * Preview is local; historical configurations must be retained before activation.
 */
export interface AdminThemeConfiguration {
  schemaVersion: 1;
  globalBrand: { accent?: string; logoUrl?: string };
  website: { themeId: string; version: number };
  studio: { templateId: string; version: number };
  previousRevision?: string;
}
export function themeForApplication(
  config: AdminThemeConfiguration,
  app: "website" | "studio",
) {
  return { brand: config.globalBrand, selection: config[app] };
}
