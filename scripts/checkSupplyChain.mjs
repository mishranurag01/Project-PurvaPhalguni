import { readFileSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

/** Fast, offline regression guard. This does not replace registry or secret scans. */
export function checkSupplyChain(root = process.cwd()) {
  const failures = [];
  let packages = 0, actions = 0;

  const rootManifestPath = path.join(root, 'package.json');
  const rootLockPath = path.join(root, 'package-lock.json');

  if (!existsSync(rootManifestPath)) {
    failures.push('Missing root package.json.');
  }
  if (!existsSync(rootLockPath)) {
    failures.push('Missing tool lockfile: package-lock.json');
  }

  let rootManifest = {};
  let rootLock = {};

  try {
    if (existsSync(rootManifestPath)) {
      rootManifest = JSON.parse(readFileSync(rootManifestPath, 'utf8'));
    }
  } catch {
    failures.push('Invalid root package.json.');
  }

  try {
    if (existsSync(rootLockPath)) {
      rootLock = JSON.parse(readFileSync(rootLockPath, 'utf8'));
    }
  } catch {
    failures.push('Invalid root package-lock.json.');
  }

  const expectedWorkspacePath = 'packages/receipts';
  const expectedWorkspaceName = '@purvaphalguni/receipt';
  const expectedLinkName = 'node_modules/@purvaphalguni/receipt';

  const declaredWorkspaces = Array.isArray(rootManifest.workspaces)
    ? rootManifest.workspaces
    : [];

  if (
    declaredWorkspaces.length !== 1 ||
    declaredWorkspaces[0] !== expectedWorkspacePath
  ) {
    failures.push('Root package.json must declare only the reviewed receipt workspace.');
  }

  const lockWorkspaces = rootLock.packages?.['']?.workspaces;
  if (
    !Array.isArray(lockWorkspaces) ||
    lockWorkspaces.length !== 1 ||
    lockWorkspaces[0] !== expectedWorkspacePath
  ) {
    failures.push('Root lockfile does not declare the reviewed receipt workspace.');
  }

  const workspaceManifestPath = path.join(root, expectedWorkspacePath, 'package.json');
  const nestedLockPath = path.join(root, expectedWorkspacePath, 'package-lock.json');

  let workspaceManifest = {};

  try {
    if (!existsSync(workspaceManifestPath)) {
      failures.push('Missing receipt workspace package.json.');
    } else {
      workspaceManifest = JSON.parse(readFileSync(workspaceManifestPath, 'utf8'));
    }
  } catch {
    failures.push('Invalid receipt workspace package.json.');
  }

  if (workspaceManifest.name !== expectedWorkspaceName) {
    failures.push('Receipt workspace package name is not the reviewed package name.');
  }

  if (existsSync(nestedLockPath)) {
    failures.push('Obsolete nested receipt package-lock.json must not exist.');
  }

  const workspaceEntry = rootLock.packages?.[expectedWorkspacePath];
  if (!workspaceEntry) {
    failures.push('Missing receipt workspace entry in root lockfile.');
  } else {
    if (
      workspaceEntry.name !== workspaceManifest.name ||
      workspaceEntry.version !== workspaceManifest.version
    ) {
      failures.push('Receipt workspace lock entry does not match its manifest identity.');
    }

    const lockDependencies = workspaceEntry.dependencies || {};
    const manifestDependencies = workspaceManifest.dependencies || {};
    const dependenciesMatch =
      Object.keys(lockDependencies).length === Object.keys(manifestDependencies).length &&
      Object.entries(manifestDependencies).every(
        ([name, range]) => lockDependencies[name] === range
      );

    if (!dependenciesMatch) {
      failures.push('Receipt workspace lock dependencies do not match its manifest.');
    }
  }

  const workspaceLink = rootLock.packages?.[expectedLinkName];
  if (!workspaceLink || workspaceLink.link !== true ||
      workspaceLink.resolved !== expectedWorkspacePath) {
    failures.push('Missing or invalid receipt workspace link in root lockfile.');
  }

  const locks = ['package-lock.json'];
  if (existsSync(path.join(root, 'tools/browser/package.json'))) {
    locks.push('tools/browser/package-lock.json');
  }

  for (const relative of locks) {
    if (!existsSync(path.join(root, relative))) {
      failures.push(`Missing tool lockfile: ${relative}`);
      continue;
    }

    let lock;
    try {
      lock = JSON.parse(readFileSync(path.join(root, relative), 'utf8'));
    } catch {
      failures.push(`Invalid lockfile: ${relative}`);
      continue;
    }

    if (lock.lockfileVersion !== 3) {
      failures.push('Expected reviewed npm lockfile format 3.');
    }

    for (const [name, entry] of Object.entries(lock.packages || {})) {
      if (!name) continue;

      // Workspace metadata is validated against its manifest above, not as a registry tarball.
      if (relative === 'package-lock.json' && name === expectedWorkspacePath) continue;

      packages++;

      if (entry.link) {
        if (
          relative !== 'package-lock.json' ||
          name !== expectedLinkName ||
          entry.resolved !== expectedWorkspacePath
        ) {
          failures.push(`Unreviewed package source: ${name}`);
        }
        continue;
      }

      if (!entry.version) {
        failures.push(`Unreviewed package source: ${name}`);
      }

      if (
        !/^sha512-[A-Za-z0-9+/]+={0,2}$/.test(entry.integrity || '') ||
        Buffer.from((entry.integrity || '').slice(7), 'base64').length !== 64
      ) {
        failures.push(`Missing/invalid SHA512 integrity: ${name}`);
      }

      try {
        const url = new URL(entry.resolved);
        if (
          url.origin !== 'https://registry.npmjs.org' ||
          url.username ||
          url.password ||
          url.search ||
          url.hash ||
          !url.pathname.endsWith('.tgz')
        ) {
          throw new Error();
        }
      } catch {
        failures.push(`Missing/unreviewed registry provenance: ${name}`);
      }
    }
  }

  const workflows = path.join(root, '.github/workflows');
  for (const file of readdirSync(workflows).filter(name => /\.ya?ml$/.test(name))) {
    const text = readFileSync(path.join(workflows, file), 'utf8');

    if (
      !/^permissions:\s*\n  contents: read\s*$/m.test(text) ||
      /\b(?:write-all|pull_request_target)\b/.test(text) ||
      /^\s+[\w-]+:\s*write\s*(?:#.*)?$/m.test(text)
    ) {
      failures.push(`Unreviewed workflow permissions or trigger: ${file}`);
    }

    for (const [index, line] of text.split('\n').entries()) {
      const match = /^\s*(?:-\s*)?uses:\s*([^\s#]+)/.exec(line);
      if (!match) continue;
      actions++;
      if (!/^actions\/[a-z0-9-]+@[a-f0-9]{40}$/.test(match[1])) {
        failures.push(`Unpinned/unreviewed action: ${file}:${index + 1}`);
      }
    }

    const lines = text.split('\n');
    for (let i = 0; i < lines.length; i++) {
      if (!/uses:\s*actions\/checkout@/.test(lines[i])) continue;
      const indent = lines[i].search(/\S/);
      let end = i + 1;
      while (
        end < lines.length &&
        (!lines[end].trim() ||
          !/^\s*-\s/.test(lines[end]) ||
          lines[end].search(/\S/) > indent)
      ) {
        end++;
      }
      if (!/persist-credentials:\s*false/.test(lines.slice(i + 1, end).join('\n'))) {
        failures.push(`Checkout credentials persistence not disabled: ${file}:${i + 1}`);
      }
    }
  }

  return { packages, actions, failures };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  const result = checkSupplyChain();
  for (const failure of result.failures) console.error(failure);
  console.log(JSON.stringify({
    packages: result.packages,
    actions: result.actions,
    failures: result.failures.length
  }));
  process.exitCode = result.failures.length ? 1 : 0;
}
