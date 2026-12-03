import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import path from "node:path";

// -d selects exactly one physical USB device, never an arbitrary network device.
// ANDROID_SERIAL allows explicit selection when multiple USB devices are attached.
export function connectStudioAndroid(
  serial = process.env.ANDROID_SERIAL,
  execute: (args: string[]) => void = (args) => {
    execFileSync("adb", args, { stdio: "inherit" });
  },
) {
  const selector = serial ? ["-s", serial] : ["-d"];
  execute([...selector, "get-state"]);
  for (const port of [3100, 3101, 9099, 8080]) {
    execute([...selector, "reverse", `tcp:${port}`, `tcp:${port}`]);
  }
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  connectStudioAndroid();
  console.log(
    "Open http://127.0.0.1:3101 in Android Chrome for the built PWA, or :3100 for development. Keep USB connected. Only fictional emulator data is available.",
  );
}
