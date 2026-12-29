import { renderBrowserHeaders } from '../src/shared/browserSecurity';
import { browserHeaders } from '../scripts/browserHeaders';
import { developmentAccess } from '../scripts/developmentAccess';
import { releaseMetadata } from '../scripts/releaseMetadata.ts';
import { execFileSync } from "node:child_process";
import { safeBuildId } from "./src/version.ts";
import websiteFirebaseConfig from "../firebase-applet-config.json" with { type: "json" };
import { previewFirebaseConfig, publicFirebaseConfig, requireSharedProject } from "./config.ts";
import { resolvePublicFirebaseConfig } from "../src/shared/firebasePublicConfig.ts";
import { defineConfig, type ResolvedConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
const root = path.resolve(import.meta.dirname);
const defaultOutput = path.resolve(root, "../dist-studio");
const localConfig = {
  apiKey: "demo-local-api-key",
  authDomain: "demo-purvaphalguni.firebaseapp.com",
  projectId: "demo-purvaphalguni",
  appId: "1:123:web:studio-local",
};
function publicShellManifest(policy: string) {
  let output = defaultOutput;
  return {
    configResolved(config: ResolvedConfig) {
      output = path.resolve(config.root, config.build.outDir);
    },
    name: "studio-public-shell-manifest",
    apply: "build" as const,
    closeBundle() {
      const assets = [
        "/offline.html",
        "/manifest.webmanifest",
        "/icons/studio-192.png",
        "/icons/studio-512.png",
        "/icons/studio-maskable-512.png",
        ...readdirSync(path.join(output, "assets"))
          .filter((name) => /\.(js|css)$/.test(name))
          .map((name) => "/assets/" + name),
      ].sort();
      const revision = createHash("sha256").update(policy);
      for (const asset of assets)
        revision
          .update(asset)
          .update(readFileSync(path.join(output, asset.slice(1))));
      writeFileSync(
        path.join(output, "asset-manifest.js"),
        `export const CACHE_NAME=${JSON.stringify("pp-studio-shell-" + revision.digest("hex").slice(0, 16))};\nexport const ASSETS=${JSON.stringify(assets)};\n`,
      );
    },
  };
}
export default defineConfig(({ mode }) => {
  const access = developmentAccess();
  // Safe local build by default. Release is a separate, explicit configuration
  // choice; this neither provisions nor deploys any Firebase/hosting resource.
  const localEmulatorBuild = process.env.VITE_STUDIO_LOCAL_EMULATORS === "true";
  const release = !localEmulatorBuild && (mode === "release" || process.env.CF_PAGES === "1" || process.env.CF_PAGES === "true");
  const previewConfig = previewFirebaseConfig(process.env.ADMIN_RELEASE_ENV, process.env.ADMIN_PREVIEW_FIREBASE_CONFIG_JSON, websiteFirebaseConfig.projectId);
  if (previewConfig && !release) throw new Error("Preview Studio requires release mode; local emulator output cannot be a preview.");
  const websitePublicConfig = release
    ? resolvePublicFirebaseConfig(websiteFirebaseConfig, process.env, {
        releaseEnvironment:
          process.env.ADMIN_RELEASE_ENV === "preview" ? "preview" : "production",
        allowDevelopmentProject:
          process.env.VITE_ALLOW_DEVELOPMENT_FIREBASE_PROJECT === "true",
      })
    : null;
  // Studio defaults to the same resolved public Firebase project as the website.
  // An explicit Studio config remains supported, but must pass the shared-project
  // check below; no second undocumented repository variable is required.
  const config = publicFirebaseConfig(
    release
      ? (process.env.STUDIO_FIREBASE_CONFIG_JSON
          ? JSON.parse(process.env.STUDIO_FIREBASE_CONFIG_JSON)
          : previewConfig || websitePublicConfig)
      : localConfig,
  );
  if (release && (!config?.projectId || !config?.apiKey || !config?.appId))
    throw new Error(
      "Release requires explicit public STUDIO_FIREBASE_CONFIG_JSON. No implicit production target.",
    );
  // The Studio release must share the website's public project. The website
  // project now comes from the same build-time variables the site build uses.
  const websiteProject = release
    ? (previewConfig?.projectId || websitePublicConfig!.projectId)
    : websiteFirebaseConfig.projectId;
  if (release) requireSharedProject(config, previewConfig?.projectId || websiteProject);
  const expectedAuthDomain = previewConfig?.authDomain || websitePublicConfig?.authDomain;
  if (release && expectedAuthDomain && config.authDomain !== expectedAuthDomain)
    throw new Error('Studio and website releases must use the same Firebase authDomain.');
  let revision = "unversioned";
  try {
    revision = execFileSync("git", ["rev-parse", "--short=12", "HEAD"], {
      encoding: "utf8",
    }).trim();
  } catch {}
  const buildId = `${release ? "release" : "local"}-${safeBuildId(process.env.STUDIO_BUILD_ID || revision)}`;
  return {
    root,
    base: "/",
    publicDir: path.join(root, "public"),
    resolve: { alias: release ? [{ find: './practiceStoreDefaults', replacement: path.resolve(root, '../src/services/releaseStoreDefaults.ts') }] : [] },
    plugins: [browserHeaders({apiBaseUrl:process.env.VITE_API_BASE_URL,studio:true,authDomain:config.authDomain,localEmulators:!release}), access.plugin, react(), tailwindcss(), publicShellManifest(renderBrowserHeaders({studio:true,authDomain:config.authDomain,localEmulators:!release,apiBaseUrl:process.env.VITE_API_BASE_URL})), releaseMetadata("studio", release ? (process.env.ADMIN_RELEASE_ENV === "preview" ? "preview" : "production") : "local", config.projectId)],
    define: {
      "import.meta.env.VITE_STUDIO_BUILD_ID": JSON.stringify(buildId),
      "import.meta.env.VITE_STUDIO_LOCAL_EMULATORS": JSON.stringify(
        release ? "false" : "true",
      ),
      "import.meta.env.VITE_STUDIO_FIREBASE_CONFIG": JSON.stringify(
        JSON.stringify(config),
      ),
      "import.meta.env.VITE_STUDIO_ALLOWED_ORIGINS": JSON.stringify(
        process.env.STUDIO_ALLOWED_ORIGINS || "",
      ),
    },
    build: { outDir: defaultOutput, emptyOutDir: true, sourcemap: false },
    server: {
      ws: { host: access.host },
      host: access.host,
      allowedHosts: access.allowedHosts,
      cors: access.cors,
      port: 3100,
      strictPort: true,
      fs: { allow: [path.resolve(root, "..")] },
      proxy: {
        "/api/studio": { target: "http://127.0.0.1:3001", changeOrigin: false },
      },
    },
    preview: {
      host: access.host,
      allowedHosts: access.allowedHosts,
      cors: access.cors,
      port: 3100,
      strictPort: true,
      proxy: {
        "/api/studio": { target: "http://127.0.0.1:3001", changeOrigin: false },
      },
    },
  };
});
