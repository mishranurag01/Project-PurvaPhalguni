/** Smoke-test generated artifacts without an identity, listener or cloud access. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { stagingConfig } from "../deploy/staging/config";
const output = path.resolve("build/staging");
const json = (file: string) =>
  JSON.parse(readFileSync(path.join(output, file), "utf8"));
const candidate = json("candidate.json");
const letterhead = "PurvaPhalguni Letterhead.pdf";
assert.ok(
  readFileSync(path.join(output, "website", "documents", letterhead)).length > 1000,
  "Website public assets must include the letterhead PDF",
);
assert.ok(
  readFileSync(path.join(output, "api", "public", "documents", letterhead)).length > 1000,
  "Staging API bundle must include the letterhead PDF",
);
stagingConfig(candidate.config);
const manifests = [
  "website/release.json",
  "studio/release.json",
  "api/release.json",
].map(json);
for (const manifest of manifests) {
  for (const key of [
    "sourceRevision",
    "releaseId",
    "adminContract",
    "environment",
    "firebaseProject",
  ])
    assert.equal(
      manifest[key],
      manifests[0][key],
      `Staging manifest mismatch: ${key}`,
    );
  assert.equal(manifest.environment, "preview");
  assert.equal(manifest.firebaseProject, candidate.config.firebase.projectId);
  assert.equal(manifest.sourceRevision, candidate.sourceRevision);
}
assert.equal(
  candidate.rulesSha256,
  createHash("sha256")
    .update(readFileSync(path.join(output, "firebase/firestore.rules")))
    .digest("hex"),
);
assert.equal(candidate.indexesSha256, createHash('sha256').update(readFileSync(path.join(output, 'firebase/firestore.indexes.json'))).digest('hex'));
for (const frontend of ["website", "studio"]) {
  assert.deepEqual(json(`${frontend}/_routes.json`), {
    version: 1,
    include: ["/api", "/api/*"],
    exclude: [],
  });
  const { default: worker } = await import(
    pathToFileURL(path.join(output, frontend, "_worker.js")).href
  );
  const edgeConfig = json(frontend + '/wrangler.json');
  assert.equal(edgeConfig.vars.MIGRATION_MODE, 'node-fallback');
  assert.equal(edgeConfig.vars.MIGRATION_ENABLED, 'false');
  assert.equal(edgeConfig.vars.STAGING_PROXY_TOKEN, undefined);
  assert.deepEqual(edgeConfig.compatibility_flags, []);
  const assets = { fetch: async () => new Response("static-canary") };
  const denied = await worker.fetch(
    new Request(candidate.config.studioOrigin + "/api/studio/session"),
    { ASSETS: assets },
    {},
  );
  assert.equal(denied.status, 503);
  assert.equal(denied.headers.get("cache-control"), "no-store");
  const staticResponse = await worker.fetch(
    new Request(candidate.config.studioOrigin + "/"),
    { ASSETS: assets },
    {},
  );
  assert.equal(await staticResponse.text(), "static-canary");
}
const launch = spawnSync(
  process.execPath,
  [path.join(output, "api/server.mjs")],
  {
    env: { NODE_ENV: "production" },
    encoding: "utf8",
    timeout: 30000,
  },
);
assert.equal(
  launch.status,
  1,
  "Unconfigured native package must refuse startup",
);
assert.match(
  launch.stderr,
  /Explicit isolated staging Firebase project required/,
);
const backfill = spawnSync(process.execPath, [path.join(output, 'api/publish-read-models.mjs')], {
  env: { NODE_ENV: 'production' }, encoding: 'utf8', timeout: 30000,
});
assert.equal(backfill.status, 1, 'Unconfigured public-model backfill must refuse startup');
assert.match(backfill.stderr, /Explicit isolated staging Firebase project required/);
assert.equal(json("api/package.json").scripts.start, "node server.mjs");
console.log(
  "PASS staging manifests/rules, compiled workers, static separation and fail-closed native package",
);
