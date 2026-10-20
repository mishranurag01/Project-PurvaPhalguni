import { useState, useCallback } from 'react';
import { UserRole, UserProfile } from '../types/practice';
import { usePractice } from '../context/PracticeContext';
import { authService } from '../services/api/authService';
import { AuthenticationError } from '../errors/AppError';
import { logError } from '../errors/errorHandler';
import { soundSynth } from '../utils/soundAmbience';

export function useAuth() {
  const { currentRole, currentUser, setSession, signOut, showToast } = usePractice();
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const login = useCallback(
    async (email: string, password: string, role?: UserRole): Promise<UserProfile> => {
      setIsAuthenticating(true);
      setAuthError(null);

      try {
        const session = await authService.signInWithCredentials(email, password, role);
        if (!session.isAuthenticated || !session.user) {
          throw new AuthenticationError('Authentication rejected.');
        }

        soundSynth.playCelestialChime();
        setSession(session.user.id, session.user.role);
        showToast({
          type: 'success',
          title: 'Authentication Granted',
          message: `Entered sanctuary as ${session.user.name}.`
        });

        return session.user;
      } catch (err: any) {
        logError(err, 'useAuth.login');
        const message = err.message || 'Incorrect credentials provided.';
        setAuthError(message);
        throw err;
      } finally {
        setIsAuthenticating(false);
      }
    },
    [setSession, showToast]
  );

  const logout = useCallback(() => {
    soundSynth.playSoftTap();
    void authService.signOut();
    signOut();
    showToast({
      type: 'info',
      title: 'Session Concluded',
      message: 'Returned to public observatory view.'
    });
  }, [signOut, showToast]);

  return {
    currentRole,
    currentUser,
    isAuthenticated: Boolean(currentUser && currentRole !== 'public'),
    isAuthenticating,
    authError,
    setAuthError,
    login,
    logout,
    switchRole: setSession
  };
}
