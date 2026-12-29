import test from 'node:test';
import assert from 'node:assert/strict';
import { FIREBASE_AUTH_PROXY_UPSTREAM, proxyFirebaseAuthRequest } from '../../deploy/production/firebaseAuthProxy';

test('Firebase auth helper proxy preserves path, query, method and request body', async () => {
  let observed: Request | undefined;
  const request = new Request('https://purvaphalguni.com/__/auth/handler?mode=select&state=abc', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'credential=synthetic' });
  const response = await proxyFirebaseAuthRequest(request, async upstream => { assert.ok(upstream instanceof Request); observed = upstream; return new Response('proxied'); });
  assert.ok(observed);
  assert.equal(new URL(observed.url).origin, FIREBASE_AUTH_PROXY_UPSTREAM);
  assert.equal(new URL(observed.url).pathname, '/__/auth/handler');
  assert.equal(new URL(observed.url).search, '?mode=select&state=abc');
  assert.equal(observed.method, 'POST');
  assert.equal(await observed.text(), 'credential=synthetic');
  assert.equal(await response.text(), 'proxied');
  assert.equal(response.headers.get('cache-control'), 'no-store');
});

test('Firebase auth proxy rewrites same-project redirects to the branded origin', async () => {
  const request = new Request('https://purvaphalguni.com/__/auth/iframe');
  const response = await proxyFirebaseAuthRequest(request, async () => new Response(null, { status: 302, headers: { Location: 'https://purvaphalguni-production.firebaseapp.com/__/auth/handler?state=abc' } }));
  assert.equal(response.headers.get('location'), 'https://purvaphalguni.com/__/auth/handler?state=abc');
  assert.equal(response.headers.get('cache-control'), 'no-store');
});

test('Firebase auth proxy leaves identity-provider redirects unchanged', async () => {
  const request = new Request('https://purvaphalguni.com/__/auth/handler');
  const response = await proxyFirebaseAuthRequest(request, async () => new Response(null, { status: 302, headers: { Location: 'https://accounts.google.com/o/oauth2/auth?client_id=example' } }));
  assert.equal(response.headers.get('location'), 'https://accounts.google.com/o/oauth2/auth?client_id=example');
});

test('Firebase auth proxy rejects paths outside its reserved namespace', async () => {
  const response = await proxyFirebaseAuthRequest(new Request('https://purvaphalguni.com/auth/action'), async () => { throw new Error('fetch must not run'); });
  assert.equal(response.status, 404);
});
