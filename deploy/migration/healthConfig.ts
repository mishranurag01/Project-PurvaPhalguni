/** Configuration is separate: workerd entry modules cannot export raw constants. */
export const RENDER_STAGING_ORIGIN = 'https://purvaphalguni-api-staging-v2.onrender.com';
export const WEBSITE_STAGING_ORIGIN = 'https://test.purvaphalguni.com';
export function healthIngressConfig() {
  return { name: 'purvaphalguni-staging-health-ingress', main: 'worker.mjs',
    compatibility_date: '2026-11-02', workers_dev: false, preview_urls: false,
    routes: [], vars: { STAGING_API_ORIGIN: RENDER_STAGING_ORIGIN,
      STAGING_FRONTEND_ORIGINS: WEBSITE_STAGING_ORIGIN, MIGRATION_MODE: 'health-only', MIGRATION_ENABLED: 'false' } };
}
