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
  deleteUser,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  updateProfile,
  type User as FirebaseUser,
  type Unsubscribe,
} from 'firebase/auth';
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import type { UserProfile, UserRole } from '../../types/practice';
import { auth, db } from '../firebase';

export interface AuthSession {
  user: UserProfile | null;
  isAuthenticated: boolean;
  role: UserRole;
  isPrototypeSession: boolean;
}

const publicSession = (): AuthSession => ({
  user: null,
  isAuthenticated: false,
  role: 'public',
  isPrototypeSession: false,
});

function profileFromData(uid: string, data: Record<string, unknown>, fallbackEmail: string): UserProfile {
  const role = data.role;
  if (role !== 'client' && role !== 'affiliate' && role !== 'admin') {
    throw new Error('This account does not have an authorized portal role. Please contact the administrator.');
  }

  return {
    id: uid,
    email: typeof data.email === 'string' ? data.email : fallbackEmail,
    name: typeof data.name === 'string' ? data.name : fallbackEmail.split('@')[0],
    role,
    phone: typeof data.phone === 'string' ? data.phone : undefined,
    assignedAffiliateId: typeof data.assignedAffiliateId === 'string' ? data.assignedAffiliateId : undefined,
    consentGiven: data.consentGiven === true,
    consentWithdrawn: data.consentWithdrawn === true,
    activeStatus: data.activeStatus === 'suspended' || data.activeStatus === 'deactivated'
      ? data.activeStatus
      : 'active',
  };
}

/**
 * Resolve a Firebase identity to a trusted Firestore profile.
 * Admins must have an /admins/{uid} record created through a trusted admin setup.
 * Other users must have an authorized /users/{uid} profile.
 */
async function resolveProfile(firebaseUser: FirebaseUser): Promise<UserProfile> {
  const userRef = doc(db, 'users', firebaseUser.uid);
  const userSnapshot = await getDoc(userRef);

  if (userSnapshot.exists()) {
    const profile = profileFromData(
      firebaseUser.uid,
      userSnapshot.data() as Record<string, unknown>,
      firebaseUser.email || ''
    );
    if (profile.role === 'admin') {
      const adminSnapshot = await getDoc(doc(db, 'admins', firebaseUser.uid));
      if (!adminSnapshot.exists()) {
        throw new Error('Administrator access has not been authorized for this account.');
      }
    }
    if (profile.role === 'affiliate') {
      const affiliateSnapshot = await getDoc(doc(db, 'affiliates', firebaseUser.uid)).catch(() => null);
      if (!affiliateSnapshot?.exists()) {
        throw new Error('Affiliate access has not been provisioned for this account.');
      }
    }
    return profile;
  }

  const adminSnapshot = await getDoc(doc(db, 'admins', firebaseUser.uid));
  if (adminSnapshot.exists()) {
    const data = adminSnapshot.data() as Record<string, unknown>;
    return {
      id: firebaseUser.uid,
      email: typeof data.email === 'string' ? data.email : (firebaseUser.email || ''),
      name: typeof data.name === 'string' ? data.name : (firebaseUser.displayName || 'Administrator'),
      role: 'admin',
      consentGiven: false,
      activeStatus: 'active',
    };
  }

  throw new Error('Your Firebase account exists, but no authorized PurvaPhalguni profile was found. Contact the administrator.');
}

export const authService = {
  status: 'Firebase Authentication connected; role provisioning and backend verification must also be configured.',

  async getCurrentSession(): Promise<AuthSession> {
    const firebaseUser = auth.currentUser;
    if (!firebaseUser) return publicSession();

    const user = await resolveProfile(firebaseUser);
    return { user, isAuthenticated: true, role: user.role, isPrototypeSession: false };
  },

  subscribeToAuthChanges(
    callback: (session: AuthSession) => void,
    onError?: (error: unknown) => void
  ): Unsubscribe {
    return onAuthStateChanged(auth, async (firebaseUser) => {
      if (!firebaseUser) {
        callback(publicSession());
        return;
      }
      try {
        const user = await resolveProfile(firebaseUser);
        callback({ user, isAuthenticated: true, role: user.role, isPrototypeSession: false });
      } catch (error) {
        onError?.(error);
        // Do not leave an authenticated Firebase identity with an unverified app role.
        await firebaseSignOut(auth);
        callback(publicSession());
      }
    });
  },

  async signInWithCredentials(email: string, passwordCandidate: string, expectedRole?: UserRole): Promise<AuthSession> {
    const cleanEmail = (email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      throw new Error('Please enter a valid email address.');
    }
    if (typeof passwordCandidate !== 'string' || !passwordCandidate) {
      throw new Error('Email and password are required.');
    }

    try {
      const credential = await signInWithEmailAndPassword(auth, cleanEmail, passwordCandidate);
      const user = await resolveProfile(credential.user);
      if (expectedRole && expectedRole !== 'public' && user.role !== expectedRole) {
        await firebaseSignOut(auth);
        throw new Error('This account is not authorized for the requested portal.');
      }
      return { user, isAuthenticated: true, role: user.role, isPrototypeSession: false };
    } catch (error) {
      if (error instanceof Error && error.message.includes('authorized')) throw error;
      const code = (error as { code?: string })?.code;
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
        ...(data.phone?.trim() ? { phone: data.phone.trim() } : {}),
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

  async signOut(): Promise<void> {
    await firebaseSignOut(auth);
  },
};
