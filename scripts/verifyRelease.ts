import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const site = JSON.parse(readFileSync("dist/release.json", "utf8"));
const studio = JSON.parse(readFileSync("dist-studio/release.json", "utf8"));
for (const key of ["sourceRevision", "releaseId", "adminContract"])
  assert.equal(site[key], studio[key], `Artifact mismatch: ${key}`);
if (["production", "preview"].includes(process.env.ADMIN_RELEASE_ENV || "")) {
  assert.equal(
    site.firebaseProject,
    studio.firebaseProject,
    "Frontend Firebase projects differ",
  );
  assert.equal(site.environment, process.env.ADMIN_RELEASE_ENV);
  assert.equal(
    studio.environment,
    process.env.ADMIN_RELEASE_ENV,
    "Never publish a local emulator build",
  );
}
for (const output of ["dist", "dist-studio"]) {
  const { readdirSync } = await import("node:fs");
  const css = readdirSync(`${output}/assets`)
    .filter((x) => x.endsWith(".css"))
    .map((x) => readFileSync(`${output}/assets/${x}`, "utf8"))
    .join("");
  assert.ok(
    css.includes("--admin-accent"),
    `${output} lacks shared design foundation`,
  );
}
console.log(`Verified coordinated artifacts: ${site.releaseId}`);
