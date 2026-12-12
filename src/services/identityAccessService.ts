import { isActiveAdminMembership, isActiveStatus } from '../shared/accountStatus';
/**
 * Firebase Authentication service for PurvaPhalguni.
 *
 * Passwords are handled only by Firebase Authentication. Never store passwords,
 * password hashes, or password salts in Firestore.
 *
 * Role authority:
 * - Client: created by self-registration with a fixed client role.
 * - Affiliate/admin: must already have an authorized profile provisioned by an administrator.
 * - A role supplied by a login form is never trusted.
 */

import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  signInWithPopup,
  deleteUser,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  updateProfile,
  type User as FirebaseUser,
  type Unsubscribe,
} from 'firebase/auth';
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import type { UserProfile, UserRole } from '../types/practice';
import { auth, authPersistenceReady, db } from './firebase';

export interface AuthSession {
  user: UserProfile | null;
  isAuthenticated: boolean;
  role: UserRole;
  isPrototypeSession: boolean;
}

let googleProvisioningPromise: Promise<void> | null = null;
let finishGoogleProvisioning: (() => void) | null = null;

const publicSession = (): AuthSession => ({
  user: null,
  isAuthenticated: false,
  role: 'public',
  isPrototypeSession: false,
});

/** Stable restriction code: message wording never controls sign-in error mapping. */
function restrictedProfileError(message: string) {
  return Object.assign(new Error(message), { code: 'profile/restricted' as const });
}

/** Only verified authorization failures invalidate the Firebase identity. */
function isAuthorizationResolutionError(error: unknown): boolean {
  const code = (error as { code?: string } | null)?.code;
  return code === 'profile/restricted'
    || code === 'profile/unauthorized'
    || code === 'permission-denied';
}

function profileFromData(uid: string, data: Record<string, unknown>, fallbackEmail: string): UserProfile {
  if (!isActiveStatus(data.activeStatus)) throw restrictedProfileError(`This account is currently ${String(data.activeStatus)}. Please contact the administrator.`);
  const role = data.role;
  if (role !== 'client' && role !== 'affiliate' && role !== 'admin') {
    throw Object.assign(new Error('This account does not have an authorized portal role. Please contact the administrator.'), { code: 'profile/unauthorized' });
  }

  return {
    id: uid,
    email: typeof data.email === 'string' ? data.email : fallbackEmail,
    name: typeof data.name === 'string' ? data.name : fallbackEmail.split('@')[0],
    role,
    phone: typeof data.phone === 'string' ? data.phone : undefined,
    birthDate: typeof data.birthDate === 'string' ? data.birthDate : undefined,
    birthTime: typeof data.birthTime === 'string' ? data.birthTime : undefined,
    birthCity: typeof data.birthCity === 'string' ? data.birthCity : undefined,
    primaryIntention: typeof data.primaryIntention === 'string' ? data.primaryIntention : undefined,
    assignedAffiliateId: typeof data.assignedAffiliateId === 'string' ? data.assignedAffiliateId : undefined,
    consentGiven: data.consentGiven === true,
    consentWithdrawn: data.consentWithdrawn === true,
    activeStatus: data.activeStatus === 'pending' ||
      data.activeStatus === 'suspended' ||
      data.activeStatus === 'deactivated'
      ? data.activeStatus
      : 'active',
  };
}

/** Restricted accounts cannot read protected profile data, even during sign-in. */
async function readOwnProfile(uid: string) {
  try {
    return await getDoc(doc(db, 'users', uid));
  } catch (error) {
    if ((error as { code?: string })?.code === 'permission-denied') {
      throw restrictedProfileError('Your account cannot access its protected profile. It may be currently suspended, deactivated, or otherwise restricted. Please contact the administrator.');
    }
    throw error;
  }
}

/**
 * Resolve a Firebase identity to a trusted Firestore profile.
 * Admins must have an /admins/{uid} record created through a trusted admin setup.
 * Other users must have an authorized /users/{uid} profile.
 */
