import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { customAuthActionUrl, createAuthEmailActionsRouter, type AuthEmailActionDependencies } from '../server/authEmailActions';

const verificationLink = 'https://purvaphalguni-production.firebaseapp.com/__/auth/action?mode=verifyEmail&oobCode=synthetic-one-time-code&apiKey=synthetic-public-key&continueUrl=https%3A%2F%2Fpurvaphalguni.com%2F&lang=en';

test('custom handler URL preserves Firebase action parameters and fixes the destination', () => {
  const result = new URL(customAuthActionUrl(verificationLink, 'verifyEmail'));
  assert.equal(result.origin + result.pathname, 'https://purvaphalguni.com/auth/action');
  assert.equal(result.searchParams.get('mode'), 'verifyEmail');
  assert.equal(result.searchParams.get('oobCode'), 'synthetic-one-time-code');
  assert.equal(result.searchParams.get('apiKey'), 'synthetic-public-key');
  assert.equal(result.searchParams.get('continueUrl'), 'https://purvaphalguni.com/');
  assert.throws(() => customAuthActionUrl(verificationLink, 'resetPassword'), /incomplete/);
  assert.throws(() => customAuthActionUrl('https://attacker.example/?mode=verifyEmail&oobCode=x&apiKey=y', 'verifyEmail'), /untrusted/);
});

test('verification endpoint authenticates the Firebase user and emails the custom handler link', async () => {
  const sent: any[] = [];
  const dependencies: AuthEmailActionDependencies = {
    verifyIdToken: async token => { assert.equal(token, 'synthetic-id-token'); return { uid: 'user-123' }; },
    getUser: async uid => { assert.equal(uid, 'user-123'); return { email: 'client@example.test', emailVerified: false }; },
    generateEmailVerificationLink: async (_email, settings) => { assert.equal(settings.url, 'https://purvaphalguni-production.firebaseapp.com/'); return verificationLink; },
    generatePasswordResetLink: async () => { throw new Error('not used'); },
    sendEmail: async message => { sent.push(message); },
  };
  const app = express(); app.use(express.json()); app.use('/auth-actions', createAuthEmailActionsRouter(dependencies));
  const server = app.listen(0, '127.0.0.1'); await new Promise<void>(resolve => server.once('listening', resolve));
  try {
    const response = await fetch('http://127.0.0.1:' + (server.address() as any).port + '/auth-actions/verification', {
      method: 'POST', headers: { Authorization: 'Bearer synthetic-id-token', 'Content-Type': 'application/json' }, body: '{}',
    });
    assert.equal(response.status, 200); assert.equal(sent.length, 1); assert.equal(sent[0].to, 'client@example.test');
    assert.match(sent[0].html, /https:\/\/purvaphalguni\.com\/auth\/action\?mode=verifyEmail/);
    assert.doesNotMatch(JSON.stringify(await response.json()), /synthetic-one-time-code/);
  } finally { await new Promise<void>(resolve => server.close(() => resolve())); }
});

test('password reset uses a generic response for unknown accounts and sends no email', async () => {
  let sends = 0;
  const dependencies: AuthEmailActionDependencies = {
    verifyIdToken: async () => ({ uid: 'unused' }), getUser: async () => ({ email: 'unused@example.test' }),
    generateEmailVerificationLink: async () => verificationLink,
    generatePasswordResetLink: async (_email, settings) => { assert.equal(settings.url, 'https://purvaphalguni-production.firebaseapp.com/'); throw Object.assign(new Error('not found'), { code: 'auth/user-not-found' }); },
    sendEmail: async () => { sends++; },
  };
  const app = express(); app.use(express.json()); app.use('/auth-actions', createAuthEmailActionsRouter(dependencies));
  const server = app.listen(0, '127.0.0.1'); await new Promise<void>(resolve => server.once('listening', resolve));
  try {
    const response = await fetch('http://127.0.0.1:' + (server.address() as any).port + '/auth-actions/password-reset', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'missing@example.test' }),
    });
    assert.equal(response.status, 200); assert.match((await response.json()).message, /If an account exists/); assert.equal(sends, 0);
  } finally { await new Promise<void>(resolve => server.close(() => resolve())); }
});
