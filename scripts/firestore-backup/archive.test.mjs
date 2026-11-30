import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import {
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import {
  encryptArchive,
  decryptArchive,
} from "./archive.mjs";

const KEY = "a".repeat(64);
const WRONG_KEY = "b".repeat(64);

async function withTempDir(callback) {
  const dir = await mkdtemp(
    path.join(os.tmpdir(), "pp-backup-archive-test-")
  );

  try {
    await callback(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test("encrypts and decrypts an archive without changing its contents", async () => {
  await withTempDir(async (dir) => {
    const original = randomBytes(128 * 1024);
    const input = path.join(dir, "input.gz");
    const encrypted = path.join(dir, "backup.ppfb");
    const decrypted = path.join(dir, "decrypted.gz");

    await writeFile(input, original);

    await encryptArchive(input, encrypted, KEY);
    await decryptArchive(encrypted, decrypted, KEY);

    assert.deepEqual(await readFile(decrypted), original);
  });
});

test("rejects an incorrect encryption key", async () => {
  await withTempDir(async (dir) => {
    const input = path.join(dir, "input.gz");
    const encrypted = path.join(dir, "backup.ppfb");
    const decrypted = path.join(dir, "decrypted.gz");

    await writeFile(input, "test backup contents");
    await encryptArchive(input, encrypted, KEY);

    await assert.rejects(
      decryptArchive(encrypted, decrypted, WRONG_KEY),
      /authentication failed/i
    );
  });
});

test("rejects modified ciphertext", async () => {
  await withTempDir(async (dir) => {
    const input = path.join(dir, "input.gz");
    const encrypted = path.join(dir, "backup.ppfb");
    const decrypted = path.join(dir, "decrypted.gz");

    await writeFile(input, randomBytes(128));
    await encryptArchive(input, encrypted, KEY);

    const contents = await readFile(encrypted);
    contents[25] ^= 0xff;
    await writeFile(encrypted, contents);

    await assert.rejects(
      decryptArchive(encrypted, decrypted, KEY),
      /authentication failed/i
    );
  });
});

test("rejects a modified authentication tag", async () => {
  await withTempDir(async (dir) => {
    const input = path.join(dir, "input.gz");
    const encrypted = path.join(dir, "backup.ppfb");
    const decrypted = path.join(dir, "decrypted.gz");

    await writeFile(input, randomBytes(128));
    await encryptArchive(input, encrypted, KEY);

    const contents = await readFile(encrypted);
    contents[contents.length - 1] ^= 0xff;
    await writeFile(encrypted, contents);

    await assert.rejects(
      decryptArchive(encrypted, decrypted, KEY),
      /authentication failed/i
    );
  });
});

test("rejects an unrecognized archive header", async () => {
  await withTempDir(async (dir) => {
    const archive = path.join(dir, "invalid.ppfb");
    const output = path.join(dir, "output.gz");

    await writeFile(archive, randomBytes(128));

    await assert.rejects(
      decryptArchive(archive, output, KEY),
      /unrecognized backup archive format/i
    );
  });
});

test("rejects a truncated archive", async () => {
  await withTempDir(async (dir) => {
    const archive = path.join(dir, "truncated.ppfb");
    const output = path.join(dir, "output.gz");

    await writeFile(archive, Buffer.from("PPFBK001"));

    await assert.rejects(
      decryptArchive(archive, output, KEY),
      /too small or incomplete/i
    );
  });
});

test("rejects invalid encryption key formats", async () => {
  await withTempDir(async (dir) => {
    const input = path.join(dir, "input.gz");
    const output = path.join(dir, "backup.ppfb");

    await writeFile(input, "test");

    await assert.rejects(
      encryptArchive(input, output, "not-a-valid-key"),
      /exactly 64 hexadecimal characters/i
    );

    await assert.rejects(
      decryptArchive(input, output, "not-a-valid-key"),
      /exactly 64 hexadecimal characters/i
    );
  });
});

test("rejects an archive that would overwrite an existing file", async () => {
  await withTempDir(async (dir) => {
    const input = path.join(dir, "input.gz");
    const archive = path.join(dir, "backup.ppfb");

    await writeFile(input, "test");
    await writeFile(archive, "existing file");

    await assert.rejects(
      encryptArchive(input, archive, KEY)
    );

    assert.equal(
      await readFile(archive, "utf8"),
      "existing file"
    );
  });
});
