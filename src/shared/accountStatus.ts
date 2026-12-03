/** Missing status supports existing membership records; malformed values never grant access. */
export function isActiveStatus(status: unknown): boolean {
  return status === undefined || status === "active";
}

export function isActiveAdminMembership(
  data: Record<string, unknown> | undefined,
): boolean {
  return (
    !!data &&
    isActiveStatus(data.activeStatus) &&
    (data.enabled === undefined || data.enabled === true)
  );
}
