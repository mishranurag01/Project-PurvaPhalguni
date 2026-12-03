import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const websiteOutput = process.argv[2] || "dist";
const studioOutput = process.argv[3] || "dist-studio";
const site = JSON.parse(readFileSync(`${websiteOutput}/release.json`, "utf8"));
const studio = JSON.parse(readFileSync(`${studioOutput}/release.json`, "utf8"));
for (const key of [
  "sourceRevision",
  "releaseId",
  "adminContract",
  "environment",
])
  assert.equal(site[key], studio[key], `Artifact mismatch: ${key}`);
assert.match(site.sourceRevision, /^[a-f0-9]{40}$/);
assert.equal(site.application, "website");
assert.equal(studio.application, "studio");
assert.ok(["local", "preview", "production"].includes(site.environment));
if (
  ["production", "preview"].includes(site.environment) ||
  ["production", "preview"].includes(process.env.ADMIN_RELEASE_ENV || "")
) {
  assert.equal(
    site.firebaseProject,
    studio.firebaseProject,
    "Frontend Firebase projects differ",
  );
  assert.ok(
    !studio.firebaseProject.startsWith("demo-"),
    "Demo project cannot be released",
  );
  if (process.env.ADMIN_RELEASE_ENV)
    assert.equal(site.environment, process.env.ADMIN_RELEASE_ENV);
  assert.equal(
    studio.environment,
    process.env.ADMIN_RELEASE_ENV || site.environment,
    "Never publish a local emulator build",
  );
}
for (const output of [websiteOutput, studioOutput]) {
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
