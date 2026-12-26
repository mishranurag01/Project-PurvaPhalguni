import { sendEmailVerification, sendPasswordResetEmail, type User } from 'firebase/auth';
import { auth, authPersistenceReady } from './firebase';

// Firebase Authentication sends these messages using the project's native
// templates. Firebase Console's template action URL points to this site's
// /auth/action handler; the continue URL is a safe first-party return location.
const actionCodeSettings = {
  url: 'https://purvaphalguni.com/',
  handleCodeInApp: false,
};

export async function requestEmailVerification(user: Pick<User, 'sendEmailVerification'> | User): Promise<void> {
  await authPersistenceReady;
  if (user.emailVerified) return;
  await sendEmailVerification(user as User, actionCodeSettings);
}

export async function requestPasswordReset(email: string): Promise<void> {
  await authPersistenceReady;
  const normalizedEmail = email.trim().toLowerCase();
  try {
    await sendPasswordResetEmail(auth, normalizedEmail, actionCodeSettings);
  } catch (error) {
    // Keep account existence private even when Firebase email-enumeration
    // protection is not enabled on the project.
    if ((error as { code?: string })?.code === 'auth/user-not-found'
      || (error as { code?: string })?.code === 'auth/invalid-email') return;
    throw error;
  }
}
