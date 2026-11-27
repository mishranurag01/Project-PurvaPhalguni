import { cert, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import {
  S3Client,
  HeadObjectCommand,
  PutObjectCommand,
} from "@aws-sdk/client-s3";
import { Upload } from "@aws-sdk/lib-storage";
import { createHash } from "node:crypto";
import {
  createReadStream,
  createWriteStream,
} from "node:fs";
import {
  mkdtemp,
  rm,
  stat,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { once } from "node:events";
import { pipeline } from "node:stream/promises";
import { createGzip } from "node:zlib";
import { encodeDocument } from "./format.mjs";
import { encryptArchive } from "./archive.mjs";

const PROJECT_ID = "purvaphalguni092";
const APP_NAME = "purvaphalguni-firestore-backup";
const FORMAT_VERSION = 1;
const MAX_DEPTH = 100;

function required(name) {
  const value = process.env[name];
  if (!value?.trim()) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value.trim();
}

function validateCredential(raw) {
  let credential;

  try {
    credential = JSON.parse(raw);
  } catch {
    throw new Error("Firebase backup service-account JSON is invalid.");
  }

  if (
    credential.project_id !== PROJECT_ID ||
    typeof credential.client_email !== "string" ||
    typeof credential.private_key !== "string" ||
    !credential.private_key.includes("PRIVATE KEY")
  ) {
    throw new Error("Firebase backup credential failed project or structure validation.");
  }

  return cert(credential);
}

async function writeLine(stream, record) {
  if (!stream.write(`${JSON.stringify(record)}\n`)) {
    await once(stream, "drain");
  }
}

async function exportCollection(collection, output, stats, visited, depth = 0) {
  if (depth > MAX_DEPTH) {
    throw new Error(`Maximum collection depth exceeded: ${collection.path}`);
  }

  if (visited.has(collection.path)) return;
  visited.add(collection.path);
  stats.collections++;

  const refs = await collection.listDocuments();

  for (const ref of refs) {
    const snapshot = await ref.get();

    if (snapshot.exists) {
      await writeLine(output, {
        kind: "document",
        path: ref.path,
        collection: collection.path,
        ...encodeDocument(snapshot.data()),
      });
      stats.documents++;
    } else {
      await writeLine(output, {
        kind: "missing-parent",
        path: ref.path,
        collection: collection.path,
      });
      stats.missingParents++;
    }

    const children = await ref.listCollections();

    for (const child of children) {
      await exportCollection(child, output, stats, visited, depth + 1);
    }
  }
}

async function sha256File(file) {
  const hash = createHash("sha256");

  for await (const chunk of createReadStream(file)) {
    hash.update(chunk);
  }

  return hash.digest("hex");
}

async function main() {
  if (process.env.FIREBASE_PROJECT_ID !== PROJECT_ID) {
    throw new Error(`FIREBASE_PROJECT_ID must equal ${PROJECT_ID}.`);
  }

  const encryptionKey = required("FIRESTORE_BACKUP_ENCRYPTION_KEY");

  if (!/^[a-fA-F0-9]{64}$/.test(encryptionKey)) {
    throw new Error("Encryption key must be exactly 64 hexadecimal characters.");
  }

  const bucket = required("BACKBLAZE_BUCKET_NAME");
  const endpoint = required("BACKBLAZE_S3_ENDPOINT");
  const region = required("BACKBLAZE_REGION");
  const keyId = required("BACKBLAZE_KEY_ID");
  const applicationKey = required("BACKBLAZE_APPLICATION_KEY");
  const rawCredential = required("FIREBASE_BACKUP_SERVICE_ACCOUNT_JSON");

  if (!endpoint.startsWith("https://")) {
    throw new Error("Backblaze endpoint must use HTTPS.");
  }

  const credential = validateCredential(rawCredential);
  const app = initializeApp({
    credential,
    projectId: PROJECT_ID,
  }, APP_NAME);

  const db = getFirestore(app);

  const s3 = new S3Client({
    endpoint,
    region,
    forcePathStyle: true,
    credentials: {
      accessKeyId: keyId,
      secretAccessKey: applicationKey,
    },
  });

  const startedAt = new Date().toISOString();
  const runId = startedAt.replace(/[:.]/g, "-");
  const prefix = `firestore/${PROJECT_ID}`;
  const archiveKey = `${prefix}/backup-${runId}.ppfbk`;
  const manifestKey = `${prefix}/backup-${runId}.manifest.json`;

  const tempDir = await mkdtemp(
    path.join(os.tmpdir(), "pp-firestore-backup-")
  );

  const jsonlFile = path.join(tempDir, "documents.jsonl");
  const gzipFile = path.join(tempDir, "documents.jsonl.gz");
  const archiveFile = path.join(tempDir, "backup.ppfbk");

  const stats = {
    collections: 0,
    documents: 0,
    missingParents: 0,
  };

  try {
    const output = createWriteStream(jsonlFile, {
      flags: "wx",
      mode: 0o600,
    });

    const outputFinished = new Promise((resolve, reject) => {
      output.once("finish", resolve);
      output.once("error", reject);
    });

    const visited = new Set();

    for (const collection of await db.listCollections()) {
      await exportCollection(collection, output, stats, visited);
    }

    output.end();
    await outputFinished;

    await pipeline(
      createReadStream(jsonlFile),
      createGzip({ level: 9 }),
      createWriteStream(gzipFile, { flags: "wx", mode: 0o600 })
    );

   await encryptArchive(gzipFile, archiveFile, encryptionKey);

    const archiveSize = (await stat(archiveFile)).size;
    const archiveSha256 = await sha256File(archiveFile);

    const upload = new Upload({
      client: s3,
      params: {
        Bucket: bucket,
        Key: archiveKey,
        Body: createReadStream(archiveFile),
        ContentType: "application/octet-stream",
        Metadata: {
          sha256: archiveSha256,
          project: PROJECT_ID,
          format: "ppfbk001",
        },
      },
      partSize: 8 * 1024 * 1024,
      queueSize: 2,
      leavePartsOnError: false,
    });

    await upload.done();

    const head = await s3.send(new HeadObjectCommand({
      Bucket: bucket,
      Key: archiveKey,
    }));

    if (
      head.ContentLength !== archiveSize ||
      head.Metadata?.sha256 !== archiveSha256
    ) {
      throw new Error("Uploaded archive failed remote size/hash metadata verification.");
    }

    const completedAt = new Date().toISOString();

    const manifest = {
      format: "purvaphalguni-firestore-backup",
      formatVersion: FORMAT_VERSION,
      projectId: PROJECT_ID,
      startedAt,
      completedAt,
      consistency: "recursive-client-export; not an atomic Firestore snapshot",
      encryption: "AES-256-GCM",
      compression: "gzip",
      archive: {
        key: archiveKey,
        bytes: archiveSize,
        sha256: archiveSha256,
      },
      counts: stats,
      discoveryNote:
        "Firestore cannot enumerate completely empty subcollections. Counts reflect discovered paths and documents.",
    };

    await s3.send(new PutObjectCommand({
      Bucket: bucket,
      Key: manifestKey,
      Body: JSON.stringify(manifest, null, 2),
      ContentType: "application/json",
    }));

    console.log(JSON.stringify({
      status: "success",
      projectId: PROJECT_ID,
      archiveKey,
      manifestKey,
      counts: stats,
      bytes: archiveSize,
      sha256: archiveSha256,
      startedAt,
      completedAt,
    }, null, 2));
  } finally {
    await rm(tempDir, { recursive: true, force: true });
    s3.destroy();
    await app.delete();
  }
}

main().catch((error) => {
  console.error("Firestore backup failed:", error?.stack || error);
  process.exitCode = 1;
});
