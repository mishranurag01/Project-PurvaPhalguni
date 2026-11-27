import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { once } from "node:events";
import { createWriteStream } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { initializeApp } from "firebase-admin/app";
import { GeoPoint, Timestamp, getFirestore } from "firebase-admin/firestore";
import { exportFirestore } from "./export.mjs";
import { encryptArchive } from "./archive.mjs";
import { pipeline } from "node:stream/promises";
import { createReadStream, createWriteStream as writeStream } from "node:fs";
import { createGzip } from "node:zlib";

const PROJECT = "demo-purvaphalguni";
const HOST = process.env.FIRESTORE_EMULATOR_HOST;
const KEY = "c".repeat(64);
const ROOT = "backupIntegration";
const restoreScript = fileURLToPath(new URL("./restore.mjs", import.meta.url));

function assertEmulator() {
  if (process.env.FIREBASE_PROJECT_ID !== PROJECT ||
      !/^(127\.0\.0\.1|localhost):\d+$/.test(HOST || "")) {
    throw new Error("Integration test requires FIREBASE_PROJECT_ID=demo-purvaphalguni and a loopback Firestore emulator.");
  }
  for (const name of [
    "FIREBASE_BACKUP_SERVICE_ACCOUNT_JSON",
    "FIREBASE_SERVICE_ACCOUNT_JSON",
    "GOOGLE_APPLICATION_CREDENTIALS",
    "GOOGLE_APPLICATION_CREDENTIALS_JSON",
  ]) {
    if (process.env[name] !== undefined) {
      throw new Error(`Remove credential variable ${name} before running the emulator integration test.`);
    }
  }
  for (const name of ["GOOGLE_CLOUD_PROJECT", "GCLOUD_PROJECT"]) {
    if (process.env[name] !== undefined && process.env[name] !== PROJECT) {
      throw new Error(`Project override variable ${name} must equal ${PROJECT} for the emulator integration test.`);
    }
  }
}

// Validate isolation before initializing Firebase or running any cleanup.
assertEmulator();

const APP = initializeApp({ projectId: PROJECT }, "backup-integration-test");
const db = getFirestore(APP);
const temp = await mkdtemp(path.join(os.tmpdir(), "pp-backup-integration-"));
const jsonl = path.join(temp, "backup.jsonl");
const gzip = path.join(temp, "backup.jsonl.gz");
const archive = path.join(temp, "backup.ppfbk");

async function clearFixtures() {
  await db.doc(`${ROOT}/missingParent/deep/child`).delete();
  await db.recursiveDelete(db.collection(ROOT));
}

try {
  await clearFixtures();

  const ref = db.doc(`${ROOT}/rootDoc`);
  const reference = db.doc("referenceTargets/target");
  const timestamp = new Timestamp(1_700_000_000, 123_456_000);
  const geo = new GeoPoint(19.076, 72.8777);
  const bytes = Buffer.from([0, 1, 2, 127, 128, 255]);

  await ref.set({
    label: "emulator-round-trip",
    timestamp,
    geo,
    reference,
    bytes,
    nested: { array: [1, "two", null], enabled: true },
  });
  await db.doc(`${ROOT}/rootDoc/nestedItems/child`).set({ level: 2 });
  await db.doc(`${ROOT}/missingParent/deep/child`).set({ survives: true });

  const output = createWriteStream(jsonl, { flags: "wx", mode: 0o600 });
  const finished = once(output, "finish");
  const counts = await exportFirestore(db, output);
  output.end();
  await finished;

  assert.ok(counts.collections >= 3, JSON.stringify(counts));
  assert.ok(counts.documents >= 3, JSON.stringify(counts));
  assert.ok(counts.missingParents >= 1, JSON.stringify(counts));

  await pipeline(createReadStream(jsonl), createGzip({ level: 9 }),
    writeStream(gzip, { flags: "wx", mode: 0o600 }));
  await encryptArchive(gzip, archive, KEY);

  await clearFixtures();

  const childBefore = await db.doc(`${ROOT}/missingParent/deep/child`).get();
  assert.equal(childBefore.exists, false);

  const env = { ...process.env,
    ALLOW_EMULATOR_RESTORE: "YES",
    FIREBASE_PROJECT_ID: PROJECT,
    FIRESTORE_EMULATOR_HOST: HOST,
    FIRESTORE_BACKUP_ENCRYPTION_KEY: KEY,
  };
  for (const name of ["FIREBASE_BACKUP_SERVICE_ACCOUNT_JSON",
    "FIREBASE_SERVICE_ACCOUNT_JSON", "GOOGLE_APPLICATION_CREDENTIALS",
    "GOOGLE_APPLICATION_CREDENTIALS_JSON", "GOOGLE_CLOUD_PROJECT", "GCLOUD_PROJECT"]) {
    delete env[name];
  }

  const result = spawnSync(process.execPath, [restoreScript, archive], {
    env, encoding: "utf8", timeout: 60_000,
  });
  if (result.status !== 0) {
    throw new Error(`Restore subprocess failed (status ${result.status}).\n${result.stdout}\n${result.stderr}`);
  }

  const restored = (await ref.get()).data();
  assert.equal(restored.label, "emulator-round-trip");
  assert.equal(restored.timestamp.seconds, timestamp.seconds);
  assert.equal(restored.timestamp.nanoseconds, timestamp.nanoseconds);
  assert.equal(restored.geo.latitude, geo.latitude);
  assert.equal(restored.geo.longitude, geo.longitude);
  assert.equal(restored.reference.path, reference.path);
  assert.deepEqual(Buffer.from(restored.bytes), bytes);
  assert.deepEqual(restored.nested, { array: [1, "two", null], enabled: true });
  assert.equal((await db.doc(`${ROOT}/rootDoc/nestedItems/child`).get()).get("level"), 2);
  assert.equal((await db.doc(`${ROOT}/missingParent/deep/child`).get()).get("survives"), true);

  console.log("Firestore backup emulator integration passed.");
  console.log(JSON.stringify({ exportCounts: counts, restoredDocuments: 3 }, null, 2));
} finally {
  await clearFixtures().catch(() => {});
  await rm(temp, { recursive: true, force: true });
  await APP.delete();
}
