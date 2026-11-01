/** Only a sanitized public identifier is injected; environment credentials are never copied. */
export function safeBuildId(value: string | undefined) {
  return value && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,47}$/.test(value)
    ? value
    : "unversioned";
}
export const STUDIO_VERSION = `${import.meta.env?.DEV ? "development" : "build"}:${safeBuildId(import.meta.env?.VITE_STUDIO_BUILD_ID)}`;
