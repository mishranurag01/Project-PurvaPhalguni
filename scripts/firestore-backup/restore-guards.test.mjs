import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const directory = path.dirname(fileURLToPath(import.meta.url));
const restoreScript = path.join(directory, "restore.mjs");

function runRestore(overrides = {}) {
  const env = { ...process.env };

  for (const name of [
    "FIREBASE_BACKUP_SERVICE_ACCOUNT_JSON",
    "FIREBASE_SERVICE_ACCOUNT_JSON",
    "GOOGLE_APPLICATION_CREDENTIALS",
    "GOOGLE_APPLICATION_CREDENTIALS_JSON",
    "GOOGLE_CLOUD_PROJECT",
    "GCLOUD_PROJECT",
  ]) {
    delete env[name];
  }

  Object.assign(env, {
    ALLOW_EMULATOR_RESTORE: "YES",
    FIREBASE_PROJECT_ID: "demo-purvaphalguni",
    FIRESTORE_EMULATOR_HOST: "127.0.0.1:8080",
    FIRESTORE_BACKUP_ENCRYPTION_KEY: "a".repeat(64),
    ...overrides,
  });

  return spawnSync(
    process.execPath,
    [restoreScript],
    {
      encoding: "utf8",
      env,
      timeout: 15000,
    }
  );
}

test("refuses restore without explicit opt-in", () => {
  const result = runRestore({ ALLOW_EMULATOR_RESTORE: "NO" });

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /ALLOW_EMULATOR_RESTORE=YES/);
});

test("refuses a non-demo Firebase project", () => {
  const result = runRestore({
    FIREBASE_PROJECT_ID: "purvaphalguni092",
  });

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /must be demo-purvaphalguni/);
});

test("refuses a non-loopback Firestore host", () => {
  const result = runRestore({
    FIRESTORE_EMULATOR_HOST: "firestore.googleapis.com:443",
  });

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /must be localhost/);
});

test("refuses an injected Firebase service-account credential", () => {
  const result = runRestore({
    FIREBASE_BACKUP_SERVICE_ACCOUNT_JSON: '{"project_id":"purvaphalguni092"}',
  });

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /remove credential environment variable/);
});

test("refuses a production Google Cloud project override", () => {
  const result = runRestore({
    GOOGLE_CLOUD_PROJECT: "purvaphalguni092",
  });

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /points to a different project/);
});

test("accepts emulator guards before checking for an archive argument", () => {
  const result = runRestore();

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Usage: node scripts\/firestore-backup\/restore.mjs/);
  assert.doesNotMatch(result.stderr, /Restore refused/);
});
