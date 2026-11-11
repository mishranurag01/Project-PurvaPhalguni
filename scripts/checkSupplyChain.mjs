import { readFileSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

/** Fast, offline regression guard. This does not replace registry or secret scans. */
export function checkSupplyChain(root = process.cwd()) {
  const failures = [];
  let packages = 0, actions = 0;
  const locks = ['package-lock.json'];
  if (existsSync(path.join(root, 'tools/browser/package.json'))) locks.push('tools/browser/package-lock.json');
  for (const relative of locks) {
  if (!existsSync(path.join(root, relative))) { failures.push(`Missing tool lockfile: ${relative}`); continue; }
  const lock = JSON.parse(readFileSync(path.join(root, relative), 'utf8'));
  if (lock.lockfileVersion !== 3) failures.push('Expected reviewed npm lockfile format 3.');
  for (const [name, entry] of Object.entries(lock.packages || {})) {
    if (!name) continue;
    packages++;
    // No registry exceptions currently exist. Future local/git/workspace packages
    // require an explicit reviewed provenance policy rather than silent exemption.
    if (entry.link || !entry.version) failures.push(`Unreviewed package source: ${name}`);
    if (!/^sha512-[A-Za-z0-9+/]+={0,2}$/.test(entry.integrity || '') || Buffer.from((entry.integrity || '').slice(7), 'base64').length !== 64)
      failures.push(`Missing/invalid SHA512 integrity: ${name}`);
    try {
      const url = new URL(entry.resolved);
      if (url.origin !== 'https://registry.npmjs.org' || url.username || url.password || url.search || url.hash || !url.pathname.endsWith('.tgz')) throw new Error();
    } catch { failures.push(`Missing/unreviewed registry provenance: ${name}`); }
  }
  }
  const workflows = path.join(root, '.github/workflows');
  for (const file of readdirSync(workflows).filter(name => /\.ya?ml$/.test(name))) {
    const text = readFileSync(path.join(workflows, file), 'utf8');
    if (!/^permissions:\s*\n  contents: read\s*$/m.test(text) || /\b(?:write-all|pull_request_target)\b/.test(text) || /^\s+[\w-]+:\s*write\s*(?:#.*)?$/m.test(text))
      failures.push(`Unreviewed workflow permissions or trigger: ${file}`);
    for (const [index, line] of text.split('\n').entries()) {
      const match = /^\s*(?:-\s*)?uses:\s*([^\s#]+)/.exec(line);
      if (!match) continue;
      actions++;
      if (!/^actions\/[a-z0-9-]+@[a-f0-9]{40}$/.test(match[1])) failures.push(`Unpinned/unreviewed action: ${file}:${index + 1}`);
    }
    const lines = text.split('\n');
    for (let i = 0; i < lines.length; i++) {
      if (!/uses:\s*actions\/checkout@/.test(lines[i])) continue;
      const indent = lines[i].search(/\S/);
      let end = i + 1;
      while (end < lines.length && (!lines[end].trim() || !/^\s*-\s/.test(lines[end]) || lines[end].search(/\S/) > indent)) end++;
      if (!/persist-credentials:\s*false/.test(lines.slice(i + 1, end).join('\n'))) failures.push(`Checkout credentials persistence not disabled: ${file}:${i + 1}`);
    }
  }
  return { packages, actions, failures };
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const result = checkSupplyChain();
  for (const failure of result.failures) console.error(failure);
  console.log(JSON.stringify({ packages: result.packages, actions: result.actions, failures: result.failures.length }));
  process.exitCode = result.failures.length ? 1 : 0;
}
