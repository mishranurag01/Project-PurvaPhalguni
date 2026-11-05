/** Run on the proposed trusted backend/build host. Offline, read-only, no secret output. */
import { readFileSync } from "node:fs";
import { notificationReadiness } from "../src/server/notificationReadiness";
const config = JSON.parse(
  readFileSync(
    new URL("../firebase-applet-config.json", import.meta.url),
    "utf8",
  ),
);
console.log(
  JSON.stringify(notificationReadiness(process.env, config.projectId), null, 2),
);