async function resolveProfile(firebaseUser: FirebaseUser): Promise<UserProfile> {
  const userRef = doc(db, 'users', firebaseUser.uid);
  const userSnapshot = await readOwnProfile(firebaseUser.uid);

  if (userSnapshot.exists()) {
    const profile = profileFromData(
      firebaseUser.uid,
      userSnapshot.data() as Record<string, unknown>,
      firebaseUser.email || ''
    );
    if (profile.role === 'admin') {
      const adminSnapshot = await getDoc(doc(db, 'admins', firebaseUser.uid));
      if (!adminSnapshot.exists() || !isActiveAdminMembership(adminSnapshot.data())) {
        throw Object.assign(new Error('Administrator access has not been authorized for this account.'), { code: 'profile/unauthorized' });
      }
    }
    if (profile.activeStatus !== 'active') {
      throw restrictedProfileError(`This account is currently ${profile.activeStatus}. Please contact the administrator.`);
    }
    // Affiliate profiles must be provisioned by an administrator in /users/{uid};
    // the role cannot be self-assigned by client registration or profile updates.
    return profile;
  }

  // A first-time Google sign-in may be creating its client profile. Wait for
  // that trusted, consent-gated write rather than racing the auth-state observer.
  if (firebaseUser.providerData.some((provider) => provider.providerId === 'google.com') && googleProvisioningPromise) {
    await googleProvisioningPromise;
    const provisionedSnapshot = await readOwnProfile(firebaseUser.uid);
    if (provisionedSnapshot.exists()) {
      const profile = profileFromData(firebaseUser.uid, provisionedSnapshot.data() as Record<string, unknown>, firebaseUser.email || '');
      if (profile.role !== 'client') throw Object.assign(new Error('This Google account is not authorized for client access.'), { code: 'profile/unauthorized' });
      if (profile.activeStatus !== 'active') throw restrictedProfileError(`This account is currently ${profile.activeStatus}. Please contact the administrator.`);
      return profile;
    }
  }

  const adminSnapshot = await getDoc(doc(db, 'admins', firebaseUser.uid));
  if (adminSnapshot.exists()) {
    if (!isActiveAdminMembership(adminSnapshot.data())) throw new Error('Administrator account is restricted.');
    const data = adminSnapshot.data() as Record<string, unknown>;
    const adminStatus = data.activeStatus === 'pending' ||
      data.activeStatus === 'suspended' ||
      data.activeStatus === 'deactivated'
      ? data.activeStatus
      : 'active';
    if (adminStatus !== 'active') {
      throw restrictedProfileError(`This account is currently ${adminStatus}. Please contact the administrator.`);
    }
    return {
      id: firebaseUser.uid,
      email: typeof data.email === 'string' ? data.email : (firebaseUser.email || ''),
      name: typeof data.name === 'string' ? data.name : (firebaseUser.displayName || 'Administrator'),
      role: 'admin',
      consentGiven: false,
      activeStatus: adminStatus,
    };
  }

  throw Object.assign(new Error('Your Firebase account exists, but no authorized PurvaPhalguni profile was found. Contact the administrator.'), { code: 'profile/unauthorized' });
}

