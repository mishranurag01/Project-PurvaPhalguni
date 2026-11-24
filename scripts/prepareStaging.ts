/** Offline-only candidate compiler. No cloud CLI, network calls or deployment. */
import { readFileSync, writeFileSync, mkdirSync, readdirSync, copyFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { build } from "esbuild";
import { stagingConfig } from "../deploy/staging/config";
import { ADMIN_CONTRACT } from "../src/shared/adminContract";
import { createHash } from "node:crypto";
import { migrationPagesConfig } from '../deploy/migration/config';

const configPath = process.argv[2];
if (!configPath)
  throw new Error(
    "Usage: npm run staging:prepare -- <public-config.local.json> [--fixture]",
  );
const fixture = process.argv.includes("--fixture");
const config = stagingConfig(JSON.parse(readFileSync(configPath, "utf8")));
const origins = `${config.websiteOrigin},${config.studioOrigin}`;
if (
  !fixture &&
  ([config.websiteOrigin, config.studioOrigin, config.apiOrigin].some((value) =>
    new URL(value).hostname.endsWith(".example.com"),
  ) ||
    config.firebase.projectId === "purva-stage-build-only")
)
  throw new Error(
    "Example configuration is build-only; use --fixture for offline verification",
  );
const sourceRevision = execFileSync("git", ["rev-parse", "HEAD"], {
  encoding: "utf8",
}).trim();
const dirty = !!execFileSync("git", ["status", "--porcelain"], {
  encoding: "utf8",
}).trim();
if (!fixture && dirty)
  throw new Error("Reviewed staging candidates require a clean working tree");
const output = path.resolve("build/staging");
const website = path.join(output, "website");
const studio = path.join(output, "studio");
const api = path.join(output, "api");
mkdirSync(api, { recursive: true });
const apiLetterheadDirectory = path.join(api, "public", "documents");
mkdirSync(apiLetterheadDirectory, { recursive: true });
copyFileSync(
  "public/documents/PurvaPhalguni Letterhead.pdf",
  path.join(apiLetterheadDirectory, "PurvaPhalguni Letterhead.pdf"),
);
const env = {
  ...process.env,
  CF_PAGES: "1",
  ADMIN_RELEASE_ENV: "preview",
  ADMIN_RELEASE_ID: sourceRevision,
  ADMIN_PREVIEW_FIREBASE_CONFIG_JSON: JSON.stringify(config.firebase),
  STUDIO_FIREBASE_CONFIG_JSON: JSON.stringify(config.firebase),
  STUDIO_ALLOWED_ORIGINS: config.studioOrigin,
  VITE_DEMO_MODE: "false",
  VITE_STUDIO_VAPID_KEY: "",
  VITE_DEFAULT_ADMIN_PASSWORD: "",
  VITE_DEFAULT_AFFILIATE_PASSWORD: "",
  VITE_DEFAULT_CLIENT_PASSWORD: "",
};
const run = (args: string[]) =>
  execFileSync(process.execPath, args, { stdio: "inherit", env });
run(["node_modules/vite/bin/vite.js", "build", "--outDir", website]);
run([
  "node_modules/vite/bin/vite.js",
  "build",
  "--config",
  "studio/vite.config.ts",
  "--mode",
  "release",
  "--outDir",
  studio,
]);
run(["--import", "tsx", "scripts/verifyRelease.ts", website, studio]);
await build({
  entryPoints: ["deploy/migration/worker.ts"],
  bundle: true,
  platform: "browser",
  format: "esm",
  target: "es2022",
  outfile: path.join(output, "proxy.js"),
});
for (const directory of [website, studio]) {
  writeFileSync(path.join(directory, 'wrangler.json'), JSON.stringify(migrationPagesConfig(
    directory === website ? 'purva-website-stage-review' : 'purva-studio-stage-review', config.apiOrigin, origins), null, 2));
  writeFileSync(
    path.join(directory, "_worker.js"),
    readFileSync(path.join(output, "proxy.js")),
  );
  // Every /api route reaches the worker, including rejected routes. No SPA fallback.
  writeFileSync(
    path.join(directory, "_routes.json"),
    JSON.stringify(
      { version: 1, include: ["/api", "/api/*"], exclude: [] },
      null,
      2,
    ),
  );
  writeFileSync(
    path.join(directory, "_headers"),
    readFileSync(path.join(directory, "_headers"), "utf8") +
      "\n/*\n  X-Robots-Tag: noindex, nofollow\n/release.json\n  Cache-Control: no-store\n",
  );
}
// Keep the root runtime dependencies external, but bundle receipt-package-only
// libraries so the generated API does not depend on a second node_modules tree.
const runtimePackage = JSON.parse(readFileSync("package.json", "utf8"));
await build({
  entryPoints: ["scripts/startStagingApi.ts"],
  bundle: true,
  packages: "bundle",
  external: Object.keys(runtimePackage.dependencies ?? {}),
  platform: "node",
  format: "esm",
  target: "node24",
  define: { "process.env.STAGING_RELEASE_ID": JSON.stringify(sourceRevision) },
  outfile: path.join(api, "server.mjs"),
});
await build({ entryPoints: ['scripts/publishStagingReadModels.ts'], bundle: true, packages: 'external', platform: 'node', format: 'esm', target: 'node24', outfile: path.join(api, 'publish-read-models.mjs') });
// Preserve the repository's exact dependency resolution; native Node needs no Docker.
runtimePackage.scripts = { start: "node server.mjs" };
writeFileSync(
  path.join(api, "package.json"),
  JSON.stringify(runtimePackage, null, 2),
);
writeFileSync(
  path.join(api, "package-lock.json"),
  readFileSync("package-lock.json"),
);
writeFileSync(
  path.join(api, "release.json"),
  JSON.stringify({
    application: "staging-api",
    sourceRevision,
    releaseId: sourceRevision,
    adminContract: ADMIN_CONTRACT,
    environment: "preview",
    firebaseProject: config.firebase.projectId,
  }),
);
function scan(directory: string) {
  for (const file of readdirSync(directory, { withFileTypes: true })) {
    const full = path.join(directory, file.name);
    if (file.isDirectory()) scan(full);
    else if (/\.(js|json|html|css)$/.test(file.name)) {
      const source = readFileSync(full, "utf8");
      if (
        /-----BEGIN [A-Z ]*PRIVATE KEY-----|"type"\s*:\s*"service_account"|StudioDemo2026!|SanctuaryAdmin2026!|Practitioner2026!|ClientPass2026!/.test(
          source,
        )
      )
        throw new Error("Credential canary detected in frontend artifact");
      if (/127\.0\.0\.1:9099|127\.0\.0\.1:8080|demo-purvaphalguni/.test(source))
        throw new Error(
          "Emulator configuration detected in staging frontend artifact",
        );
    }
  }
}
scan(website);
scan(studio);
const rulesDirectory = path.join(output, "firebase");
mkdirSync(rulesDirectory, { recursive: true });
const rules = readFileSync("firestore.rules");
const indexes = readFileSync('firestore.indexes.json');
writeFileSync(path.join(rulesDirectory, "firestore.rules"), rules);
writeFileSync(path.join(rulesDirectory, 'firestore.indexes.json'), indexes);
writeFileSync(
  path.join(rulesDirectory, "firebase.json"),
  JSON.stringify({ firestore: { rules: "firestore.rules", indexes: 'firestore.indexes.json' } }, null, 2),
);
writeFileSync(
  path.join(output, "candidate.json"),
  JSON.stringify(
    {
      sourceRevision,
      workingTreeDirty: dirty,
      rulesSha256: createHash("sha256").update(rules).digest("hex"),
      indexesSha256: createHash('sha256').update(indexes).digest('hex'),
      status: fixture
        ? "BUILD_ONLY_NOT_FOR_DEPLOYMENT"
        : "LOCAL_CANDIDATE_REQUIRES_OWNER_APPROVAL",
      config,
      remainingGates: [
        "owner targets and runtime approval",
        "runtime identity/secrets",
        "rules/index/IAM comparison",
        "HTTPS staging acceptance",
        "explicit deployment approval",
      ],
    },
    null,
    2,
  ),
);
console.log(
  `Staging candidate prepared locally: ${output}; ${fixture ? "BUILD ONLY" : "NOT DEPLOYED"}`,
);
