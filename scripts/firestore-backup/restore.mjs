
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import {
  createReadStream,
  createWriteStream,
} from "node:fs";
import {
  mkdtemp,
  rm,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { pipeline } from "node:stream/promises";
import { createGunzip } from "node:zlib";
import { decodeDocument } from "./format.mjs";
import { decryptArchive } from "./archive.mjs";

const DEMO_PROJECT = "demo-purvaphalguni";
const APP_NAME = "purvaphalguni-emulator-restore";
const BATCH_SIZE = 400;

function validateEnvironment() {
  if (process.env.ALLOW_EMULATOR_RESTORE !== "YES") {
    throw new Error("Restore refused: set ALLOW_EMULATOR_RESTORE=YES explicitly.");
  }

  if (process.env.FIREBASE_PROJECT_ID !== DEMO_PROJECT) {
    throw new Error(`Restore refused: FIREBASE_PROJECT_ID must be ${DEMO_PROJECT}.`);
  }

  const host = process.env.FIRESTORE_EMULATOR_HOST || "";
  const match = host.match(/^(localhost|127\.0\.0\.1|\[::1\]):([0-9]{1,5})$/);

  if (!match || Number(match[2]) < 1 || Number(match[2]) > 65535) {
    throw new Error(
      "Restore refused: FIRESTORE_EMULATOR_HOST must be localhost, 127.0.0.1, or [::1] with a valid port."
    );
  }

  const forbidden = [
    "FIREBASE_BACKUP_SERVICE_ACCOUNT_JSON",
    "FIREBASE_SERVICE_ACCOUNT_JSON",
    "GOOGLE_APPLICATION_CREDENTIALS",
    "GOOGLE_APPLICATION_CREDENTIALS_JSON",
  ];

  for (const name of forbidden) {
    if (process.env[name] !== undefined) {
      throw new Error(`Restore refused: remove credential environment variable ${name}.`);
    }
  }

  for (const name of ["GOOGLE_CLOUD_PROJECT", "GCLOUD_PROJECT"]) {
    if (process.env[name] && process.env[name] !== DEMO_PROJECT) {
      throw new Error(`Restore refused: ${name} points to a different project.`);
    }
  }
}

function validateDocumentPath(record) {
  if (typeof record.path !== "string" || typeof record.collection !== "string") {
    throw new Error("Backup record has an invalid document or collection path.");
  }

  const segments = record.path.split("/");
  const collectionSegments = record.collection.split("/");

  if (
    segments.some((part) => !part) ||
    collectionSegments.some((part) => !part) ||
    segments.length < 2 ||
    segments.length % 2 !== 0 ||
    collectionSegments.length !== segments.length - 1 ||
    collectionSegments.length % 2 !== 1 ||
    record.collection !== segments.slice(0, -1).join("/")
  ) {
    throw new Error(`Invalid Firestore document path: ${record.path}`);
  }
}

async function* readRecords(file) {
  const input = createReadStream(file);
  const lines = readline.createInterface({
    input,
    crlfDelay: Infinity,
  });

  try {
    for await (const line of lines) {
      if (!line.trim()) continue;

      let record;
      try {
        record = JSON.parse(line);
      } catch {
        throw new Error("Backup contains an invalid JSONL record.");
      }

      yield record;
    }
  } finally {
    lines.close();
    input.destroy();
  }
}

async function inspectArchive(archiveFile, encryptionKey, tempDir) {
  const gzipFile = path.join(tempDir, "decrypted.gz");

  await decryptArchive(archiveFile, gzipFile, encryptionKey);

  const jsonlFile = path.join(tempDir, "restored.jsonl");

  await pipeline(
    createReadStream(gzipFile),
    createGunzip(),
    createWriteStream(jsonlFile, {
      flags: "wx",
      mode: 0o600,
    })
  );

  return jsonlFile;
}

async function validateRecords(jsonlFile, db) {
  const seen = new Set();
  let documents = 0;
  let missingParents = 0;

  for await (const record of readRecords(jsonlFile)) {
    if (!record || typeof record !== "object" || Array.isArray(record)) {
      throw new Error("Invalid backup record structure.");
    }

    if (record.kind !== "document" && record.kind !== "missing-parent") {
      throw new Error(`Unknown backup record kind: ${record.kind}`);
    }

    validateDocumentPath(record);

    if (seen.has(record.path)) {
      throw new Error(`Duplicate document path in archive: ${record.path}`);
    }
    seen.add(record.path);

    // Confirm the path is accepted by the Firestore SDK.
    db.doc(record.path);

    if (record.kind === "document") {
      decodeDocument(record, db);
      documents++;
    } else {
      missingParents++;
    }
  }

  return { documents, missingParents };
}

async function restoreRecords(jsonlFile, db) {
  let batch = db.batch();
  let pending = 0;
  let restored = 0;

  for await (const record of readRecords(jsonlFile)) {
    if (record.kind !== "document") continue;

    const ref = db.doc(record.path);
    const data = decodeDocument(record, db);

    batch.set(ref, data);
    pending++;
    restored++;

    if (pending >= BATCH_SIZE) {
      await batch.commit();
      batch = db.batch();
      pending = 0;
    }
  }

  if (pending > 0) {
    await batch.commit();
  }

  return restored;
}

async function main() {
  validateEnvironment();

  const archiveFile = process.argv[2];

  if (!archiveFile) {
    throw new Error(
      "Usage: node scripts/firestore-backup/restore.mjs /path/to/backup.ppfbk"
    );
  }

  const encryptionKey = process.env.FIRESTORE_BACKUP_ENCRYPTION_KEY || "";

  if (!/^[a-fA-F0-9]{64}$/.test(encryptionKey)) {
    throw new Error("A valid 64-character hexadecimal encryption key is required.");
  }

  const tempDir = await mkdtemp(
    path.join(os.tmpdir(), "pp-firestore-restore-")
  );

  const app = initializeApp({
    projectId: DEMO_PROJECT,
  }, APP_NAME);

  try {
    const db = getFirestore(app);

    console.log("Authenticating and decrypting archive...");

    const jsonlFile = await inspectArchive(
      archiveFile,
      encryptionKey,
      tempDir
    );

    console.log("Validating every backup record...");

    const counts = await validateRecords(jsonlFile, db);

    console.log("Archive validation passed.");
    console.log(JSON.stringify(counts, null, 2));

    console.log("Restoring documents into the Firestore emulator...");

    const restored = await restoreRecords(jsonlFile, db);

    console.log(JSON.stringify({
      status: "success",
      projectId: DEMO_PROJECT,
      restoredDocuments: restored,
      missingParentsInBackup: counts.missingParents,
      note: "Existing emulator documents not present in the archive were not deleted.",
    }, null, 2));
  } finally {
    await rm(tempDir, { recursive: true, force: true });
    await app.delete();
  }
}

main().catch((error) => {
  console.error("Emulator restore failed:", error?.stack || error);
  process.exitCode = 1;
});
