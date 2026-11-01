/** Increment only for a breaking administration API change; deploy additive backend first. */
export const ADMIN_CONTRACT = 1;
export function requireAdminContract(value: unknown) {
  if (value !== ADMIN_CONTRACT)
    throw new Error(
      "Administration backend version is incompatible. Contact the release operator before editing.",
    );
}
