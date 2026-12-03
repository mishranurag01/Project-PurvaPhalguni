import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { navigateAfterPublicLogin } from '../shared/publicAuthNavigation';

test('explicit verified login has one destination per role', () => {
  for (const [role, expected] of [['client', '/client'], ['affiliate', '/affiliate'], ['admin', 'https://studio.purvaphalguni.com/']] as const) {
    const local: string[] = [], external: string[] = [];
    navigateAfterPublicLogin(role, path => local.push(path), url => external.push(url));
    assert.deepEqual(local, role === 'admin' ? [] : [expected]);
    assert.deepEqual(external, role === 'admin' ? [expected] : []);
  }
  assert.throws(() => navigateAfterPublicLogin('public', () => assert.fail(), () => assert.fail()), /could not be verified/);
});

test('restoration and login rendering do not compete with explicit login navigation', () => {
  const app = readFileSync('src/App.tsx', 'utf8');
  const login = readFileSync('src/components/auth/UnifiedLoginPage.tsx', 'utf8');
  assert.doesNotMatch(app, /currentRoute === '\/login' && currentUser/);
  assert.doesNotMatch(app + login, /onSuccessRedirect/);
});
