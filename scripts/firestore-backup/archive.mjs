
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import {
  createReadStream,
  createWriteStream,
} from "node:fs";
import {
  open,
  rm,
  stat,
} from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";

const MAGIC = Buffer.from("PPFBK001");
const HEADER_SIZE = 20;
const IV_SIZE = 12;
const TAG_SIZE = 16;

function validateKey(key) {
  if (typeof key !== "string" || !/^[a-f0-9]{64}$/i.test(key)) {
    throw new Error("Encryption key must be exactly 64 hexadecimal characters.");
  }

  return Buffer.from(key, "hex");
}

export async function encryptArchive(inputFile, archiveFile, key) {
  const encryptionKey = validateKey(key);
  const iv = randomBytes(IV_SIZE);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey, iv);

  const ciphertextFile =
    `${archiveFile}.${randomBytes(8).toString("hex")}.tmp`;

  let archiveCreated = false;

  try {
    await pipeline(
      createReadStream(inputFile),
      cipher,
      createWriteStream(ciphertextFile, {
        flags: "wx",
        mode: 0o600,
      })
    );

    const header = Buffer.concat([MAGIC, iv]);
    const authTag = cipher.getAuthTag();

    async function* archiveParts() {
      yield header;

      for await (const chunk of createReadStream(ciphertextFile)) {
        yield chunk;
      }

      yield authTag;
    }

    const archiveOutput = createWriteStream(archiveFile, {
      flags: "wx",
      mode: 0o600,
    });

    archiveOutput.once("open", () => {
      archiveCreated = true;
    });

    try {
      await pipeline(
        Readable.from(archiveParts()),
        archiveOutput
      );
    } catch (error) {
      if (archiveCreated) {
        await rm(archiveFile, { force: true });
      }
      throw error;
    }
  } finally {
    await rm(ciphertextFile, { force: true });
  }
}

export async function decryptArchive(archiveFile, outputFile, key) {
  const encryptionKey = validateKey(key);
  const info = await stat(archiveFile);

  if (info.size <= HEADER_SIZE + TAG_SIZE) {
    throw new Error("Archive is too small or incomplete.");
  }

  const handle = await open(archiveFile, "r");
  let header;
  let authTag;

  try {
    header = Buffer.alloc(HEADER_SIZE);
    authTag = Buffer.alloc(TAG_SIZE);

    const first = await handle.read(header, 0, HEADER_SIZE, 0);
    const last = await handle.read(
      authTag,
      0,
      TAG_SIZE,
      info.size - TAG_SIZE
    );

    if (
      first.bytesRead !== HEADER_SIZE ||
      last.bytesRead !== TAG_SIZE
    ) {
      throw new Error("Archive header or authentication tag is incomplete.");
    }
  } finally {
    await handle.close();
  }

  if (!header.subarray(0, MAGIC.length).equals(MAGIC)) {
    throw new Error("Unrecognized backup archive format.");
  }

  const iv = header.subarray(MAGIC.length, HEADER_SIZE);
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey, iv);

  decipher.setAuthTag(authTag);

  try {
    await pipeline(
      createReadStream(archiveFile, {
        start: HEADER_SIZE,
        end: info.size - TAG_SIZE - 1,
      }),
      decipher,
      createWriteStream(outputFile, {
        flags: "wx",
        mode: 0o600,
      })
    );
  } catch (error) {
    await rm(outputFile, { force: true });
    throw new Error(
      "Archive authentication failed: wrong key or corrupted backup.",
      { cause: error }
    );
  }
}
