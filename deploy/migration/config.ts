/** Build-only Pages config. No account IDs, secret values, DNS or deployment actions. */
export function migrationPagesConfig(name: string, apiOrigin: string, frontendOrigins: string) {
  return { name, pages_build_output_dir: '.', compatibility_date: '2026-11-02',
    compatibility_flags: [], vars: { STAGING_API_ORIGIN: apiOrigin,
      STAGING_FRONTEND_ORIGINS: frontendOrigins, MIGRATION_MODE: 'node-fallback', MIGRATION_ENABLED: 'false' } };
}
