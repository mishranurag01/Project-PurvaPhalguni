/**
 * Firebase Authentication integration tests.
 *
 * These tests must run under Firebase emulators. They intentionally fail fast
 * when emulator environment variables are absent so they can never sign in to
 * the configured live Firebase project.
 */
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { after, afterEach, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createUserWithEmailAndPassword,
  signOut as firebaseSignOut,
} from 'firebase/auth';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { auth, db } from '../services/firebase';
import { IdentityAccessService } from '../services/identityAccessService';

type AccountRole = 'client' | 'affiliate' | 'admin';
interface TestAccount {
  email: string;
  password: string;
  uid?: string;
}

const projectId = process.env.GCLOUD_PROJECT || 'demo-purvaphalguni';
const suffix = randomUUID();
const accounts: Record<AccountRole, TestAccount> = {
  client: { email: `client-${suffix}@example.test`, password: 'ClientPass-Emulator-2026!' },
  affiliate: { email: `affiliate-${suffix}@example.test`, password: 'AffiliatePass-Emulator-2026!' },
  admin: { email: `admin-${suffix}@example.test`, password: 'AdminPass-Emulator-2026!' },
};
const suspendedAccount: TestAccount = {
  email: `suspended-${suffix}@example.test`,
  password: 'SuspendedPass-Emulator-2026!',
};
const deactivatedAccount: TestAccount = { email: `deactivated-${suffix}@example.test`, password: 'SyntheticDeactivated-Emulator-2026!' };
const whitespacePasswordAccount: TestAccount = {
  email: `whitespace-${suffix}@example.test`,
  password: '  ExactPass123!  ',
};

let testEnv: RulesTestEnvironment;

async function createEmulatorAccount(account: TestAccount): Promise<void> {
  const credential = await createUserWithEmailAndPassword(auth, account.email, account.password);
  account.uid = credential.user.uid;
  await firebaseSignOut(auth);
}

async function seedProfile(
  account: TestAccount,
  role: AccountRole,
  name: string,
  activeStatus: 'active' | 'suspended' | 'deactivated' = 'active',
): Promise<void> {
  assert.ok(account.uid, 'The emulator account must be created before its profile is seeded.');
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), 'users', account.uid!), {
      id: account.uid,
      email: account.email,
      name,
      role,
      activeStatus,
    });
    if (role === 'admin') {
      await setDoc(doc(context.firestore(), 'admins', account.uid!), { enabled: true });
    }
  });
}

