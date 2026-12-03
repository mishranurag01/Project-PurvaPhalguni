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
