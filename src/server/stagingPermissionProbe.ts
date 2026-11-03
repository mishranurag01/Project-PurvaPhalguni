/** Operator diagnostics only. Never expose this through an HTTP/public endpoint. */
export const STAGING_REQUIRED_PERMISSIONS = [
  'firebaseauth.users.get', 'datastore.entities.get', 'datastore.entities.list',
  'datastore.entities.create', 'datastore.entities.update', 'datastore.entities.delete',
] as const;
export interface PermissionProbeAccess {
  lookupSyntheticUser(): Promise<unknown>;
  readDiagnosticDocument(): Promise<unknown>;
  inspectOwnPermissions(): Promise<string[]>;
}
export async function stagingPermissionProbe(access: PermissionProbeAccess) {
  let authRead = false, firestoreRead = false, permissionMetadata = false;
  let missingPermissions: string[] = [...STAGING_REQUIRED_PERMISSIONS];
  try { await access.lookupSyntheticUser(); authRead = true; }
  catch (error) { authRead = (error as { code?: string } | null)?.code === 'auth/user-not-found'; }
  try { await access.readDiagnosticDocument(); firestoreRead = true; } catch { /* No error payloads logged. */ }
  try {
    const granted = new Set(await access.inspectOwnPermissions());
    missingPermissions = STAGING_REQUIRED_PERMISSIONS.filter(permission => !granted.has(permission));
    permissionMetadata = true;
  } catch { /* API disabled/denied is unverified, never a pass or auto-enabled. */ }
  return { passed: authRead && firestoreRead && permissionMetadata && !missingPermissions.length,
    authRead, firestoreRead, permissionMetadata, missingPermissions, writesPerformed: 0 };
}