describe('Firebase unified login and role authorization', () => {
  before(async () => {
    if (!process.env.FIREBASE_AUTH_EMULATOR_HOST || !process.env.FIRESTORE_EMULATOR_HOST) {
      throw new Error(
        'Authentication tests require Firebase Auth and Firestore emulators. Run npm run test:all; live Firebase is not used.',
      );
    }

    testEnv = await initializeTestEnvironment({
      projectId,
      firestore: {
        host: '127.0.0.1',
        port: Number(process.env.FIRESTORE_EMULATOR_HOST?.split(':').at(-1) || 8080),
        rules: readFileSync('firestore.rules', 'utf8'),
      },
    });

    for (const account of Object.values(accounts)) await createEmulatorAccount(account);
    await createEmulatorAccount(suspendedAccount);
    await createEmulatorAccount(deactivatedAccount);
    await createEmulatorAccount(whitespacePasswordAccount);

    await seedProfile(accounts.client, 'client', 'Emulator Test Client');
    await seedProfile(accounts.affiliate, 'affiliate', 'Emulator Test Affiliate');
    await seedProfile(accounts.admin, 'admin', 'Emulator Test Administrator');
    await seedProfile(suspendedAccount, 'client', 'Suspended Test Client', 'suspended');
    await seedProfile(deactivatedAccount, 'client', 'Deactivated Test Client', 'deactivated');
    await seedProfile(whitespacePasswordAccount, 'client', 'Whitespace Password Client');
  });

  afterEach(async () => {
    await IdentityAccessService.signOut();
  });

  after(async () => {
    if (testEnv) await testEnv.cleanup();
  });

  test('normalizes email addresses without altering passwords', async () => {
    const session = await IdentityAccessService.signInWithCredentials(
      `  ${accounts.client.email.toUpperCase()}  `,
      accounts.client.password,
      'client',
    );

    assert.equal(session.isAuthenticated, true);
    assert.equal(session.role, 'client');
    assert.equal(session.user?.email, accounts.client.email);
    assert.equal(session.isPrototypeSession, false);
  });

  test('authenticates an affiliate only as an affiliate', async () => {
    const session = await IdentityAccessService.signInWithCredentials(
      accounts.affiliate.email,
      accounts.affiliate.password,
      'affiliate',
    );
    assert.equal(session.isAuthenticated, true);
    assert.equal(session.role, 'affiliate');
    assert.equal(session.user?.role, 'affiliate');
  });

  test('authenticates an administrator only when both user and admin records exist', async () => {
    const session = await IdentityAccessService.signInWithCredentials(
      accounts.admin.email,
      accounts.admin.password,
      'admin',
    );
    assert.equal(session.isAuthenticated, true);
    assert.equal(session.role, 'admin');
    assert.equal(session.user?.role, 'admin');
  });

  test('rejects a role mismatch and clears the authenticated Firebase identity', async () => {
    await assert.rejects(
      IdentityAccessService.signInWithCredentials(
        accounts.client.email,
        accounts.client.password,
        'admin',
      ),
      (error: unknown) => { assert.equal((error as {code?:string}).code, 'profile/unauthorized'); return true; },
    );
    assert.equal(auth.currentUser, null);
  });

  test('returns a generic error for invalid passwords', async () => {
    await assert.rejects(
      IdentityAccessService.signInWithCredentials(accounts.client.email, 'WrongPassword-Emulator!'),
      /Invalid email or password/i,
    );
    assert.equal(auth.currentUser, null);
  });

  test('preserves leading and trailing password whitespace', async () => {
    const session = await IdentityAccessService.signInWithCredentials(
      whitespacePasswordAccount.email,
      whitespacePasswordAccount.password,
      'client',
    );
    assert.equal(session.isAuthenticated, true);

    await IdentityAccessService.signOut();
    await assert.rejects(
      IdentityAccessService.signInWithCredentials(
        whitespacePasswordAccount.email,
        'ExactPass123!',
        'client',
      ),
      /Invalid email or password/i,
    );
  });

  test('rejects suspended accounts and clears their Firebase identity', async () => {
    await assert.rejects(
      IdentityAccessService.signInWithCredentials(
        suspendedAccount.email,
        suspendedAccount.password,
      ),
      (error: unknown) => {assert.equal((error as {code?:string}).code,'profile/restricted');return true;},
    );
    assert.equal(auth.currentUser, null);
  });

  test('deactivated profile denial stays controlled and clears Firebase identity', async () => {
    await assert.rejects(IdentityAccessService.signInWithCredentials(deactivatedAccount.email, deactivatedAccount.password), error => {
      assert.equal((error as {code?:string}).code,'profile/restricted');
      assert.match((error as Error).message, /suspended, deactivated, or otherwise restricted/i);
      assert.doesNotMatch((error as Error).message, /evaluation error|@ L\d|permission-denied/);
      return true;
    });
    assert.equal(auth.currentUser, null);
  });

  test('rejects role-only login regardless of environment or requested role', async () => {
    await assert.rejects(
      IdentityAccessService.signInAsRole('admin'),
      /Authentication bypass rejected/i,
    );
  });

  test('rejects empty and malformed credentials before making a network request', async () => {
    await assert.rejects(
      IdentityAccessService.signInWithCredentials('  ', 'SomePassword123!'),
      /Email and password are required/i,
    );
    await assert.rejects(
      IdentityAccessService.signInWithCredentials('not-an-email', 'SomePassword123!'),
      /valid email address/i,
    );
    await assert.rejects(
      IdentityAccessService.signInWithCredentials(accounts.client.email, ''),
      /Email and password are required/i,
    );
  });

  test('requires consent and a sufficiently long password for registration', async () => {
    await assert.rejects(
      IdentityAccessService.registerClient({
        name: 'Consent Test',
        email: `no-consent-${suffix}@example.test`,
        password: 'LongEnoughPass123!',
        consentAccepted: false,
      }),
      /Consent is required/i,
    );
    await assert.rejects(
      IdentityAccessService.registerClient({
        name: 'Short Password Test',
        email: `short-password-${suffix}@example.test`,
        password: 'short',
        consentAccepted: true,
      }),
      /at least 8 characters/i,
    );
  });

  test('registers a client with a fixed client role and persisted consent', async () => {
    const email = `registered-${suffix}@example.test`;
    const session = await IdentityAccessService.registerClient({
      name: 'New Emulator Client',
      email: `  ${email.toUpperCase()}  `,
      password: 'NewClientPass-2026!',
      consentAccepted: true,
    });

    assert.equal(session.isAuthenticated, true);
    assert.equal(session.role, 'client');
    assert.equal(session.user?.email, email);
    assert.equal(session.user?.role, 'client');
    assert.equal(session.user?.consentGiven, true);

    const savedProfile = await getDoc(doc(db, 'users', session.user!.id));
    assert.equal(savedProfile.exists(), true);
    const savedData = savedProfile.data();
    assert.ok(savedData);
    assert.equal(savedData.role, 'client');
    assert.equal(savedData.consentGiven, true);
  });

  test('sign-out clears the Firebase identity', async () => {
    await IdentityAccessService.signInWithCredentials(
      accounts.client.email,
      accounts.client.password,
      'client',
    );
    assert.ok(auth.currentUser);
    await IdentityAccessService.signOut();
    assert.equal(auth.currentUser, null);
  });
});
