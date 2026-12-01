import { ADMIN_CONTRACT } from "../src/shared/adminContract.ts";
import { execFileSync } from "node:child_process";
import type { Plugin } from "vite";
export function releaseMetadata(
  application: "website" | "studio",
  environment: "local" | "preview" | "production" = "local",
  firebaseProject = "",
): Plugin {
  let sourceRevision = process.env.ADMIN_RELEASE_ID || "local-import";
  try {
    sourceRevision = execFileSync("git", ["rev-parse", "HEAD"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim() || sourceRevision;
  } catch {
    // Non-git workspace import: fall back to release ID or local-import.
  }
  const releaseId = process.env.ADMIN_RELEASE_ID || sourceRevision;
  if (!/^[a-zA-Z0-9._-]{1,100}$/.test(releaseId))
    throw new Error("Invalid public release identifier");
  return {
    name: "coordinated-release-metadata",
    generateBundle() {
      this.emitFile({ type: "asset", fileName: "RELEASE_COMMIT", source: sourceRevision + "\n" });
      this.emitFile({
        type: "asset",
        fileName: "release.json",
        source: JSON.stringify({
          application,
          sourceRevision,
          releaseId,
          environment,
          firebaseProject,
          adminContract: ADMIN_CONTRACT,
        }),
      });
    },
  };
}
