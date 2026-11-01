/** Browser and test tooling may select other ports, never a non-loopback emulator. */
export function loopbackEmulatorHost(value: string): string {
  if (!/^(127\.0\.0\.1|localhost|\[::1\]):\d{1,5}$/.test(value))
    throw new Error("Emulator endpoints must use loopback hosts.");
  const port = Number(value.slice(value.lastIndexOf(":") + 1));
  if (port < 1 || port > 65535) throw new Error("Invalid emulator port.");
  return value;
}
