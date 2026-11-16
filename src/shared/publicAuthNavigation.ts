import type { UserRole } from '../types/practice';

/** Call only after explicit authentication and trusted profile resolution succeed. */
export function navigateAfterPublicLogin(
  role: UserRole,
  navigate: (path: string) => void,
  leaveSite: (url: string) => void,
): void {
  switch (role) {
    case 'client': navigate('/client'); return;
    case 'affiliate': navigate('/affiliate'); return;
    case 'admin': leaveSite('https://studio.purvaphalguni.com/'); return;
    default: throw new Error('Your account destination could not be verified. Please contact support.');
  }
}
