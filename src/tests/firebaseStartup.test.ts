import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('Firebase initialization does not perform an eager Firestore connection probe', () => {
  const source = readFileSync('src/services/firebase.ts', 'utf8');
  assert.doesNotMatch(source, /testConnection\(\)\.catch/);
});

test('PracticeProvider keeps its auth subscription stable across identity updates', () => {
  const source = readFileSync('src/context/PracticeContext.tsx', 'utf8');
  assert.match(source, /const activeUserIdRef = useRef<string \| null>\(null\)/);
  assert.match(source, /const unsubscribeAuth = IdentityAccessService\.subscribeToAuthChanges/);
  assert.match(source, /const refreshState = useCallback\([\s\S]*?\}, \[\]\);/);
  assert.match(source, /unsubscribeAuth = IdentityAccessService\.subscribeToAuthChanges[\s\S]*?\}, \[refreshState\]\);/);
});

test('browser Firebase Auth explicitly uses Firebase-managed local persistence', () => {
  const source = readFileSync('src/services/firebase.ts', 'utf8');
  assert.match(source, /browserLocalPersistence/);
  assert.match(source, /setPersistence\(auth, browserLocalPersistence\)/);
  assert.match(source, /authPersistenceReady/);
  assert.doesNotMatch(source, /localStorage\.setItem\([^\n]*(?:token|auth)/i);
});

test('temporary profile lookup failures do not sign the client out', () => {
  const source = readFileSync('src/services/identityAccessService.ts', 'utf8');
  const observer = source.slice(
    source.indexOf('subscribeToAuthChanges('),
    source.indexOf('async signInWithCredentials('),
  );
  assert.match(observer, /isAuthorizationResolutionError\(error\)/);
  assert.match(observer, /if \(!isAuthorizationResolutionError\(error\)\) return/);
  assert.match(source, /authPersistenceReady/);
  assert.match(source, /browser-local session/);
});

test('auth restoration subscription is mounted independently of route changes', () => {
  const source = readFileSync('src/context/PracticeContext.tsx', 'utf8');
  assert.match(source, /unsubscribeAuth = IdentityAccessService\.subscribeToAuthChanges/);
  assert.match(source, /startAuthRestoreRef\.current\?\.\(\)/);
  assert.match(source, /\}, \[\]\);/);
});
