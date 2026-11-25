import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  rmSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { checkSupplyChain } from './checkSupplyChain.mjs';

function fixture(change) {
  const root = mkdtempSync(path.join(tmpdir(), 'zeta-policy-'));
  mkdirSync(path.join(root, '.github/workflows'), { recursive: true });

  const lock = {
    lockfileVersion: 3,
    packages: {
      '': {},
      'node_modules/example': {
        version: '1.0.0',
        resolved: 'https://registry.npmjs.org/example/-/example-1.0.0.tgz',
        integrity: 'sha512-' + Buffer.alloc(64).toString('base64')
      }
    }
  };

  let workflow =
    'permissions:\n  contents: read\njobs:\n  check:\n    steps:\n' +
    '      - uses: actions/checkout@' + 'a'.repeat(40) +
    '\n        with:\n          persist-credentials: false\n';

  const data = {
    rootManifest: { name: 'fixture-root', workspaces: [] },
    workspaceManifest: null,
    lock,
    workflow
  };

  addValidWorkspace(data);
  change?.(data);
  workflow = data.workflow;

  writeFileSync(path.join(root, 'package.json'), JSON.stringify(data.rootManifest));
  writeFileSync(path.join(root, 'package-lock.json'), JSON.stringify(lock));
  writeFileSync(path.join(root, '.github/workflows/test.yml'), workflow);

  if (data.workspaceManifest) {
    const workspace = path.join(root, 'packages/receipts');
    mkdirSync(workspace, { recursive: true });
    writeFileSync(
      path.join(workspace, 'package.json'),
      JSON.stringify(data.workspaceManifest)
    );
    if (data.nestedLock) {
      writeFileSync(path.join(workspace, 'package-lock.json'), '{}');
    }
  }

  try {
    return checkSupplyChain(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

function addValidWorkspace(data) {
  const manifest = {
    name: '@purvaphalguni/receipt',
    version: '0.1.0',
    dependencies: { 'pdf-lib': '^1.17.1' }
  };

  data.rootManifest.workspaces = ['packages/receipts'];
  data.workspaceManifest = manifest;
  data.lock.packages[''].workspaces = ['packages/receipts'];
  data.lock.packages['packages/receipts'] = {
    name: manifest.name,
    version: manifest.version,
    dependencies: manifest.dependencies
  };
  data.lock.packages['node_modules/@purvaphalguni/receipt'] = {
    resolved: 'packages/receipts',
    link: true
  };
}

test('reviewed immutable registry/action provenance passes', () => {
  assert.equal(fixture().failures.length, 0);
});

test('missing or non-registry lock provenance is rejected', () => {
  for (const change of [
    p => delete p.integrity,
    p => { p.integrity = 'sha512-short'; },
    p => { p.resolved = 'https://example.test/package.tgz'; },
    p => { p.link = true; }
  ]) {
    assert.ok(
      fixture(({ lock }) => change(lock.packages['node_modules/example'])).failures.length
    );
  }
});

test('the exact reviewed receipt workspace link passes', () => {
  assert.equal(fixture(addValidWorkspace).failures.length, 0);
});

test('unreviewed workspace paths and package names are rejected', () => {
  const invalidPath = fixture(data => {
    addValidWorkspace(data);
    data.lock.packages['node_modules/@purvaphalguni/receipt'].resolved = '../outside';
  });
  assert.ok(invalidPath.failures.length);

  const invalidName = fixture(data => {
    addValidWorkspace(data);
    data.workspaceManifest.name = '@example/other';
  });
  assert.ok(invalidName.failures.length);
});

test('missing workspace manifests and stale workspace lock entries are rejected', () => {
  const missingManifest = fixture(data => {
    addValidWorkspace(data);
    data.workspaceManifest = null;
  });
  assert.ok(missingManifest.failures.length);

  const staleDependencies = fixture(data => {
    addValidWorkspace(data);
    data.lock.packages['packages/receipts'].dependencies = {};
  });
  assert.ok(staleDependencies.failures.length);
});

test('nested receipt lockfiles are rejected', () => {
  const result = fixture(data => {
    addValidWorkspace(data);
    data.nestedLock = true;
  });
  assert.ok(result.failures.some(message => message.includes('nested receipt')));
});

test('mutable actions and elevated workflow permissions are rejected', () => {
  assert.ok(fixture(data => {
    data.workflow = data.workflow.replace('a'.repeat(40), 'v4');
  }).failures.length);

  assert.ok(fixture(data => {
    data.workflow = data.workflow.replace('contents: read', 'contents: write');
  }).failures.length);
});

test('each checkout must disable credential persistence', () => {
  assert.ok(fixture(data => {
    data.workflow += '      - uses: actions/checkout@' + 'b'.repeat(40) + '\n';
  }).failures.length);
});
