#!/usr/bin/env node
// Bundle budget: builds the public site into a throwaway directory and reports
// the gzipped transfer size of its JavaScript and CSS. Deterministic for a
// given source tree, so a change that inflates the shipped payload shows up
// here as a higher number. Lower is better.

import { execFileSync } from 'node:child_process';
import { gzipSync } from 'node:zlib';
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';

const outDir = mkdtempSync(join(tmpdir(), 'purva-bench-'));

const walk = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });

const binary = join(process.cwd(), 'node_modules', 'vite', 'bin', 'vite.js');

let totals = { js: { files: 0, raw: 0, gzip: 0 }, css: { files: 0, raw: 0, gzip: 0 } };

try {
  execFileSync(process.execPath, [binary, 'build', '--outDir', outDir, '--emptyOutDir'], {
    cwd: process.cwd(),
    stdio: ['ignore', 'ignore', 'pipe'],
    env: {
      ...process.env,
      CF_PAGES: '1',
      ADMIN_RELEASE_ENV: process.env.ADMIN_RELEASE_ENV ?? 'production',
      VITE_FIREBASE_CONFIG:
        process.env.VITE_FIREBASE_CONFIG ??
        JSON.stringify({
          apiKey: 'AIzaSyLOCAL_BENCH_ONLY',
          authDomain: 'purvaphalguni-bench.firebaseapp.com',
          projectId: 'purvaphalguni-bench',
          storageBucket: 'purvaphalguni-bench.firebasestorage.app',
          messagingSenderId: '000000000000',
          appId: '1:000000000000:web:0000000000000000000000'
        })
    }
  });

  for (const file of walk(outDir)) {
    const kind = extname(file).slice(1);
    if (kind !== 'js' && kind !== 'css') continue;
    const buffer = readFileSync(file);
    totals[kind].files += 1;
    totals[kind].raw += buffer.length;
    totals[kind].gzip += gzipSync(buffer, { level: 9 }).length;
  }
} finally {
  rmSync(outDir, { recursive: true, force: true });
}

const total = totals.js.gzip + totals.css.gzip;
for (const [kind, value] of Object.entries(totals)) {
  console.log(
    `${kind.padEnd(3)} files=${String(value.files).padStart(3)}  raw=${String(value.raw).padStart(9)} B  gzip=${String(value.gzip).padStart(9)} B`
  );
}
console.log(`bundle gzip bytes: ${total}`);