export const IdentityAccessService = {
  status: 'Firebase Authentication connected; role provisioning and backend verification must also be configured.',

  async signInWithGoogle(consentAccepted: boolean): Promise<AuthSession> {
    await authPersistenceReady;
    if (consentAccepted !== true) throw new Error('Please accept the required privacy and consultation consent before continuing with Google.');
    let releaseProvisioning!: () => void;
    googleProvisioningPromise = new Promise<void>((resolve) => { releaseProvisioning = resolve; });
    finishGoogleProvisioning = releaseProvisioning;
    try {
      const result = await signInWithPopup(auth, new GoogleAuthProvider());
      const firebaseUser = result.user;
      const userRef = doc(db, 'users', firebaseUser.uid);
      const existing = await readOwnProfile(firebaseUser.uid);
      if (!existing.exists()) {
        const email = (firebaseUser.email || '').trim().toLowerCase();
        if (!email) throw new Error('Google did not provide an email address. Please use email sign-up instead.');
        const name = (firebaseUser.displayName || '').trim() || email.split('@')[0];
        await setDoc(userRef, {
          id: firebaseUser.uid,
          email,
          name,
          role: 'client',
          consentGiven: true,
          consentWithdrawn: false,
          createdAt: serverTimestamp(),
        });
      }
      finishGoogleProvisioning?.();
      finishGoogleProvisioning = null;
      const user = await resolveProfile(firebaseUser);
      return { user, isAuthenticated: true, role: user.role, isPrototypeSession: false };
    } catch (error) {
      finishGoogleProvisioning?.();
      finishGoogleProvisioning = null;
      const code = (error as { code?: string })?.code;
      if (code === 'auth/popup-closed-by-user') throw new Error('Google sign-in was cancelled.');
      if (code === 'auth/popup-blocked') throw new Error('Your browser blocked the Google sign-in popup. Allow popups and try again.');
      throw error;
    } finally {
      googleProvisioningPromise = null;
      finishGoogleProvisioning = null;
    }
  },

  async getCurrentSession(): Promise<AuthSession> {
    await authPersistenceReady;
    const firebaseUser = auth.currentUser;
    if (!firebaseUser) return publicSession();

    const user = await resolveProfile(firebaseUser);
    return { user, isAuthenticated: true, role: user.role, isPrototypeSession: false };
  },

  subscribeToAuthChanges(
    callback: (session: AuthSession) => void,
    onError?: (error: unknown) => void
  ): Unsubscribe {
    // Wait until Firebase has restored its browser-local session before observing it.
    // The wrapper also makes unsubscription safe if the persistence setup is still pending.
    let active = true;
    let authChangeVersion = 0;
    let unsubscribe: Unsubscribe | undefined;
    void authPersistenceReady.then(() => {
      if (!active) return;
      unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
        const version = ++authChangeVersion;
        if (!firebaseUser) {
          callback(publicSession());
          return;
        }
        try {
          const user = await resolveProfile(firebaseUser);
          if (!active || version !== authChangeVersion || auth.currentUser?.uid !== firebaseUser.uid) return;
          callback({ user, isAuthenticated: true, role: user.role, isPrototypeSession: false });
        } catch (error) {
          if (!active || version !== authChangeVersion || auth.currentUser?.uid !== firebaseUser.uid) return;
          onError?.(error);
          // A temporary Firestore/network failure is not a logout signal. Keep the
          // Firebase identity and deny protected UI until its trusted profile resolves.
          if (!isAuthorizationResolutionError(error)) return;
          // Restricted or unauthorized profiles must not retain an app session.
          try { await (await import('./studio/pushNotifications')).disableStudioPush(); } catch { /* local FCM deletion is attempted even if backend is unavailable */ }
          await firebaseSignOut(auth);
          if (active && version === authChangeVersion) callback(publicSession());
        }
      });
    }).catch(error => {
      if (active) onError?.(error);
    });
    return () => {
      active = false;
      authChangeVersion += 1;
      unsubscribe?.();
    };
  },

  async signInWithCredentials(email: string, passwordCandidate: string, expectedRole?: UserRole): Promise<AuthSession> {
    await authPersistenceReady;
    const cleanEmail = (email || '').trim().toLowerCase();
    if (!cleanEmail || typeof passwordCandidate !== 'string' || !passwordCandidate) {
      throw new Error('Email and password are required.');
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      throw new Error('Please enter a valid email address.');
    }

    let signedInUid: string | null = null;
    try {
      const credential = await signInWithEmailAndPassword(auth, cleanEmail, passwordCandidate);
      signedInUid = credential.user.uid;
      const user = await resolveProfile(credential.user);
      if (expectedRole && expectedRole !== 'public' && user.role !== expectedRole) {
        throw Object.assign(new Error('This account is not authorized for the requested portal.'), { code: 'profile/unauthorized' });
      }
      return { user, isAuthenticated: true, role: user.role, isPrototypeSession: false };
    } catch (error) {
      // Sign out only when the resolved profile proves this identity is restricted
      // or unauthorized. Transient Firestore/network errors must not destroy login.
      if (signedInUid && auth.currentUser?.uid === signedInUid && isAuthorizationResolutionError(error)) {
        try { await firebaseSignOut(auth); } catch { /* preserve the original error */ }
      }
      const code = (error as { code?: string })?.code;
      if (code === 'profile/restricted' || code === 'profile/unauthorized') throw error;
      if (code === 'auth/invalid-credential' || code === 'auth/user-not-found' || code === 'auth/wrong-password') {
        throw new Error('Invalid email or password.');
      }
      if (code === 'auth/too-many-requests') {
        throw new Error('Too many sign-in attempts. Please wait and try again later.');
      }
      if (code === 'auth/network-request-failed') {
        throw new Error('Network error. Check your connection and try again.');
      }
      throw error;
    }
  },

  async registerClient(data: {
    name: string;
    email: string;
    password: string;
    phone?: string;
    birthDate?: string;
    birthTime?: string;
    birthCity?: string;
    primaryIntention?: string;
    consentAccepted: boolean;
  }): Promise<AuthSession> {
    await authPersistenceReady;
    const name = data.name.trim();
    const email = data.email.trim().toLowerCase();
    if (!name) throw new Error('Please enter your full name.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Please enter a valid email address.');
    if (data.password.length < 8) throw new Error('Password must be at least 8 characters long.');
    if (data.consentAccepted !== true) throw new Error('Consent is required to create an account.');

    const credential = await createUserWithEmailAndPassword(auth, email, data.password);
    try {
      await updateProfile(credential.user, { displayName: name });
      const profile = {
        id: credential.user.uid,
        email,
        name,
        role: 'client' as const,
        ...(data.phone?.trim() ? { phone: data.phone.trim().slice(0, 30) } : {}),
        ...(data.birthDate?.trim() ? { birthDate: data.birthDate.trim() } : {}),
        ...(data.birthTime?.trim() ? { birthTime: data.birthTime.trim() } : {}),
        ...(data.birthCity?.trim() ? { birthCity: data.birthCity.trim().slice(0, 120) } : {}),
        ...(data.primaryIntention?.trim() ? { primaryIntention: data.primaryIntention.trim().slice(0, 1000) } : {}),
        consentGiven: true,
        consentWithdrawn: false,
        createdAt: serverTimestamp(),
      };
      // Firestore rules must permit only the authenticated user creating their
      // own client profile; they must reject role=affiliate/admin.
      await setDoc(doc(db, 'users', credential.user.uid), profile);
      const user = await resolveProfile(credential.user);
      return { user, isAuthenticated: true, role: 'client', isPrototypeSession: false };
    } catch (error) {
      // Avoid leaving an orphan Firebase Auth account if profile creation fails.
      try { await deleteUser(credential.user); } catch { /* surface original error */ }
      throw error;
    }
  },

  /**
   * Compatibility guard for legacy UI paths. Role-only login is deliberately
   * impossible: every account must authenticate with Firebase credentials.
   */
  async signInAsRole(_role: UserRole): Promise<AuthSession> {
    throw new Error('Authentication bypass rejected: sign in with Firebase credentials.');
  },

  async signOut(): Promise<void> {
    await authPersistenceReady;
    try { await (await import('./studio/pushNotifications')).disableStudioPush(); } catch { /* local FCM deletion is attempted even if backend is unavailable */ }
    await firebaseSignOut(auth);
  },
};
